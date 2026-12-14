import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Cloud Run 多階段容器化部署必須啟用 standalone
  output: 'standalone',
  // 確保原生影像處理與 GCP / Firebase Admin 伺服器端 SDK 不被前端打包器混入
  serverExternalPackages: ['sharp', '@google-cloud/storage', 'firebase-admin'],
  poweredByHeader: false,
};

export default nextConfig;
