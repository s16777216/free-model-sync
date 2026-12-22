import { describe, expect, it } from 'vitest';
import { DiscoveryService } from '../discovery.service.js';
import { HOUR, MemoryStore, NOW, fakeAdapter, provider, report } from './fakes.js';

function setup(models: string[], providers = [provider({ lastDiscoveredAt: null })]) {
  const store = new MemoryStore(providers);
  const { adapter, state } = fakeAdapter('groq', models);
  let now = NOW;
  const service = new DiscoveryService(store, [adapter], () => now);
  return {
    store,
    adapter,
    state,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    run: async () => {
      const r = report('discover');
      await service.run(r);
      return r;
    },
  };
}

describe('DiscoveryService', () => {
  it('新模型建立紀錄（listed、discovered），並記錄供應商的取得時間', async () => {
    const { store, run } = setup(['a', 'b']);
    const r = await run();

    expect(store.models.map((m) => [m.modelId, m.listed, m.status, m.contextLength])).toEqual([
      ['a', true, 'discovered', 8192],
      ['b', true, 'discovered', 8192],
    ]);
    expect(r.newlyListed).toEqual(['groq/a', 'groq/b']);
    expect(r.providers.groq).toEqual({ listed: 2 });
    expect(store.providers[0]).toMatchObject({
      lastDiscoveredAt: NOW.toISOString(),
      lastDiscoveryError: '',
    });
  });

  it('從清單消失的模型標為 listed=false，不改健康狀態', async () => {
    const { store, state, run } = setup(['a', 'b']);
    await run();
    store.models = store.models.map((m) => ({ ...m, status: 'active' }));

    state.models = ['a'];
    const r = await run();

    expect(r.delisted).toEqual(['groq/b']);
    expect(store.get('b')).toMatchObject({ listed: false, status: 'active' });
    expect(store.updateHealth).not.toHaveBeenCalled();
  });

  it('重新出現在清單上的模型列入 newlyListed，已在清單上的只更新 lastSeen', async () => {
    const { store, state, run, advance } = setup(['a', 'b']);
    await run();
    state.models = ['a'];
    await run();

    advance(HOUR);
    state.models = ['a', 'b'];
    const r = await run();

    expect(r.newlyListed).toEqual(['groq/b']);
    expect(store.get('a')?.lastSeen).toBe(new Date(NOW.getTime() + HOUR).toISOString());
    expect(store.createModel).toHaveBeenCalledTimes(2);
  });

  it('依 include / exclude 過濾；被排除的既有模型視為從清單消失', async () => {
    const { store, run } = setup(['llama-a', 'whisper-large-v3']);
    await run();
    store.providers = [provider({ excludePattern: 'whisper' })];
    const r = await run();
    expect(r.delisted).toEqual(['groq/whisper-large-v3']);
    expect(r.providers.groq).toEqual({ listed: 1 });
  });

  it('依模型類型白名單過濾，記錄類型，並依類型統計略過的數量', async () => {
    const { store, run } = setup([
      'chat@text->text',
      'vision@text+image->text',
      'omni@text+image+video->text',
      'music@text+audio->text+audio',
      'music2@text+audio->text+audio',
      'tts@text->audio',
    ]);
    const r = await run();
    expect(store.models.map((m) => [m.modelId, m.modality])).toEqual([
      ['chat', 'text->text'],
      ['vision', 'text+image->text'],
      ['omni', 'text+image+video->text'],
    ]);
    expect(r.providers.groq).toEqual({
      listed: 3,
      skippedByModality: { 'text+audio->text+audio': 2, 'text->audio': 1 },
    });
  });

  it('白名單縮小後，不再符合的既有模型視為從清單消失', async () => {
    const { store, run } = setup(['chat@text->text', 'vision@text+image->text']);
    await run();
    store.providers = [provider({ allowedModalities: ['text+image->text'] })];
    const r = await run();
    expect(r.delisted).toEqual(['groq/chat']);
    expect(store.get('vision')?.listed).toBe(true);
  });

  it('白名單格式錯誤時記錄為該供應商的錯誤，不改動模型', async () => {
    const { store, run } = setup(['chat']);
    await run();
    store.providers = [provider({ allowedModalities: ['text'] })];
    const r = await run();
    expect(r.errors[0]).toContain('格式錯誤');
    expect(store.get('chat')?.listed).toBe(true);
  });

  it('清單失敗時記錄錯誤、保留上次成功時間，不改動任何模型', async () => {
    const { store, state, run } = setup(['a']);
    await run();
    state.listError = new Error('HTTP 503');

    const r = await run();

    expect(r.errors).toEqual(['[groq] HTTP 503']);
    expect(store.providers[0]).toMatchObject({
      lastDiscoveredAt: NOW.toISOString(),
      lastDiscoveryError: 'HTTP 503',
    });
    expect(store.get('a')?.listed).toBe(true);
  });

  it('下次成功時清除錯誤', async () => {
    const { store, state, run } = setup(['a']);
    state.listError = new Error('boom');
    await run();
    state.listError = null;
    await run();
    expect(store.providers[0].lastDiscoveryError).toBe('');
  });

  it('略過停用與 manual 模式的供應商；沒有 adapter 的記錄錯誤', async () => {
    const { store, adapter, run } = setup(['a'], [
      provider({ enabled: false }),
      provider({ id: 'p2', name: 'groq', mode: 'manual' }),
      provider({ id: 'p3', name: 'other' }),
    ]);
    const r = await run();
    expect(adapter.listFreeModels).not.toHaveBeenCalled();
    expect(r.errors).toEqual(['[other] 沒有對應的 adapter（尚未實作）']);
    expect(store.providers.find((p) => p.id === 'p3')?.lastDiscoveryError).toContain('adapter');
  });
});
