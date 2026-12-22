import { createDecipheriv, createHmac, timingSafeEqual } from 'node:crypto';

/** 與 Python cryptography 一致：時間戳最多可以比現在快 60 秒 */
const MAX_CLOCK_SKEW_SECONDS = 60;

/** Fernet 金鑰是 32 bytes 的 base64url（Python 產生的會帶 = 補位，兩種都接受） */
export function parseFernetKey(key: string): Buffer {
  const raw = Buffer.from(key.trim(), 'base64url');
  if (raw.length !== 32) {
    throw new Error('PLUGIN_AUTH_KEY must be 32 bytes encoded as base64url (43–44 characters); compute it from LITELLM_SALT_KEY as described in docs/litellm-plugin.md');
  }
  return raw;
}

/**
 * 驗證並解開 Fernet token（https://github.com/fernet/spec），失敗時拋出錯誤。
 * 格式：0x80 | 時間戳(8) | IV(16) | AES-128-CBC 密文 | HMAC-SHA256(32)；
 * 金鑰前 16 bytes 簽章、後 16 bytes 加密。ttlSeconds 從 token 的時間戳起算。
 */
export function decryptFernet(
  token: string,
  key: Buffer,
  ttlSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
): Buffer {
  const data = Buffer.from(token.trim(), 'base64url');
  if (data.length < 1 + 8 + 16 + 16 + 32 || data[0] !== 0x80) {
    throw new Error('Invalid Fernet token');
  }

  const signed = data.subarray(0, data.length - 32);
  const signature = data.subarray(data.length - 32);
  const expected = createHmac('sha256', key.subarray(0, 16)).update(signed).digest();
  if (!timingSafeEqual(signature, expected)) {
    throw new Error('Invalid Fernet token');
  }

  const timestamp = Number(data.readBigUInt64BE(1));
  if (timestamp + ttlSeconds < nowSeconds) throw new Error('Fernet token expired');
  if (timestamp > nowSeconds + MAX_CLOCK_SKEW_SECONDS) throw new Error('Fernet token from the future');

  const iv = data.subarray(9, 25);
  const ciphertext = data.subarray(25, data.length - 32);
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
    throw new Error('Invalid Fernet token');
  }
  const decipher = createDecipheriv('aes-128-cbc', key.subarray(16), iv);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
