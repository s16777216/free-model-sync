import type PocketBase from 'pocketbase';
import type {
  DiscoveryFields,
  HealthFields,
  JobKind,
  JobRequest,
  JobTrigger,
  ProviderConfig,
  RunMeta,
  SyncReport,
  SyncRunRecord,
  TrackedModel,
} from '../domain/model.js';
import type { ModelStore } from '../ports/model-store.port.js';
import type { ScheduleStore, StoredSchedule } from '../ports/schedule-store.port.js';
import { DEFAULT_SCHEDULE, type ScheduleSettings } from '../domain/schedule.js';
import { DEFAULT_ALLOWED_MODALITIES } from '../domain/modality.js';

interface PbScheduleRecord {
  id: string;
  enabled: boolean;
  cron: string;
  timezone: string;
  updated_by: string;
  updated: string;
}

const scheduleToDomain = (r: PbScheduleRecord): StoredSchedule => ({
  enabled: r.enabled,
  cron: r.cron,
  timezone: r.timezone,
  updatedAt: r.updated || null,
  updatedBy: r.updated_by ?? '',
});

// PocketBase 原始資料表結構（僅限 Repo 內部使用，不向外洩漏）
interface PbProviderRecord {
  id: string;
  name: string;
  enabled: boolean;
  mode: 'auto' | 'manual' | '';
  include_pattern: string;
  exclude_pattern: string;
  allowed_modalities: unknown;
  healthcheck: boolean;
  litellm_credential: string;
  last_discovered_at: string;
  last_discovery_error: string;
}

interface PbModelRecord {
  id: string;
  provider: string;
  model_id: string;
  listed: boolean;
  modality: string;
  pinned: boolean;
  blocked: boolean;
  status: TrackedModel['status'] | '';
  context_length: number;
  fail_count: number;
  last_seen: string;
  last_checked: string;
  last_error: string;
}

function providerToDomain(r: PbProviderRecord): ProviderConfig {
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled,
    mode: r.mode || 'auto',
    includePattern: r.include_pattern ?? '',
    excludePattern: r.exclude_pattern ?? '',
    allowedModalities: toStringList(r.allowed_modalities),
    healthcheck: r.healthcheck,
    // 沒填時預設與供應商同名
    credentialName: r.litellm_credential?.trim() || r.name,
    // PocketBase 的空日期是空字串
    lastDiscoveredAt: r.last_discovered_at || null,
    lastDiscoveryError: r.last_discovery_error ?? '',
  };
}

interface PbRunRecord {
  id: string;
  kind: JobKind | '';
  request: JobRequest | '';
  trigger: JobTrigger | '';
  group_id: string;
  step: number;
  status: SyncRunRecord['status'];
  dry_run: boolean;
  started: string;
  finished: string;
  providers: unknown;
  newly_listed: unknown;
  delisted: unknown;
  added: unknown;
  removed: unknown;
  rejected: unknown;
  errors: unknown;
}

const jsonList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function runToDomain(r: PbRunRecord): SyncRunRecord {
  return {
    runId: r.id,
    // 早期的紀錄沒有 kind，當時只有合併的同步，視為 apply
    kind: r.kind || 'apply',
    dryRun: r.dry_run,
    request: r.request || null,
    trigger: r.trigger || 'manual',
    groupId: r.group_id ?? '',
    step: r.step ?? 0,
    status: r.status,
    startedAt: r.started,
    finishedAt: r.finished || null,
    providers:
      r.providers && typeof r.providers === 'object' && !Array.isArray(r.providers)
        ? (r.providers as SyncRunRecord['providers'])
        : {},
    newlyListed: jsonList(r.newly_listed),
    delisted: jsonList(r.delisted),
    added: jsonList(r.added),
    removed: jsonList(r.removed),
    rejected: jsonList(r.rejected),
    errors: jsonList(r.errors),
  };
}

function modelToDomain(r: PbModelRecord): TrackedModel {
  return {
    id: r.id,
    provider: r.provider,
    modelId: r.model_id,
    listed: r.listed,
    modality: r.modality ?? '',
    pinned: r.pinned,
    blocked: r.blocked,
    // 在 Admin UI 手動新增、沒選狀態的紀錄視為剛探索到
    status: r.status || 'discovered',
    contextLength: r.context_length || null,
    failCount: r.fail_count ?? 0,
    lastSeen: r.last_seen || null,
    lastChecked: r.last_checked || null,
    lastError: r.last_error ?? '',
  };
}

/** allowed_modalities 是 JSON 欄位：接受字串陣列；空值或格式不對時用預設白名單 */
function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    const list = value.filter((v): v is string => typeof v === 'string' && v.trim() !== '');
    if (list.length > 0) return list;
  }
  return DEFAULT_ALLOWED_MODALITIES;
}

const discoveryToRecord = (f: DiscoveryFields) => ({
  listed: f.listed,
  modality: f.modality,
  last_seen: f.lastSeen ?? '',
  context_length: f.contextLength ?? 0,
});

const healthToRecord = (f: HealthFields) => ({
  status: f.status,
  fail_count: f.failCount,
  last_checked: f.lastChecked ?? '',
  last_error: f.lastError.slice(0, 2000),
});

export class PocketBaseModelStore implements ModelStore, ScheduleStore {
  constructor(
    private readonly pb: PocketBase,
    private readonly ensureAuth: () => Promise<void>,
  ) {}

  async listProviders(): Promise<ProviderConfig[]> {
    await this.ensureAuth();
    const records = await this.pb
      .collection('providers')
      .getFullList<PbProviderRecord>({ sort: 'name' });
    return records.map(providerToDomain);
  }

  async listModels(): Promise<TrackedModel[]> {
    await this.ensureAuth();
    const records = await this.pb
      .collection('models')
      .getFullList<PbModelRecord>({ sort: 'provider,model_id' });
    return records.map(modelToDomain);
  }

  async createModel(m: TrackedModel): Promise<string> {
    await this.ensureAuth();
    const created = await this.pb.collection('models').create<PbModelRecord>({
      provider: m.provider,
      model_id: m.modelId,
      pinned: m.pinned,
      blocked: m.blocked,
      ...discoveryToRecord(m),
      ...healthToRecord(m),
    });
    return created.id;
  }

  // 更新時只送各工作負責的欄位：pinned / blocked 由人在 Admin UI 維護，不會被蓋掉

  async updateDiscovery(id: string, fields: DiscoveryFields): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('models').update(id, discoveryToRecord(fields));
  }

  async updateHealth(id: string, fields: HealthFields): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('models').update(id, healthToRecord(fields));
  }

  async updateProviderDiscovery(
    providerId: string,
    result: { lastDiscoveredAt?: string; error: string },
  ): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('providers').update(providerId, {
      ...(result.lastDiscoveredAt ? { last_discovered_at: result.lastDiscoveredAt } : {}),
      last_discovery_error: result.error.slice(0, 2000),
    });
  }

  async updateProviderCredential(providerId: string, credentialName: string): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('providers').update(providerId, { litellm_credential: credentialName });
  }

  async updateProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('providers').update(providerId, { enabled });
  }

  async createRun(kind: JobKind, dryRun: boolean, meta: RunMeta): Promise<string> {
    await this.ensureAuth();
    const record = await this.pb.collection('sync_runs').create<{ id: string }>({
      kind,
      status: 'running',
      trigger: meta.trigger,
      dry_run: dryRun,
      request: meta.request,
      group_id: meta.groupId,
      step: meta.step,
      started: new Date().toISOString(),
    });
    return record.id;
  }

  async finishRun(report: SyncReport): Promise<void> {
    await this.ensureAuth();
    await this.pb.collection('sync_runs').update(report.runId, {
      status: report.status,
      finished: report.finishedAt,
      providers: report.providers,
      newly_listed: report.newlyListed,
      delisted: report.delisted,
      added: report.added,
      removed: report.removed,
      rejected: report.rejected,
      errors: report.errors,
    });
  }

  async listRecentRuns(limit: number): Promise<SyncRunRecord[]> {
    await this.ensureAuth();
    const page = await this.pb
      .collection('sync_runs')
      .getList<PbRunRecord>(1, limit, { sort: '-started,-created', skipTotal: true });
    return page.items.map(runToDomain);
  }

  async getSchedule(): Promise<StoredSchedule> {
    return scheduleToDomain(await this.scheduleRecord());
  }

  async saveSchedule(settings: ScheduleSettings, userId: string): Promise<StoredSchedule> {
    const current = await this.scheduleRecord();
    const record = await this.pb.collection('sync_schedule').update<PbScheduleRecord>(current.id, {
      enabled: settings.enabled,
      cron: settings.cron,
      timezone: settings.timezone,
      updated_by: userId,
    });
    return scheduleToDomain(record);
  }

  /** sync_schedule 只有一筆；被刪掉時重建預設值（關閉） */
  private async scheduleRecord(): Promise<PbScheduleRecord> {
    await this.ensureAuth();
    const page = await this.pb.collection('sync_schedule').getList<PbScheduleRecord>(1, 1, { sort: 'created', skipTotal: true });
    if (page.items[0]) return page.items[0];
    return this.pb.collection('sync_schedule').create<PbScheduleRecord>({ ...DEFAULT_SCHEDULE, updated_by: '' });
  }
}
