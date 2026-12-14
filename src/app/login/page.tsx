'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { ArrowLeft, KeyRound, Loader2, ShieldCheck } from 'lucide-react';

function parsePublicFirebaseConfig(): FirebaseOptions | null {
  const raw = process.env.NEXT_PUBLIC_FIREBASE_CONFIG;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FirebaseOptions;
    return parsed.apiKey ? parsed : null;
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firebaseConfig = parsePublicFirebaseConfig();

  async function handleGoogleLogin() {
    if (!firebaseConfig) {
      setError('尚未設定 NEXT_PUBLIC_FIREBASE_CONFIG 環境變數');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const app =
        getApps().length > 0
          ? getApps()[0]!
          : initializeApp(firebaseConfig);
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const credential = await signInWithPopup(auth, provider);
      const idToken = await credential.user.getIdToken(true);

      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? '登入驗證未通過管理員白名單');
        await auth.signOut().catch(() => undefined);
        setLoading(false);
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google OAuth 登入程序發生錯誤'
      );
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm dark:border-stone-800 dark:bg-stone-900">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
        >
          <ArrowLeft className="h-4 w-4" />
          返回公開展示首頁
        </Link>

        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
          <ShieldCheck className="h-6 w-6" />
        </div>

        <h1 className="text-2xl font-bold tracking-tight">
          管理員私人模式登入
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
          透過 Firebase Google OAuth 驗證身分並換發伺服器端{' '}
          <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs dark:bg-stone-800">
            HttpOnly
          </code>{' '}
          Session Cookie，解鎖私有 GCS 代表縮圖、完整串文／逐字稿、私密收藏與整理功能。
        </p>

        {!firebaseConfig && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>本地環境提示：</strong>目前尚未注入{' '}
            <code>NEXT_PUBLIC_FIREBASE_CONFIG</code>，您仍可直接瀏覽首頁的公開策展展示模式。
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading || !firebaseConfig}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-3 text-sm font-medium text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {loading ? '正在驗證管理員白名單...' : '使用 Google 帳號登入'}
        </button>
      </div>
    </main>
  );
}
