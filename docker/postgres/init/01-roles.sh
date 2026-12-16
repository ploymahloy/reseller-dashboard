#!/bin/bash
# Init runs only when the data volume is first created.
# Changing passwords later requires ALTER ROLE, or removing the volume
# (docker compose down -v) so this script runs again.
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  DO \$\$
  BEGIN
    CREATE ROLE app_tenant NOINHERIT LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${APP_PASSWORD}';
  EXCEPTION
    WHEN duplicate_object THEN
      ALTER ROLE app_tenant WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${APP_PASSWORD}';
  END
  \$\$;
  GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO app_tenant;
  GRANT USAGE ON SCHEMA public TO app_tenant;
EOSQL
