import { createHmac, timingSafeEqual } from 'node:crypto';

export interface MuseVerifyResult {
  ok: boolean;
  status: number;
  error?: string;
}

const MAX_TIMESTAMP_DRIFT_SECONDS = 300; // ±300 秒防重放攻擊視窗

function safeCompareStrings(expected: string, actual: string): boolean {
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(actual, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * 驗證 Meta Muse 雙重簽章：
 * 1. Authorization: Bearer <MUSE_IMPORT_API_KEY>
 * 2. X-Muse-Timestamp: Unix 秒數（±300s）
 * 3. X-Muse-Signature: sha256=<HMAC_SHA256(MUSE_WEBHOOK_HMAC_SECRET, timestamp + "." + signedPayload)>
 */
export function verifyMuseRequest(
  headers: Headers,
  signedPayload: string,
  nowMs: number = Date.now()
): MuseVerifyResult {
  const apiKey = process.env.MUSE_IMPORT_API_KEY?.trim();
  const hmacSecret = process.env.MUSE_WEBHOOK_HMAC_SECRET?.trim();

  if (!apiKey || !hmacSecret) {
    return {
      ok: false,
      status: 503,
      error: 'Server Muse credentials are not configured',
    };
  }

  const authHeader = headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !safeCompareStrings(apiKey, match[1].trim())) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or missing Bearer token',
    };
  }

  const timestampHeader = headers.get('x-muse-timestamp')?.trim() ?? '';
  if (!/^\d+$/.test(timestampHeader)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or missing X-Muse-Timestamp header',
    };
  }

  const timestampSec = Number(timestampHeader);
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - timestampSec) > MAX_TIMESTAMP_DRIFT_SECONDS) {
    return {
      ok: false,
      status: 401,
      error: 'X-Muse-Timestamp expired or outside ±300s window',
    };
  }

  const signatureHeader = headers.get('x-muse-signature')?.trim() ?? '';
  const expectedDigest = createHmac('sha256', hmacSecret)
    .update(`${timestampHeader}.${signedPayload}`, 'utf8')
    .digest('hex');
  const expectedHeader = `sha256=${expectedDigest}`;

  if (!safeCompareStrings(expectedHeader, signatureHeader)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid X-Muse-Signature HMAC digest',
    };
  }

  return { ok: true, status: 200 };
}
