import { describe, expect, it, vi } from 'vitest';
import type { SyncReport } from '../../domain/model.js';
import type { ApplyService } from '../apply.service.js';
import type { DiscoveryService } from '../discovery.service.js';
import { SyncJobs } from '../sync-jobs.js';
import { MemoryStore, NOW } from './fakes.js';

function setup() {
  const calls: string[] = [];
  let releaseDiscover: () => void = () => {};
  const discovery = {
    run: vi.fn(async (r: SyncReport) => {
      calls.push('discover');
      await new Promise<void>((resolve) => {
        releaseDiscover = resolve;
      });
      r.newlyListed.push('groq/a');
    }),
  } as unknown as DiscoveryService;
  const apply = {
    run: vi.fn(async (r: SyncReport) => {
      calls.push(`apply:${r.dryRun}`);
      r.added.push('k');
    }),
  } as unknown as ApplyService;
  const store = new MemoryStore();
  const logger = { info: vi.fn(), error: vi.fn() };
  let ids = 0;
  const jobs = new SyncJobs(discovery, apply, store, logger, () => NOW, () => `g${++ids}`);
  return { jobs, store, calls, discovery, apply, release: () => releaseDiscover() };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('SyncJobs', () => {
  it('run 依序執行 discover 與 apply，各寫一筆 sync_runs；dryRun 只影響 apply', async () => {
    const { jobs, store, calls, release } = setup();
    expect(jobs.start('run', { dryRun: true })).toBe(true);
    await tick();
    expect(calls).toEqual(['discover']);
    release();
    await jobs.waitForIdle();

    expect(calls).toEqual(['discover', 'apply:true']);
    // 同一次觸發共用 groupId，step 依序編號
    expect(store.createRun.mock.calls).toEqual([
      ['discover', false, { request: 'run', trigger: 'manual', groupId: 'g1', step: 1 }],
      ['apply', true, { request: 'run', trigger: 'manual', groupId: 'g1', step: 2 }],
    ]);
    expect(store.runs.map((r) => [r.request, r.groupId, r.step])).toEqual([
      ['run', 'g1', 1],
      ['run', 'g1', 2],
    ]);
    expect(store.runs.map((r) => [r.kind, r.status])).toEqual([
      ['discover', 'success'],
      ['apply', 'success'],
    ]);
    expect(jobs.status().last.discover?.newlyListed).toEqual(['groq/a']);
    expect(jobs.status().last.apply?.added).toEqual(['k']);
  });

  it('同一時間只能有一個工作', async () => {
    const { jobs, store, release } = setup();
    expect(jobs.start('discover')).toBe(true);
    expect(jobs.status().running).toBe('discover');
    expect(jobs.start('apply')).toBe(false);
    expect(jobs.start('run')).toBe(false);
    await tick();
    release();
    await jobs.waitForIdle();
    expect(jobs.status().running).toBeNull();
    expect(jobs.start('apply')).toBe(true);
    await jobs.waitForIdle();
    // 單一工作是第 1 步，且每次觸發有新的 groupId
    expect(store.createRun.mock.calls.map((c) => c[2])).toEqual([
      { request: 'discover', trigger: 'manual', groupId: 'g1', step: 1 },
      { request: 'apply', trigger: 'manual', groupId: 'g2', step: 1 },
    ]);
  });

  it('排程觸發的工作在每筆紀錄記為 cron', async () => {
    const { jobs, store, release } = setup();
    expect(jobs.start('run', { trigger: 'cron' })).toBe(true);
    await tick();
    release();
    await jobs.waitForIdle();
    expect(store.createRun.mock.calls.map((c) => c[2].trigger)).toEqual(['cron', 'cron']);
    expect(store.runs.map((r) => r.trigger)).toEqual(['cron', 'cron']);
  });

  it('工作拋出錯誤時標為 failed 並寫入 sync_runs', async () => {
    const { jobs, store, apply } = setup();
    vi.mocked(apply.run).mockRejectedValueOnce(new Error('ECONNREFUSED'));
    jobs.start('apply');
    await jobs.waitForIdle();
    expect(store.runs[0]).toMatchObject({ kind: 'apply', status: 'failed', errors: ['ECONNREFUSED'] });
  });

  it('報告有錯誤時標為 partial', async () => {
    const { jobs, store, apply } = setup();
    vi.mocked(apply.run).mockImplementationOnce(async (r) => {
      r.errors.push('[groq] boom');
    });
    jobs.start('apply');
    await jobs.waitForIdle();
    expect(store.runs[0].status).toBe('partial');
  });

  it('建立 sync_runs 失敗時仍回報 failed，且不會卡住後續工作', async () => {
    const { jobs, store } = setup();
    store.createRun.mockRejectedValueOnce(new Error('PocketBase down'));
    jobs.start('apply');
    await jobs.waitForIdle();
    expect(jobs.status().last.apply).toMatchObject({ status: 'failed', errors: ['PocketBase down'] });
    expect(store.finishRun).not.toHaveBeenCalled();
    expect(jobs.start('apply')).toBe(true);
    await jobs.waitForIdle();
  });
});
