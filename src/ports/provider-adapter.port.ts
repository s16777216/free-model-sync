import type { DiscoveredModel } from '../domain/model.js';

/**
 * 每家供應商實作一個 adapter。只負責「列出免費模型」，不需要供應商金鑰：
 * 金鑰存在 LiteLLM 的具名憑證裡，健康檢查也透過 LiteLLM 進行。
 */
export interface ProviderAdapter {
  /** 對應 PocketBase providers.name */
  readonly name: string;
  /** 列出目前免費的模型 */
  listFreeModels(): Promise<DiscoveredModel[]>;
  /** LiteLLM litellm_params.model，例如 groq/openai/gpt-oss-120b */
  toLitellmModel(modelId: string): string;
  /**
   * 額外寫進 litellm_params 的參數（例如 api_base）。
   * LiteLLM 對 openai/ 這類通用 provider 不會套用具名憑證裡的 api_base，需要在 deployment 上明確指定。
   */
  litellmParams?(modelId: string): Record<string, string>;
}
