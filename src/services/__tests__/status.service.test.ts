import { describe, expect, it } from 'vitest';
import { StatusService } from '../status.service.js';
import { MemoryStore, provider, report } from './fakes.js';

describe('StatusService', () => {
  it('彙整供應商的模型數、模型清單與最近的工作', async () => {
    const store = new MemoryStore([provider(), provider({ id: 'p2', name: 'openrouter', enabled: false })]);
    store.add(
      { modelId: 'a', status: 'active' },
      { modelId: 'b', status: 'unhealthy', lastError: 'boom' },
      { modelId: 'c', status: 'removed', listed: false },
      { provider: 'openrouter', modelId: 'x/y:free', status: 'discovered' },
    );
    store.runs.push(report('discover'), { ...report('apply'), runId: 'run2' });

    const overview = await new StatusService(
      store,
      { status: () => ({ running: 'apply', last: {} }) },
      { modelPrefix: 'free/' },
      () => new Date('2026-01-02T03:04:05.000Z'),
    ).overview(1);

    expect(overview.generatedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(overview.running).toBe('apply');
    expect(overview.providers).toEqual([
      expect.objectContaining({
        name: 'groq',
        enabled: true,
        listed: 2,
        counts: { active: 1, discovered: 0, unhealthy: 1, removed: 1 },
      }),
      expect.objectContaining({
        name: 'openrouter',
        enabled: false,
        listed: 1,
        counts: { active: 0, discovered: 1, unhealthy: 0, removed: 0 },
      }),
    ]);
    expect(overview.models.map((m) => m.modelId)).toEqual(['a', 'b', 'c', 'x/y:free']);
    expect(overview.models[1]).toMatchObject({ status: 'unhealthy', lastError: 'boom' });
    // LiteLLM 上的名稱：前綴 + 短名稱
    expect(overview.models[3].name).toBe('free/y');
    // 新的在前，且依 limit 截斷
    expect(overview.runs.map((r) => r.runId)).toEqual(['run2']);
  });
});
