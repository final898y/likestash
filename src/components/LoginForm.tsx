'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { ArrowLeft, KeyRound, Loader2 } from 'lucide-react';

interface LoginFormProps {
  firebaseConfig: FirebaseOptions | null;
}

export function LoginForm({ firebaseConfig }: LoginFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <div className="tomoe-notebook relative p-7 sm:p-8">
        <div
          aria-hidden="true"
          data-admin="true"
          className="ribbon-bookmark"
        >
          書房
        </div>

        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-[#68584D] transition hover:text-[#B84A39]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回公開書架（Public Showcase）
        </Link>

        <div className="mb-5 flex items-center gap-3">
          <div className="brass-brand-badge flex items-center justify-center">
            <span className="font-serif-editorial text-2xl font-bold text-[#2C221E]">
              L
            </span>
          </div>
          <div>
            <span className="font-mono-code rounded border border-[#B84A39]/55 bg-[#B84A39]/8 px-1.5 py-0.5 text-[10px] font-semibold text-[#B84A39]">
              PRIVATE VAULT
            </span>
            <h1 className="font-serif-editorial mt-1 text-xl font-bold text-[#2C221E]">
              開啟私密書房（Admin）
            </h1>
          </div>
        </div>

        <p className="text-xs leading-[1.75] text-[#68584D]">
          透過 Firebase Google OAuth 驗證管理員白名單並換發伺服器端{' '}
          <code className="font-mono-code rounded bg-[#F2E8D7] px-1.5 py-0.5 text-[11px] text-[#2C221E]">
            HttpOnly
          </code>{' '}
          Session Cookie，解鎖拍立得私有相片顯影、合併完整串文／離線全文、圖面 OCR
          逐字稿與牛皮紙快速剪貼入冊功能。
        </p>

        {!firebaseConfig && (
          <div className="mt-5 rounded-xl border border-[#B5843C]/50 bg-[#F2E8D7] p-3.5 text-xs leading-relaxed text-[#2C221E]">
            <strong>環境提示：</strong>目前尚未注入{' '}
            <code className="font-mono-code">NEXT_PUBLIC_FIREBASE_CONFIG</code>
            ，您仍可返回首頁瀏覽公開書架策展模式。
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-[#B84A39]/45 bg-[#B84A39]/10 p-3.5 text-xs leading-relaxed text-[#B84A39]">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading || !firebaseConfig}
          className="mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2C221E] px-4 py-3 text-xs font-semibold text-[#FAF6EE] shadow-sm transition hover:bg-[#B84A39] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {loading ? '正在驗證管理員白名單...' : '使用 Google 帳號開啟書房'}
        </button>
      </div>
    </main>
  );
}
