import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { Services } from '../container.js';

function createMockServices(startResult = true) {
  return {
    logger: { info: vi.fn(), error: vi.fn() },
    jobs: {
      start: vi.fn().mockReturnValue(startResult),
      status: vi.fn().mockReturnValue({ running: startResult ? null : 'discover', last: {} }),
    },
    scheduler: { state: vi.fn().mockReturnValue({ enabled: false, nextRunAt: null }) },
  } as unknown as Services;
}

const headers = {
  'Content-Type': 'application/json',
  'X-Webhook-Secret': 'test-secret',
};

const post = (app: ReturnType<typeof createApp>, path: string, body = '{}') =>
  app.request(path, { method: 'POST', headers, body });

describe('Hono App 路由與密鑰驗證', () => {
  it('未設定 INTERNAL_SECRET 時應啟動失敗（fail-fast）', () => {
    expect(() => createApp(createMockServices(), '')).toThrow('INTERNAL_SECRET is required');
  });

  it('缺少或錯誤的 X-Webhook-Secret 應回傳 403', async () => {
    const app = createApp(createMockServices(), 'test-secret');
    expect((await app.request('/health')).status).toBe(403);
    expect(
      (await app.request('/discover', { method: 'POST', headers: { 'X-Webhook-Secret': 'wrong' } })).status,
    ).toBe(403);
  });

  it('/health 帶正確密鑰應回傳 200', async () => {
    const app = createApp(createMockServices(), 'test-secret');
    const res = await app.request('/health', {
      headers: { 'X-Webhook-Secret': 'test-secret', 'X-Request-Id': 'req-1' },
    });
    expect(await res.json()).toEqual({ ok: true, requestId: 'req-1' });
  });

  it('POST /discover 啟動 discover，不需要 body', async () => {
    const services = createMockServices();
    const app = createApp(services, 'test-secret');
    const res = await app.request('/discover', {
      method: 'POST',
      headers: { 'X-Webhook-Secret': 'test-secret' },
    });
    expect(res.status).toBe(202);
    expect(services.jobs.start).toHaveBeenCalledWith('discover', { dryRun: false });
  });

  it('POST /apply 與 /run 傳入 dryRun，預設 false', async () => {
    const services = createMockServices();
    const app = createApp(services, 'test-secret');
    expect((await post(app, '/apply', JSON.stringify({ dryRun: true }))).status).toBe(202);
    expect((await post(app, '/run')).status).toBe(202);
    expect(vi.mocked(services.jobs.start).mock.calls).toEqual([
      ['apply', { dryRun: true }],
      ['run', { dryRun: false }],
    ]);
  });

  it('參數不合法回傳 400', async () => {
    const app = createApp(createMockServices(), 'test-secret');
    expect((await post(app, '/apply', JSON.stringify({ dryRun: 'yes' }))).status).toBe(400);
  });

  it('已有工作在跑時回傳 409 並說明是哪個工作', async () => {
    const app = createApp(createMockServices(false), 'test-secret');
    const res = await post(app, '/apply');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('discover');
  });

  it('GET /status 回傳執行狀態', async () => {
    const app = createApp(createMockServices(), 'test-secret');
    const res = await app.request('/status', { headers });
    expect(await res.json()).toEqual({ running: null, last: {}, schedule: { enabled: false, nextRunAt: null } });
  });
});
