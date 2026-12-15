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
 * 驗證 Meta Muse 推送請求（預設單一 Bearer API Key，選填向下相容 HMAC-SHA256）：
 * 1. [必填] Authorization: Bearer <MUSE_IMPORT_API_KEY>（常數時間比對）
 * 2. [選填] X-Muse-Timestamp（Unix 秒數 ±300s）+ X-Muse-Signature（sha256=<HMAC_SHA256>）
 *    - 預設相容 Meta Muse 安全儲存（Secret Store）單一金鑰模式：僅需通過 Bearer Key 即可放行（即使舊環境仍殘留 MUSE_WEBHOOK_HMAC_SECRET 亦不阻擋未帶簽章之請求）。
 *    - 當請求主動附帶簽章 Header 且伺服器設有 MUSE_WEBHOOK_HMAC_SECRET，或顯式設定 MUSE_REQUIRE_HMAC=true 時，執行完整 HMAC 與時間窗驗證。
 */
export function verifyMuseRequest(
  headers: Headers,
  signedPayload: string,
  nowMs: number = Date.now()
): MuseVerifyResult {
  const apiKey = process.env.MUSE_IMPORT_API_KEY?.trim();
  const hmacSecret = process.env.MUSE_WEBHOOK_HMAC_SECRET?.trim();
  const requireHmac =
    process.env.MUSE_REQUIRE_HMAC?.trim().toLowerCase() === 'true';

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Server MUSE_IMPORT_API_KEY is not configured',
    };
  }

  if (requireHmac && !hmacSecret) {
    return {
      ok: false,
      status: 503,
      error:
        'MUSE_REQUIRE_HMAC is true but MUSE_WEBHOOK_HMAC_SECRET is not configured',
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
  const signatureHeader = headers.get('x-muse-signature')?.trim() ?? '';
  const hasHmacHeaders = Boolean(timestampHeader || signatureHeader);

  if (!requireHmac && (!hasHmacHeaders || !hmacSecret)) {
    return { ok: true, status: 200 };
  }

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

  const expectedDigest = createHmac('sha256', hmacSecret!)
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
