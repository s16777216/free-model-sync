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
 * Groq 的 /models 需要金鑰，所以改讀 LiteLLM 公開維護的模型清單（model_prices_and_context_window.json）。
 * Groq 免費方案可以使用所有模型（有速率限制），清單上未過棄用日的模型都是候選，類型交給白名單過濾；
 * 已下架但清單還沒更新的模型，會在 LiteLLM 健康檢查時被擋掉。
 */
export class GroqAdapter implements ProviderAdapter {
  readonly name = 'groq';

  constructor(
    private readonly costMapUrl = DEFAULT_MODEL_COST_MAP_URL,
    private readonly http: HttpOptions = {},
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async listFreeModels(): Promise<DiscoveredModel[]> {
    const json = z.record(z.string(), z.unknown()).parse(
      await getJson(this.costMapUrl, {}, this.http),
    );
    const today = this.clock().toISOString().slice(0, 10);
    const result: DiscoveredModel[] = [];

    for (const [key, raw] of Object.entries(json)) {
      const entry = entrySchema.safeParse(raw);
      if (!entry.success || entry.data.litellm_provider !== 'groq') continue;
      const { deprecation_date } = entry.data;
      if (deprecation_date && deprecation_date <= today) continue;
      result.push({
        modelId: key.startsWith('groq/') ? key.slice('groq/'.length) : key,
        contextLength: entry.data.max_input_tokens ?? entry.data.max_tokens ?? null,
        modality: toModality(entry.data),
      });
    }
    return result;
  }

  toLitellmModel(modelId: string): string {
    return `groq/${modelId}`;
  }
}
