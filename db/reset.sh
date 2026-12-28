#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

: "${DATABASE_ADMIN_URL:?Set DATABASE_ADMIN_URL in .env (owner/admin PostgreSQL URL)}"
: "${N2HUB_API_DB_PASSWORD:?Set N2HUB_API_DB_PASSWORD in .env}"

echo "Resetting public schema..."
psql -v ON_ERROR_STOP=1 "$DATABASE_ADMIN_URL" -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"

echo "Running db/setup.sql (unchanged base schema + sample data)..."
psql -v ON_ERROR_STOP=1 "$DATABASE_ADMIN_URL" -f "$ROOT_DIR/db/setup.sql"

echo "Running migrations..."
for f in "$ROOT_DIR"/db/migrations/*.sql; do
  echo "  -> $(basename "$f")"
  psql -v ON_ERROR_STOP=1 "$DATABASE_ADMIN_URL" -f "$f"
done

echo "Setting password for limited n2hub_api role from .env..."
# Pass password safely via psql variable (:api_pw) and format() literal escaping.
psql -v ON_ERROR_STOP=1 "$DATABASE_ADMIN_URL" -v api_pw="$N2HUB_API_DB_PASSWORD" <<'SQL'
SELECT format('ALTER ROLE n2hub_api WITH PASSWORD %L;', :'api_pw') \gexec
SQL

echo "Running SQL seeds..."
for f in "$ROOT_DIR"/db/seed/*.sql; do
  echo "  -> $(basename "$f")"
  psql -v ON_ERROR_STOP=1 "$DATABASE_ADMIN_URL" -f "$f"
done

echo "Seeding demo login accounts (argon2id)..."
node "$ROOT_DIR/db/seed/seed_accounts.mjs"

echo "Database reset complete."
