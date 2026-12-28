import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../..');

function loadEnvFile(filePath: string): void {
  if (!existsSync(filePath)) return;
  const raw = readFileSync(filePath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(resolve(repoRoot, '.env'));
loadEnvFile(resolve(repoRoot, 'server/.env'));

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL (n2hub_api role) is required'),
  ACCESS_TOKEN_SECRET: z.string().min(16, 'ACCESS_TOKEN_SECRET must be at least 16 chars'),
  FILE_URL_SECRET: z.string().min(16, 'FILE_URL_SECRET must be at least 16 chars'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  FILE_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  STORAGE_DIR: z.string().default('./storage'),
  PUBLIC_API_BASE_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGIN: z.string().default('*'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  NODE_ENV: z.string().default('development'),
});

export type AppConfig = z.infer<typeof envSchema> & { resolvedStorageDir: string };

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cachedConfig) return cachedConfig;
  const parsed = envSchema.parse(process.env);
  const resolvedStorageDir = resolve(resolve(__dirname, '..'), parsed.STORAGE_DIR);
  cachedConfig = { ...parsed, resolvedStorageDir };
  return cachedConfig;
}
