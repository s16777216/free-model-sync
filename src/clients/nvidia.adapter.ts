import { z } from 'zod';
import type { DiscoveredModel } from '../domain/model.js';
import { modality, type Modality } from '../domain/modality.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { getJson, type HttpOptions } from './http.js';

export const DEFAULT_MODELS_DEV_URL = 'https://models.dev/api.json';

const nimResponseSchema = z.object({
  data: z.array(z.object({ id: z.string() }).passthrough()),
});

const modelsDevSchema = z
  .object({
    nvidia: z
      .object({
        models: z.record(
          z.string(),
          z
            .object({
              modalities: z
                .object({
                  input: z.array(z.string()).nullish(),
                  output: z.array(z.string()).nullish(),
                })
                .nullish(),
              limit: z.object({ context: z.number().nullish() }).passthrough().nullish(),
            })
            .passthrough(),
        ),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough();

type Details = { modality: Modality; contextLength: number | null };

/**
 * NVIDIA NIM（build.nvidia.com）的 /models 是公開 API；開發者方案可以免費使用清單上所有模型（有速率限制）。
 * 清單只有 id，類型與 context 長度從 models.dev 公開目錄補上；查不到或 models.dev 失敗時當成 text->text，
 * embedding、guard 這類非聊天模型靠 exclude_pattern 排除，漏網的會在健康檢查時被擋掉。
 */
export class NvidiaNimAdapter implements ProviderAdapter {
  readonly name = 'nvidia';

  constructor(
    private readonly baseUrl = 'https://integrate.api.nvidia.com/v1',
    private readonly modelsDevUrl = DEFAULT_MODELS_DEV_URL,
    private readonly http: HttpOptions = {},
  ) {}

  async listFreeModels(): Promise<DiscoveredModel[]> {
    const [nim, details] = await Promise.all([
      getJson(`${this.baseUrl}/models`, {}, this.http).then((j) => nimResponseSchema.parse(j)),
      this.loadDetails(),
    ]);
    const seen = new Set<string>();
    const result: DiscoveredModel[] = [];
    for (const { id } of nim.data) {
      if (seen.has(id)) continue;
      seen.add(id);
      const d = details.get(id);
      result.push({
        modelId: id,
        contextLength: d?.contextLength ?? null,
        modality: d?.modality ?? modality(['text'], ['text']),
      });
    }
    return result;
  }

  toLitellmModel(modelId: string): string {
    return `nvidia_nim/${modelId}`;
  }

  /** models.dev 只是補充資料：失敗時回空表，不影響清單 */
  private async loadDetails(): Promise<Map<string, Details>> {
    const map = new Map<string, Details>();
    try {
      const json = modelsDevSchema.parse(await getJson(this.modelsDevUrl, {}, this.http));
      for (const [id, m] of Object.entries(json.nvidia?.models ?? {})) {
        const inputs = m.modalities?.input ?? [];
        const outputs = m.modalities?.output ?? [];
        if (inputs.length === 0 || outputs.length === 0) continue;
        map.set(id, { modality: modality(inputs, outputs), contextLength: m.limit?.context ?? null });
      }
    } catch {
      // 忽略，改用預設類型
    }
    return map;
  }
}
