import { describe, expect, it } from 'vitest';
import type { ProviderConfig } from '../../domain/model.js';
import { ApplyService, type ApplyOptions } from '../apply.service.js';
import { FakeLitellm, HOUR, MemoryStore, NOW, fakeAdapter, provider, report } from './fakes.js';

const options: ApplyOptions = {
  modelPrefix: 'free/',
  groupName: '',
  health: { intervalMs: 24 * HOUR, failThreshold: 2 },
  discoveryMaxAgeMs: 24 * HOUR,
};

function setup(opts: { providers?: ProviderConfig[]; options?: ApplyOptions } = {}) {
  const store = new MemoryStore(opts.providers ?? [provider()]);
  const litellm = new FakeLitellm();
  let now = NOW;
  const service = new ApplyService(
    store,
    litellm,
    [fakeAdapter('groq').adapter, fakeAdapter('openrouter').adapter],
    opts.options ?? options,
    () => now,
  );
  return {
    store,
    litellm,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
      // 模擬 discover 持續更新，避免清單過期
      store.providers = store.providers.map((p) => ({ ...p, lastDiscoveredAt: now.toISOString() }));
    },
    run: async (dryRun = false) => {
      const r = report('apply', dryRun);
      await service.run(r);
      return r;
    },
  };
}

describe('ApplyService', () => {
  it('供應商換了具名憑證：既有 deployment 換成新憑證並立即重新健康檢查', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' }, { modelId: 'b' });
    litellm.credentials = ['groq', 'Groq-new'];
    await run();
    expect(litellm.deployments.map((d) => d.credentialName)).toEqual(['groq', 'groq']);
    litellm.healthCheck.mockClear();

    // 同一天內本來不需要再檢查，但憑證換了就要
    store.providers = store.providers.map((p) => ({ ...p, credentialName: 'Groq-new' }));
    const r = await run();

    expect(litellm.names()).toEqual(['free/a', 'free/b']);
    expect(litellm.deployments.every((d) => d.credentialName === 'Groq-new')).toBe(true);
    expect(litellm.healthCheck).toHaveBeenCalledTimes(2);
    expect(r.removed.sort()).toEqual(['free/a|groq/a', 'free/b|groq/b']);
    expect(r.added.sort()).toEqual(['free/a|groq/a', 'free/b|groq/b']);
    expect(r.errors).toEqual([]);
  });

  it('新憑證健康檢查沒過的模型會被撤回；試跑只列出會換掉的模型，不動 LiteLLM', async () => {
    const { store, litellm, run } = setup({ options: { ...options, health: { ...options.health, failThreshold: 1 } } });
    store.add({ modelId: 'a' });
    litellm.credentials = ['groq', 'bad'];
    await run();

    store.providers = store.providers.map((p) => ({ ...p, credentialName: 'bad' }));
    const dry = await run(true);
    expect(dry.removed).toEqual(['free/a|groq/a']);
    expect(dry.added).toEqual(['free/a|groq/a']);
    expect(litellm.deployments.map((d) => d.credentialName)).toEqual(['groq']);
    expect(litellm.remove).not.toHaveBeenCalled();

    litellm.health.set('groq/a', { kind: 'failed', message: '401 invalid api key' });
    const r = await run();
    expect(litellm.deployments).toEqual([]);
    expect(store.get('a')).toMatchObject({ status: 'unhealthy', lastError: expect.stringContaining('401') });
    expect(r.removed).toEqual(['free/a|groq/a']);
  });

  it('listed 模型試探加入並經 LiteLLM 健康檢查通過後保留，引用具名憑證', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' }, { modelId: 'b' });

    const r = await run();

    expect(litellm.names()).toEqual(['free/a', 'free/b']);
    expect(litellm.deployments.every((d) => d.credentialName === 'groq')).toBe(true);
    expect(litellm.healthCheck).toHaveBeenCalledTimes(2);
    expect(store.get('a')).toMatchObject({ status: 'active', failCount: 0 });
    expect(r.added.sort()).toEqual(['free/a|groq/a', 'free/b|groq/b']);
    expect(r.providers.groq).toEqual({ active: 2 });
  });

  it('LiteLLM 名稱用短名稱；不同供應商的同名模型合成同一組，但各自是獨立 deployment', async () => {
    const { store, litellm, run } = setup({
      providers: [provider(), provider({ id: 'p2', name: 'openrouter', credentialName: 'openrouter' })],
      options: { ...options, modelPrefix: '' },
    });
    store.add(
      { modelId: 'openai/gpt-oss-120b' },
      { id: 'm2', provider: 'openrouter', modelId: 'openai/gpt-oss-120b:free' },
      { id: 'm3', provider: 'openrouter', modelId: '~google/gemma-4-31b-it:free' },
    );

    const r = await run();

    expect(litellm.names().sort()).toEqual(['gemma-4-31b-it', 'gpt-oss-120b', 'gpt-oss-120b']);
    expect(r.added.sort()).toEqual([
      'gemma-4-31b-it|openrouter/~google/gemma-4-31b-it:free',
      'gpt-oss-120b|groq/openai/gpt-oss-120b',
      'gpt-oss-120b|openrouter/openai/gpt-oss-120b:free',
    ]);

    // 再跑一次：名稱相同不會被當成重複而刪掉
    const again = await run();
    expect(again.removed).toEqual([]);
    expect(litellm.names()).toHaveLength(3);
  });

  it('只寫入健康相關欄位，不動 listed / lastSeen / pinned / blocked', async () => {
    const { store, run } = setup();
    store.add({ modelId: 'a', lastSeen: '2026-12-21T00:00:00.000Z' });
    await run();
    const [, fields] = store.updateHealth.mock.calls[0];
    expect(Object.keys(fields).sort()).toEqual(['failCount', 'lastChecked', 'lastError', 'status']);
    expect(store.updateDiscovery).not.toHaveBeenCalled();
  });

  it('健康檢查沒通過的試探會撤回，列在 rejected', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'good' }, { modelId: 'bad' });
    litellm.health.set('groq/bad', { kind: 'failed', message: 'model decommissioned' });

    const r = await run();

    expect(litellm.names()).toEqual(['free/good']);
    expect(r.rejected).toEqual(['free/bad|groq/bad']);
    expect(r.removed).toEqual([]);
    expect(store.get('bad')).toMatchObject({ status: 'unhealthy', lastError: 'model decommissioned' });
  });

  it('unhealthy 模型在間隔內不重新試探', async () => {
    const { store, litellm, run, advance } = setup();
    store.add({ modelId: 'bad' });
    litellm.health.set('groq/bad', { kind: 'failed', message: 'down' });
    await run();
    advance(6 * HOUR);
    await run();
    expect(litellm.add).toHaveBeenCalledTimes(1);

    advance(24 * HOUR);
    litellm.health.delete('groq/bad');
    await run();
    expect(litellm.names()).toEqual(['free/bad']);
  });

  it('被限流的新模型暫不加入，下次再試', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'busy' });
    litellm.health.set('groq/busy', { kind: 'rate_limited', message: '429' });
    await run();
    expect(litellm.names()).toEqual([]);
    expect(store.get('busy')?.status).toBe('discovered');

    litellm.health.delete('groq/busy');
    await run();
    expect(litellm.names()).toEqual(['free/busy']);
  });

  it('listed=false 的模型立即移除，狀態轉為 removed', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' }, { modelId: 'b' });
    await run();

    store.models = store.models.map((m) => (m.modelId === 'b' ? { ...m, listed: false } : m));
    const r = await run();

    expect(litellm.names()).toEqual(['free/a']);
    expect(r.removed).toEqual(['free/b|groq/b']);
    expect(store.get('b')?.status).toBe('removed');
  });

  it('removed 的模型重新出現在清單上時會再試探', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a', listed: true, status: 'removed', lastChecked: NOW.toISOString() });
    await run();
    expect(litellm.names()).toEqual(['free/a']);
  });

  it('active 模型在間隔內不重複檢查；失敗後下次立即複查，連續失敗達門檻才移除', async () => {
    const { store, litellm, run, advance } = setup();
    store.add({ modelId: 'a' });
    await run();
    advance(HOUR);
    await run();
    expect(litellm.healthCheck).toHaveBeenCalledTimes(1);

    litellm.health.set('groq/a', { kind: 'failed', message: 'down' });
    advance(25 * HOUR);
    await run();
    expect(litellm.names()).toEqual(['free/a']);
    advance(HOUR);
    await run();
    expect(litellm.names()).toEqual([]);
    expect(litellm.add).toHaveBeenCalledTimes(1);
  });

  describe('凍結：不刪除既有 deployment，只回報錯誤', () => {
    const cases: [string, Partial<ProviderConfig>, string][] = [
      ['找不到具名憑證', { credentialName: 'my-groq' }, 'my-groq'],
      ['最近一次取得清單失敗', { lastDiscoveryError: 'HTTP 503' }, 'HTTP 503'],
      ['從未取得清單', { lastDiscoveredAt: null }, 'discover'],
      ['清單過期', { lastDiscoveredAt: new Date(NOW.getTime() - 25 * HOUR).toISOString() }, '24 小時'],
    ];
    it.each(cases)('%s', async (_label, overrides, expected) => {
      const { store, litellm, run } = setup({ providers: [provider(overrides)] });
      store.add({ modelId: 'a', listed: false });
      litellm.deployments.push({ id: 'x', key: 'free/a|groq/a', provider: 'groq', modelName: 'free/a', litellmModel: 'groq/a', credentialName: 'groq' });

      const r = await run();

      expect(r.providers.groq.error).toContain(expected);
      expect(litellm.deployments).toHaveLength(1);
      expect(litellm.healthCheck).not.toHaveBeenCalled();
      expect(store.updateHealth).not.toHaveBeenCalled();
    });
  });

  it('manual 模式不檢查清單新舊，只同步 pinned', async () => {
    const { store, litellm, run } = setup({
      providers: [provider({ mode: 'manual', lastDiscoveredAt: null })],
    });
    store.add({ modelId: 'chosen', pinned: true, listed: false }, { modelId: 'listed-only', listed: true });
    await run();
    expect(litellm.names()).toEqual(['free/chosen']);
  });

  it('pinned 模型即使不在清單上也同步，blocked 模型永遠不同步', async () => {
    const { store, litellm, run } = setup();
    store.add(
      { modelId: 'a' },
      { modelId: 'pinned-one', pinned: true, listed: false },
      { modelId: 'b', blocked: true, status: 'active' },
    );
    await run();
    expect(litellm.names()).toEqual(['free/a', 'free/pinned-one']);
  });

  it('停用供應商會移除它的 deployment', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' });
    await run();
    store.providers = [provider({ enabled: false })];
    await run();
    expect(litellm.names()).toEqual([]);
  });

  it('關閉健康檢查時直接加入', async () => {
    const { store, litellm, run } = setup({ providers: [provider({ healthcheck: false })] });
    store.add({ modelId: 'a' });
    await run();
    expect(litellm.healthCheck).not.toHaveBeenCalled();
    expect(litellm.names()).toEqual(['free/a']);
  });

  it('設定 groupName 時，通過健康檢查後才加入 model group', async () => {
    const { store, litellm, run } = setup({ options: { ...options, groupName: 'free-chat' } });
    store.add({ modelId: 'a' }, { modelId: 'bad' });
    litellm.health.set('groq/bad', { kind: 'failed', message: 'x' });
    await run();
    expect(litellm.names()).toEqual(['free-chat', 'free/a']);
  });

  it('dryRun 不改動 LiteLLM、不寫入 models、不做健康檢查，但列出候選', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' });
    const r = await run(true);
    expect(r.added).toEqual(['free/a|groq/a']);
    expect(litellm.add).not.toHaveBeenCalled();
    expect(litellm.healthCheck).not.toHaveBeenCalled();
    expect(store.updateHealth).not.toHaveBeenCalled();
  });

  it('dryRun 時已上線且需要複查的模型不會重複列入新增', async () => {
    const { store, litellm, run, advance } = setup();
    store.add({ modelId: 'a' });
    await run();
    advance(25 * HOUR);
    const r = await run(true);
    expect(r.added).toEqual([]);
    expect(litellm.names()).toEqual(['free/a']);
  });

  it('LiteLLM 連不上時拋出錯誤，不寫入任何狀態', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' });
    litellm.listManaged.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(run()).rejects.toThrow('ECONNREFUSED');
    expect(store.updateHealth).not.toHaveBeenCalled();
  });

  it('試探加入失敗時記錄錯誤，模型維持 discovered', async () => {
    const { store, litellm, run } = setup();
    store.add({ modelId: 'a' }, { modelId: 'b' });
    litellm.add.mockRejectedValueOnce(new Error('HTTP 500'));
    const r = await run();
    expect(r.added).toHaveLength(1);
    expect(r.errors[0]).toContain('HTTP 500');
    expect(store.models.filter((m) => m.status === 'discovered')).toHaveLength(1);
  });
});
