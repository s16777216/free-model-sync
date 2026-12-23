import { randomUUID } from 'node:crypto';
import type { JobKind, JobRequest, JobTrigger, RunMeta, SyncReport } from '../domain/model.js';
import type { Logger } from '../ports/logger.port.js';
import type { ModelStore } from '../ports/model-store.port.js';
import type { ApplyService } from './apply.service.js';
import type { DiscoveryService } from './discovery.service.js';
import { emptyReport, errorMessage } from './report.js';

export type { JobRequest };

export interface JobStatus {
  running: JobRequest | null;
  last: Partial<Record<JobKind, SyncReport>>;
}

/**
 * 在背景執行工作，並確保同一時間只有一個工作在跑（discover 與 apply 會寫同一張 models 表）。
 * 每個工作各自寫一筆 sync_runs。
 */
export class SyncJobs {
  private running: { request: JobRequest; done: Promise<void> } | null = null;
  private readonly last: Partial<Record<JobKind, SyncReport>> = {};

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly apply: ApplyService,
    private readonly store: ModelStore,
    private readonly logger: Logger,
    private readonly clock: () => Date = () => new Date(),
    private readonly newId: () => string = randomUUID,
  ) {}

  status(): JobStatus {
    return { running: this.running?.request ?? null, last: { ...this.last } };
  }

  /**
   * 在背景啟動；已有工作在跑時回傳 false。
   * dryRun 只影響 apply；discover 只寫 PocketBase，一律照常執行。trigger 只記在 sync_runs 上。
   */
  start(
    request: JobRequest,
    { dryRun = false, trigger = 'manual' }: { dryRun?: boolean; trigger?: JobTrigger } = {},
  ): boolean {
    if (this.running) return false;
    const groupId = this.newId();
    const done = (async () => {
      let step = 0;
      if (request === 'discover' || request === 'run') {
        await this.execute('discover', false, { request, trigger, groupId, step: ++step });
      }
      if (request === 'apply' || request === 'run') {
        await this.execute('apply', dryRun, { request, trigger, groupId, step: ++step });
      }
    })().finally(() => {
      this.running = null;
    });
    this.running = { request, done };
    return true;
  }

  /** 等待目前的工作結束（測試與優雅關閉用） */
  async waitForIdle(): Promise<void> {
    if (this.running) await this.running.done;
  }

  private async execute(kind: JobKind, dryRun: boolean, meta: RunMeta): Promise<SyncReport> {
    const startedAt = this.clock().toISOString();
    let report = emptyReport('', kind, dryRun, startedAt, meta);

    try {
      report = emptyReport(await this.store.createRun(kind, dryRun, meta), kind, dryRun, startedAt, meta);
      if (kind === 'discover') await this.discovery.run(report);
      else await this.apply.run(report);
      if (report.errors.length > 0) report.status = 'partial';
    } catch (err) {
      report.status = 'failed';
      report.errors.push(errorMessage(err));
    }

    report.finishedAt = this.clock().toISOString();
    this.last[kind] = report;
    this.logger.info(`Job ${kind} finished`, {
      runId: report.runId,
      status: report.status,
      dryRun,
      newlyListed: report.newlyListed.length,
      delisted: report.delisted.length,
      added: report.added.length,
      removed: report.removed.length,
      rejected: report.rejected.length,
      errors: report.errors.length,
    });

    if (report.runId) {
      try {
        await this.store.finishRun(report);
      } catch (err) {
        this.logger.error('Failed to save sync run', { runId: report.runId, error: errorMessage(err) });
      }
    }
    return report;
  }
}
