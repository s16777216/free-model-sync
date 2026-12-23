// 領域物件：不含任何 PocketBase / LiteLLM 框架欄位
import type { Modality } from './modality.js';

export interface ProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  /** auto：從清單 API 自動探索；manual：只同步 pinned 的模型 */
  mode: 'auto' | 'manual';
  /** 不分大小寫的正規表示式，空字串代表不過濾 */
  includePattern: string;
  excludePattern: string;
  /** 模型類型白名單，例如 ['text->text', 'text+image->text']；空陣列代表預設值，含 * 代表不過濾 */
  allowedModalities: string[];
  healthcheck: boolean;
  /** LiteLLM 中的具名憑證（Credentials）名稱，deployment 以 litellm_credential_name 引用 */
  credentialName: string;
  /** 最近一次成功取得清單的時間（discover 寫入） */
  lastDiscoveredAt: string | null;
  /** 最近一次取得清單的錯誤，成功時為空字串（discover 寫入） */
  lastDiscoveryError: string;
}

/** 清單 API 回報的免費模型 */
export interface DiscoveredModel {
  modelId: string;
  contextLength: number | null;
  modality: Modality;
}

export type ModelStatus = 'discovered' | 'active' | 'unhealthy' | 'removed';

/**
 * PocketBase 中追蹤的模型。欄位分屬不同工作，避免互相覆寫：
 * - discover：listed、modality、lastSeen、contextLength（以及建立新紀錄）
 * - apply：status、failCount、lastChecked、lastError
 * - 人工（Admin UI）：pinned、blocked
 */
export interface TrackedModel {
  /** Store 的紀錄 id，尚未寫入時為空字串 */
  id: string;
  provider: string;
  modelId: string;
  /** 目前是否在供應商的免費清單上（且符合過濾規則） */
  listed: boolean;
  /** 模型類型，例如 text+image->text */
  modality: string;
  /** 手動釘選：即使不在清單上也同步（manual 模式的唯一來源） */
  pinned: boolean;
  /** 手動封鎖：永遠不同步 */
  blocked: boolean;
  status: ModelStatus;
  contextLength: number | null;
  failCount: number;
  lastSeen: string | null;
  lastChecked: string | null;
  lastError: string;
}

export type DiscoveryFields = Pick<TrackedModel, 'listed' | 'modality' | 'lastSeen' | 'contextLength'>;
export type HealthFields = Pick<TrackedModel, 'status' | 'failCount' | 'lastChecked' | 'lastError'>;

export type HealthResult =
  | { kind: 'ok' }
  | { kind: 'rate_limited'; message: string }
  | { kind: 'failed'; message: string };

/** 應該存在於 LiteLLM 的 deployment */
export interface DeploymentSpec {
  /** 比對用的唯一鍵：`${modelName}|${litellmModel}` */
  key: string;
  provider: string;
  modelId: string;
  modelName: string;
  litellmModel: string;
  credentialName: string;
  /** 額外的 litellm_params（例如 api_base） */
  extraParams?: Record<string, string>;
}

/** LiteLLM 中由本服務管理的 deployment */
export interface ManagedDeployment {
  id: string;
  key: string;
  provider: string;
  modelName: string;
  litellmModel: string;
  /** litellm_params.litellm_credential_name；沒有時為空字串 */
  credentialName: string;
}

export type JobKind = 'discover' | 'apply';

/** discover：取得模型清單；apply：更新 LiteLLM；run：兩者依序執行 */
export type JobRequest = JobKind | 'run';

export interface ProviderSummary {
  /** discover：清單上符合規則的模型數 */
  listed?: number;
  /** discover：因模型類型不在白名單而略過的數量，依類型分組 */
  skippedByModality?: Record<string, number>;
  /** apply：同步到 LiteLLM 的模型數 */
  active?: number;
  error?: string;
}

/** sync_runs 的一筆紀錄；status 多了執行中，finishedAt 在執行中時是 null */
export interface SyncRunRecord extends Omit<SyncReport, 'status' | 'finishedAt'> {
  status: SyncReport['status'] | 'running';
  finishedAt: string | null;
}

/** 工作是手動觸發（API、plugin）還是排程觸發 */
export type JobTrigger = 'manual' | 'cron';

/** 一次觸發與它的第幾步；同一次觸發的紀錄共用 groupId */
export interface RunMeta {
  request: JobRequest;
  trigger: JobTrigger;
  groupId: string;
  /** 從 1 開始 */
  step: number;
}

export interface SyncReport {
  runId: string;
  kind: JobKind;
  dryRun: boolean;
  /** 觸發這筆工作的請求；早期紀錄沒有，是 null */
  request: JobRequest | null;
  trigger: JobTrigger;
  /** 同一次觸發共用；早期紀錄是空字串 */
  groupId: string;
  /** 在這次觸發中的第幾步；早期紀錄是 0 */
  step: number;
  status: 'success' | 'partial' | 'failed';
  startedAt: string;
  finishedAt: string;
  providers: Record<string, ProviderSummary>;
  /** discover：新出現在清單上的模型（provider/modelId） */
  newlyListed: string[];
  /** discover：從清單上消失的模型（provider/modelId） */
  delisted: string[];
  /** apply：新增的 deployment */
  added: string[];
  /** apply：移除的 deployment */
  removed: string[];
  /** apply：試探加入後沒通過健康檢查而撤回的 deployment */
  rejected: string[];
  errors: string[];
}
