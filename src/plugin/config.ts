import { parseFernetKey } from './fernet.js';
import type { PluginOptions } from './app.js';

const list = (raw: string | undefined) =>
  (raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

/**
 * 從環境變數讀取 plugin 設定；沒有設定 PLUGIN_AUTH_KEY 時回傳 null（不啟動 plugin）。
 * PLUGIN_AUTH_KEY = base64url(HMAC-SHA256(LITELLM_SALT_KEY, PLUGIN_NAME))，與 LiteLLM 推導的金鑰相同。
 */
export function pluginOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): PluginOptions | null {
  const key = env.PLUGIN_AUTH_KEY?.trim();
  if (!key) return null;
  const ttlHours = Number(env.PLUGIN_SESSION_HOURS || 8);
  if (!Number.isFinite(ttlHours) || ttlHours <= 0) {
    throw new Error('PLUGIN_SESSION_HOURS must be a positive number');
  }
  const roles = list(env.PLUGIN_ALLOWED_ROLES);
  return {
    name: env.PLUGIN_NAME?.trim() || 'free-model-sync',
    displayName: env.PLUGIN_DISPLAY_NAME?.trim() || 'Free Model Sync',
    version: env.npm_package_version || '0.1.0',
    authKey: parseFernetKey(key),
    allowedOrigins: list(env.PLUGIN_ALLOWED_ORIGINS),
    allowedRoles: roles.length ? roles : ['proxy_admin'],
    sessionTtlSeconds: Math.round(ttlHours * 3600),
  };
}
