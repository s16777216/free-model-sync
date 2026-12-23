import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { logger as honoLogger } from 'hono/logger';
import { createServices, type Services } from './container.js';
import { applyRequestSchema } from './dto/sync.dto.js';
import type { JobRequest } from './services/sync-jobs.js';

export type AppEnv = {
  Variables: {
    requestId: string;
    services: Services;
  };
};

/** 在背景啟動工作：成功回 202，已有工作在跑回 409。結果寫入 sync_runs，可用 GET /status 查詢 */
function startJob(c: Context<AppEnv>, request: JobRequest, dryRun = false) {
  const { jobs } = c.get('services');
  if (!jobs.start(request, { dryRun })) {
    return c.json(
      { ok: false, error: `已有工作正在執行（${jobs.status().running}）` },
      409,
    );
  }
  return c.json({ ok: true, started: request, dryRun }, 202);
}

export function createApp(
  services: Services = createServices(),
  internalSecret: string = process.env.INTERNAL_SECRET || '',
) {
  if (!internalSecret) {
    throw new Error('INTERNAL_SECRET is required');
  }

  const app = new Hono<AppEnv>()
    .use('*', honoLogger())
    // 統一驗證請求來源是否為 PocketBase，並注入 Service 容器與 Request ID
    .use('*', async (c, next) => {
      if (c.req.header('X-Webhook-Secret') !== internalSecret) {
        return c.json({ error: 'Forbidden' }, 403);
      }
      c.set('requestId', c.req.header('X-Request-Id') || '');
      c.set('services', services);
      await next();
    })
    .get('/health', (c) => {
      return c.json({ ok: true, requestId: c.get('requestId') });
    })
    // 取得模型清單：只更新 PocketBase，不碰 LiteLLM
    .post('/discover', (c) => startJob(c, 'discover'))
    // 更新 LiteLLM：依 PocketBase 的狀態增刪模型
    .post('/apply', zValidator('json', applyRequestSchema), (c) =>
      startJob(c, 'apply', c.req.valid('json').dryRun),
    )
    // 依序執行 discover 與 apply（dryRun 只影響 apply）
    .post('/run', zValidator('json', applyRequestSchema), (c) =>
      startJob(c, 'run', c.req.valid('json').dryRun),
    )
    .get('/status', (c) => {
      const { jobs, scheduler } = c.get('services');
      return c.json({ ...jobs.status(), schedule: scheduler.state() });
    });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
