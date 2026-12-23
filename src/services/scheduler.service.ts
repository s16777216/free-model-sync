import { checkSchedule } from '../domain/schedule-check.js';
import { describeProblem, type ScheduleProblem, type ScheduleSettings } from '../domain/schedule.js';
import type { Logger } from '../ports/logger.port.js';
import type { ScheduleStore, StoredSchedule } from '../ports/schedule-store.port.js';
import { errorMessage } from './report.js';
import type { SyncJobs } from './sync-jobs.js';

export interface ScheduleState extends ScheduleSettings {
  /** 下一次執行時間；關閉、設定無效或還沒讀到設定時是 null */
  nextRunAt: string | null;
  /** 最近一次排程時間到的結果；這次啟動後還沒觸發過是 null */
  lastTrigger: { at: string; started: boolean } | null;
  /** 設定無效或讀不到設定時的說明 */
  error: string;
  updatedAt: string | null;
  updatedBy: string;
}

export type UpdateScheduleResult =
  | { ok: true; schedule: ScheduleState }
  | ({ ok: false; code: 'schedule_invalid'; error: string } & ScheduleProblem);

export type SchedulePreview =
  | { ok: true; next: string[] }
  | ({ ok: false; error: string } & ScheduleProblem);

export interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const defaultTimers: Timers = {
  set: (fn, ms) => {
    const handle = setTimeout(fn, ms);
    // 不讓排程計時器阻止程序結束
    handle.unref?.();
    return handle;
  },
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const sameSettings = (a: ScheduleSettings, b: ScheduleSettings) =>
  a.enabled === b.enabled && a.cron === b.cron && a.timezone === b.timezone;

/**
 * 依 PocketBase sync_schedule 的設定定期觸發完整同步（discover + apply，正式執行）。
 * 計時器最長每 pollMs 醒來一次，順便重讀設定，所以在 Admin UI 直接修改也會生效。
 * 時間到時若已有工作在跑就略過這一次；hono 停機期間錯過的排程不補跑。
 */
export class SyncScheduler {
  private settings: StoredSchedule | null = null;
  private nextRunAt: Date | null = null;
  private lastTrigger: ScheduleState['lastTrigger'] = null;
  /** 讀不到設定（PocketBase 連不上）；下次讀取成功就清掉 */
  private readError = '';
  /** 設定本身無效（例如在 Admin UI 填錯） */
  private configError = '';
  private timer: unknown = null;
  private ticking = false;
  private stopped = true;

  constructor(
    private readonly store: ScheduleStore,
    private readonly jobs: Pick<SyncJobs, 'start'>,
    private readonly logger: Logger,
    private readonly options: { pollMs?: number } = {},
    private readonly clock: () => Date = () => new Date(),
    private readonly timers: Timers = defaultTimers,
  ) {}

  /** 讀取設定並開始計時；讀不到設定時記下錯誤，之後每次醒來會再試 */
  async start(): Promise<void> {
    this.stopped = false;
    await this.tick();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
  }

  state(): ScheduleState {
    const s = this.settings;
    return {
      enabled: s?.enabled ?? false,
      cron: s?.cron ?? '',
      timezone: s?.timezone ?? '',
      nextRunAt: this.nextRunAt?.toISOString() ?? null,
      lastTrigger: this.lastTrigger,
      error: this.readError || this.configError,
      updatedAt: s?.updatedAt ?? null,
      updatedBy: s?.updatedBy ?? '',
    };
  }

  /** 不寫入，只驗證並計算接下來的執行時間（plugin 對話框的預覽用，前端不必打包 cron 套件） */
  preview(cron: string, timezone: string, count = 3): SchedulePreview {
    const check = checkSchedule(cron.trim().replace(/\s+/g, ' '), timezone.trim(), this.clock(), count);
    if (!check.ok) {
      const { ok: _ok, ...problem } = check;
      return { ok: false, error: describeProblem(problem), ...problem };
    }
    return { ok: true, next: check.next.map((d) => d.toISOString()) };
  }

  /** plugin 頁面修改排程：先驗證，通過才寫入，並立即重新計算下一次執行時間 */
  async update(input: ScheduleSettings, userId = ''): Promise<UpdateScheduleResult> {
    const settings = { enabled: input.enabled, cron: input.cron.trim().replace(/\s+/g, ' '), timezone: input.timezone.trim() };
    const check = checkSchedule(settings.cron, settings.timezone, this.clock());
    if (!check.ok) {
      const { ok: _ok, ...problem } = check;
      return { ok: false, code: 'schedule_invalid', error: describeProblem(problem), ...problem };
    }
    const before = this.settings;
    this.settings = await this.store.saveSchedule(settings, userId);
    this.recompute();
    this.logger.info('Sync schedule changed', {
      from: before ? { enabled: before.enabled, cron: before.cron, timezone: before.timezone } : null,
      to: settings,
      userId,
    });
    this.arm();
    return { ok: true, schedule: this.state() };
  }

  private async tick(): Promise<void> {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    try {
      await this.reload();
      const now = this.clock();
      if (this.settings?.enabled && this.nextRunAt && now >= this.nextRunAt) {
        const started = this.jobs.start('run', { trigger: 'cron' });
        this.lastTrigger = { at: now.toISOString(), started };
        if (started) this.logger.info('Scheduled sync started', { cron: this.settings.cron, timezone: this.settings.timezone });
        else this.logger.info('Scheduled sync skipped: another job is running', { cron: this.settings.cron });
        this.recompute();
      }
    } finally {
      this.ticking = false;
      this.arm();
    }
  }

  /** 重讀設定；有變動才重新計算下一次執行時間。讀取失敗時沿用目前的設定 */
  private async reload(): Promise<void> {
    try {
      const fresh = await this.store.getSchedule();
      const changed = !this.settings || !sameSettings(this.settings, fresh);
      this.settings = fresh;
      this.readError = '';
      if (changed) this.recompute();
    } catch (err) {
      this.readError = `Could not read the schedule: ${errorMessage(err)}`;
      this.logger.error('Failed to read the sync schedule', { error: errorMessage(err) });
    }
  }

  private recompute(): void {
    this.configError = '';
    this.nextRunAt = null;
    const s = this.settings;
    if (!s) return;
    const check = checkSchedule(s.cron, s.timezone, this.clock(), 1);
    if (!check.ok) {
      // 例如在 Admin UI 填了無效的值：不執行，在 plugin 頁面顯示原因
      const { ok: _ok, ...problem } = check;
      this.configError = describeProblem(problem);
      return;
    }
    if (s.enabled) this.nextRunAt = check.next[0];
  }

  private arm(): void {
    if (this.stopped) return;
    if (this.timer !== null) this.timers.clear(this.timer);
    const pollMs = this.options.pollMs ?? 60_000;
    const untilNext = this.nextRunAt ? this.nextRunAt.getTime() - this.clock().getTime() : pollMs;
    this.timer = this.timers.set(() => void this.tick(), Math.max(1_000, Math.min(pollMs, untilNext)));
  }
}
