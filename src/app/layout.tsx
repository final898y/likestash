import type { Metadata } from 'next';
import { JetBrains_Mono, Noto_Sans_TC, Noto_Serif_TC } from 'next/font/google';
import './globals.css';

const notoSerifTc = Noto_Serif_TC({
  weight: ['600', '700'],
  subsets: ['latin'],
  preload: false,
  display: 'swap',
  variable: '--font-serif-tc',
});

const notoSansTc = Noto_Sans_TC({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  preload: false,
  display: 'swap',
  variable: '--font-sans-tc',
});

const jetbrainsMono = JetBrains_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono-jb',
});

export const metadata: Metadata = {
  title: 'LikeStash — 陽光胡桃木書桌上的數位知識手帳',
  description:
    '整合 Instagram、Threads、技術 Blog、YouTube 與網頁書籤之跨平台個人知識收藏與策展網站，支援伺服器端公開書架與私密書房雙軌隔離。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-Hant"
      className={`${notoSerifTc.variable} ${notoSansTc.variable} ${jetbrainsMono.variable}`}
    >
      <body className="walnut-desk-bg min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
