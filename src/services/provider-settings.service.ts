import type { Logger } from '../ports/logger.port.js';
import type { ModelStore } from '../ports/model-store.port.js';

export type SetEnabledResult =
  | { ok: true; provider: string; enabled: boolean }
  | { ok: false; code: 'provider_not_found'; error: string };

/**
 * plugin 頁面可以改的供應商設定。只改 PocketBase，下一次同步才生效：
 * 停用後 discover 不再取得清單，apply 會把它在 LiteLLM 上的模型全部移除；
 * 啟用後要先 discover 取得清單，apply 才會加入模型。
 */
export class ProviderSettingsService {
  constructor(
    private readonly store: Pick<ModelStore, 'listProviders' | 'updateProviderEnabled'>,
    private readonly logger: Logger,
  ) {}

  async setEnabled(providerName: string, enabled: boolean, userId = ''): Promise<SetEnabledResult> {
    const provider = (await this.store.listProviders()).find((p) => p.name === providerName);
    if (!provider) {
      return { ok: false, code: 'provider_not_found', error: `Unknown provider: ${providerName}` };
    }
    if (provider.enabled !== enabled) {
      await this.store.updateProviderEnabled(provider.id, enabled);
      this.logger.info(enabled ? 'Provider enabled' : 'Provider disabled', { provider: providerName, userId });
    }
    return { ok: true, provider: providerName, enabled };
  }
}
