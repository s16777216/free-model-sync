import type {
  DiscoveryFields,
  HealthFields,
  JobKind,
  ProviderConfig,
  RunMeta,
  SyncReport,
  SyncRunRecord,
  TrackedModel,
} from '../domain/model.js';

export interface ModelStore {
  listProviders(): Promise<ProviderConfig[]>;
  listModels(): Promise<TrackedModel[]>;
  /** 建立新模型紀錄（discover 用），回傳紀錄 id */
  createModel(model: TrackedModel): Promise<string>;
  /** 只更新 discover 負責的欄位 */
  updateDiscovery(id: string, fields: DiscoveryFields): Promise<void>;
  /** 只更新 apply 負責的欄位 */
  updateHealth(id: string, fields: HealthFields): Promise<void>;
  /** 記錄供應商最近一次取得清單的結果；成功時帶 lastDiscoveredAt，失敗時只帶 error */
  updateProviderDiscovery(
    providerId: string,
    result: { lastDiscoveredAt?: string; error: string },
  ): Promise<void>;
  /** 改用另一個 LiteLLM 具名憑證（plugin 頁面用） */
  updateProviderCredential(providerId: string, credentialName: string): Promise<void>;
  /** 啟用或停用供應商（plugin 頁面用） */
  updateProviderEnabled(providerId: string, enabled: boolean): Promise<void>;
  createRun(kind: JobKind, dryRun: boolean, meta: RunMeta): Promise<string>;
  finishRun(report: SyncReport): Promise<void>;
  /** 最近的工作紀錄，新的在前（包含還在執行中的） */
  listRecentRuns(limit: number): Promise<SyncRunRecord[]>;
}
