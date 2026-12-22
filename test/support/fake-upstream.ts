import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';

/** 模擬 OpenRouter、LiteLLM 公開模型清單與 LiteLLM 管理 API 的假伺服器，讓 E2E 不打真的外部服務 */
export interface FakeUpstream {
  url: string;
  state: {
    /** LiteLLM model_prices_and_context_window.json 的內容 */
    costMap: Record<string, unknown>;
    /** LiteLLM 健康檢查會失敗的 litellm model */
    brokenModels: Set<string>;
    credentials: string[];
    litellmModels: {
      model_name: string;
      litellm_params: Record<string, unknown>;
      model_info: Record<string, unknown>;
    }[];
    healthChecks: string[];
  };
  stop: () => Promise<void>;
}

export async function startFakeUpstream(port: number): Promise<FakeUpstream> {
  const state: FakeUpstream['state'] = {
    costMap: {},
    brokenModels: new Set(),
    credentials: ['groq'],
    litellmModels: [],
    healthChecks: [],
  };

  const app = new Hono()
    .get('/costmap.json', (c) => c.json(state.costMap))
    // OpenRouter 故意回 503，驗證「清單失敗時凍結」
    .get('/openrouter/models', (c) => c.text('upstream down', 503))
    .use('/litellm/*', async (c, next) => {
      if (c.req.header('Authorization') !== 'Bearer sk-fake-master') {
        return c.json({ error: 'unauthorized' }, 401);
      }
      await next();
    })
    .get('/litellm/model/info', (c) => c.json({ data: state.litellmModels }))
    .get('/litellm/credentials', (c) =>
      c.json({
        success: true,
        credentials: state.credentials.map((credential_name) => ({ credential_name, credential_info: {} })),
      }),
    )
    .post('/litellm/model/new', async (c) => {
      const body = await c.req.json<FakeUpstream['state']['litellmModels'][number]>();
      state.litellmModels.push(body);
      return c.json({ model_id: body.model_info.id });
    })
    .post('/litellm/model/delete', async (c) => {
      const { id } = await c.req.json<{ id: string }>();
      state.litellmModels = state.litellmModels.filter((m) => m.model_info.id !== id);
      return c.json({ message: 'deleted' });
    })
    .get('/litellm/health', (c) => {
      const id = c.req.query('model_id');
      const dep = state.litellmModels.find((m) => m.model_info.id === id);
      if (!dep) return c.json({ healthy_endpoints: [], unhealthy_endpoints: [], healthy_count: 0 });
      const model = String(dep.litellm_params.model);
      state.healthChecks.push(model);
      if (state.brokenModels.has(model)) {
        return c.json({
          healthy_endpoints: [],
          unhealthy_endpoints: [{ model, error: 'NotFoundError: model decommissioned' }],
          healthy_count: 0,
          unhealthy_count: 1,
        }, 503); // 和真的 LiteLLM 一樣：指定模型且不健康時回 503
      }
      return c.json({ healthy_endpoints: [{ model }], unhealthy_endpoints: [], healthy_count: 1, unhealthy_count: 0 });
    });

  const server: ServerType = serve({ fetch: app.fetch, hostname: '127.0.0.1', port });
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
