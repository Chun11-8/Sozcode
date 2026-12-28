import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '../..');
const require = createRequire(resolve(rootDir, 'server/package.json'));

const argon2 = require('argon2');
const { Client } = require('pg');

function loadEnv(filePath) {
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

loadEnv(resolve(rootDir, '.env'));

const adminUrl = process.env.DATABASE_ADMIN_URL;
if (!adminUrl) {
  console.error('Missing DATABASE_ADMIN_URL in .env');
  process.exit(1);
}

const defaultPwd = process.env.SEED_DEFAULT_PASSWORD;
const accounts = [
  {
    user_id: '20000000-0000-0000-0000-000000000001',
    email: 'aung.min@example.com',
    password: process.env.SEED_AUNG_PASSWORD || defaultPwd,
  },
  {
    user_id: '20000000-0000-0000-0000-000000000002',
    email: 'susu.h@example.com',
    password: process.env.SEED_SUSU_PASSWORD || defaultPwd,
  },
  {
    user_id: '20000000-0000-0000-0000-000000000003',
    email: 'ravi.k@example.com',
    password: process.env.SEED_RAVI_PASSWORD || defaultPwd,
  },
];

for (const acc of accounts) {
  if (!acc.password || acc.password.length < 8) {
    console.error(
      `Missing or short password for ${acc.email}. Set SEED_DEFAULT_PASSWORD (8+ chars) in .env.`
    );
    process.exit(1);
  }
}

const client = new Client({ connectionString: adminUrl });
await client.connect();
try {
  for (const acc of accounts) {
    const hash = await argon2.hash(acc.password, { type: argon2.argon2id });
    await client.query(
      `INSERT INTO public.app_accounts (user_id, email, password_hash)
       VALUES ($1, lower(btrim($2)), $3)
       ON CONFLICT (user_id) DO UPDATE SET
         email = EXCLUDED.email,
         password_hash = EXCLUDED.password_hash`,
      [acc.user_id, acc.email, hash]
    );
  }
  console.log('Seeded 3 demo accounts into app_accounts (argon2id hashed).');
} finally {
  await client.end();
}
