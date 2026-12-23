import { afterEach, describe, expect, it } from 'vitest';
import type { SyncRunRecord } from '../../../domain/model.js';
import {
  computeStats,
  filterModels,
  groupRuns,
  lastSync,
  paginate,
  providerFailureTimes,
  runningRecord,
  splitDeploymentKey,
  splitListedKey,
  type ModelOverview,
  type Overview,
  type ProviderOverview,
} from '../derive.js';
import { detectLang, fmtAgo, fmtContext, fmtDuration, fmtElapsed, setLang, t } from '../i18n.js';
import { changeParts, finishedToast, partsText, stepLabel } from '../labels.js';

afterEach(() => setLang('en'));

function run(partial: Partial<SyncRunRecord>): SyncRunRecord {
  return {
    runId: 'r',
    kind: 'apply',
    dryRun: false,
    trigger: 'manual',
    request: null,
    groupId: '',
    step: 0,
    status: 'success',
    startedAt: '2026-12-22T08:00:00.000Z',
    finishedAt: '2026-12-22T08:01:00.000Z',
    providers: {},
    newlyListed: [],
    delisted: [],
    added: [],
    removed: [],
    rejected: [],
    errors: [],
    ...partial,
  };
}

function provider(partial: Partial<ProviderOverview>): ProviderOverview {
  return {
    name: 'groq',
    enabled: true,
    mode: 'auto',
    credentialName: 'Groq',
    credentialFound: true,
    lastDiscoveredAt: '2026-12-22T08:00:00.000Z',
    lastDiscoveryError: '',
    listed: 0,
    counts: { active: 0, discovered: 0, unhealthy: 0, removed: 0 },
    ...partial,
  };
}

function model(partial: Partial<ModelOverview>): ModelOverview {
  return {
    name: 'a',
    provider: 'groq',
    modelId: 'a',
    listed: true,
    modality: 'text->text',
    pinned: false,
    blocked: false,
    status: 'active',
    contextLength: null,
    failCount: 0,
    lastChecked: null,
    lastError: '',
    ...partial,
  };
}

describe('i18n', () => {
  it('先用使用者選過的語言，否則任何 zh 都用正體中文', () => {
    expect(detectLang('en', ['zh-TW'])).toBe('en');
    expect(detectLang(null, ['zh-CN', 'en'])).toBe('zh-TW');
    expect(detectLang(null, ['fr', 'zh-HK'])).toBe('zh-TW');
    expect(detectLang('xx', ['en-US'])).toBe('en');
  });

  it('切換語言後字串與格式跟著變', () => {
    expect(t.syncNow).toBe('Sync now');
    expect(fmtDuration(4000)).toBe('4 s');
    expect(fmtDuration(372_000)).toBe('6.2 min');
    expect(fmtElapsed(72_000)).toBe('1 min 12 s');
    setLang('zh-TW');
    expect(t.syncNow).toBe('立即同步');
    expect(fmtDuration(372_000)).toBe('6.2 分');
    expect(fmtElapsed(72_000)).toBe('1 分 12 秒');
  });

  it('相對時間與 context 長度', () => {
    const now = Date.parse('2026-12-22T08:12:00.000Z');
    expect(fmtAgo('2026-12-22T08:00:00.000Z', now)).toBe('12 minutes ago');
    expect(fmtAgo(null, now)).toBe('—');
    expect(fmtContext(128_000)).toBe('128K');
    expect(fmtContext(131_072)).toBe('131K');
    expect(fmtContext(1_048_576)).toBe('1M');
    expect(fmtContext(null)).toBe('—');
  });

  it('兩種語言的字典有相同的鍵', async () => {
    const keysEn = Object.keys(t).sort();
    setLang('zh-TW');
    expect(Object.keys(t).sort()).toEqual(keysEn);
  });
});

describe('derive', () => {
  const data: Overview = {
    generatedAt: '2026-12-22T08:12:00.000Z',
    running: null,
    schedule: null,
    providers: [
      provider({ name: 'groq' }),
      provider({ name: 'nvidia', lastDiscoveryError: 'boom' }),
      provider({ name: 'mistral', enabled: false, lastDiscoveryError: 'ignored' }),
    ],
    models: [
      model({ name: 'a', status: 'active' }),
      model({ name: 'b', provider: 'nvidia', status: 'active' }),
      model({ name: 'c', status: 'unhealthy' }),
      model({ name: 'd', status: 'discovered' }),
      model({ name: 'e', status: 'removed' }),
    ],
    runs: [],
    credentials: { available: true, names: ['Groq'], error: '' },
  };

  it('統計數字與表格同源；停用的供應商不算取得失敗', () => {
    const s = computeStats(data);
    expect(s).toMatchObject({ active: 2, unhealthy: 1, discovered: 1, removed: 1, total: 5 });
    expect(s.active + s.unhealthy + s.discovered + s.removed).toBe(s.total);
    expect(s).toMatchObject({ activeProviders: 2, enabledProviders: 2, totalProviders: 3, hasList: true });
    expect(s.fetchFailed.map((p) => p.name)).toEqual(['nvidia']);
  });

  it('沒有任何清單時 hasList 為 false', () => {
    expect(computeStats({ ...data, providers: [provider({ lastDiscoveredAt: null })] }).hasList).toBe(false);
  });

  it('依 groupId 分組，狀態取最嚴重的一步；早期紀錄各自一組', () => {
    const runs = [
      run({ runId: 'a2', kind: 'apply', request: 'run', groupId: 'g', step: 2, status: 'partial', startedAt: '2026-12-22T08:01:00.000Z', finishedAt: '2026-12-22T08:07:00.000Z' }),
      run({ runId: 'a1', kind: 'discover', request: 'run', groupId: 'g', step: 1, startedAt: '2026-12-22T08:00:00.000Z', finishedAt: '2026-12-22T08:00:05.000Z' }),
      run({ runId: 'old', startedAt: '2026-12-21T08:00:00.000Z' }),
    ];
    const groups = groupRuns(runs);
    expect(groups.map((g) => g.records.map((r) => r.runId))).toEqual([['a1', 'a2'], ['old']]);
    expect(groups[0]).toMatchObject({ status: 'partial', request: 'run', finishedAt: '2026-12-22T08:07:00.000Z' });
    expect(stepLabel(runs[0])).toBe('Full sync · step 2 of 2');
    expect(stepLabel(runs[2])).toBe('');
  });

  it('最近同步排除試跑與只取得清單；執行中的紀錄找得到', () => {
    const groups = groupRuns([
      run({ runId: 'dry', dryRun: true, groupId: 'g3', request: 'apply', step: 1, startedAt: '2026-12-22T09:00:00.000Z' }),
      run({ runId: 'disc', kind: 'discover', groupId: 'g2', request: 'discover', step: 1, startedAt: '2026-12-22T08:30:00.000Z' }),
      run({ runId: 'real', groupId: 'g1', request: 'apply', step: 1, startedAt: '2026-12-22T08:00:00.000Z' }),
    ]);
    expect(lastSync(groups)?.records[0].runId).toBe('real');
    expect(runningRecord([run({ runId: 'x' }), run({ runId: 'y', status: 'running' })])?.runId).toBe('y');
  });

  it('供應商最近一次取得失敗的時間取自最新的 discover 紀錄', () => {
    const times = providerFailureTimes([
      run({ kind: 'discover', startedAt: '2026-12-22T07:00:00.000Z', finishedAt: '2026-12-22T07:00:05.000Z', providers: { nvidia: { error: 'old' } } }),
      run({ kind: 'discover', startedAt: '2026-12-22T08:00:00.000Z', finishedAt: '2026-12-22T08:00:05.000Z', providers: { nvidia: { error: 'new' }, groq: { listed: 3 } } }),
    ]);
    expect(times).toEqual({ nvidia: '2026-12-22T08:00:05.000Z' });
  });

  it('模型篩選：搜尋名稱、id 與錯誤；context 排序時沒有值的排最後', () => {
    const models = [
      model({ name: 'alpha', modelId: 'x/alpha', contextLength: 8000 }),
      model({ name: 'beta', modelId: 'beta', lastError: 'quota exceeded', status: 'unhealthy', contextLength: null }),
      model({ name: 'gamma', modelId: 'gamma', provider: 'nvidia', contextLength: 128000 }),
    ];
    const q = { search: '', provider: '', status: '' as const, sortContext: null };
    expect(filterModels(models, { ...q, search: 'quota' }).map((m) => m.name)).toEqual(['beta']);
    expect(filterModels(models, { ...q, search: 'x/' }).map((m) => m.name)).toEqual(['alpha']);
    expect(filterModels(models, { ...q, provider: 'nvidia' }).map((m) => m.name)).toEqual(['gamma']);
    expect(filterModels(models, { ...q, sortContext: 'desc' }).map((m) => m.name)).toEqual(['gamma', 'alpha', 'beta']);
    expect(filterModels(models, { ...q, sortContext: 'asc' }).map((m) => m.name)).toEqual(['alpha', 'gamma', 'beta']);
  });

  it('分頁：頁碼超出範圍時拉回來', () => {
    const list = Array.from({ length: 60 }, (_, i) => i);
    expect(paginate(list, 2, 25)).toMatchObject({ page: 2, pages: 3, from: 26, to: 50 });
    expect(paginate(list, 9, 50)).toMatchObject({ page: 2, from: 51, to: 60 });
    expect(paginate([], 1, 25)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0 });
  });

  it('拆解 deployment key 與清單 key', () => {
    expect(splitDeploymentKey('glm-latest|openrouter/~z-ai/glm-latest:free')).toEqual({
      name: 'glm-latest',
      detail: 'openrouter/~z-ai/glm-latest:free',
    });
    expect(splitListedKey('openrouter/google/gemma:free')).toEqual({ name: 'google/gemma:free', detail: 'openrouter' });
  });
});

describe('labels', () => {
  it('變更摘要依工作種類，試跑用「would」', () => {
    expect(partsText(changeParts(run({ kind: 'discover', newlyListed: ['a'], delisted: [] })))).toBe('1 new · 0 delisted');
    expect(partsText(changeParts(run({ added: ['a'], removed: ['b'], rejected: ['c', 'd'] })))).toBe(
      '+1 added · −1 removed · 2 rolled back',
    );
    expect(partsText(changeParts(run({ dryRun: true, added: ['a', 'b', 'c'] })))).toBe('would add 3');
    expect(partsText(changeParts(run({ errors: ['x'] })))).toBe('1 error');
    expect(partsText(changeParts(run({})))).toBe('no changes');
  });

  it('結束通知依實際結果：撤回不會被說成全部上線，失敗附上錯誤', () => {
    const [ok] = groupRuns([run({ request: 'run', groupId: 'g', step: 2, added: ['a'], rejected: ['b'] })]);
    expect(finishedToast(ok)).toMatchObject({ title: 'Sync finished', description: '+1 added · 1 rolled back', tone: 'success' });
    const [bad] = groupRuns([run({ request: 'apply', groupId: 'h', step: 1, status: 'failed', errors: ['401 Unauthorized'] })]);
    expect(finishedToast(bad)).toMatchObject({ title: 'Sync failed', description: '401 Unauthorized', tone: 'destructive' });
    const [preview] = groupRuns([run({ request: 'apply', groupId: 'p', step: 1, dryRun: true, added: ['a'] })]);
    expect(finishedToast(preview).title).toBe('Preview finished');
    setLang('zh-TW');
    expect(finishedToast(ok).title).toBe('同步完成');
  });
});
