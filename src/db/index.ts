import { Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

export type AppDatabase = NeonDatabase<typeof schema>;

let cachedPool: Pool | null = null;
let cachedDb: AppDatabase | null = null;

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

/**
 * 延遲初始化 Neon Serverless 連線池，避免建置階段（next build）未注入 DATABASE_URL 時拋錯。
 */
export function getDb(): AppDatabase {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL 環境變數尚未設定，無法建立 Neon PostgreSQL 連線。'
    );
  }
  if (!cachedDb || !cachedPool) {
    cachedPool = new Pool({ connectionString });
    cachedDb = drizzle(cachedPool, { schema });
  }
  return cachedDb;
}

export { schema };
