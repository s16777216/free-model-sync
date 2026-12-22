import { z } from 'zod';
import type { DiscoveredModel } from '../domain/model.js';
import { modality, type Modality } from '../domain/modality.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { getJson, type HttpOptions } from './http.js';

const priceSchema = z.object({ price: z.number().nullish() }).passthrough().nullish();

const modelsResponseSchema = z.object({
  data: z.array(
    z
      .object({
        id: z.string(),
        type: z.string().nullish(),
        cost: z
          .object({
            text: z.object({ input: priceSchema, output: priceSchema }).passthrough().nullish(),
          })
          .passthrough()
          .nullish(),
        modalities: z
          .object({
            input: z.array(z.string()).nullish(),
            output: z.array(z.string()).nullish(),
          })
          .nullish(),
        api: z.record(z.string(), z.unknown()).nullish(),
        recommended_api: z.string().nullish(),
        limit: z.object({ context: z.number().nullish() }).passthrough().nullish(),
      })
      .passthrough(),
  ),
});

type ZenModel = z.infer<typeof modelsResponseSchema>['data'][number];

/** Zen 的類型用 MIME 表示（image/png、audio/wav、application/pdf），換成大類 */
function toKind(mime: string): string {
  const m = mime.toLowerCase();
  if (m === 'text' || m.startsWith('text/')) return 'text';
  if (m.startsWith('image')) return 'image';
  if (m.startsWith('audio')) return 'audio';
  if (m.startsWith('video')) return 'video';
  if (m === 'application/pdf' || m === 'pdf') return 'file';
  return m;
}

function toModality(m: ZenModel): Modality {
  return modality((m.modalities?.input ?? []).map(toKind), (m.modalities?.output ?? []).map(toKind));
}

/** 文字輸入與輸出價格都明確為 0 才算免費 */
function isFree(m: ZenModel): boolean {
  return m.cost?.text?.input?.price === 0 && m.cost?.text?.output?.price === 0;
}

/** LiteLLM 用 OpenAI 相容方式呼叫，所以只收支援 chat completions 的模型 */
function supportsChatCompletions(m: ZenModel): boolean {
  return m.recommended_api === 'chat-completions' || m.api?.['chat-completions'] != null;
}

export const DEFAULT_OPENCODE_API_BASE = 'https://opencode.ai/inference/openai/v1';

/**
 * OpenCode Zen 的 /models 是公開 API，價格與類型都有標示；免費模型多半是 *-free。
 * LiteLLM 以 openai/<id> 呼叫。LiteLLM 不會把具名憑證裡的 api_base 套用到 openai/ 模型
 * （實測請求會送到 OpenAI 官方），所以 api_base 直接寫在 deployment 上，憑證只提供金鑰。
 */
export class OpenCodeAdapter implements ProviderAdapter {
  readonly name = 'opencode';

  constructor(
    private readonly baseUrl = 'https://opencode.ai/zen/v1',
    private readonly http: HttpOptions = {},
    private readonly apiBase = DEFAULT_OPENCODE_API_BASE,
  ) {}

  async listFreeModels(): Promise<DiscoveredModel[]> {
    const { data } = modelsResponseSchema.parse(
      await getJson(`${this.baseUrl}/models`, {}, this.http),
    );
    return data
      .filter((m) => isFree(m) && supportsChatCompletions(m))
      .map((m) => ({
        modelId: m.id,
        contextLength: m.limit?.context ?? null,
        modality: toModality(m),
      }));
  }

  toLitellmModel(modelId: string): string {
    return `openai/${modelId}`;
  }

  litellmParams(): Record<string, string> {
    return { api_base: this.apiBase };
  }
}
