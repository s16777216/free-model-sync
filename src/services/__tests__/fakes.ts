import { vi } from 'vitest';
import type {
  DeploymentSpec,
  DiscoveredModel,
  DiscoveryFields,
  HealthFields,
  HealthResult,
  JobKind,
  ManagedDeployment,
  ProviderConfig,
  RunMeta,
  SyncReport,
  TrackedModel,
} from '../../domain/model.js';
import { DEFAULT_ALLOWED_MODALITIES, parseModality } from '../../domain/modality.js';
import type { LitellmAdmin } from '../../ports/litellm-admin.port.js';
import type { ModelStore } from '../../ports/model-store.port.js';
import type { ProviderAdapter } from '../../ports/provider-adapter.port.js';
import { emptyReport } from '../report.js';

export const NOW = new Date('2026-12-22T06:00:00.000Z');
export const HOUR = 3_600_000;

export const provider = (overrides: Partial<ProviderConfig> = {}): ProviderConfig => ({
  id: 'p-groq',
  name: 'groq',
  enabled: true,
  mode: 'auto',
  includePattern: '',
  excludePattern: '',
  allowedModalities: DEFAULT_ALLOWED_MODALITIES,
  healthcheck: true,
  credentialName: 'groq',
  lastDiscoveredAt: NOW.toISOString(),
  lastDiscoveryError: '',
  ...overrides,
});

export const tracked = (overrides: Partial<TrackedModel> = {}): TrackedModel => ({
  id: '',
  provider: 'groq',
  modelId: 'x',
  listed: true,
  modality: 'text->text',
  pinned: false,
  blocked: false,
  status: 'discovered',
  contextLength: null,
  failCount: 0,
  lastSeen: null,
  lastChecked: null,
  lastError: '',
  ...overrides,
});

export const report = (kind: SyncReport['kind'], dryRun = false) =>
  emptyReport('run1', kind, dryRun, NOW.toISOString());

export class MemoryStore implements ModelStore {
  models: TrackedModel[] = [];
  runs: SyncReport[] = [];
  private seq = 0;

  constructor(public providers: ProviderConfig[] = [provider()]) {}

  async listProviders() {
    return this.providers.map((p) => ({ ...p }));
  }
  async listModels() {
    return this.models.map((m) => ({ ...m }));
  }
  createModel = vi.fn(async (model: TrackedModel) => {
    const id = `rec${++this.seq}`;
    this.models.push({ ...model, id });
    return id;
  });
  updateDiscovery = vi.fn(async (id: string, fields: DiscoveryFields) => {
    this.models = this.models.map((m) => (m.id === id ? { ...m, ...fields } : m));
  });
  updateHealth = vi.fn(async (id: string, fields: HealthFields) => {
    this.models = this.models.map((m) => (m.id === id ? { ...m, ...fields } : m));
  });
  updateProviderCredential = vi.fn(async (providerId: string, credentialName: string) => {
    this.providers = this.providers.map((p) => (p.id === providerId ? { ...p, credentialName } : p));
  });

  updateProviderEnabled = vi.fn(async (providerId: string, enabled: boolean) => {
    this.providers = this.providers.map((p) => (p.id === providerId ? { ...p, enabled } : p));
  });

  updateProviderDiscovery = vi.fn(
    async (providerId: string, result: { lastDiscoveredAt?: string; error: string }) => {
      this.providers = this.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              lastDiscoveredAt: result.lastDiscoveredAt ?? p.lastDiscoveredAt,
              lastDiscoveryError: result.error,
            }
          : p,
      );
    },
  );
  createRun = vi.fn(
    async (_kind: JobKind, _dryRun: boolean, _meta: RunMeta) => `run${this.runs.length + 1}`,
  );
  finishRun = vi.fn(async (r: SyncReport) => {
    this.runs.push(r);
  });
  listRecentRuns = vi.fn(async (limit: number) => [...this.runs].reverse().slice(0, limit));

  add(...models: Partial<TrackedModel>[]) {
    for (const m of models) this.models.push(tracked({ id: `rec${++this.seq}`, ...m }));
  }
  get(modelId: string) {
    return this.models.find((m) => m.modelId === modelId);
  }
}

/** 假的 LiteLLM：健康狀態依 litellm model 決定，預設健康 */
export class FakeLitellm implements LitellmAdmin {
  deployments: ManagedDeployment[] = [];
  credentials = ['groq', 'openrouter'];
  health = new Map<string, HealthResult>();
  private seq = 0;

  listManaged = vi.fn(async () => this.deployments.map((d) => ({ ...d })));
  listCredentials = vi.fn(async () => this.credentials);
  add = vi.fn(async (spec: DeploymentSpec) => {
    const id = `dep${++this.seq}`;
    this.deployments.push({
      id,
      key: spec.key,
      provider: spec.provider,
      modelName: spec.modelName,
      litellmModel: spec.litellmModel,
      credentialName: spec.credentialName,
    });
    return id;
  });
  remove = vi.fn(async (id: string) => {
    this.deployments = this.deployments.filter((d) => d.id !== id);
  });
  healthCheck = vi.fn(async (id: string): Promise<HealthResult> => {
    const dep = this.deployments.find((d) => d.id === id);
    if (!dep) return { kind: 'failed', message: 'not found' };
    return this.health.get(dep.litellmModel) ?? { kind: 'ok' };
  });

  names() {
    return this.deployments.map((d) => d.modelName).sort();
  }
}

/** models 可寫成 'id' 或 'id@text+image->text'（@ 之後是模型類型，預設 text->text） */
export function fakeAdapter(name: string, models: string[] = []) {
  const state = { models, listError: null as Error | null };
  const adapter: ProviderAdapter = {
    name,
    listFreeModels: vi.fn(async (): Promise<DiscoveredModel[]> => {
      if (state.listError) throw state.listError;
      return state.models.map((spec) => {
        const [modelId, type = 'text->text'] = spec.split('@');
        return { modelId, contextLength: 8192, modality: parseModality(type) };
      });
    }),
    toLitellmModel: (id) => `${name}/${id}`,
  };
  return { adapter, state };
}
