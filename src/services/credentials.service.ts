import type { LitellmAdmin } from '../ports/litellm-admin.port.js';
import type { Logger } from '../ports/logger.port.js';
import type { ModelStore } from '../ports/model-store.port.js';
import { errorMessage } from './report.js';

/** LiteLLM 具名憑證的名稱清單；LiteLLM 連不上時 available 為 false */
export interface CredentialsState {
  available: boolean;
  names: string[];
  error: string;
}

export type SetCredentialResult =
  | { ok: true; provider: string; credentialName: string }
  | { ok: false; code: 'provider_not_found' | 'credential_not_found' | 'litellm_unavailable'; error: string };

/**
 * 供應商與 LiteLLM 具名憑證的對應。
 * 只讀取憑證「名稱」、只寫 PocketBase 的 providers.litellm_credential；金鑰一律在 LiteLLM 管理，這裡不經手。
 */
export class CredentialsService {
  private cache: { at: number; state: CredentialsState } | null = null;

  constructor(
    private readonly store: Pick<ModelStore, 'listProviders' | 'updateProviderCredential'>,
    private readonly litellm: Pick<LitellmAdmin, 'listCredentials'>,
    private readonly logger: Logger,
    /** 狀態頁每 3～30 秒輪詢一次，短暫快取避免每次都打 LiteLLM */
    private readonly cacheMs = 15_000,
    private readonly now: () => number = Date.now,
  ) {}

  async list(fresh = false): Promise<CredentialsState> {
    if (!fresh && this.cache && this.now() - this.cache.at < this.cacheMs) return this.cache.state;
    let state: CredentialsState;
    try {
      const names = [...new Set(await this.litellm.listCredentials())].sort((a, b) => a.localeCompare(b));
      state = { available: true, names, error: '' };
    } catch (err) {
      state = { available: false, names: [], error: errorMessage(err) };
    }
    this.cache = { at: this.now(), state };
    return state;
  }

  /** 把供應商改用另一個已存在於 LiteLLM 的具名憑證；下一次 apply 起生效 */
  async setProviderCredential(providerName: string, credentialName: string, userId = ''): Promise<SetCredentialResult> {
    const provider = (await this.store.listProviders()).find((p) => p.name === providerName);
    if (!provider) {
      return { ok: false, code: 'provider_not_found', error: `Unknown provider: ${providerName}` };
    }
    // 一定重新讀取，不用快取：避免選到剛被刪掉的憑證
    const credentials = await this.list(true);
    if (!credentials.available) {
      return { ok: false, code: 'litellm_unavailable', error: `Couldn't read LiteLLM credentials: ${credentials.error}` };
    }
    if (!credentials.names.includes(credentialName)) {
      return { ok: false, code: 'credential_not_found', error: `LiteLLM has no credential named "${credentialName}"` };
    }
    if (provider.credentialName !== credentialName) {
      await this.store.updateProviderCredential(provider.id, credentialName);
      this.logger.info('Provider credential changed', {
        provider: providerName,
        from: provider.credentialName,
        to: credentialName,
        userId,
      });
    }
    return { ok: true, provider: providerName, credentialName };
  }
}
