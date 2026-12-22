import { z } from 'zod';
import type { DiscoveredModel } from '../domain/model.js';
import { modality, parseModality, type Modality } from '../domain/modality.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { getJson, type HttpOptions } from './http.js';

const modelsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      context_length: z.number().nullish(),
      pricing: z
        .object({
          prompt: z.string().nullish(),
          completion: z.string().nullish(),
        })
        .nullish(),
      architecture: z
        .object({
          modality: z.string().nullish(),
          input_modalities: z.array(z.string()).nullish(),
          output_modalities: z.array(z.string()).nullish(),
        })
        .nullish(),
    }),
  ),
});

type Architecture = z.infer<typeof modelsResponseSchema>['data'][number]['architecture'];

/** 價格字串剛好等於 0 才算免費（openrouter/auto 這類動態路由的價格是 -1，要排除） */
function isZero(price: string | null | undefined): boolean {
  return price != null && price.trim() !== '' && Number(price) === 0;
}

/** 優先用 input/output_modalities，其次解析 modality 字串；都沒有時視為未知（不會符合任何白名單） */
function toModality(arch: Architecture): Modality {
  if (arch?.input_modalities?.length && arch.output_modalities?.length) {
    return modality(arch.input_modalities, arch.output_modalities);
  }
  if (arch?.modality) {
    try {
      return parseModality(arch.modality);
    } catch {
      // 落到未知
    }
  }
  return modality([], []);
}

/** OpenRouter 的 /models 是公開 API，不需要金鑰 */
export class OpenRouterAdapter implements ProviderAdapter {
  readonly name = 'openrouter';

  constructor(
    private readonly baseUrl = 'https://openrouter.ai/api/v1',
    private readonly http: HttpOptions = {},
  ) {}

  async listFreeModels(): Promise<DiscoveredModel[]> {
    const json = await getJson(`${this.baseUrl}/models`, {}, this.http);
    const { data } = modelsResponseSchema.parse(json);
    return data
      .filter((m) => isZero(m.pricing?.prompt) && isZero(m.pricing?.completion))
      .map((m) => ({
        modelId: m.id,
        contextLength: m.context_length ?? null,
        modality: toModality(m.architecture),
      }));
  }

  toLitellmModel(modelId: string): string {
    return `openrouter/${modelId}`;
  }
}
