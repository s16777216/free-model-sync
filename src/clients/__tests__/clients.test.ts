import { describe, expect, it, vi } from 'vitest';
import { formatModality } from '../../domain/modality.js';
import { COST_MAP_PROVIDERS, CostMapAdapter, CostMapSource } from '../cost-map.adapter.js';
import type { FetchFn } from '../http.js';
import { LitellmAdminClient, MANAGED_BY } from '../litellm-admin.client.js';
import { NvidiaNimAdapter } from '../nvidia.adapter.js';
import { OpenCodeAdapter } from '../opencode.adapter.js';
import { OpenRouterAdapter } from '../openrouter.adapter.js';

const costMapProvider = (name: string) => COST_MAP_PROVIDERS.find((p) => p.name === name)!;
const summarize = (models: Awaited<ReturnType<OpenRouterAdapter['listFreeModels']>>) =>
  models.map((m) => [m.modelId, m.contextLength, formatModality(m.modality)]);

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

describe('CostMapAdapter', () => {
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
    const adapter = new CostMapAdapter(
      costMapProvider('groq'),
      new CostMapSource('https://costmap.test/map.json', { fetchFn }),
      () => new Date('2026-12-22T00:00:00Z'),
    );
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

describe('CostMapAdapter（其他供應商）', () => {
  const map = {
    'gemini/gemini-3.5-flash': { litellm_provider: 'gemini', mode: 'chat', supports_vision: true, max_input_tokens: 1048576 },
    'gemini/gemini-embedding-2': { litellm_provider: 'gemini', mode: 'embedding' },
    'gemini-flash-latest': { litellm_provider: 'gemini', mode: 'chat' },
    'mistral/mistral-large-latest': { litellm_provider: 'mistral', mode: 'chat', max_input_tokens: 131072 },
    'cloudflare/llama-3.1-8b-instruct': { litellm_provider: 'cloudflare', mode: 'chat' },
    'cloudflare/@cf/meta/llama-3.1-8b-instruct': { litellm_provider: 'cloudflare', mode: 'chat' },
    'groq/openai/gpt-oss-20b': { litellm_provider: 'groq', mode: 'chat' },
  };

  it('多家共用同一份清單，短時間內只下載一次；各家只取自己且帶前綴的模型', async () => {
    const fetchFn = vi.fn<FetchFn>().mockImplementation(async () => jsonResponse(map));
    const source = new CostMapSource('https://costmap.test/map.json', { fetchFn });
    const adapter = (name: string) => new CostMapAdapter(costMapProvider(name), source);

    expect(summarize(await adapter('gemini').listFreeModels())).toEqual([
      ['gemini-3.5-flash', 1048576, 'text+image->text'],
      ['gemini-embedding-2', null, 'text->embedding'],
    ]);
    expect(summarize(await adapter('mistral').listFreeModels())).toEqual([
      ['mistral-large-latest', 131072, 'text->text'],
    ]);
    // Cloudflare 只取 @cf/ 正式路徑，避免同一模型出現兩次
    expect(summarize(await adapter('cloudflare').listFreeModels())).toEqual([
      ['@cf/meta/llama-3.1-8b-instruct', null, 'text->text'],
    ]);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    expect(adapter('gemini').toLitellmModel('gemini-3.5-flash')).toBe('gemini/gemini-3.5-flash');
    expect(adapter('cloudflare').toLitellmModel('@cf/meta/llama-3.1-8b-instruct')).toBe(
      'cloudflare/@cf/meta/llama-3.1-8b-instruct',
    );
  });

  it('快取過期後重新下載；下載失敗不快取', async () => {
    let now = 0;
    const fetchFn = mockFetch(new Response('down', { status: 503 }), jsonResponse(map), jsonResponse(map));
    const source = new CostMapSource('https://costmap.test/map.json', { fetchFn }, 1000, () => now);
    await expect(source.get()).rejects.toThrow('HTTP 503');
    await source.get();
    await source.get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    now = 1001;
    await source.get();
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
});

describe('OpenCodeAdapter', () => {
  const zenPrice = (input: number, output: number) => ({
    text: { input: { price: input, cache: { read: 0 } }, output: { price: output } },
  });
  const chat = { 'chat-completions': { base_url: 'https://opencode.ai/inference/openai/v1' } };

  it('只收文字價格都為 0 且支援 chat completions 的模型，MIME 類型換成大類', async () => {
    const fetchFn = mockFetch(
      jsonResponse({
        data: [
          {
            id: 'nemotron-3.5-lightning-free',
            type: 'chat',
            cost: zenPrice(0, 0),
            modalities: { input: ['text'], output: ['text'] },
            api: chat,
            recommended_api: 'chat-completions',
            limit: { context: 262144 },
          },
          {
            id: 'mimo-free',
            cost: zenPrice(0, 0),
            modalities: { input: ['text', 'image/png', 'image/jpeg', 'audio/wav', 'video/mp4', 'application/pdf'], output: ['text'] },
            api: chat,
            recommended_api: 'chat-completions',
          },
          {
            id: 'claude-haiku-4-5',
            cost: zenPrice(1, 5),
            modalities: { input: ['text'], output: ['text'] },
            api: { messages: {} },
            recommended_api: 'messages',
          },
          // 免費但只支援 Anthropic messages API，LiteLLM 的 openai/ 呼叫不了
          { id: 'free-but-messages', cost: zenPrice(0, 0), api: { messages: {} }, recommended_api: 'messages' },
          // 沒有價格資料：不當成免費
          { id: 'no-cost', api: chat, recommended_api: 'chat-completions' },
        ],
      }),
    );
    const adapter = new OpenCodeAdapter('https://zen.test/v1', { fetchFn });
    expect(summarize(await adapter.listFreeModels())).toEqual([
      ['nemotron-3.5-lightning-free', 262144, 'text->text'],
      ['mimo-free', null, 'text+audio+file+image+video->text'],
    ]);
    expect(fetchFn.mock.calls[0][0]).toBe('https://zen.test/v1/models');
    expect(headersOf(fetchFn)).toEqual({});
    expect(adapter.toLitellmModel('big-pickle')).toBe('openai/big-pickle');
    // LiteLLM 不會套用憑證裡的 api_base 到 openai/ 模型，所以寫在 deployment 上
    expect(adapter.litellmParams()).toEqual({ api_base: 'https://opencode.ai/inference/openai/v1' });
  });
});

describe('NvidiaNimAdapter', () => {
  const nim = {
    data: [
      { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
      { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
      { id: 'z-ai/glm-5.3-flash' },
      { id: 'qwen/qwen-image' },
    ],
  };
  const modelsDev = {
    nvidia: {
      models: {
        'nvidia/nemotron-3.5-super-vl-120b-a12b': {
          modalities: { input: ['text', 'image', 'video'], output: ['text'] },
          limit: { context: 262144 },
        },
        'qwen/qwen-image': { modalities: { input: ['text'], output: ['image'] } },
      },
    },
  };

  it('公開清單加上 models.dev 的類型與 context；查不到的當成 text->text，重複的只取一次', async () => {
    const fetchFn = vi.fn<FetchFn>().mockImplementation(async (url) =>
      jsonResponse(String(url).includes('models.dev') ? modelsDev : nim),
    );
    const adapter = new NvidiaNimAdapter('https://nim.test/v1', 'https://models.dev.test/api.json', { fetchFn });
    expect(summarize(await adapter.listFreeModels())).toEqual([
      ['nvidia/nemotron-3.5-super-vl-120b-a12b', 262144, 'text+image+video->text'],
      ['z-ai/glm-5.3-flash', null, 'text->text'],
      ['qwen/qwen-image', null, 'text->image'],
    ]);
    expect(adapter.toLitellmModel('z-ai/glm-5.3-flash')).toBe('nvidia_nim/z-ai/glm-5.3-flash');
  });

  it('models.dev 失敗時仍回傳清單；NIM 清單失敗時拋出錯誤', async () => {
    const okFetch = vi.fn<FetchFn>().mockImplementation(async (url) =>
      String(url).includes('models.dev') ? new Response('down', { status: 500 }) : jsonResponse(nim),
    );
    const ok = new NvidiaNimAdapter('https://nim.test/v1', 'https://models.dev.test/api.json', { fetchFn: okFetch });
    expect((await ok.listFreeModels()).map((m) => formatModality(m.modality))).toEqual([
      'text->text',
      'text->text',
      'text->text',
    ]);

    const badFetch = vi.fn<FetchFn>().mockImplementation(async (url) =>
      String(url).includes('models.dev') ? jsonResponse(modelsDev) : new Response('down', { status: 503 }),
    );
    const bad = new NvidiaNimAdapter('https://nim.test/v1', 'https://models.dev.test/api.json', { fetchFn: badFetch });
    await expect(bad.listFreeModels()).rejects.toThrow('HTTP 503');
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

  it('add 帶上 extraParams（例如 api_base），但不會蓋掉 model 與憑證', async () => {
    const fetchFn = mockFetch(jsonResponse({}));
    await client(fetchFn).add({
      key: 'big-pickle|openai/big-pickle',
      provider: 'opencode',
      modelId: 'big-pickle',
      modelName: 'big-pickle',
      litellmModel: 'openai/big-pickle',
      credentialName: 'OpenCode Console',
      extraParams: { api_base: 'https://opencode.ai/inference/openai/v1', model: 'evil' },
    });
    const body = JSON.parse(String(fetchFn.mock.calls[0][1]?.body));
    expect(body.litellm_params).toMatchObject({
      model: 'openai/big-pickle',
      api_base: 'https://opencode.ai/inference/openai/v1',
      litellm_credential_name: 'OpenCode Console',
    });
  });

  it('過載、逾時也算暫時性錯誤', async () => {
    const unhealthy = (error: string) =>
      jsonResponse({ healthy_endpoints: [], unhealthy_endpoints: [{ error }], healthy_count: 0 }, 503);
    const fetchFn = mockFetch(
      unhealthy('{"error":{"code":503,"message":"This model is currently experiencing high demand. Please try again later.","status":"UNAVAILABLE"}}'),
      unhealthy('Timeout exceeded'),
      unhealthy('MistralException - This model is not available in your subscription tier'),
    );
    const c = client(fetchFn);
    expect((await c.healthCheck('a')).kind).toBe('rate_limited');
    expect((await c.healthCheck('b')).kind).toBe('rate_limited');
    expect((await c.healthCheck('c')).kind).toBe('failed');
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
