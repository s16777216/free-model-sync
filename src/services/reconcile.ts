import type {
  DeploymentSpec,
  HealthResult,
  ManagedDeployment,
  ProviderConfig,
  TrackedModel,
} from '../domain/model.js';

export interface ReconcilePlan {
  toAdd: DeploymentSpec[];
  toRemove: ManagedDeployment[];
}

export function deploymentKey(modelName: string, litellmModel: string): string {
  return `${modelName}|${litellmModel}`;
}

/**
 * 比對「應該有的 deployment」和「LiteLLM 目前由本服務管理的 deployment」。
 * frozenProviders：本次清單抓取失敗的供應商，不刪除它們現有的 deployment，避免供應商短暫故障就把模型全刪光。
 */
export function reconcile(
  desired: DeploymentSpec[],
  current: ManagedDeployment[],
  frozenProviders: ReadonlySet<string>,
): ReconcilePlan {
  const desiredKeys = new Set(desired.map((d) => d.key));
  const seen = new Set<string>();
  const toRemove: ManagedDeployment[] = [];

  for (const dep of current) {
    if (seen.has(dep.key)) {
      // 重複的 deployment 一律清掉，只保留第一個
      toRemove.push(dep);
      continue;
    }
    seen.add(dep.key);
    if (!desiredKeys.has(dep.key) && !frozenProviders.has(dep.provider)) {
      toRemove.push(dep);
    }
  }

  const toAdd = desired.filter((d) => !seen.has(d.key));
  return { toAdd, toRemove };
}

/** 依 include / exclude 正規表示式過濾；表示式無效時拋出錯誤 */
export function matchesPatterns(
  modelId: string,
  provider: Pick<ProviderConfig, 'includePattern' | 'excludePattern'>,
): boolean {
  const include = provider.includePattern.trim();
  const exclude = provider.excludePattern.trim();
  if (include && !new RegExp(include, 'i').test(modelId)) return false;
  if (exclude && new RegExp(exclude, 'i').test(modelId)) return false;
  return true;
}

export interface HealthPolicy {
  intervalMs: number;
  failThreshold: number;
}

/**
 * 是否要做健康檢查：
 * - 從沒檢查過、剛探索到、重新出現在清單上：要
 * - active 但上次失敗（還沒達門檻）：要，盡快確認是否真的壞了
 * - 其他（active 正常、unhealthy）：距離上次檢查超過間隔才要，避免壞掉的模型每次同步都被反覆加入又撤回
 */
export function needsHealthCheck(
  model: TrackedModel,
  policy: HealthPolicy,
  now: Date,
): boolean {
  // removed：之前不在清單上、現在又回來了
  if (!model.lastChecked || model.status === 'discovered' || model.status === 'removed') return true;
  if (model.status === 'active' && model.failCount > 0) return true;
  return now.getTime() - new Date(model.lastChecked).getTime() >= policy.intervalMs;
}

/**
 * 依健康檢查結果更新模型狀態（回傳新物件）。
 * - ok：轉為 active
 * - rate_limited：狀態不變、不更新 lastChecked，下次再試（新模型因此暫不加入）
 * - failed：連續失敗達門檻才從 active 轉為 unhealthy，避免偶發錯誤造成模型反覆增刪
 */
export function applyHealthResult(
  model: TrackedModel,
  result: HealthResult,
  policy: HealthPolicy,
  now: Date,
): TrackedModel {
  const checkedAt = now.toISOString();
  switch (result.kind) {
    case 'ok':
      return {
        ...model,
        status: 'active',
        failCount: 0,
        lastError: '',
        lastChecked: checkedAt,
      };
    case 'rate_limited':
      return { ...model, lastError: `rate limited: ${result.message}` };
    case 'failed': {
      const failCount = model.failCount + 1;
      const stillActive =
        model.status === 'active' && failCount < policy.failThreshold;
      return {
        ...model,
        failCount,
        lastError: result.message,
        lastChecked: checkedAt,
        status: stillActive ? 'active' : 'unhealthy',
      };
    }
  }
}
