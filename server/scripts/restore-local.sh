#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DUMP="${1:-}"
if [[ -z "$DUMP" || ! -f "$DUMP" ]]; then
  echo "Usage: $0 server/data/dumps/prisma-....dump" >&2
  exit 1
fi

DATABASE_URL="${DATABASE_URL:-postgres://migrator:migrator@localhost:5433/reseller}"
APP_DATABASE_URL="${APP_DATABASE_URL:-postgres://app_tenant:app_tenant@localhost:5433/reseller}"

until docker compose -f "$ROOT/docker-compose.yml" exec -T postgres pg_isready -U migrator -d reseller; do
  sleep 1
done

# Drop and recreate public schema objects by restoring into empty DB.
# Prefer a fresh volume for the first cutover: docker compose down -v && docker compose up -d
pg_restore --dbname="$DATABASE_URL" --no-owner --no-acl --verbose "$DUMP" || true
# pg_restore returns non-zero on some benign errors; verify counts instead:

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
GRANT USAGE ON SCHEMA public TO app_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_tenant;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_tenant;
SQL

echo "Row counts (migrator):"
psql "$DATABASE_URL" -c "SELECT 'business' AS t, count(*) FROM business UNION ALL SELECT 'app_user', count(*) FROM app_user UNION ALL SELECT 'item', count(*) FROM item"

echo "Smoke as app_tenant (should connect):"
psql "$APP_DATABASE_URL" -c "SELECT current_user"
