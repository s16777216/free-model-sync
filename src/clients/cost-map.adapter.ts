import { z } from 'zod';
import type { DiscoveredModel } from '../domain/model.js';
import { modality, type Modality } from '../domain/modality.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { getJson, type HttpOptions } from './http.js';

export const DEFAULT_MODEL_COST_MAP_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';

const entrySchema = z
  .object({
    litellm_provider: z.string().nullish(),
    mode: z.string().nullish(),
    max_input_tokens: z.number().nullish(),
    max_tokens: z.number().nullish(),
    deprecation_date: z.string().nullish(),
    supports_vision: z.boolean().nullish(),
    supports_audio_input: z.boolean().nullish(),
    supports_audio_output: z.boolean().nullish(),
  })
  .passthrough();

type Entry = z.infer<typeof entrySchema>;

/** 把 LiteLLM 模型清單的 mode 與 supports_* 換算成模型類型 */
function toModality(e: Entry): Modality {
  switch (e.mode) {
    case 'chat':
    case 'completion':
    case 'responses':
      return modality(
        ['text', ...(e.supports_vision ? ['image'] : []), ...(e.supports_audio_input ? ['audio'] : [])],
        ['text', ...(e.supports_audio_output ? ['audio'] : [])],
      );
    case 'audio_transcription':
      return modality(['audio'], ['text']);
    case 'audio_speech':
      return modality(['text'], ['audio']);
    case 'image_generation':
      return modality(['text'], ['image']);
    case 'embedding':
      return modality(['text'], ['embedding']);
    default:
      // 未知的 mode：輸出記為 mode 名稱，不會符合預設白名單
      return modality([], [e.mode ?? 'unknown']);
  }
}

/**
 * LiteLLM 公開維護的模型清單（model_prices_and_context_window.json，約 1–2 MB）。
 * 多家 adapter 共用同一份，短時間內只下載一次；下載失敗不快取，下次重新下載。
 */
export class CostMapSource {
  private cached: { at: number; data: Promise<Record<string, unknown>> } | null = null;

  constructor(
    private readonly url = DEFAULT_MODEL_COST_MAP_URL,
    private readonly http: HttpOptions = {},
    private readonly ttlMs = 5 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  get(): Promise<Record<string, unknown>> {
    if (this.cached && this.now() - this.cached.at < this.ttlMs) return this.cached.data;
    const data = getJson(this.url, {}, this.http).then((json) =>
      z.record(z.string(), z.unknown()).parse(json),
    );
    const entry = { at: this.now(), data };
    this.cached = entry;
    data.catch(() => {
      if (this.cached === entry) this.cached = null;
    });
    return data;
  }
}

export interface CostMapProvider {
  /** PocketBase providers.name */
  name: string;
  /** 模型清單裡的 litellm_provider */
  litellmProvider: string;
  /** 模型清單 key 與 LiteLLM model 字串的前綴，例如 groq/ */
  prefix: string;
  /** 只收錄符合條件的模型 id（去掉前綴後） */
  idFilter?: (modelId: string) => boolean;
}

/**
 * 這幾家的模型清單 API 都需要金鑰，所以改讀 LiteLLM 的公開模型清單。
 * 它們的免費方案可以使用所有模型（有速率限制），清單上未過棄用日的模型都是候選，類型交給白名單過濾；
 * 免費方案用不了、或已下架但清單還沒更新的模型，會在 LiteLLM 健康檢查時被擋掉。
 */
export class CostMapAdapter implements ProviderAdapter {
  readonly name: string;

  constructor(
    private readonly provider: CostMapProvider,
    private readonly source: CostMapSource,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.name = provider.name;
  }

  async listFreeModels(): Promise<DiscoveredModel[]> {
    const json = await this.source.get();
    const { litellmProvider, prefix, idFilter } = this.provider;
    const today = this.clock().toISOString().slice(0, 10);
    const result: DiscoveredModel[] = [];

    for (const [key, raw] of Object.entries(json)) {
      const entry = entrySchema.safeParse(raw);
      if (!entry.success || entry.data.litellm_provider !== litellmProvider) continue;
      const { deprecation_date } = entry.data;
      if (deprecation_date && deprecation_date <= today) continue;
      // 沒有前綴的是舊寫法的重複項目，LiteLLM 也無法用 <prefix><id> 呼叫
      if (!key.startsWith(prefix)) continue;
      const modelId = key.slice(prefix.length);
      if (idFilter && !idFilter(modelId)) continue;
      result.push({
        modelId,
        contextLength: entry.data.max_input_tokens ?? entry.data.max_tokens ?? null,
        modality: toModality(entry.data),
      });
    }
    return result;
  }

  toLitellmModel(modelId: string): string {
    return `${this.provider.prefix}${modelId}`;
  }
}

export const COST_MAP_PROVIDERS: CostMapProvider[] = [
  { name: 'groq', litellmProvider: 'groq', prefix: 'groq/' },
  { name: 'gemini', litellmProvider: 'gemini', prefix: 'gemini/' },
  { name: 'mistral', litellmProvider: 'mistral', prefix: 'mistral/' },
  // 清單裡同一個模型同時有 cloudflare/<name> 與 cloudflare/@cf/<vendor>/<name> 兩種寫法，只取正式的 @cf/ 路徑
  {
    name: 'cloudflare',
    litellmProvider: 'cloudflare',
    prefix: 'cloudflare/',
    idFilter: (id) => id.startsWith('@cf/'),
  },
];
