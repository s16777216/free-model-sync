import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type {
  DeploymentSpec,
  HealthResult,
  ManagedDeployment,
} from '../domain/model.js';
import type { LitellmAdmin } from '../ports/litellm-admin.port.js';
import type { FetchFn } from './http.js';

/** 寫在 model_info 的管理標記：只動有這個標記的 deployment，絕不碰手動加的模型 */
export const MANAGED_BY = 'free-model-sync';

const modelInfoResponseSchema = z.object({
  data: z.array(
    z.object({
      model_name: z.string(),
      litellm_params: z.object({ model: z.string() }).passthrough().nullish(),
      model_info: z.record(z.string(), z.unknown()).nullish(),
    }),
  ),
});

const credentialsResponseSchema = z.object({
  credentials: z.array(z.object({ credential_name: z.string() }).passthrough()),
});

const healthResponseSchema = z
  .object({
    healthy_count: z.number().nullish(),
    healthy_endpoints: z.array(z.unknown()).nullish(),
    unhealthy_endpoints: z
      .array(z.object({ error: z.unknown().optional() }).passthrough())
      .nullish(),
    error: z.unknown().optional(),
  })
  .passthrough();

/**
 * 暫時性的錯誤：限流、配額、服務過載、逾時。模型狀態不變，下次 apply 再試。
 * 其他錯誤（找不到模型、沒有權限、方案不支援…）才算失敗。
 */
const RATE_LIMIT_PATTERN =
  /\b429\b|rate.?limit|too many requests|quota|\b503\b|overloaded|high demand|temporarily unavailable|try again later|timeout|timed out/i;

export class LitellmAdminClient implements LitellmAdmin {
  constructor(
    private readonly baseUrl: string,
    private readonly masterKey: string,
    private readonly fetchFn: FetchFn = fetch,
    private readonly timeoutMs = 30_000,
    /** LiteLLM 的健康檢查會真的呼叫模型，給比較長的時間 */
    private readonly healthTimeoutMs = 90_000,
  ) {}

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    { timeoutMs = this.timeoutMs, acceptStatuses = [] as number[] } = {},
  ) {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.masterKey}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok && !acceptStatuses.includes(res.status)) {
      throw new Error(
        `LiteLLM ${method} ${path} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
    }
    return res.json() as Promise<unknown>;
  }

  async listManaged(): Promise<ManagedDeployment[]> {
    const { data } = modelInfoResponseSchema.parse(
      await this.request('GET', '/model/info'),
    );
    const result: ManagedDeployment[] = [];
    for (const item of data) {
      const info = item.model_info ?? {};
      if (info.managed_by !== MANAGED_BY) continue;
      if (typeof info.id !== 'string' || typeof info.sync_key !== 'string') continue;
      result.push({
        id: info.id,
        key: info.sync_key,
        provider: typeof info.sync_provider === 'string' ? info.sync_provider : '',
        modelName: item.model_name,
        litellmModel: item.litellm_params?.model ?? '',
        credentialName:
          typeof item.litellm_params?.litellm_credential_name === 'string' ? item.litellm_params.litellm_credential_name : '',
      });
    }
    return result;
  }

  async listCredentials(): Promise<string[]> {
    const { credentials } = credentialsResponseSchema.parse(
      await this.request('GET', '/credentials'),
    );
    return credentials.map((c) => c.credential_name);
  }

  async add(spec: DeploymentSpec): Promise<string> {
    // 自己產生 id：LiteLLM 會沿用 model_info.id，之後才刪得掉
    const id = randomUUID();
    await this.request('POST', '/model/new', {
      model_name: spec.modelName,
      litellm_params: {
        ...spec.extraParams,
        model: spec.litellmModel,
        litellm_credential_name: spec.credentialName,
        input_cost_per_token: 0,
        output_cost_per_token: 0,
      },
      model_info: {
        id,
        mode: 'chat',
        managed_by: MANAGED_BY,
        sync_key: spec.key,
        sync_provider: spec.provider,
        sync_model_id: spec.modelId,
      },
    });
    return id;
  }

  async remove(id: string): Promise<void> {
    await this.request('POST', '/model/delete', { id });
  }

  async healthCheck(id: string): Promise<HealthResult> {
    // 指定模型且沒有健康的 endpoint 時，LiteLLM 會回 HTTP 503，但 body 仍是完整的健康檢查結果
    const body = healthResponseSchema.parse(
      await this.request('GET', `/health?model_id=${encodeURIComponent(id)}`, undefined, {
        timeoutMs: this.healthTimeoutMs,
        acceptStatuses: [503],
      }),
    );
    const healthy = body.healthy_count ?? body.healthy_endpoints?.length ?? 0;
    if (healthy > 0) return { kind: 'ok' };

    const raw = body.unhealthy_endpoints?.[0]?.error ?? body.error ?? '沒有健康的 endpoint';
    const message = (typeof raw === 'string' ? raw : JSON.stringify(raw)).slice(0, 500);
    return RATE_LIMIT_PATTERN.test(message)
      ? { kind: 'rate_limited', message }
      : { kind: 'failed', message };
  }
}
