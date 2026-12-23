import { createCipheriv, createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createPluginApp, type PluginOptions, type PluginServices } from '../app.js';
import { pluginOptionsFromEnv } from '../config.js';
import { decryptFernet, parseFernetKey } from '../fernet.js';
import { SessionTokens, verifySessionClaim } from '../session.js';
import { memoryAssets } from '../static.js';

/** 跟 LiteLLM（Python cryptography）一樣產生 Fernet token */
function encryptFernet(key: Buffer, plaintext: string, timestamp: number): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-128-cbc', key.subarray(16), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const ts = Buffer.alloc(8);
  ts.writeBigUInt64BE(BigInt(timestamp));
  const body = Buffer.concat([Buffer.from([0x80]), ts, iv, ciphertext]);
  const mac = createHmac('sha256', key.subarray(0, 16)).update(body).digest();
  // Python 的 urlsafe_b64encode 會補 =
  return Buffer.concat([body, mac]).toString('base64');
}

/** LiteLLM 的推導方式：urlsafe_b64encode(HMAC-SHA256(LITELLM_SALT_KEY, plugin_name)) */
const deriveKey = (salt: string, name: string) =>
  createHmac('sha256', salt).update(name).digest('base64url');

const SALT = 'test-salt-key';
const NAME = 'free-model-sync';
const KEY_TEXT = deriveKey(SALT, NAME);
const KEY = parseFernetKey(KEY_TEXT);
const NOW = 1_800_000_000;

const claimFor = (
  payload: Record<string, unknown>,
  { key = KEY, timestamp = NOW }: { key?: Buffer; timestamp?: number } = {},
) =>
  encryptFernet(
    key,
    JSON.stringify({ plugin: NAME, user_id: 'admin', user_role: 'proxy_admin', exp: timestamp + 30, ...payload }),
    timestamp,
  );

describe('Fernet', () => {
  it('能解開規格的測試向量', () => {
    // https://github.com/fernet/spec 的 verify.json
    const key = parseFernetKey('cw_0x689RpI-jtRR7oE8h_eQsKImvJapLeSbXpwF4e4=');
    const token =
      'gAAAAAAdwJ6wAAECAwQFBgcICQoLDA0ODy021cpGVWKZ_eEwCGM4BLLF_5CV9dOPmrhuVUPgJobwOz7JcbmrR64jVmpU4IwqDA==';
    const now = Date.parse('1985-10-26T01:20:01-07:00') / 1000;
    expect(decryptFernet(token, key, 60, now).toString()).toBe('hello');
  });

  it('過期、竄改或金鑰錯誤時拒絕', () => {
    const token = encryptFernet(KEY, 'x', NOW);
    expect(decryptFernet(token, KEY, 30, NOW + 30).toString()).toBe('x');
    expect(() => decryptFernet(token, KEY, 30, NOW + 31)).toThrow('expired');
    expect(() => decryptFernet(token, KEY, 30, NOW - 61)).toThrow('future');
    expect(() => decryptFernet(token, parseFernetKey(deriveKey('other', NAME)), 30, NOW)).toThrow();
    const raw = Buffer.from(token, 'base64');
    raw[30] ^= 1;
    expect(() => decryptFernet(raw.toString('base64'), KEY, 30, NOW)).toThrow('Invalid');
    expect(() => decryptFernet('not-a-token', KEY, 30, NOW)).toThrow('Invalid');
  });

  it('金鑰必須是 32 bytes', () => {
    expect(() => parseFernetKey('short')).toThrow('32 bytes');
    // 有沒有補 = 都接受
    expect(parseFernetKey(`${KEY_TEXT}=`).equals(KEY)).toBe(true);
  });
});

describe('verifySessionClaim', () => {
  it('解出使用者身分', () => {
    expect(verifySessionClaim(claimFor({}), NAME, KEY, NOW)).toEqual({
      userId: 'admin',
      userRole: 'proxy_admin',
    });
  });

  it('拒絕給其他 plugin 的 claim', () => {
    const otherKey = parseFernetKey(deriveKey(SALT, 'other'));
    expect(() =>
      verifySessionClaim(claimFor({ plugin: 'other' }, { key: otherKey }), NAME, KEY, NOW),
    ).toThrow();
    // 用自己的金鑰加密但 audience 不對
    expect(() => verifySessionClaim(claimFor({ plugin: 'other' }), NAME, KEY, NOW)).toThrow(
      'another plugin',
    );
  });

  it('拒絕過期的 claim', () => {
    expect(() => verifySessionClaim(claimFor({}), NAME, KEY, NOW + 31)).toThrow();
    expect(() => verifySessionClaim(claimFor({ exp: NOW - 1 }), NAME, KEY, NOW)).toThrow('expired');
  });
});

describe('SessionTokens', () => {
  it('發出的 token 可以驗證，過期或竄改就失效', () => {
    let now = NOW;
    const tokens = new SessionTokens(60, randomBytes(32), () => now);
    const { token, expiresAt } = tokens.issue({ userId: 'u', userRole: 'proxy_admin' });
    expect(expiresAt).toBe(NOW + 60);
    expect(tokens.verify(token)).toEqual({ userId: 'u', userRole: 'proxy_admin' });
    expect(tokens.verify(`${token}x`)).toBeNull();
    expect(new SessionTokens(60).verify(token)).toBeNull();
    now = NOW + 61;
    expect(tokens.verify(token)).toBeNull();
  });
});

describe('pluginOptionsFromEnv', () => {
  it('沒有 PLUGIN_AUTH_KEY 時不啟動', () => {
    expect(pluginOptionsFromEnv({})).toBeNull();
  });

  it('讀取設定並套用預設值', () => {
    expect(
      pluginOptionsFromEnv({
        PLUGIN_AUTH_KEY: KEY_TEXT,
        PLUGIN_ALLOWED_ORIGINS: 'http://localhost:4000/, https://litellm.example.com',
      }),
    ).toMatchObject({
      name: 'free-model-sync',
      allowedOrigins: ['http://localhost:4000', 'https://litellm.example.com'],
      allowedRoles: ['proxy_admin'],
      sessionTtlSeconds: 8 * 3600,
    });
    expect(() => pluginOptionsFromEnv({ PLUGIN_AUTH_KEY: 'bad' })).toThrow('32 bytes');
  });
});

describe('plugin app', () => {
  const options: PluginOptions = {
    name: NAME,
    displayName: 'Free Model Sync',
    version: '0.1.0',
    authKey: KEY,
    allowedOrigins: ['http://localhost:4000'],
    allowedRoles: ['proxy_admin'],
    sessionTtlSeconds: 3600,
  };

  function setup(startResult = true) {
    const services = {
      logger: { info: vi.fn(), error: vi.fn() },
      jobs: {
        start: vi.fn().mockReturnValue(startResult),
        status: vi.fn().mockReturnValue({ running: startResult ? null : 'apply', last: {} }),
      },
      status: {
        overview: vi
          .fn()
          .mockResolvedValue({ generatedAt: '2026-01-01T00:00:00.000Z', running: null, providers: [], models: [], runs: [] }),
      },
      credentials: {
        setProviderCredential: vi.fn(async (provider: string, credentialName: string) =>
          provider === 'nope'
            ? { ok: false as const, code: 'provider_not_found' as const, error: 'Unknown provider: nope' }
            : credentialName === 'missing'
              ? { ok: false as const, code: 'credential_not_found' as const, error: 'no such credential' }
              : { ok: true as const, provider, credentialName },
        ),
      },
      providerSettings: {
        setEnabled: vi.fn(async (provider: string, enabled: boolean) =>
          provider === 'nope'
            ? { ok: false as const, code: 'provider_not_found' as const, error: 'Unknown provider: nope' }
            : { ok: true as const, provider, enabled },
        ),
      },
      scheduler: {
        preview: vi.fn((cron: string) =>
          cron === 'bad'
            ? { ok: false as const, field: 'cron' as const, reason: 'invalid' as const, error: 'Invalid cron expression' }
            : { ok: true as const, next: ['2026-12-23T20:00:00.000Z'] },
        ),
        update: vi.fn(async (input: { enabled: boolean; cron: string; timezone: string }) =>
          input.cron === 'bad'
            ? { ok: false as const, code: 'schedule_invalid' as const, field: 'cron' as const, reason: 'invalid' as const, error: 'Invalid cron expression' }
            : { ok: true as const, schedule: { ...input, nextRunAt: null, lastTrigger: null, error: '', updatedAt: null, updatedBy: 'admin' } },
        ),
      },
      assets: memoryAssets({ 'app.js': 'console.log(1)', 'app.css': 'body{}', 'assets/inter-latin-ABC123.woff2': 'font' }),
    } satisfies PluginServices;
    return { services, app: createPluginApp(services, options) };
  }

  const auth = async (app: ReturnType<typeof setup>['app'], claim: string) =>
    app.request('/api/plugin-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_claim: claim }),
    });

  /** 用現在時間產生 claim，換到工作階段 token */
  async function login(app: ReturnType<typeof setup>['app']) {
    const now = Math.floor(Date.now() / 1000);
    const res = await auth(app, claimFor({}, { timestamp: now }));
    expect(res.status).toBe(200);
    return ((await res.json()) as { token: string }).token;
  }

  it('提供頁面，只允許 LiteLLM UI 嵌入', async () => {
    const { app } = setup();
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain('frame-ancestors http://localhost:4000');
    expect(csp).toContain("script-src 'self'");
    const html = await res.text();
    expect(html).toContain('"allowedOrigins":["http://localhost:4000"]');
    expect(html).toContain('<script src="app.js" defer></script>');
    expect(csp).toContain("font-src 'self'");
  });

  it('提供打包好的前端：app.js / app.css 每次確認，assets 長期快取，其他路徑 404', async () => {
    const { app } = setup();
    const js = await app.request('/app.js');
    expect(js.headers.get('Content-Type')).toContain('javascript');
    expect(js.headers.get('Cache-Control')).toBe('no-cache');
    expect(await js.text()).toBe('console.log(1)');
    expect((await app.request('/app.css')).headers.get('Content-Type')).toContain('text/css');
    const font = await app.request('/assets/inter-latin-ABC123.woff2');
    expect(font.headers.get('Content-Type')).toBe('font/woff2');
    expect(font.headers.get('Cache-Control')).toContain('immutable');
    expect((await app.request('/assets/missing-X.woff2')).status).toBe(404);
    expect((await app.request('/assets/..%2Fapp.js')).status).toBe(404);
  });

  it('manifest 不需要登入', async () => {
    const { app } = setup();
    const res = await app.request('/api/plugin-manifest');
    expect(await res.json()).toMatchObject({ name: NAME, display_name: 'Free Model Sync', version: '0.1.0' });
  });

  it('claim 正確才發 token；非 proxy_admin 回 403；無效回 401', async () => {
    const { app } = setup();
    const now = Math.floor(Date.now() / 1000);
    const ok = await auth(app, claimFor({}, { timestamp: now }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ user: { userId: 'admin', userRole: 'proxy_admin' } });

    const viewer = await auth(app, claimFor({ user_role: 'internal_user' }, { timestamp: now }));
    expect(viewer.status).toBe(403);
    // 前端依 code 顯示對應語言的訊息
    expect(await viewer.json()).toMatchObject({ code: 'role_forbidden', role: 'internal_user', allowed: ['proxy_admin'] });

    expect((await auth(app, claimFor({}, { timestamp: now - 120 }))).status).toBe(401);
    const bad = await auth(app, 'garbage');
    expect(bad.status).toBe(401);
    expect(await bad.json()).toMatchObject({ code: 'claim_invalid' });
  });

  it('API 需要工作階段 token', async () => {
    const { app, services } = setup();
    const anon = await app.request('/api/overview');
    expect(anon.status).toBe(401);
    expect(await anon.json()).toMatchObject({ code: 'session_invalid' });
    expect(
      (await app.request('/api/overview', { headers: { Authorization: 'Bearer nope' } })).status,
    ).toBe(401);

    const token = await login(app);
    const res = await app.request('/api/overview', { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(services.status.overview).toHaveBeenCalled();
  });

  it('觸發 discover、apply、run', async () => {
    const { app, services } = setup();
    const token = await login(app);
    const post = (path: string, body?: unknown) =>
      app.request(path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    expect((await post('/api/sync/discover')).status).toBe(202);
    expect((await post('/api/sync/apply', { dryRun: true })).status).toBe(202);
    expect((await post('/api/sync/run', {})).status).toBe(202);
    expect(services.jobs.start.mock.calls).toEqual([
      ['discover', { dryRun: false }],
      ['apply', { dryRun: true }],
      ['run', { dryRun: false }],
    ]);
    // 沒登入不能觸發
    expect((await app.request('/api/sync/discover', { method: 'POST' })).status).toBe(401);
  });

  it('已有工作在跑時回 409', async () => {
    const { app } = setup(false);
    const token = await login(app);
    const res = await app.request('/api/sync/discover', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'job_running', running: 'apply' });
  });

  it('更換供應商的具名憑證：需要登入，錯誤對應到 404／422／400', async () => {
    const { app, services } = setup();
    const put = (provider: string, body: unknown, token?: string) =>
      app.request(`/api/providers/${provider}/credential`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    expect((await put('groq', { credentialName: 'Groq' })).status).toBe(401);

    const token = await login(app);
    const ok = await put('groq', { credentialName: '  Groq  ' }, token);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, provider: 'groq', credentialName: 'Groq' });
    // 名稱前後的空白會去掉，並記下是誰改的
    expect(services.credentials.setProviderCredential).toHaveBeenCalledWith('groq', 'Groq', 'admin');

    expect((await put('nope', { credentialName: 'Groq' }, token)).status).toBe(404);
    const missing = await put('groq', { credentialName: 'missing' }, token);
    expect(missing.status).toBe(422);
    expect(await missing.json()).toMatchObject({ code: 'credential_not_found' });
    expect((await put('groq', { credentialName: '' }, token)).status).toBe(400);
  });

  it('啟用／停用供應商：需要登入，enabled 必須是布林值', async () => {
    const { app, services } = setup();
    const put = (provider: string, body: unknown, token?: string) =>
      app.request(`/api/providers/${provider}/enabled`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    expect((await put('groq', { enabled: false })).status).toBe(401);

    const token = await login(app);
    const ok = await put('groq', { enabled: false }, token);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, provider: 'groq', enabled: false });
    expect(services.providerSettings.setEnabled).toHaveBeenCalledWith('groq', false, 'admin');

    expect((await put('nope', { enabled: true }, token)).status).toBe(404);
    expect((await put('groq', { enabled: 'yes' }, token)).status).toBe(400);
  });

  it('修改排程：需要登入，無效時回 422 與原因', async () => {
    const { app, services } = setup();
    const put = (body: unknown, token?: string) =>
      app.request('/api/schedule', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    const body = { enabled: true, cron: '0 4 * * *', timezone: 'Asia/Taipei' };
    expect((await put(body)).status).toBe(401);

    const token = await login(app);
    const ok = await put(body, token);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, schedule: { cron: '0 4 * * *', timezone: 'Asia/Taipei' } });
    expect(services.scheduler.update).toHaveBeenCalledWith(body, 'admin');

    const bad = await put({ ...body, cron: 'bad' }, token);
    expect(bad.status).toBe(422);
    expect(await bad.json()).toMatchObject({ code: 'schedule_invalid', field: 'cron' });
    expect((await put({ enabled: 'yes', cron: '', timezone: '' }, token)).status).toBe(400);

    const preview = (body: unknown, auth = token) =>
      app.request('/api/schedule/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify(body),
      });
    expect(await (await preview({ cron: '0 4 * * *', timezone: 'UTC' })).json()).toEqual({ ok: true, next: ['2026-12-23T20:00:00.000Z'] });
    const invalid = await preview({ cron: 'bad', timezone: 'UTC' });
    expect(invalid.status).toBe(200);
    expect(await invalid.json()).toMatchObject({ ok: false, field: 'cron' });
    expect((await preview({ cron: '0 4 * * *', timezone: 'UTC' }, 'nope')).status).toBe(401);
  });
});
