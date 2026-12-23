// 從 /api/overview 的資料推導畫面要的數字。純函式，不碰 DOM，方便測試。
import type { SyncRunRecord } from '../../domain/model.js';
import type { ModelOverview, Overview, ProviderOverview } from '../../services/status.service.js';

export type { ModelOverview, Overview, ProviderOverview, SyncRunRecord };
export type RunStatus = SyncRunRecord['status'];

export interface Stats {
  active: number;
  discovered: number;
  unhealthy: number;
  removed: number;
  total: number;
  /** 有 active 模型的供應商數 */
  activeProviders: number;
  enabledProviders: number;
  totalProviders: number;
  /** 已啟用且最近一次取得清單失敗的供應商 */
  fetchFailed: ProviderOverview[];
  /** 至少有一家供應商成功取得過清單（預覽與套用才有意義） */
  hasList: boolean;
  /** 已啟用供應商中，最近一次成功取得清單的時間 */
  lastFetchedAt: string | null;
}

export function computeStats(data: Overview): Stats {
  const counts = { active: 0, discovered: 0, unhealthy: 0, removed: 0 };
  for (const m of data.models) counts[m.status]++;
  const enabled = data.providers.filter((p) => p.enabled);
  const fetched = enabled.map((p) => p.lastDiscoveredAt).filter((x): x is string => !!x).sort();
  return {
    ...counts,
    total: data.models.length,
    activeProviders: new Set(data.models.filter((m) => m.status === 'active').map((m) => m.provider)).size,
    enabledProviders: enabled.length,
    totalProviders: data.providers.length,
    fetchFailed: enabled.filter((p) => p.lastDiscoveryError),
    hasList: data.providers.some((p) => !!p.lastDiscoveredAt),
    lastFetchedAt: fetched.length ? fetched[fetched.length - 1] : null,
  };
}

/** 一次觸發（完整同步的兩步，或單一工作） */
export interface JobGroup {
  /** 紀錄依步驟排序 */
  records: SyncRunRecord[];
  request: SyncRunRecord['request'];
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  dryRun: boolean;
}

const SEVERITY: Record<RunStatus, number> = { success: 0, partial: 1, failed: 2, running: 3 };

/** 把紀錄依 groupId 分組；早期紀錄沒有 groupId，各自一組。結果新的在前 */
export function groupRuns(runs: SyncRunRecord[]): JobGroup[] {
  const groups = new Map<string, SyncRunRecord[]>();
  for (const r of runs) {
    const key = r.groupId || `run:${r.runId}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups.values()]
    .map((records) => {
      records.sort((a, b) => a.step - b.step || a.startedAt.localeCompare(b.startedAt));
      const status = records.reduce<RunStatus>(
        (worst, r) => (SEVERITY[r.status] > SEVERITY[worst] ? r.status : worst),
        'success',
      );
      const last = records[records.length - 1];
      return {
        records,
        request: records[0].request,
        status,
        startedAt: records[0].startedAt,
        finishedAt: status === 'running' ? null : last.finishedAt,
        dryRun: records.some((r) => r.dryRun),
      };
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** 這筆紀錄所屬觸發的總步數；沒有分組資訊時回傳 0（不顯示步驟） */
export function totalSteps(record: SyncRunRecord): number {
  if (!record.groupId || !record.step) return 0;
  return record.request === 'run' ? 2 : 1;
}

/** 最近一次真的改動 LiteLLM 的同步（排除試跑），只看已結束的 */
export function lastSync(groups: JobGroup[]): JobGroup | null {
  return (
    groups.find((g) => g.status !== 'running' && g.records.some((r) => r.kind === 'apply' && !r.dryRun)) ?? null
  );
}

/** 執行中的紀錄（目前在跑的那一步） */
export function runningRecord(runs: SyncRunRecord[]): SyncRunRecord | null {
  return runs.find((r) => r.status === 'running') ?? null;
}

export function durationMs(startedAt: string, finishedAt: string | null): number | null {
  if (!finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** deployment key `${modelName}|${litellmModel}` → 兩個欄位 */
export function splitDeploymentKey(key: string): { name: string; detail: string } {
  const i = key.indexOf('|');
  return i < 0 ? { name: key, detail: '' } : { name: key.slice(0, i), detail: key.slice(i + 1) };
}

/** discover 的 `${provider}/${modelId}` → 兩個欄位 */
export function splitListedKey(key: string): { name: string; detail: string } {
  const i = key.indexOf('/');
  return i < 0 ? { name: key, detail: '' } : { name: key.slice(i + 1), detail: key.slice(0, i) };
}

/** 各供應商最近一次取得清單失敗的時間：從最新的 discover 紀錄往回找有錯誤的那筆 */
export function providerFailureTimes(runs: SyncRunRecord[]): Record<string, string> {
  const result: Record<string, string> = {};
  const discovers = runs
    .filter((r) => r.kind === 'discover' && r.status !== 'running')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const r of discovers) {
    for (const [name, summary] of Object.entries(r.providers)) {
      if (summary.error && !(name in result)) result[name] = r.finishedAt ?? r.startedAt;
    }
  }
  return result;
}

// ── 模型表 ──

export type StatusFilter = '' | ModelOverview['status'];
export type SortDir = 'asc' | 'desc' | null;

export interface ModelQuery {
  search: string;
  provider: string;
  status: StatusFilter;
  sortContext: SortDir;
}

export function filterModels(models: ModelOverview[], q: ModelQuery): ModelOverview[] {
  const needle = q.search.trim().toLowerCase();
  const list = models.filter(
    (m) =>
      (!q.provider || m.provider === q.provider) &&
      (!q.status || m.status === q.status) &&
      (!needle ||
        m.name.toLowerCase().includes(needle) ||
        m.modelId.toLowerCase().includes(needle) ||
        m.lastError.toLowerCase().includes(needle)),
  );
  const byName = (a: ModelOverview, b: ModelOverview) =>
    a.name.localeCompare(b.name) || a.provider.localeCompare(b.provider);
  if (!q.sortContext) return list.sort(byName);
  const dir = q.sortContext === 'asc' ? 1 : -1;
  // 沒有 context 的一律排最後
  return list.sort((a, b) => {
    const av = a.contextLength ?? -1;
    const bv = b.contextLength ?? -1;
    if (av < 0 || bv < 0) return bv - av;
    return (av - bv) * dir || byName(a, b);
  });
}

export function paginate<T>(list: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  return { items: list.slice(start, start + size), page: current, pages, from: list.length ? start + 1 : 0, to: Math.min(start + size, list.length) };
}
