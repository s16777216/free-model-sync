import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { applyRequestSchema } from '../dto/sync.dto.js';
import type { Logger } from '../ports/logger.port.js';
import type { StatusService } from '../services/status.service.js';
import type { JobRequest, SyncJobs } from '../services/sync-jobs.js';
import { APP_CSS, APP_JS, renderIndexHtml } from './assets.js';
import { SessionTokens, verifySessionClaim, type PluginUser } from './session.js';

export interface PluginOptions {
  /** 與 LiteLLM general_settings.plugins[].name 相同；claim 的金鑰由它推導 */
  name: string;
  displayName: string;
  version: string;
  /** base64url(HMAC-SHA256(LITELLM_SALT_KEY, name)) 解碼後的 32 bytes */
  authKey: Buffer;
  /** LiteLLM UI 的 origin；空陣列表示不限制（claim 本身仍須驗證通過） */
  allowedOrigins: string[];
  /** 可以使用的 LiteLLM 角色 */
  allowedRoles: string[];
  sessionTtlSeconds: number;
}

export interface PluginServices {
  logger: Logger;
  jobs: Pick<SyncJobs, 'start' | 'status'>;
  status: Pick<StatusService, 'overview'>;
}

type PluginEnv = { Variables: { user: PluginUser } };

const authRequestSchema = z.object({ session_claim: z.string().min(1).max(4096) });

/**
 * LiteLLM Proxy plugin（https://docs.litellm.ai/docs/proxy/plugins）。
 * LiteLLM UI 把 plugin 的網址嵌進 iframe，再用 postMessage 傳入 session claim；
 * 頁面把 claim 交給 /api/plugin-auth 換成本服務的工作階段 token，之後用它呼叫 API。
 * 這個 app 對瀏覽器開放，跟只給 PocketBase 呼叫的內部 app 分開監聽。
 */
export function createPluginApp(services: PluginServices, options: PluginOptions) {
  if (options.authKey.length !== 32) {
    throw new Error('Plugin auth key must be 32 bytes');
  }
  const sessions = new SessionTokens(options.sessionTtlSeconds);
  const frameAncestors = options.allowedOrigins.length ? options.allowedOrigins.join(' ') : '*';
  const allowedRoles = new Set(options.allowedRoles);

  const startJob = (c: Context<PluginEnv>, request: JobRequest, dryRun = false) => {
    if (!services.jobs.start(request, { dryRun })) {
      return c.json({ ok: false, error: `已有工作正在執行（${services.jobs.status().running}）` }, 409);
    }
    const user = c.get('user');
    services.logger.info('Plugin started job', { request, dryRun, userId: user.userId });
    return c.json({ ok: true, started: request, dryRun }, 202);
  };

  const api = new Hono<PluginEnv>()
    .use('*', async (c, next) => {
      const header = c.req.header('Authorization') ?? '';
      const user = header.startsWith('Bearer ') ? sessions.verify(header.slice(7)) : null;
      if (!user) return c.json({ error: '工作階段無效或已過期，請重新整理 LiteLLM 頁面' }, 401);
      c.set('user', user);
      await next();
    })
    .get('/overview', async (c) => c.json(await services.status.overview()))
    .post('/sync/discover', (c) => startJob(c, 'discover'))
    .post('/sync/apply', zValidator('json', applyRequestSchema), (c) =>
      startJob(c, 'apply', c.req.valid('json').dryRun),
    )
    .post('/sync/run', zValidator('json', applyRequestSchema), (c) =>
      startJob(c, 'run', c.req.valid('json').dryRun),
    );

  return new Hono<PluginEnv>()
    .use('*', async (c, next) => {
      await next();
      c.header('X-Content-Type-Options', 'nosniff');
      c.header('Referrer-Policy', 'no-referrer');
      if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
    })
    .get('/health', (c) => c.json({ ok: true }))
    .get('/', (c) => {
      c.header(
        'Content-Security-Policy',
        [
          "default-src 'none'",
          "script-src 'self'",
          "style-src 'self'",
          "connect-src 'self'",
          "img-src 'self' data:",
          "base-uri 'none'",
          "form-action 'none'",
          `frame-ancestors ${frameAncestors}`,
        ].join('; '),
      );
      return c.html(
        renderIndexHtml({ title: options.displayName, allowedOrigins: options.allowedOrigins }),
      );
    })
    .get('/app.js', (c) => c.body(APP_JS, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }))
    .get('/app.css', (c) => c.body(APP_CSS, 200, { 'Content-Type': 'text/css; charset=utf-8' }))
    // 給 LiteLLM 側邊欄的描述資料
    .get('/api/plugin-manifest', (c) =>
      c.json({
        name: options.name,
        display_name: options.displayName,
        version: options.version,
        nav_items: [{ key: 'status', label: '同步狀態', icon: 'activity', path: '/' }],
        capabilities: ['status', 'sync'],
      }),
    )
    // 用 LiteLLM 的 session claim 換工作階段 token
    .post('/api/plugin-auth', zValidator('json', authRequestSchema), (c) => {
      let user: PluginUser;
      try {
        user = verifySessionClaim(c.req.valid('json').session_claim, options.name, options.authKey);
      } catch (err) {
        services.logger.info('Plugin auth rejected', {
          reason: err instanceof Error ? err.message : String(err),
        });
        return c.json({ error: '無法驗證 LiteLLM 的身分，請重新整理頁面' }, 401);
      }
      if (!allowedRoles.has(user.userRole)) {
        return c.json(
          { error: `需要 ${[...allowedRoles].join(' 或 ')} 角色（目前是 ${user.userRole || '未知'}）` },
          403,
        );
      }
      return c.json({ ...sessions.issue(user), user });
    })
    .route('/api', api);
}
