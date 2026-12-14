import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

export const SESSION_COOKIE_NAME = 'likestash_session';
export const SESSION_EXPIRES_IN_MS = 1000 * 60 * 60 * 24 * 7; // 7 天

export class AuthGuardError extends Error {
  public readonly status: 401 | 403;
  constructor(message: string, status: 401 | 403) {
    super(message);
    this.name = 'AuthGuardError';
    this.status = status;
  }
}

export interface AdminSession {
  isAdmin: boolean;
  email: string | null;
  uid: string | null;
}

export function getPublicFirebaseConfigRaw(): string | undefined {
  const envKey = 'NEXT_PUBLIC_FIREBASE_CONFIG';
  return process.env[envKey]?.trim();
}

function getProjectIdFromPublicConfig(): string | undefined {
  const raw = getPublicFirebaseConfigRaw();
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId;
  } catch {
    return undefined;
  }
}

let cachedAdminApp: App | null = null;

export function getFirebaseAdminAuth(): Auth | null {
  try {
    if (!cachedAdminApp) {
      const existing = getApps();
      if (existing.length > 0) {
        cachedAdminApp = existing[0]!;
      } else {
        const serviceAccountRaw =
          process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
        const projectId = getProjectIdFromPublicConfig();

        if (serviceAccountRaw) {
          const parsed = JSON.parse(serviceAccountRaw);
          cachedAdminApp = initializeApp({
            credential: cert(parsed),
            projectId: projectId ?? parsed.project_id,
          });
        } else if (projectId || process.env.GOOGLE_CLOUD_PROJECT) {
          cachedAdminApp = initializeApp({
            credential: applicationDefault(),
            projectId: projectId ?? process.env.GOOGLE_CLOUD_PROJECT,
          });
        } else {
          return null;
        }
      }
    }
    return getAuth(cachedAdminApp);
  } catch {
    return null;
  }
}

export function getAdminAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAIL_ALLOWLIST ?? '';
  const emails = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(emails);
}

export function isAllowedAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const allowlist = getAdminAllowlist();
  if (allowlist.size === 0) return false;
  return allowlist.has(email.trim().toLowerCase());
}

/**
 * 伺服器端驗證 HttpOnly Session Cookie 與 ADMIN_EMAIL_ALLOWLIST 白名單
 */
export async function getAdminSession(): Promise<AdminSession> {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) {
      return { isAdmin: false, email: null, uid: null };
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      return { isAdmin: false, email: null, uid: null };
    }

    const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
    if (
      decoded.email_verified === false ||
      !isAllowedAdminEmail(decoded.email)
    ) {
      return { isAdmin: false, email: null, uid: null };
    }

    return {
      isAdmin: true,
      email: decoded.email ?? null,
      uid: decoded.uid,
    };
  } catch {
    return { isAdmin: false, email: null, uid: null };
  }
}

/**
 * 用於 Server Actions 與管理員專屬 API 的強制權限守衛
 */
export async function requireAdminSession(): Promise<{
  email: string;
  uid: string;
}> {
  const cookieStore = await cookies();
  const hasCookie = Boolean(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const session = await getAdminSession();

  if (!session.isAdmin || !session.email || !session.uid) {
    throw new AuthGuardError(
      hasCookie
        ? '此帳號不在管理員白名單或登入憑證已失效'
        : '請先以管理員帳號登入',
      hasCookie ? 403 : 401
    );
  }

  return { email: session.email, uid: session.uid };
}

/**
 * 驗證通用收集端點 /api/v1/ingest：支援 INGEST_API_TOKEN 或已登入管理員 Session Cookie
 */
export async function verifyIngestAuth(headers: Headers): Promise<{
  authorized: boolean;
  source: 'api_token' | 'admin_session' | null;
}> {
  const configuredToken = process.env.INGEST_API_TOKEN?.trim();
  const authHeader = headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);

  if (configuredToken && match) {
    const bufA = Buffer.from(configuredToken, 'utf8');
    const bufB = Buffer.from(match[1].trim(), 'utf8');
    if (bufA.length === bufB.length && timingSafeEqual(bufA, bufB)) {
      return { authorized: true, source: 'api_token' };
    }
  }

  const session = await getAdminSession();
  if (session.isAdmin) {
    return { authorized: true, source: 'admin_session' };
  }

  return { authorized: false, source: null };
}
