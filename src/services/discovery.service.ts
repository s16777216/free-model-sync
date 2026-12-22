import type { DiscoveryFields, SyncReport, TrackedModel } from '../domain/model.js';
import { formatModality, matchesAllowedModalities } from '../domain/modality.js';
import type { ModelStore } from '../ports/model-store.port.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { errorMessage, recordProviderError } from './report.js';
import { matchesPatterns } from './reconcile.js';

/**
 * 取得模型清單：抓各家免費清單，更新 PocketBase 的 models（只寫 discover 負責的欄位）
 * 與 providers 的 last_discovered_at / last_discovery_error。不碰 LiteLLM，也不吃免費額度。
 */
export class DiscoveryService {
  private readonly adapters: Map<string, ProviderAdapter>;

  constructor(
    private readonly store: ModelStore,
    adapters: ProviderAdapter[],
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.adapters = new Map(adapters.map((a) => [a.name, a]));
  }

  async run(report: SyncReport): Promise<void> {
    const [providers, models] = await Promise.all([
      this.store.listProviders(),
      this.store.listModels(),
    ]);

    for (const provider of providers) {
      // manual 模式只靠 pinned，不需要清單
      if (!provider.enabled || provider.mode !== 'auto') continue;

      const adapter = this.adapters.get(provider.name);
      if (!adapter) {
        const message = '沒有對應的 adapter（尚未實作）';
        await this.store.updateProviderDiscovery(provider.id, { error: message });
        recordProviderError(report, provider.name, message);
        continue;
      }

      try {
        const nowIso = this.clock().toISOString();
        const skippedByModality: Record<string, number> = {};
        const discovered = (await adapter.listFreeModels()).filter((d) => {
          if (!matchesPatterns(d.modelId, provider)) return false;
          if (matchesAllowedModalities(d.modality, provider.allowedModalities)) return true;
          const key = formatModality(d.modality);
          skippedByModality[key] = (skippedByModality[key] ?? 0) + 1;
          return false;
        });
        const existing = new Map(
          models.filter((m) => m.provider === provider.name).map((m) => [m.modelId, m]),
        );
        const seen = new Set<string>();

        for (const d of discovered) {
          seen.add(d.modelId);
          const fields: DiscoveryFields = {
            listed: true,
            modality: formatModality(d.modality),
            lastSeen: nowIso,
            contextLength: d.contextLength,
          };
          const model = existing.get(d.modelId);
          if (model) {
            if (!model.listed) report.newlyListed.push(`${provider.name}/${d.modelId}`);
            await this.store.updateDiscovery(model.id, fields);
          } else {
            await this.store.createModel(newModel(provider.name, d.modelId, fields));
            report.newlyListed.push(`${provider.name}/${d.modelId}`);
          }
        }

        for (const model of existing.values()) {
          if (model.listed && !seen.has(model.modelId)) {
            await this.store.updateDiscovery(model.id, {
              listed: false,
              modality: model.modality,
              lastSeen: model.lastSeen,
              contextLength: model.contextLength,
            });
            report.delisted.push(`${provider.name}/${model.modelId}`);
          }
        }

        await this.store.updateProviderDiscovery(provider.id, {
          lastDiscoveredAt: nowIso,
          error: '',
        });
        report.providers[provider.name] = {
          listed: discovered.length,
          ...(Object.keys(skippedByModality).length > 0 ? { skippedByModality } : {}),
        };
      } catch (err) {
        const message = errorMessage(err);
        // 記錄錯誤但保留上次成功的時間；apply 會因此凍結這家，不刪它現有的模型
        await this.store.updateProviderDiscovery(provider.id, { error: message });
        recordProviderError(report, provider.name, message);
      }
    }
  }
}

function newModel(provider: string, modelId: string, fields: DiscoveryFields): TrackedModel {
  return {
    id: '',
    provider,
    modelId,
    pinned: false,
    blocked: false,
    status: 'discovered',
    failCount: 0,
    lastChecked: null,
    lastError: '',
    ...fields,
  };
}
