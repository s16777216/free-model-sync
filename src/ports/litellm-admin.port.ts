import type {
  DeploymentSpec,
  HealthResult,
  ManagedDeployment,
} from '../domain/model.js';

export interface LitellmAdmin {
  /** 只回傳由本服務建立（帶有管理標記）的 deployment */
  listManaged(): Promise<ManagedDeployment[]>;
  /** LiteLLM 中所有具名憑證的名稱 */
  listCredentials(): Promise<string[]>;
  /** 新增 deployment，回傳 LiteLLM 的 model id */
  add(spec: DeploymentSpec): Promise<string>;
  remove(id: string): Promise<void>;
  /** 請 LiteLLM 用它保存的憑證，對指定 deployment 做一次健康檢查 */
  healthCheck(id: string): Promise<HealthResult>;
}
