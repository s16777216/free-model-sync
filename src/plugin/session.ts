import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { decryptFernet } from './fernet.js';

/** LiteLLM 的 session claim 有效 30 秒 */
export const CLAIM_TTL_SECONDS = 30;

export interface PluginUser {
  userId: string;
  userRole: string;
}

const claimSchema = z.object({
  plugin: z.unknown(),
  user_id: z.string().optional(),
  user_role: z.string().optional(),
  exp: z.union([z.number(), z.string()]),
});

/**
 * 驗證 LiteLLM UI 透過 postMessage 傳來的 session claim。
 * claim 是用 HMAC-SHA256(LITELLM_SALT_KEY, plugin 名稱) 推導出的 Fernet 金鑰加密，
 * 只帶使用者身分，不帶 LiteLLM 金鑰。
 */
export function verifySessionClaim(
  claim: string,
  pluginName: string,
  key: Buffer,
  nowSeconds = Math.floor(Date.now() / 1000),
): PluginUser {
  let parsed: z.infer<typeof claimSchema>;
  try {
    const raw = decryptFernet(claim, key, CLAIM_TTL_SECONDS, nowSeconds);
    parsed = claimSchema.parse(JSON.parse(raw.toString('utf8')));
  } catch {
    throw new Error('Invalid, tampered, or expired session claim');
  }
  if (parsed.plugin !== pluginName) throw new Error('Session claim is for another plugin');
  if (Math.floor(Number(parsed.exp)) < nowSeconds) throw new Error('Session claim expired');
  return { userId: parsed.user_id ?? '', userRole: parsed.user_role ?? '' };
}

interface SessionPayload extends PluginUser {
  exp: number;
}

/**
 * plugin 自己的工作階段 token：通過 claim 驗證後發給頁面，之後的 API 呼叫帶在 Authorization。
 * 簽章金鑰在啟動時隨機產生，服務重啟後舊 token 失效，重新整理 LiteLLM 頁面即可。
 */
export class SessionTokens {
  constructor(
    private readonly ttlSeconds: number,
    private readonly secret: Buffer = randomBytes(32),
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {}

  issue(user: PluginUser): { token: string; expiresAt: number } {
    const exp = this.now() + this.ttlSeconds;
    const body = Buffer.from(JSON.stringify({ ...user, exp } satisfies SessionPayload)).toString(
      'base64url',
    );
    return { token: `${body}.${this.sign(body)}`, expiresAt: exp };
  }

  /** 無效或過期時回傳 null */
  verify(token: string): PluginUser | null {
    const [body, signature, ...rest] = token.split('.');
    if (!body || !signature || rest.length > 0) return null;
    const expected = Buffer.from(this.sign(body));
    const actual = Buffer.from(signature);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
      if (typeof payload.exp !== 'number' || payload.exp < this.now()) return null;
      return { userId: String(payload.userId ?? ''), userRole: String(payload.userRole ?? '') };
    } catch {
      return null;
    }
  }

  private sign(body: string): string {
    return createHmac('sha256', this.secret).update(body).digest('base64url');
  }
}
