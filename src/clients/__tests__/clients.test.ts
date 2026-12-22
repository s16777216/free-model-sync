import { describe, expect, it, vi } from 'vitest';
import { formatModality } from '../../domain/modality.js';
import { GroqAdapter } from '../groq.adapter.js';
import type { FetchFn } from '../http.js';
import { LitellmAdminClient, MANAGED_BY } from '../litellm-admin.client.js';
import { OpenRouterAdapter } from '../openrouter.adapter.js';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(...responses: Response[]) {
  const fn = vi.fn<FetchFn>();
  for (const r of responses) fn.mockResolvedValueOnce(r);
  return fn;
}

const headersOf = (fn: ReturnType<typeof mockFetch>, call = 0) =>
  (fn.mock.calls[call][1]?.headers ?? {}) as Record<string, string>;

describe('OpenRouterAdapter', () => {
  it('只回傳 prompt 與 completion 價格都為 0 的模型，且不帶金鑰', async () => {
    const fetchFn = mockFetch(
      jsonResponse({
        data: [
          {
            id: 'meta/llama:free',
            context_length: 131072,
            pricing: { prompt: '0', completion: '0' },
            architecture: { modality: 'text+image->text', input_modalities: ['image', 'text'], output_modalities: ['text'] },
          },
          { id: 'only-string/arch:free', pricing: { prompt: '0', completion: '0' }, architecture: { modality: 'text+audio->text+audio' } },
          { id: 'no-arch/model:free', pricing: { prompt: '0', completion: '0' } },
          { id: 'openai/gpt-x', context_length: 128000, pricing: { prompt: '0.000002', completion: '0.000008' } },
          { id: 'openrouter/auto', pricing: { prompt: '-1', completion: '-1' } },
          { id: 'weird/no-pricing' },
          { id: 'half/free', pricing: { prompt: '0', completion: '0.001' } },
        ],
      }),
    );
    const adapter = new OpenRouterAdapter('https://or.test/v1', { fetchFn });
    expect(
      (await adapter.listFreeModels()).map((m) => [m.modelId, m.contextLength, formatModality(m.modality)]),
    ).toEqual([
      ['meta/llama:free', 131072, 'text+image->text'],
      ['only-string/arch:free', null, 'text+audio->text+audio'],
      ['no-arch/model:free', null, '?->?'],
    ]);
    expect(fetchFn.mock.calls[0][0]).toBe('https://or.test/v1/models');
    expect(headersOf(fetchFn).Authorization).toBeUndefined();
    expect(adapter.toLitellmModel('meta/llama:free')).toBe('openrouter/meta/llama:free');
  });

  it('清單 API 失敗時拋出錯誤', async () => {
    const adapter = new OpenRouterAdapter('https://or.test/v1', {
      fetchFn: mockFetch(new Response('nope', { status: 503 })),
    });
    await expect(adapter.listFreeModels()).rejects.toThrow('HTTP 503');
  });
});

describe('GroqAdapter', () => {
  it('從 LiteLLM 模型清單取出 Groq 模型並換算類型，排除已過棄用日的', async () => {
    const fetchFn = mockFetch(
      jsonResponse({
        sample_spec: { litellm_provider: 'one of litellm providers', mode: 'chat' },
        'groq/openai/gpt-oss-120b': { litellm_provider: 'groq', mode: 'chat', max_input_tokens: 131072 },
        'groq/old-model': { litellm_provider: 'groq', mode: 'chat', max_tokens: 8192, deprecation_date: '2026-01-01' },
        'groq/future-retire': { litellm_provider: 'groq', mode: 'chat', max_tokens: 8192, deprecation_date: '2027-06-01' },
        'groq/whisper-large-v3': { litellm_provider: 'groq', mode: 'audio_transcription' },
        'groq/orpheus': { litellm_provider: 'groq', mode: 'audio_speech' },
        'groq/qwen-vl': { litellm_provider: 'groq', mode: 'chat', supports_vision: true, max_input_tokens: 131072 },
        'groq/weird': { litellm_provider: 'groq', mode: 'rerank' },
        'gpt-4o': { litellm_provider: 'openai', mode: 'chat' },
        'not-an-object': 42,
      }),
    );
    const adapter = new GroqAdapter('https://costmap.test/map.json', { fetchFn }, () => new Date('2026-12-22T00:00:00Z'));
    expect(
      (await adapter.listFreeModels()).map((m) => [m.modelId, m.contextLength, formatModality(m.modality)]),
    ).toEqual([
      ['openai/gpt-oss-120b', 131072, 'text->text'],
      ['future-retire', 8192, 'text->text'],
      ['whisper-large-v3', null, 'audio->text'],
      ['orpheus', null, 'text->audio'],
      ['qwen-vl', 131072, 'text+image->text'],
      ['weird', null, '?->rerank'],
    ]);
    expect(fetchFn.mock.calls[0][0]).toBe('https://costmap.test/map.json');
    expect(adapter.toLitellmModel('openai/gpt-oss-120b')).toBe('groq/openai/gpt-oss-120b');
  });
});

describe('LitellmAdminClient', () => {
  const client = (fetchFn: FetchFn) =>
    new LitellmAdminClient('http://litellm.test', 'sk-master', fetchFn);

  it('listManaged 只回傳帶管理標記的 deployment', async () => {
    const fetchFn = mockFetch(
      jsonResponse({
        data: [
          {
            model_name: 'free/groq/a',
            litellm_params: { model: 'groq/a' },
            model_info: { id: 'id-1', managed_by: MANAGED_BY, sync_key: 'free/groq/a|groq/a', sync_provider: 'groq' },
          },
          { model_name: 'gpt-4o', litellm_params: { model: 'openai/gpt-4o' }, model_info: { id: 'id-2' } },
          { model_name: 'from-config', litellm_params: { model: 'x' } },
        ],
      }),
    );
    expect(await client(fetchFn).listManaged()).toEqual([
      { id: 'id-1', key: 'free/groq/a|groq/a', provider: 'groq', modelName: 'free/groq/a', litellmModel: 'groq/a' },
    ]);
    expect(fetchFn.mock.calls[0][0]).toBe('http://litellm.test/model/info');
    expect(headersOf(fetchFn).Authorization).toBe('Bearer sk-master');
  });

  it('listCredentials 回傳具名憑證名稱', async () => {
    const fetchFn = mockFetch(
      jsonResponse({
        success: true,
        credentials: [
          { credential_name: 'groq', credential_info: {}, credential_values: { api_key: 'gs****' } },
          { credential_name: 'openrouter', credential_info: {} },
        ],
      }),
    );
    expect(await client(fetchFn).listCredentials()).toEqual(['groq', 'openrouter']);
    expect(fetchFn.mock.calls[0][0]).toBe('http://litellm.test/credentials');
  });

  it('add 送出 /model/new，引用具名憑證、帶管理標記與 0 成本，並回傳自訂 id', async () => {
    const fetchFn = mockFetch(jsonResponse({ model_id: 'whatever' }));
    const id = await client(fetchFn).add({
      key: 'free/groq/a|groq/a',
      provider: 'groq',
      modelId: 'a',
      modelName: 'free/groq/a',
      litellmModel: 'groq/a',
      credentialName: 'groq',
    });
    const [url, init] = fetchFn.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(url).toBe('http://litellm.test/model/new');
    expect(body).toMatchObject({
      model_name: 'free/groq/a',
      litellm_params: {
        model: 'groq/a',
        litellm_credential_name: 'groq',
        input_cost_per_token: 0,
        output_cost_per_token: 0,
      },
      model_info: { managed_by: MANAGED_BY, sync_key: 'free/groq/a|groq/a', sync_provider: 'groq', sync_model_id: 'a' },
    });
    expect(body.litellm_params.api_key).toBeUndefined();
    expect(body.model_info.id).toBe(id);
  });

  it('remove 送出 /model/delete，錯誤時拋出', async () => {
    const fetchFn = mockFetch(jsonResponse({}), new Response('denied', { status: 401 }));
    const c = client(fetchFn);
    await c.remove('id-1');
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({ id: 'id-1' });
    await expect(c.remove('id-2')).rejects.toThrow('HTTP 401');
  });

  it('healthCheck 呼叫 /health?model_id= 並判斷 ok / failed / rate_limited', async () => {
    const fetchFn = mockFetch(
      jsonResponse({ healthy_endpoints: [{ model: 'groq/a' }], unhealthy_endpoints: [], healthy_count: 1, unhealthy_count: 0 }),
      jsonResponse({ healthy_endpoints: [], unhealthy_endpoints: [{ model: 'groq/a', error: 'NotFoundError: model decommissioned' }], healthy_count: 0 }),
      jsonResponse({ healthy_endpoints: [], unhealthy_endpoints: [{ error: 'RateLimitError: 429 Too Many Requests' }], healthy_count: 0 }),
      jsonResponse({ healthy_endpoints: [], unhealthy_endpoints: [] }),
    );
    const c = client(fetchFn);
    expect(await c.healthCheck('id/1')).toEqual({ kind: 'ok' });
    expect(fetchFn.mock.calls[0][0]).toBe('http://litellm.test/health?model_id=id%2F1');
    expect(await c.healthCheck('x')).toEqual({ kind: 'failed', message: 'NotFoundError: model decommissioned' });
    expect((await c.healthCheck('x')).kind).toBe('rate_limited');
    expect(await c.healthCheck('x')).toEqual({ kind: 'failed', message: '沒有健康的 endpoint' });
  });

  it('healthCheck 接受 LiteLLM 不健康時回的 HTTP 503，依內容判斷限流或失敗；其他錯誤狀態仍拋出', async () => {
    // 實際在 LiteLLM 觀察到的格式
    const rateLimited = {
      healthy_endpoints: [],
      unhealthy_endpoints: [
        {
          model: 'openrouter/z-ai/glm-5.3:free',
          error:
            'litellm.RateLimitError: RateLimitError: OpenrouterException - {"error":{"message":"Provider returned error","code":429,"metadata":{"raw":"z-ai/glm-5.3:free is temporarily rate-limited upstream."}}}',
        },
      ],
      healthy_count: 0,
      unhealthy_count: 1,
    };
    const badRequest = {
      healthy_endpoints: [],
      unhealthy_endpoints: [
        {
          model: 'groq/minimaxai/minimax-m2.7',
          error: 'litellm.NotFoundError: GroqException - {"error":{"message":"The model does not exist or you do not have access to it."}}',
        },
      ],
      healthy_count: 0,
    };
    const fetchFn = mockFetch(
      jsonResponse(rateLimited, 503),
      jsonResponse(badRequest, 503),
      new Response('denied', { status: 401 }),
    );
    const c = client(fetchFn);
    expect((await c.healthCheck('a')).kind).toBe('rate_limited');
    const failed = await c.healthCheck('b');
    expect(failed.kind).toBe('failed');
    expect(failed.kind === 'failed' && failed.message).toContain('does not exist');
    await expect(c.healthCheck('c')).rejects.toThrow('HTTP 401');
  });
});
