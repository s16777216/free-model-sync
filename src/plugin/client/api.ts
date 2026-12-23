// 和 plugin 後端溝通：LiteLLM 的 session claim 換 token，之後帶 Bearer 呼叫 /api。
import type { Overview } from './derive.js';

import type { ScheduleSettings } from '../../domain/schedule.js';
import type { SchedulePreview, ScheduleState } from '../../services/scheduler.service.js';

export type ErrorCode =
  | 'session_invalid'
  | 'claim_invalid'
  | 'role_forbidden'
  | 'job_running'
  | 'provider_not_found'
  | 'credential_not_found'
  | 'litellm_unavailable'
  | 'schedule_invalid'
  | 'network'
  | 'http';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export interface AuthResult {
  token: string;
  expiresAt: number;
  user: { userId: string; userRole: string };
}

let token: string | null = null;

async function request<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`api/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    throw new ApiError(0, 'network', err instanceof Error ? err.message : String(err));
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = (typeof json.code === 'string' ? json.code : 'http') as ErrorCode;
    const message = typeof json.error === 'string' ? json.error : `HTTP ${res.status}`;
    throw new ApiError(res.status, code, message, json);
  }
  return json as T;
}

export async function authenticate(claim: string): Promise<AuthResult> {
  const result = await request<AuthResult>('POST', 'plugin-auth', { session_claim: claim }, false);
  token = result.token;
  return result;
}

export function clearToken() {
  token = null;
}

export const getOverview = () => request<Overview>('GET', 'overview');

export type JobAction = { request: 'discover' } | { request: 'apply'; dryRun: boolean } | { request: 'run' };

export function startJob(action: JobAction): Promise<{ ok: true }> {
  if (action.request === 'discover') return request('POST', 'sync/discover');
  if (action.request === 'apply') return request('POST', 'sync/apply', { dryRun: action.dryRun });
  return request('POST', 'sync/run', { dryRun: false });
}

/** 供應商改用另一個 LiteLLM 具名憑證（只送名稱，不碰金鑰） */
export const setCredential = (provider: string, credentialName: string) =>
  request<{ ok: true; provider: string; credentialName: string }>(
    'PUT',
    `providers/${encodeURIComponent(provider)}/credential`,
    { credentialName },
  );

/** 啟用或停用供應商；下一次同步才生效 */
export const setProviderEnabled = (provider: string, enabled: boolean) =>
  request<{ ok: true; provider: string; enabled: boolean }>('PUT', `providers/${encodeURIComponent(provider)}/enabled`, {
    enabled,
  });

/** 驗證 cron 與時區並計算接下來的執行時間（不寫入） */
export const previewSchedule = (cron: string, timezone: string) =>
  request<SchedulePreview>('POST', 'schedule/preview', { cron, timezone });

/** 修改排程同步；成功時回傳新的狀態（含下一次執行時間） */
export const setSchedule = (settings: ScheduleSettings) =>
  request<{ ok: true; schedule: ScheduleState }>('PUT', 'schedule', settings);

/** HTTP 狀態碼與原因，給「無法更新」橫幅用 */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return err.message || 'network error';
    return err.status === 502 || err.status === 503 || err.status === 504
      ? `${err.status} ${err.status === 502 ? 'Bad Gateway' : err.status === 503 ? 'Service Unavailable' : 'Gateway Timeout'}`
      : `${err.status} ${err.message}`;
  }
  return err instanceof Error ? err.message : String(err);
}
