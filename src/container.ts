import PocketBase from 'pocketbase';
import { COST_MAP_PROVIDERS, CostMapAdapter, CostMapSource } from './clients/cost-map.adapter.js';
import { LitellmAdminClient } from './clients/litellm-admin.client.js';
import { NvidiaNimAdapter } from './clients/nvidia.adapter.js';
import { OpenRouterAdapter } from './clients/openrouter.adapter.js';
import type { Logger } from './ports/logger.port.js';
import type { ProviderAdapter } from './ports/provider-adapter.port.js';
import { PocketBaseModelStore } from './repos/pb-model-store.repo.js';
import { ApplyService } from './services/apply.service.js';
import { DiscoveryService } from './services/discovery.service.js';
import { CredentialsService } from './services/credentials.service.js';
import { ProviderSettingsService } from './services/provider-settings.service.js';
import { SyncScheduler } from './services/scheduler.service.js';
import { StatusService } from './services/status.service.js';
import { SyncJobs } from './services/sync-jobs.js';

// 預設使用 console，日後上線可直接在這裡無痛替換為 pino
function createConsoleLogger(): Logger {
  return {
    info(message, meta) {
      console.log(JSON.stringify({ level: 'info', message, ...meta }));
    },
    error(message, meta) {
      console.error(JSON.stringify({ level: 'error', message, ...meta }));
    },
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative number`);
  }
  return value;
}

/** 列出免費模型都不需要供應商金鑰；金鑰存在 LiteLLM 的具名憑證裡 */
function createAdapters(): ProviderAdapter[] {
  const env = (name: string) => process.env[name] || undefined;
  const costMap = new CostMapSource(
    env('MODEL_COST_MAP_URL'),
    {},
    numberEnv('COST_MAP_CACHE_SECONDS', 300) * 1000,
  );
  return [
    new OpenRouterAdapter(env('OPENROUTER_BASE_URL')),
    new NvidiaNimAdapter(env('NVIDIA_NIM_BASE_URL'), env('MODELS_DEV_URL')),
    ...COST_MAP_PROVIDERS.map((p) => new CostMapAdapter(p, costMap)),
  ];
}

export function createServices() {
  const logger = createConsoleLogger();
  const pb = new PocketBase(process.env.PB_URL || 'http://127.0.0.1:8090');

  // Server 端共用單一 SDK 實例時務必關閉 autoCancellation，避免併發請求互相取消
  pb.autoCancellation(false);

  const superuserEmail = process.env.PB_SUPERUSER_EMAIL || '';
  const superuserPassword = process.env.PB_SUPERUSER_PASSWORD || '';

  let authPromise: Promise<void> | null = null;
  const ensureSuperuserAuth = async () => {
    if (pb.authStore.isValid) return;
    if (!superuserEmail || !superuserPassword) {
      throw new Error('PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD are required');
    }
    if (!authPromise) {
      authPromise = pb
        .collection('_superusers')
        .authWithPassword(superuserEmail, superuserPassword)
        .then(() => undefined)
        .finally(() => {
          authPromise = null;
        });
    }
    await authPromise;
  };

  const store = new PocketBaseModelStore(pb, ensureSuperuserAuth);
  const litellm = new LitellmAdminClient(
    requireEnv('LITELLM_URL').replace(/\/+$/, ''),
    requireEnv('LITELLM_MASTER_KEY'),
  );

  const adapters = createAdapters();
  const discovery = new DiscoveryService(store, adapters);
  const modelPrefix = process.env.SYNC_MODEL_PREFIX ?? '';
  const apply = new ApplyService(store, litellm, adapters, {
    modelPrefix,
    groupName: process.env.SYNC_GROUP_NAME ?? '',
    health: {
      intervalMs: numberEnv('HEALTHCHECK_INTERVAL_HOURS', 24) * 3_600_000,
      failThreshold: Math.max(1, numberEnv('HEALTHCHECK_FAIL_THRESHOLD', 2)),
    },
    discoveryMaxAgeMs: numberEnv('DISCOVERY_MAX_AGE_HOURS', 24) * 3_600_000,
  });
  const jobs = new SyncJobs(discovery, apply, store, logger);
  const credentials = new CredentialsService(store, litellm, logger);
  const providerSettings = new ProviderSettingsService(store, logger);
  // 排程在 index.ts 呼叫 scheduler.start() 才開始（測試建立 services 時不會啟動計時器）
  const scheduler = new SyncScheduler(store, jobs, logger);
  const status = new StatusService(store, jobs, { modelPrefix, credentials, schedule: scheduler });

  // 只暴露抽象/Service，不直接對路由層暴露具體的 PocketBase 實例（符合 DIP）
  return { logger, jobs, status, credentials, providerSettings, scheduler };
}

export type Services = ReturnType<typeof createServices>;
