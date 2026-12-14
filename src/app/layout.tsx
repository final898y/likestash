import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LikeStash — 跨平台個人知識收藏與策展網站',
  description:
    '整合 Instagram、Threads、技術 Blog、YouTube 與網頁書籤之跨平台個人知識庫，支援伺服器端公開策展與私人版權雙軌隔離。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased selection:bg-violet-600 selection:text-white dark:bg-stone-950 dark:text-stone-100">
        {children}
      </body>
    </html>
  );
}
