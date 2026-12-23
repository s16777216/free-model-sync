import type {
  DeploymentSpec,
  HealthFields,
  HealthResult,
  ManagedDeployment,
  ProviderConfig,
  SyncReport,
  TrackedModel,
} from '../domain/model.js';
import { shortModelName } from '../domain/model-name.js';
import type { LitellmAdmin } from '../ports/litellm-admin.port.js';
import type { ModelStore } from '../ports/model-store.port.js';
import type { ProviderAdapter } from '../ports/provider-adapter.port.js';
import { errorMessage, recordProviderError } from './report.js';
import {
  applyHealthResult,
  deploymentKey,
  needsHealthCheck,
  reconcile,
  type HealthPolicy,
} from './reconcile.js';

export interface ApplyOptions {
  /** LiteLLM model_name 前綴，例如 free/ → free/groq/openai/gpt-oss-120b */
  modelPrefix: string;
  /** 非空時，每個模型另外以這個名稱加入同一個 model group（可搭配 LiteLLM fallbacks） */
  groupName: string;
  health: HealthPolicy;
  /** auto 模式供應商的清單超過這個時間沒更新，就凍結不動 */
  discoveryMaxAgeMs: number;
}

/** 單次 apply 的可變狀態 */
interface RunContext {
  dryRun: boolean;
  report: SyncReport;
  /** LiteLLM 目前由本服務管理的 deployment；試探加入的也會放進來 */
  current: ManagedDeployment[];
  /** 本次試探加入的 deployment key */
  probeAdded: Set<string>;
}

const healthFields = (m: TrackedModel): HealthFields => ({
  status: m.status,
  failCount: m.failCount,
  lastChecked: m.lastChecked,
  lastError: m.lastError,
});

/**
 * 更新 LiteLLM：依 PocketBase 的 models（discover 的結果加上人工的 pinned / blocked）決定候選，
 * 需要時「試探加入 + 透過 LiteLLM 健康檢查」，最後比對差異增刪。只寫 apply 負責的欄位。
 * dryRun 不改動 LiteLLM 也不寫入 models，且不做健康檢查（需要先加入 LiteLLM 才能檢查），新增清單只是候選。
 */
export class ApplyService {
  private readonly adapters: Map<string, ProviderAdapter>;

  constructor(
    private readonly store: ModelStore,
    private readonly litellm: LitellmAdmin,
    adapters: ProviderAdapter[],
    private readonly options: ApplyOptions,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.adapters = new Map(adapters.map((a) => [a.name, a]));
  }

  async run(report: SyncReport): Promise<void> {
    // 先確認 LiteLLM 連得上，連不上就整個中止（由呼叫端標記為 failed）
    const [current, credentials] = await Promise.all([
      this.litellm.listManaged(),
      this.litellm.listCredentials(),
    ]);
    const [providers, models] = await Promise.all([
      this.store.listProviders(),
      this.store.listModels(),
    ]);

    const ctx: RunContext = {
      dryRun: report.dryRun,
      report,
      current: [...current],
      probeAdded: new Set(),
    };
    const credentialSet = new Set(credentials);
    const frozen = new Set<string>();
    const desired: DeploymentSpec[] = [];

    for (const provider of providers) {
      if (!provider.enabled) continue;
      const adapter = this.adapters.get(provider.name);
      const reason = !adapter
        ? '沒有對應的 adapter（尚未實作）'
        : this.freezeReason(provider, credentialSet);
      if (reason || !adapter) {
        frozen.add(provider.name);
        recordProviderError(report, provider.name, reason ?? '');
        continue;
      }

      try {
        desired.push(
          ...(await this.applyProvider(
            ctx,
            provider,
            adapter,
            models.filter((m) => m.provider === provider.name),
          )),
        );
      } catch (err) {
        frozen.add(provider.name);
        recordProviderError(report, provider.name, errorMessage(err));
      }
    }

    const plan = reconcile(desired, ctx.current, frozen);
    const removedKeys = new Set<string>();

    for (const spec of plan.toAdd) {
      try {
        if (!ctx.dryRun) await this.litellm.add(spec);
        report.added.push(spec.key);
      } catch (err) {
        report.errors.push(`新增 ${spec.key} 失敗: ${errorMessage(err)}`);
      }
    }
    for (const dep of plan.toRemove) {
      try {
        if (!ctx.dryRun) await this.litellm.remove(dep.id);
        removedKeys.add(dep.key);
        if (ctx.probeAdded.has(dep.key)) report.rejected.push(dep.key);
        else report.removed.push(dep.key);
      } catch (err) {
        report.errors.push(`刪除 ${dep.key} 失敗: ${errorMessage(err)}`);
      }
    }
    // 試探加入且通過健康檢查而留下的，也算本次新增
    for (const key of ctx.probeAdded) {
      if (!removedKeys.has(key)) report.added.push(key);
    }
  }

  /** 回傳凍結原因；可以處理時回傳 null */
  private freezeReason(provider: ProviderConfig, credentials: ReadonlySet<string>): string | null {
    if (!credentials.has(provider.credentialName)) {
      return `LiteLLM 找不到具名憑證「${provider.credentialName}」，請在 LiteLLM 建立，或修改 providers.litellm_credential`;
    }
    if (provider.mode !== 'auto') return null;
    if (provider.lastDiscoveryError) {
      return `最近一次取得清單失敗（${provider.lastDiscoveryError}），先不改動`;
    }
    if (!provider.lastDiscoveredAt) {
      return '尚未取得模型清單，請先執行 discover';
    }
    const ageMs = this.clock().getTime() - new Date(provider.lastDiscoveredAt).getTime();
    if (ageMs > this.options.discoveryMaxAgeMs) {
      const hours = Math.round(this.options.discoveryMaxAgeMs / 3_600_000);
      return `模型清單已超過 ${hours} 小時沒有更新，請先執行 discover`;
    }
    return null;
  }

  /** 處理單一供應商，回傳應該存在於 LiteLLM 的 deployment */
  private async applyProvider(
    ctx: RunContext,
    provider: ProviderConfig,
    adapter: ProviderAdapter,
    models: TrackedModel[],
  ): Promise<DeploymentSpec[]> {
    const now = this.clock();
    const desired: DeploymentSpec[] = [];
    let active = 0;
    const replaced = await this.dropStaleCredentials(ctx, provider);

    for (const original of models) {
      let model = original;
      const listed = provider.mode === 'auto' && model.listed;
      const candidate = !model.blocked && (listed || model.pinned);
      const specs = this.toSpecs(adapter, provider, model);
      // 試跑不加入 LiteLLM，所以無法健康檢查；先假設通過，列進新增清單
      let assumeHealthy = false;

      if (!candidate) {
        // 不再免費（或被封鎖）：立即移除，避免被收費
        if (model.status !== 'removed') model = { ...model, status: 'removed' };
      } else if (!provider.healthcheck) {
        model = { ...model, status: 'active', failCount: 0, lastError: '' };
      } else if (replaced.has(specs[0].key) || needsHealthCheck(model, this.options.health, now)) {
        // 換了憑證的模型一定重新檢查，確認新的憑證能用
        if (ctx.dryRun) assumeHealthy = true;
        else model = await this.probe(ctx, model, specs[0], now);
      }

      if (candidate && (model.status === 'active' || assumeHealthy)) {
        desired.push(...specs);
        active++;
      }

      const changed =
        JSON.stringify(healthFields(model)) !== JSON.stringify(healthFields(original));
      if (!ctx.dryRun && changed) {
        await this.store.updateHealth(model.id, healthFields(model));
      }
    }

    ctx.report.providers[provider.name] = { ...ctx.report.providers[provider.name], active };
    return desired;
  }

  /**
   * 供應商改用另一個具名憑證後，LiteLLM 上既有的 deployment 仍引用舊憑證（比對鍵不含憑證）。
   * 先把它們移除，之後照一般流程用新憑證重新加入並健康檢查；回傳被移除的比對鍵。
   * 試跑只從這次的比對狀態中拿掉，不呼叫 LiteLLM，報告一樣列出「移除」與「新增」。
   */
  private async dropStaleCredentials(ctx: RunContext, provider: ProviderConfig): Promise<Set<string>> {
    const stale = ctx.current.filter(
      (d) => d.provider === provider.name && d.credentialName && d.credentialName !== provider.credentialName,
    );
    const dropped = new Set<string>();
    for (const dep of stale) {
      try {
        if (!ctx.dryRun) await this.litellm.remove(dep.id);
      } catch (err) {
        ctx.report.errors.push(`移除舊憑證的 ${dep.key} 失敗: ${errorMessage(err)}`);
        continue;
      }
      ctx.current = ctx.current.filter((d) => d !== dep);
      ctx.report.removed.push(dep.key);
      dropped.add(dep.key);
    }
    return dropped;
  }

  /**
   * 透過 LiteLLM 做健康檢查：deployment 不存在就先加入（只加主要名稱，不加 model group，
   * 避免未驗證的模型接到 group 流量），再請 LiteLLM 用它的憑證實際呼叫一次。
   * 沒通過的試探 deployment 會在之後的差異比對中被撤回。
   */
  private async probe(
    ctx: RunContext,
    model: TrackedModel,
    spec: DeploymentSpec,
    now: Date,
  ): Promise<TrackedModel> {
    let dep = ctx.current.find((d) => d.key === spec.key);
    if (!dep) {
      try {
        const id = await this.litellm.add(spec);
        dep = {
          id,
          key: spec.key,
          provider: spec.provider,
          modelName: spec.modelName,
          litellmModel: spec.litellmModel,
          credentialName: spec.credentialName,
        };
        ctx.current.push(dep);
        ctx.probeAdded.add(spec.key);
      } catch (err) {
        ctx.report.errors.push(`試探加入 ${spec.key} 失敗: ${errorMessage(err)}`);
        return model;
      }
    }

    let health: HealthResult;
    try {
      health = await this.litellm.healthCheck(dep.id);
    } catch (err) {
      health = { kind: 'failed', message: errorMessage(err) };
    }
    return applyHealthResult(model, health, this.options.health, now);
  }

  /** 第一個是主要名稱（健康檢查用），之後是 model group */
  private toSpecs(
    adapter: ProviderAdapter,
    provider: ProviderConfig,
    model: TrackedModel,
  ): DeploymentSpec[] {
    const litellmModel = adapter.toLitellmModel(model.modelId);
    const names = [`${this.options.modelPrefix}${shortModelName(model.modelId)}`];
    if (this.options.groupName) names.push(this.options.groupName);
    return names.map((modelName) => ({
      key: deploymentKey(modelName, litellmModel),
      provider: model.provider,
      modelId: model.modelId,
      modelName,
      litellmModel,
      credentialName: provider.credentialName,
      ...(adapter.litellmParams ? { extraParams: adapter.litellmParams(model.modelId) } : {}),
    }));
  }
}
