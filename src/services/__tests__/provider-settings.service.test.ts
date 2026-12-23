import { describe, expect, it, vi } from 'vitest';
import { ProviderSettingsService } from '../provider-settings.service.js';
import { MemoryStore, provider } from './fakes.js';

const logger = () => ({ info: vi.fn(), error: vi.fn() });

describe('ProviderSettingsService', () => {
  it('啟用／停用供應商，並記錄是誰改的', async () => {
    const store = new MemoryStore([provider({ enabled: true })]);
    const log = logger();
    const service = new ProviderSettingsService(store, log);

    expect(await service.setEnabled('groq', false, 'admin')).toEqual({ ok: true, provider: 'groq', enabled: false });
    expect(store.providers[0].enabled).toBe(false);
    expect(log.info).toHaveBeenCalledWith('Provider disabled', { provider: 'groq', userId: 'admin' });

    await service.setEnabled('groq', true, 'admin');
    expect(store.providers[0].enabled).toBe(true);
    expect(log.info).toHaveBeenLastCalledWith('Provider enabled', { provider: 'groq', userId: 'admin' });
  });

  it('狀態沒變就不寫入；不存在的供應商回報錯誤', async () => {
    const store = new MemoryStore([provider({ enabled: true })]);
    const service = new ProviderSettingsService(store, logger());
    await service.setEnabled('groq', true);
    expect(store.updateProviderEnabled).not.toHaveBeenCalled();
    expect(await service.setEnabled('nope', true)).toMatchObject({ ok: false, code: 'provider_not_found' });
  });
});
