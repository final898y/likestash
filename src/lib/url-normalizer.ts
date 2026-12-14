import type { ContentArchetype } from '@/db/schema';

/**
 * 純 TypeScript 跨環境（Browser / Edge / Node.js 通用）標準 FIPS 180-4 SHA-256 雜湊，
 * 避免 Client Components 匯入 sanitizeExternalUrl 時觸發 node:crypto 打包錯誤。
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const totalLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]!) ^ rotr(18, w[i - 15]!) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(17, w[i - 2]!) ^ rotr(19, w[i - 2]!) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

const TRACKING_PARAM_PREFIXES = ['utm_', 'mc_'];
const TRACKING_PARAM_EXACT = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'igsh',
  'igshid',
  'si',
  'spm',
  'ref_src',
  'ref_url',
]);

/**
 * 外部連結協定白名單驗證（僅允許 http: 與 https:，阻擋 javascript: / data: 等 XSS 向量）
 */
export function sanitizeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * 阻擋針對 Cloud Run Metadata Server (169.254.169.254) 與內網位址的 SSRF 請求
 */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  const sanitized = sanitizeExternalUrl(rawUrl);
  if (!sanitized) return false;

  try {
    const { hostname } = new URL(sanitized);
    const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');

    if (
      lower === 'localhost' ||
      lower === '0.0.0.0' ||
      lower === '::1' ||
      lower.endsWith('.local') ||
      lower.endsWith('.internal') ||
      lower === 'metadata.google.internal'
    ) {
      return false;
    }

    // IPv4 私網與 Link-Local 檢查
    const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 10 ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }

    // IPv6 Loopback / Unique Local / Link-Local
    if (
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:')
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * 剝除追蹤參數並標準化網址，供跨管道去重（canonical_url）與引用關聯比對
 */
export function normalizeCanonicalUrl(rawUrl: string): string {
  const sanitized = sanitizeExternalUrl(rawUrl);
  if (!sanitized) return '';

  try {
    const parsed = new URL(sanitized);
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_val, key) => {
      const lowerKey = key.toLowerCase();
      if (
        TRACKING_PARAM_EXACT.has(lowerKey) ||
        TRACKING_PARAM_PREFIXES.some((prefix) => lowerKey.startsWith(prefix))
      ) {
        keysToDelete.push(key);
      }
    });
    for (const k of keysToDelete) {
      parsed.searchParams.delete(k);
    }

    // 對參數名稱排序，確保相同參數不同順序得到一致 canonical_url
    parsed.searchParams.sort();

    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }

    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractDomain(rawUrl: string): string {
  const sanitized = sanitizeExternalUrl(rawUrl);
  if (!sanitized) return '';
  try {
    return new URL(sanitized).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function mapPlatformToArchetype(
  platform: string,
  postType?: string
): ContentArchetype {
  const p = platform.toLowerCase();
  if (p === 'instagram' || p === 'pinterest' || p === 'xiaohongshu') {
    return 'visual';
  }
  if (p === 'threads' || p === 'x' || p === 'twitter' || p === 'bluesky') {
    return 'microblog';
  }
  if (p === 'youtube' || p === 'vimeo' || postType === 'video') {
    return 'video';
  }
  if (p === 'github') {
    return 'repo';
  }
  return 'article';
}

export interface InferredUrlIdentity {
  platform: string;
  externalId: string;
  contentArchetype: ContentArchetype;
  canonicalUrl: string;
  domain: string;
}

/**
 * 從任意網址自動識別平台、唯一 external_id 與內容視覺原型（Spec §5.4）
 */
export function inferUrlIdentity(rawUrl: string): InferredUrlIdentity {
  const canonicalUrl = normalizeCanonicalUrl(rawUrl);
  const domain = extractDomain(rawUrl);
  const fallbackHash = sha256Hex(canonicalUrl || rawUrl).slice(0, 24);

  if (!canonicalUrl) {
    return {
      platform: 'web',
      externalId: fallbackHash,
      contentArchetype: 'article',
      canonicalUrl: '',
      domain: '',
    };
  }

  try {
    const parsed = new URL(canonicalUrl);
    const host = parsed.hostname;
    const segments = parsed.pathname.split('/').filter(Boolean);

    // YouTube
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const v =
        parsed.searchParams.get('v') ||
        (segments[0] === 'shorts' || segments[0] === 'embed'
          ? segments[1]
          : undefined);
      if (v) {
        return {
          platform: 'youtube',
          externalId: v,
          contentArchetype: 'video',
          canonicalUrl,
          domain: 'youtube.com',
        };
      }
    }
    if (host === 'youtu.be' && segments[0]) {
      return {
        platform: 'youtube',
        externalId: segments[0],
        contentArchetype: 'video',
        canonicalUrl,
        domain: 'youtube.com',
      };
    }

    // X / Twitter
    if (
      (host === 'x.com' || host === 'twitter.com') &&
      segments.length >= 3 &&
      segments[1] === 'status'
    ) {
      return {
        platform: 'x',
        externalId: segments[2],
        contentArchetype: 'microblog',
        canonicalUrl,
        domain: 'x.com',
      };
    }

    // Instagram
    if (
      host === 'instagram.com' &&
      segments.length >= 2 &&
      ['p', 'reel', 'reels', 'tv'].includes(segments[0])
    ) {
      return {
        platform: 'instagram',
        externalId: segments[1],
        contentArchetype: 'visual',
        canonicalUrl,
        domain: 'instagram.com',
      };
    }

    // Threads
    if (
      (host === 'threads.net' || host === 'threads.com') &&
      segments.length >= 3 &&
      segments[1] === 'post'
    ) {
      return {
        platform: 'threads',
        externalId: segments[2],
        contentArchetype: 'microblog',
        canonicalUrl,
        domain: 'threads.net',
      };
    }

    // GitHub Repo
    if (host === 'github.com' && segments.length >= 2) {
      return {
        platform: 'github',
        externalId: `${segments[0]}/${segments[1]}`,
        contentArchetype: 'repo',
        canonicalUrl,
        domain: 'github.com',
      };
    }
  } catch {
    // fallback to generic web article
  }

  return {
    platform: 'web',
    externalId: fallbackHash,
    contentArchetype: 'article',
    canonicalUrl,
    domain,
  };
}
