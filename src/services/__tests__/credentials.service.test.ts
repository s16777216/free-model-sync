import { describe, expect, it, vi } from 'vitest';
import { CredentialsService } from '../credentials.service.js';
import { MemoryStore, provider } from './fakes.js';

const logger = () => ({ info: vi.fn(), error: vi.fn() });

describe('CredentialsService', () => {
  it('列出 LiteLLM 的憑證名稱（去重、排序），短時間內用快取', async () => {
    let now = 0;
    const litellm = { listCredentials: vi.fn(async () => ['b', 'a', 'b']) };
    const service = new CredentialsService(new MemoryStore(), litellm, logger(), 15_000, () => now);

    expect(await service.list()).toEqual({ available: true, names: ['a', 'b'], error: '' });
    now = 10_000;
    await service.list();
    expect(litellm.listCredentials).toHaveBeenCalledTimes(1);
    now = 16_000;
    await service.list();
    expect(litellm.listCredentials).toHaveBeenCalledTimes(2);
    // fresh 一定重新讀取
    await service.list(true);
    expect(litellm.listCredentials).toHaveBeenCalledTimes(3);
  });

  it('LiteLLM 連不上時回報錯誤，不拋出', async () => {
    const litellm = { listCredentials: vi.fn(async () => Promise.reject(new Error('ECONNREFUSED'))) };
    const service = new CredentialsService(new MemoryStore(), litellm, logger());
    expect(await service.list()).toEqual({ available: false, names: [], error: 'ECONNREFUSED' });
  });

  it('改用存在的憑證：只寫名稱，並記錄是誰改的', async () => {
    const store = new MemoryStore([provider({ credentialName: 'old' })]);
    const log = logger();
    const service = new CredentialsService(store, { listCredentials: async () => ['old', 'Groq'] }, log);

    expect(await service.setProviderCredential('groq', 'Groq', 'admin')).toEqual({
      ok: true,
      provider: 'groq',
      credentialName: 'Groq',
    });
    expect(store.providers[0].credentialName).toBe('Groq');
    expect(log.info).toHaveBeenCalledWith('Provider credential changed', {
      provider: 'groq',
      from: 'old',
      to: 'Groq',
      userId: 'admin',
    });

    // 選同一個不會再寫一次
    await service.setProviderCredential('groq', 'Groq');
    expect(store.updateProviderCredential).toHaveBeenCalledTimes(1);
  });

  it('拒絕不存在的供應商、不存在的憑證，以及 LiteLLM 連不上的情況', async () => {
    const store = new MemoryStore([provider()]);
    const ok = new CredentialsService(store, { listCredentials: async () => ['groq'] }, logger());
    expect(await ok.setProviderCredential('nope', 'groq')).toMatchObject({ ok: false, code: 'provider_not_found' });
    expect(await ok.setProviderCredential('groq', 'typo')).toMatchObject({ ok: false, code: 'credential_not_found' });

    const down = new CredentialsService(store, { listCredentials: () => Promise.reject(new Error('down')) }, logger());
    expect(await down.setProviderCredential('groq', 'groq')).toMatchObject({ ok: false, code: 'litellm_unavailable' });
    expect(store.updateProviderCredential).not.toHaveBeenCalled();
  });

  it('寫入前一定重新讀取憑證清單，不會選到剛被刪掉的憑證', async () => {
    let names = ['a', 'b'];
    const service = new CredentialsService(new MemoryStore([provider()]), { listCredentials: async () => names }, logger());
    await service.list();
    names = ['a'];
    expect(await service.setProviderCredential('groq', 'b')).toMatchObject({ ok: false, code: 'credential_not_found' });
  });
});
