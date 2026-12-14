import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

if (
  !process.env.DATABASE_URL &&
  typeof process.loadEnvFile === 'function' &&
  existsSync('.env.local')
) {
  process.loadEnvFile('.env.local');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://localhost:5432/likestash',
  },
  verbose: true,
  strict: true,
});
