import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MANAGED_BY } from '../../src/clients/litellm-admin.client.js';
import { startStack, type TestStack } from '../support/stack.js';

const byName = <T extends { [key: string]: any }>(list: T[], name: string): T => list.find((p) => p.name === name)!;

const pbBin = process.env.PB_BIN;

describe('E2E: PocketBase -> sync.pb.js -> Hono -> (假) 模型清單 / LiteLLM', () => {
  let stack: TestStack;

  const call = (path: string, body: unknown = {}, token = stack.superuserPb.authStore.token) =>
    fetch(`${stack.pbUrl}/api/sync/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: JSON.stringify(body),
    });

  const callAndWait = async (path: string, body: unknown = {}) => {
    const res = await call(path, body);
    expect(res.status).toBe(202);
    await stack.services.jobs.waitForIdle();
  };

  const litellmNames = () =>
    stack.upstream.state.litellmModels.map((m) => m.model_name).sort();

  const latestRun = async (kind: string) =>
    stack.superuserPb
      .collection('sync_runs')
      .getFirstListItem(`kind = "${kind}"`, { sort: '-created' });

  beforeAll(async () => {
    if (!pbBin) {
      throw new Error(
        'PB_BIN environment variable is required to run E2E tests (e.g. PB_BIN=/path/to/pocketbase npm run test:e2e)',
      );
    }
    stack = await startStack(pbBin);
  }, 20_000);

  afterAll(async () => {
    if (stack) await stack.stop();
  });

  it('migration 建立 collection 並預設 openrouter 與 groq；POC 不註冊任何 cron', async () => {
    const providers = await stack.superuserPb
      .collection('providers')
      .getFullList({ sort: 'name' });
    expect(providers.filter((p) => p.enabled).map((p) => p.name)).toEqual(['groq', 'openrouter']);
    // 新增的供應商預設停用
    expect(providers.filter((p) => !p.enabled).map((p) => p.name)).toEqual(['cloudflare', 'gemini', 'mistral', 'nvidia', 'opencode']);
    expect(providers.find((p) => p.name === 'groq')).toMatchObject({
      enabled: true,
      mode: 'auto',
      exclude_pattern: 'whisper|tts|guard|orpheus',
      litellm_credential: 'groq',
      allowed_modalities: ['text->text', 'text+image->text'],
      last_discovered_at: '',
    });

    expect(providers.find((p) => p.name === 'openrouter')).toMatchObject({
      exclude_pattern: '^openrouter/free$',
    });

    const res = await fetch(`${stack.pbUrl}/api/crons`, {
      headers: { Authorization: stack.superuserPb.authStore.token },
    });
    const crons = (await res.json()) as { id: string }[];
    expect(crons.map((c) => c.id)).not.toContain('free-model-sync');
  });

  it('未登入或非 superuser 無法呼叫', async () => {
    expect((await call('discover', {}, '')).status).toBe(401);

    await stack.superuserPb.collection('users').create({
      email: 'someone@example.com',
      password: 'password1234',
      passwordConfirm: 'password1234',
    });
    const auth = await fetch(`${stack.pbUrl}/api/collections/users/auth-with-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: 'someone@example.com', password: 'password1234' }),
    });
    const { token } = (await auth.json()) as { token: string };
    for (const path of ['discover', 'apply', 'run']) {
      expect((await call(path, {}, token)).status).toBe(403);
    }
  });

  it('還沒 discover 就 apply：auto 供應商被凍結，不改動 LiteLLM', async () => {
    await callAndWait('apply');
    expect(litellmNames()).toEqual([]);
    const run = await latestRun('apply');
    expect(run.providers.groq.error).toContain('discover');
  });

  it('discover：只更新 PocketBase，不碰 LiteLLM', async () => {
    const { state } = stack.upstream;
    state.costMap = {
      'groq/llama-a': { litellm_provider: 'groq', mode: 'chat', max_input_tokens: 131072 },
      'groq/broken-b': { litellm_provider: 'groq', mode: 'chat', max_input_tokens: 8192 },
      'groq/whisper-large-v3': { litellm_provider: 'groq', mode: 'chat' },
      'groq/voice-x': { litellm_provider: 'groq', mode: 'audio_speech' },
      'groq/vision-c': { litellm_provider: 'groq', mode: 'chat', supports_vision: true },
      'groq/listen-y': { litellm_provider: 'groq', mode: 'audio_transcription' },
      'gpt-4o': { litellm_provider: 'openai', mode: 'chat' },
    };

    await callAndWait('discover');

    expect(state.litellmModels).toEqual([]);
    expect(state.healthChecks).toEqual([]);
    const models = await stack.superuserPb.collection('models').getFullList({ sort: 'model_id' });
    expect(models.map((m) => [m.model_id, m.listed, m.status, m.modality])).toEqual([
      ['broken-b', true, 'discovered', 'text->text'],
      ['llama-a', true, 'discovered', 'text->text'],
      ['vision-c', true, 'discovered', 'text+image->text'],
    ]);

    const providers = await stack.superuserPb.collection('providers').getFullList({ sort: 'name' });
    expect(byName(providers, 'groq').last_discovered_at).toBeTruthy();
    expect(byName(providers, 'groq').last_discovery_error).toBe('');
    // OpenRouter 假伺服器回 503
    expect(byName(providers, 'openrouter').last_discovery_error).toContain('HTTP 503');

    const run = await latestRun('discover');
    expect(run).toMatchObject({ status: 'partial', dry_run: false });
    expect(run.newly_listed).toEqual(['groq/llama-a', 'groq/broken-b', 'groq/vision-c']);
    expect(run.providers.groq).toEqual({
      listed: 3,
      skippedByModality: { 'text->audio': 1, 'audio->text': 1 },
    });

    // 只允許看圖模型時，純文字模型從清單消失；改回預設後重新出現
    const groq = await stack.superuserPb.collection('providers').getFirstListItem('name = "groq"');
    await stack.superuserPb.collection('providers').update(groq.id, { allowed_modalities: ['text+image->text'] });
    await callAndWait('discover');
    expect((await latestRun('discover')).delisted).toEqual(['groq/broken-b', 'groq/llama-a']);
    await stack.superuserPb
      .collection('providers')
      .update(groq.id, { allowed_modalities: ['text->text', 'text+image->text'] });
    await callAndWait('discover');
    expect((await latestRun('discover')).newly_listed).toEqual(['groq/llama-a', 'groq/broken-b']);

    // 之後的測試只用純文字模型：封鎖 vision-c
    const vision = await stack.superuserPb.collection('models').getFirstListItem('model_id = "vision-c"');
    await stack.superuserPb.collection('models').update(vision.id, { blocked: true });
  });

  it('apply dryRun：只列出候選，不改動 LiteLLM 也不做健康檢查', async () => {
    await callAndWait('apply', { dryRun: true });
    expect(stack.upstream.state.litellmModels).toEqual([]);
    expect(stack.upstream.state.healthChecks).toEqual([]);
    const run = await latestRun('apply');
    expect(run.dry_run).toBe(true);
    expect([...run.added].sort()).toEqual(['broken-b|groq/broken-b', 'llama-a|groq/llama-a']);
  });

  it('apply：試探加入並經 LiteLLM 健康檢查、撤回壞掉的、凍結有問題的供應商、不碰手動模型', async () => {
    const { state } = stack.upstream;
    state.brokenModels.add('groq/broken-b');
    state.litellmModels.push({
      model_name: 'gpt-4o',
      litellm_params: { model: 'openai/gpt-4o' },
      model_info: { id: 'manual-1' },
    });
    // 手動加的同名模型：同步會和它合成同一組，而且永遠不會刪掉它
    state.litellmModels.push({
      model_name: 'llama-a',
      litellm_params: { model: 'openai/llama-a-paid' },
      model_info: { id: 'manual-2' },
    });

    await callAndWait('apply');

    expect(litellmNames()).toEqual(['gpt-4o', 'llama-a', 'llama-a']);
    const added = state.litellmModels.find(
      (m) => m.model_name === 'llama-a' && m.model_info.managed_by === MANAGED_BY,
    )!;
    expect(added.litellm_params).toMatchObject({ model: 'groq/llama-a', litellm_credential_name: 'groq' });
    expect(added.litellm_params.api_key).toBeUndefined();
    expect(added.model_info).toMatchObject({ managed_by: MANAGED_BY, sync_provider: 'groq' });
    expect([...state.healthChecks].sort()).toEqual(['groq/broken-b', 'groq/llama-a']);

    const models = await stack.superuserPb.collection('models').getFullList({ sort: 'model_id' });
    expect(models.map((m) => [m.model_id, m.status])).toEqual([
      ['broken-b', 'unhealthy'],
      ['llama-a', 'active'],
      ['vision-c', 'removed'],
    ]);
    expect(models[0].last_error).toContain('decommissioned');

    const run = await latestRun('apply');
    expect(run).toMatchObject({ status: 'partial', dry_run: false });
    expect(run.added).toEqual(['llama-a|groq/llama-a']);
    expect(run.rejected).toEqual(['broken-b|groq/broken-b']);
    // openrouter：LiteLLM 沒有它的具名憑證
    expect(run.providers.openrouter.error).toContain('openrouter');
  });

  it('GET /api/sync/status 回傳各工作最近一次報告', async () => {
    const res = await fetch(`${stack.pbUrl}/api/sync/status`, {
      headers: { Authorization: stack.superuserPb.authStore.token },
    });
    const body = (await res.json()) as {
      running: string | null;
      last: { discover: { status: string }; apply: { status: string; added: string[] } };
    };
    expect(body.running).toBeNull();
    expect(body.last.discover.status).toBe('partial');
    expect(body.last.apply.added).toEqual(['llama-a|groq/llama-a']);
  });

  it('run：模型不再免費時移除；封鎖的模型也移除，且同步不覆寫封鎖設定', async () => {
    const { state } = stack.upstream;
    state.costMap['groq/llama-new'] = { litellm_provider: 'groq', mode: 'chat' };
    await callAndWait('run');
    expect(litellmNames()).toEqual(['gpt-4o', 'llama-a', 'llama-a', 'llama-new']);

    delete state.costMap['groq/llama-a'];
    const llamaNew = await stack.superuserPb
      .collection('models')
      .getFirstListItem('model_id = "llama-new"');
    await stack.superuserPb.collection('models').update(llamaNew.id, { blocked: true });

    await callAndWait('run');

    // 只剩手動模型（包含同名的 llama-a）
    expect(litellmNames()).toEqual(['gpt-4o', 'llama-a']);
    expect(state.litellmModels.map((m) => m.model_info.id).sort()).toEqual(['manual-1', 'manual-2']);
    const llamaA = await stack.superuserPb
      .collection('models')
      .getFirstListItem('model_id = "llama-a"');
    expect(llamaA).toMatchObject({ listed: false, status: 'removed' });
    expect((await stack.superuserPb.collection('models').getOne(llamaNew.id)).blocked).toBe(true);
    expect((await latestRun('discover')).delisted).toEqual(['groq/llama-a']);
  });

  it('工作進行中再呼叫回傳 409', async () => {
    const first = await call('discover');
    const second = await call('apply');
    expect(first.status).toBe(202);
    expect(second.status).toBe(409);
    await stack.services.jobs.waitForIdle();
  });
});
