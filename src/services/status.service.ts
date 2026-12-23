import { shortModelName } from '../domain/model-name.js';
import type { JobRequest, ModelStatus, SyncRunRecord, TrackedModel } from '../domain/model.js';
import type { ModelStore } from '../ports/model-store.port.js';
import type { SyncJobs } from './sync-jobs.js';

export interface ProviderOverview {
  name: string;
  enabled: boolean;
  mode: 'auto' | 'manual';
  credentialName: string;
  lastDiscoveredAt: string | null;
  lastDiscoveryError: string;
  /** 在免費清單上的模型數 */
  listed: number;
  /** 各狀態的模型數 */
  counts: Record<ModelStatus, number>;
}

export type ModelOverview = {
  /** 在 LiteLLM 上的 model_name（含前綴） */
  name: string;
} & Pick<
  TrackedModel,
  | 'provider'
  | 'modelId'
  | 'listed'
  | 'modality'
  | 'pinned'
  | 'blocked'
  | 'status'
  | 'contextLength'
  | 'failCount'
  | 'lastChecked'
  | 'lastError'
>;

export interface Overview {
  /** 產生這份資料的時間 */
  generatedAt: string;
  running: JobRequest | null;
  providers: ProviderOverview[];
  models: ModelOverview[];
  runs: SyncRunRecord[];
}

const emptyCounts = (): Record<ModelStatus, number> => ({
  active: 0,
  discovered: 0,
  unhealthy: 0,
  removed: 0,
});

/** 給 LiteLLM plugin 頁面用的唯讀狀態：供應商、模型與最近的工作紀錄 */
export class StatusService {
  constructor(
    private readonly store: ModelStore,
    private readonly jobs: Pick<SyncJobs, 'status'>,
    private readonly options: { modelPrefix: string } = { modelPrefix: '' },
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async overview(runLimit = 10): Promise<Overview> {
    const [providers, models, runs] = await Promise.all([
      this.store.listProviders(),
      this.store.listModels(),
      this.store.listRecentRuns(runLimit),
    ]);

    return {
      generatedAt: this.clock().toISOString(),
      running: this.jobs.status().running,
      providers: providers.map((p) => {
        const own = models.filter((m) => m.provider === p.name);
        const counts = emptyCounts();
        for (const m of own) counts[m.status]++;
        return {
          name: p.name,
          enabled: p.enabled,
          mode: p.mode,
          credentialName: p.credentialName,
          lastDiscoveredAt: p.lastDiscoveredAt,
          lastDiscoveryError: p.lastDiscoveryError,
          listed: own.filter((m) => m.listed).length,
          counts,
        };
      }),
      models: models.map((m) => ({
        name: `${this.options.modelPrefix}${shortModelName(m.modelId)}`,
        provider: m.provider,
        modelId: m.modelId,
        listed: m.listed,
        modality: m.modality,
        pinned: m.pinned,
        blocked: m.blocked,
        status: m.status,
        contextLength: m.contextLength,
        failCount: m.failCount,
        lastChecked: m.lastChecked,
        lastError: m.lastError,
      })),
      runs,
    };
  }
}
