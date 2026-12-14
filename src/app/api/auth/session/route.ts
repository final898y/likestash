import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getFirebaseAdminAuth,
  isAllowedAdminEmail,
  SESSION_COOKIE_NAME,
  SESSION_EXPIRES_IN_MS,
} from '@/lib/auth';

const SessionRequestSchema = z.object({
  idToken: z.string().min(10),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = SessionRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: '無效的 ID Token 請求格式' },
        { status: 400 }
      );
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      return NextResponse.json(
        { ok: false, error: '伺服器端 Firebase Admin 尚未完成組態設定' },
        { status: 503 }
      );
    }

    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken, true);
    if (
      decoded.email_verified === false ||
      !isAllowedAdminEmail(decoded.email)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: '此 Google 帳號不在 ADMIN_EMAIL_ALLOWLIST 管理員白名單內',
        },
        { status: 403 }
      );
    }

    const sessionCookie = await adminAuth.createSessionCookie(
      parsed.data.idToken,
      { expiresIn: SESSION_EXPIRES_IN_MS }
    );

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(SESSION_EXPIRES_IN_MS / 1000),
    });

    return NextResponse.json({
      ok: true,
      email: decoded.email ?? null,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Firebase 登入憑證驗證失敗或已過期' },
      { status: 401 }
    );
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  return NextResponse.json({ ok: true });
}
