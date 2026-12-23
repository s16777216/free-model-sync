import { describe, expect, it, vi } from 'vitest';
import type { ScheduleSettings } from '../../domain/schedule.js';
import type { ScheduleStore, StoredSchedule } from '../../ports/schedule-store.port.js';
import { SyncScheduler, type Timers } from '../scheduler.service.js';

class FakeScheduleStore implements ScheduleStore {
  fail = false;
  constructor(public value: StoredSchedule) {}
  getSchedule = vi.fn(async () => {
    if (this.fail) throw new Error('PocketBase is down');
    return { ...this.value };
  });
  saveSchedule = vi.fn(async (s: ScheduleSettings, userId: string) => {
    this.value = { ...s, updatedAt: '2026-12-23T00:00:00.000Z', updatedBy: userId };
    return { ...this.value };
  });
}

/** 手動推進的時鐘與計時器：advance() 會依序觸發到期的計時器 */
function harness(initial: Partial<StoredSchedule> = {}, startResult = true) {
  let now = new Date('2026-12-23T03:58:00Z').getTime();
  const pending: { at: number; fn: () => void; id: number }[] = [];
  let seq = 0;
  const timers: Timers = {
    set: (fn, ms) => {
      const id = ++seq;
      pending.push({ at: now + ms, fn, id });
      return id;
    },
    clear: (id) => {
      const i = pending.findIndex((p) => p.id === id);
      if (i >= 0) pending.splice(i, 1);
    },
  };
  const store = new FakeScheduleStore({
    enabled: true,
    cron: '0 4 * * *',
    timezone: 'UTC',
    updatedAt: null,
    updatedBy: '',
    ...initial,
  });
  const jobs = { start: vi.fn().mockReturnValue(startResult) };
  const logger = { info: vi.fn(), error: vi.fn() };
  const scheduler = new SyncScheduler(store, jobs, logger, { pollMs: 60_000 }, () => new Date(now), timers);

  const flush = () => new Promise((r) => setImmediate(r));
  /** 把時間往前推 ms，期間到期的計時器都會執行 */
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      pending.sort((a, b) => a.at - b.at);
      const next = pending[0];
      if (!next || next.at > end) break;
      pending.shift();
      now = next.at;
      next.fn();
      await flush();
    }
    now = end;
  };
  return { scheduler, store, jobs, logger, advance, pending, setNow: (iso: string) => (now = new Date(iso).getTime()) };
}

describe('SyncScheduler', () => {
  it('時間到時以 cron 觸發完整同步，並排好下一次', async () => {
    const { scheduler, jobs, advance } = harness();
    await scheduler.start();
    expect(scheduler.state()).toMatchObject({ enabled: true, nextRunAt: '2026-12-23T04:00:00.000Z', error: '' });

    await advance(60_000);
    expect(jobs.start).not.toHaveBeenCalled();
    await advance(60_000);
    expect(jobs.start).toHaveBeenCalledWith('run', { trigger: 'cron' });
    expect(scheduler.state()).toMatchObject({
      nextRunAt: '2026-12-24T04:00:00.000Z',
      lastTrigger: { at: '2026-12-23T04:00:00.000Z', started: true },
    });

    // 一整天裡只會再觸發一次
    await advance(24 * 3_600_000);
    expect(jobs.start).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it('已有工作在跑時略過這一次', async () => {
    const { scheduler, logger, advance } = harness({}, false);
    await scheduler.start();
    await advance(2 * 60_000);
    expect(scheduler.state().lastTrigger).toEqual({ at: '2026-12-23T04:00:00.000Z', started: false });
    expect(logger.info).toHaveBeenCalledWith('Scheduled sync skipped: another job is running', expect.anything());
    expect(scheduler.state().nextRunAt).toBe('2026-12-24T04:00:00.000Z');
    scheduler.stop();
  });

  it('關閉時不會觸發；每分鐘重讀設定，在 Admin UI 打開也會生效', async () => {
    const { scheduler, store, jobs, advance } = harness({ enabled: false });
    await scheduler.start();
    expect(scheduler.state()).toMatchObject({ enabled: false, nextRunAt: null });
    await advance(5 * 60_000);
    expect(jobs.start).not.toHaveBeenCalled();

    store.value = { ...store.value, enabled: true, cron: '30 4 * * *' };
    await advance(60_000);
    expect(scheduler.state().nextRunAt).toBe('2026-12-23T04:30:00.000Z');
    await advance(30 * 60_000);
    expect(jobs.start).toHaveBeenCalledTimes(1);
    scheduler.stop();
  });

  it('update 驗證後寫入並立即重新計算', async () => {
    const { scheduler, store } = harness({ enabled: false });
    await scheduler.start();

    const bad = await scheduler.update({ enabled: true, cron: '*/5 * * * *', timezone: 'UTC' }, 'admin');
    expect(bad).toMatchObject({ ok: false, code: 'schedule_invalid', field: 'cron', reason: 'too_frequent' });
    expect(store.saveSchedule).not.toHaveBeenCalled();

    const ok = await scheduler.update({ enabled: true, cron: ' 0  6 * * * ', timezone: 'Asia/Taipei' }, 'admin');
    expect(store.saveSchedule).toHaveBeenCalledWith({ enabled: true, cron: '0 6 * * *', timezone: 'Asia/Taipei' }, 'admin');
    expect(ok).toMatchObject({
      ok: true,
      schedule: { enabled: true, cron: '0 6 * * *', timezone: 'Asia/Taipei', nextRunAt: '2026-12-23T22:00:00.000Z', updatedBy: 'admin' },
    });
    scheduler.stop();
  });

  it('儲存的設定無效時不執行並回報原因；讀不到設定時沿用原本的', async () => {
    const { scheduler, store, jobs, advance } = harness({ cron: 'not a cron' });
    await scheduler.start();
    expect(scheduler.state()).toMatchObject({ nextRunAt: null, error: expect.stringContaining('5 fields') });

    store.value = { ...store.value, cron: '0 4 * * *' };
    await advance(60_000);
    expect(scheduler.state()).toMatchObject({ nextRunAt: '2026-12-23T04:00:00.000Z', error: '' });

    store.fail = true;
    await advance(60_000);
    expect(scheduler.state().error).toContain('Could not read the schedule');
    // 沿用讀到的最後一份設定，照常觸發
    expect(jobs.start).toHaveBeenCalledTimes(1);

    store.fail = false;
    await advance(60_000);
    expect(scheduler.state().error).toBe('');
    scheduler.stop();
  });

  it('preview 只驗證與計算，不寫入', async () => {
    const { scheduler, store } = harness();
    expect(scheduler.preview('0 6 * * *', 'Asia/Taipei', 2)).toEqual({
      ok: true,
      next: ['2026-12-23T22:00:00.000Z', '2026-12-24T22:00:00.000Z'],
    });
    expect(scheduler.preview('*/10 * * * *', 'UTC')).toMatchObject({ ok: false, field: 'cron', reason: 'too_frequent' });
    expect(scheduler.preview('0 4 * * *', 'Mars/Base')).toMatchObject({ ok: false, field: 'timezone' });
    expect(store.saveSchedule).not.toHaveBeenCalled();
  });

  it('stop 之後不再觸發', async () => {
    const { scheduler, jobs, advance, pending } = harness();
    await scheduler.start();
    scheduler.stop();
    expect(pending).toHaveLength(0);
    await advance(3_600_000);
    expect(jobs.start).not.toHaveBeenCalled();
  });
});
