import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { applyRequestSchema } from '../dto/sync.dto.js';
import type { Logger } from '../ports/logger.port.js';
import type { CredentialsService } from '../services/credentials.service.js';
import type { ProviderSettingsService } from '../services/provider-settings.service.js';
import type { SyncScheduler } from '../services/scheduler.service.js';
import type { StatusService } from '../services/status.service.js';
import type { JobRequest, SyncJobs } from '../services/sync-jobs.js';
import { renderIndexHtml } from './assets.js';
import { SessionTokens, verifySessionClaim, type PluginUser } from './session.js';
import type { StaticAssets } from './static.js';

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
  /** 供應商改用哪個 LiteLLM 具名憑證（只寫名稱，不碰金鑰） */
  credentials: Pick<CredentialsService, 'setProviderCredential'>;
  /** 啟用／停用供應商 */
  providerSettings: Pick<ProviderSettingsService, 'setEnabled'>;
  /** 修改排程同步 */
  scheduler: Pick<SyncScheduler, 'update' | 'preview'>;
  /** 打包好的前端（app.js、app.css、字型） */
  assets: StaticAssets;
}

type PluginEnv = { Variables: { user: PluginUser } };

const authRequestSchema = z.object({ session_claim: z.string().min(1).max(4096) });
const credentialRequestSchema = z.object({ credentialName: z.string().trim().min(1).max(200) });
const enabledRequestSchema = z.object({ enabled: z.boolean() });
const schedulePreviewSchema = z.object({ cron: z.string().max(100), timezone: z.string().max(100) });
const scheduleRequestSchema = z.object({
  enabled: z.boolean(),
  cron: z.string().max(100),
  timezone: z.string().max(100),
});
const SET_CREDENTIAL_STATUS = { provider_not_found: 404, credential_not_found: 422, litellm_unavailable: 502 } as const;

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

  const serveAsset = async (c: Context, path: string, cacheControl: string) => {
    const file = await services.assets.get(path);
    if (!file) return c.notFound();
    return c.body(file.body as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': file.contentType, 'Cache-Control': cacheControl });
  };

  const startJob = (c: Context<PluginEnv>, request: JobRequest, dryRun = false) => {
    if (!services.jobs.start(request, { dryRun })) {
      const running = services.jobs.status().running;
      return c.json({ ok: false, code: 'job_running', running, error: `Another job is running (${running})` }, 409);
    }
    const user = c.get('user');
    services.logger.info('Plugin started job', { request, dryRun, userId: user.userId });
    return c.json({ ok: true, started: request, dryRun }, 202);
  };

  const api = new Hono<PluginEnv>()
    .use('*', async (c, next) => {
      const header = c.req.header('Authorization') ?? '';
      const user = header.startsWith('Bearer ') ? sessions.verify(header.slice(7)) : null;
      if (!user) return c.json({ code: 'session_invalid', error: 'Session is invalid or expired; reload the LiteLLM page' }, 401);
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
    )
    .put('/providers/:name/credential', zValidator('json', credentialRequestSchema), async (c) => {
      const result = await services.credentials.setProviderCredential(
        c.req.param('name'),
        c.req.valid('json').credentialName,
        c.get('user').userId,
      );
      if (!result.ok) return c.json(result, SET_CREDENTIAL_STATUS[result.code]);
      return c.json(result);
    })
    .put('/providers/:name/enabled', zValidator('json', enabledRequestSchema), async (c) => {
      const result = await services.providerSettings.setEnabled(
        c.req.param('name'),
        c.req.valid('json').enabled,
        c.get('user').userId,
      );
      if (!result.ok) return c.json(result, 404);
      return c.json(result);
    })
    // 驗證結果一律回 200（ok 表示有效），讓對話框邊輸入邊預覽
    .post('/schedule/preview', zValidator('json', schedulePreviewSchema), (c) => {
      const { cron, timezone } = c.req.valid('json');
      return c.json(services.scheduler.preview(cron, timezone));
    })
    .put('/schedule', zValidator('json', scheduleRequestSchema), async (c) => {
      const result = await services.scheduler.update(c.req.valid('json'), c.get('user').userId);
      if (!result.ok) return c.json(result, 422);
      return c.json(result);
    });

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
          "font-src 'self'",
          "base-uri 'none'",
          "form-action 'none'",
          `frame-ancestors ${frameAncestors}`,
        ].join('; '),
      );
      return c.html(
        renderIndexHtml({ title: options.displayName, allowedOrigins: options.allowedOrigins }),
      );
    })
    // 前端檔案：app.js / app.css 沒有雜湊，每次確認；assets/ 帶雜湊，可長期快取
    .get('/app.js', (c) => serveAsset(c, 'app.js', 'no-cache'))
    .get('/app.css', (c) => serveAsset(c, 'app.css', 'no-cache'))
    .get('/assets/:file', (c) => serveAsset(c, `assets/${c.req.param('file')}`, 'public, max-age=31536000, immutable'))
    // 給 LiteLLM 側邊欄的描述資料
    .get('/api/plugin-manifest', (c) =>
      c.json({
        name: options.name,
        display_name: options.displayName,
        version: options.version,
        nav_items: [{ key: 'status', label: 'Sync status', icon: 'activity', path: '/' }],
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
        return c.json({ code: 'claim_invalid', error: "Couldn't verify the LiteLLM session claim" }, 401);
      }
      if (!allowedRoles.has(user.userRole)) {
        return c.json(
          {
            code: 'role_forbidden',
            role: user.userRole,
            allowed: [...allowedRoles],
            error: `Requires role ${[...allowedRoles].join(' or ')} (signed in as ${user.userRole || 'unknown'})`,
          },
          403,
        );
      }
      return c.json({ ...sessions.issue(user), user });
    })
    .route('/api', api);
}
