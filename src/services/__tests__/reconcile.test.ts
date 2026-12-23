import { describe, expect, it } from 'vitest';
import type {
  DeploymentSpec,
  ManagedDeployment,
  TrackedModel,
} from '../../domain/model.js';
import {
  applyHealthResult,
  matchesPatterns,
  needsHealthCheck,
  reconcile,
} from '../reconcile.js';

const spec = (key: string, provider = 'groq'): DeploymentSpec => ({
  key,
  provider,
  modelId: key,
  modelName: key,
  litellmModel: key,
  credentialName: 'groq',
});

const dep = (id: string, key: string, provider = 'groq'): ManagedDeployment => ({
  id,
  key,
  provider,
  modelName: key,
  litellmModel: key,
  credentialName: provider,
});

const model = (overrides: Partial<TrackedModel> = {}): TrackedModel => ({
  id: 'r1',
  provider: 'groq',
  modelId: 'm',
  listed: true,
  modality: 'text->text',
  pinned: false,
  blocked: false,
  status: 'active',
  contextLength: null,
  failCount: 0,
  lastSeen: null,
  lastChecked: '2026-12-22T00:00:00.000Z',
  lastError: '',
  ...overrides,
});

const policy = { intervalMs: 24 * 3_600_000, failThreshold: 2 };
const now = new Date('2026-12-22T06:00:00.000Z');

describe('reconcile', () => {
  it('新增缺少的、刪除多餘的、保留已存在的', () => {
    const plan = reconcile(
      [spec('a'), spec('b')],
      [dep('1', 'b'), dep('2', 'c')],
      new Set(),
    );
    expect(plan.toAdd.map((s) => s.key)).toEqual(['a']);
    expect(plan.toRemove.map((d) => d.id)).toEqual(['2']);
  });

  it('凍結的供應商不刪除現有 deployment', () => {
    const plan = reconcile([], [dep('1', 'x', 'openrouter'), dep('2', 'y', 'groq')], new Set(['openrouter']));
    expect(plan.toRemove.map((d) => d.id)).toEqual(['2']);
  });

  it('重複的 deployment 只保留第一個', () => {
    const plan = reconcile([spec('a')], [dep('1', 'a'), dep('2', 'a')], new Set());
    expect(plan.toAdd).toEqual([]);
    expect(plan.toRemove.map((d) => d.id)).toEqual(['2']);
  });
});

describe('matchesPatterns', () => {
  it('空的規則不過濾', () => {
    expect(matchesPatterns('whisper-large', { includePattern: '', excludePattern: '' })).toBe(true);
  });

  it('exclude 不分大小寫', () => {
    expect(matchesPatterns('Whisper-Large', { includePattern: '', excludePattern: 'whisper|tts' })).toBe(false);
  });

  it('include 有設定時只保留符合的', () => {
    const p = { includePattern: '^meta-llama/', excludePattern: '' };
    expect(matchesPatterns('meta-llama/llama-3:free', p)).toBe(true);
    expect(matchesPatterns('google/gemma:free', p)).toBe(false);
  });

  it('無效的正規表示式會拋出錯誤', () => {
    expect(() => matchesPatterns('x', { includePattern: '(', excludePattern: '' })).toThrow();
  });
});

describe('needsHealthCheck', () => {
  it('剛探索到的一律要檢查', () => {
    expect(needsHealthCheck(model({ status: 'discovered' }), policy, now)).toBe(true);
  });

  it('unhealthy 在間隔內不檢查，超過間隔才重試', () => {
    expect(needsHealthCheck(model({ status: 'unhealthy' }), policy, now)).toBe(false);
    expect(needsHealthCheck(model({ status: 'unhealthy' }), policy, new Date('2026-12-23T00:00:00.000Z'))).toBe(true);
  });

  it('active 但上次失敗過，立即複查', () => {
    expect(needsHealthCheck(model({ failCount: 1 }), policy, now)).toBe(true);
  });

  it('active 且在間隔內不檢查，超過間隔要檢查', () => {
    expect(needsHealthCheck(model(), policy, now)).toBe(false);
    expect(needsHealthCheck(model(), policy, new Date('2026-12-23T00:00:00.000Z'))).toBe(true);
  });

  it('從未檢查過要檢查', () => {
    expect(needsHealthCheck(model({ lastChecked: null }), policy, now)).toBe(true);
  });
});

describe('applyHealthResult', () => {
  it('ok → active 並清除失敗計數', () => {
    const m = applyHealthResult(model({ status: 'unhealthy', failCount: 3, lastError: 'x' }), { kind: 'ok' }, policy, now);
    expect(m).toMatchObject({ status: 'active', failCount: 0, lastError: '', lastChecked: now.toISOString() });
  });

  it('active 第一次失敗仍維持 active，達門檻才轉 unhealthy', () => {
    const once = applyHealthResult(model(), { kind: 'failed', message: 'boom' }, policy, now);
    expect(once).toMatchObject({ status: 'active', failCount: 1, lastError: 'boom' });
    const twice = applyHealthResult(once, { kind: 'failed', message: 'boom' }, policy, now);
    expect(twice.status).toBe('unhealthy');
  });

  it('新模型失敗直接 unhealthy', () => {
    const m = applyHealthResult(model({ status: 'discovered', lastChecked: null }), { kind: 'failed', message: 'x' }, policy, now);
    expect(m.status).toBe('unhealthy');
  });

  it('rate_limited 不改變狀態也不更新 lastChecked', () => {
    const before = model({ status: 'discovered', lastChecked: null });
    const m = applyHealthResult(before, { kind: 'rate_limited', message: 'slow down' }, policy, now);
    expect(m.status).toBe('discovered');
    expect(m.lastChecked).toBeNull();
    expect(m.lastError).toContain('slow down');
  });
});
