#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="$ROOT/server/data/dumps"
mkdir -p "$OUT_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$OUT_DIR/prisma-$STAMP.dump"

if [[ -z "${PRISMA_DATABASE_URL:-}" ]]; then
  echo "Set PRISMA_DATABASE_URL to the Prisma Postgres URL (do not commit it)." >&2
  exit 1
fi

# Prisma's Node driver adds uselibpqcompat, which libpq rejects.
PRISMA_DATABASE_URL="$(printf '%s\n' "$PRISMA_DATABASE_URL" | sed -E 's/[?&]uselibpqcompat=[^&]*//')"
if [[ "$PRISMA_DATABASE_URL" == *'&'* && "$PRISMA_DATABASE_URL" != *'?'* ]]; then
  PRISMA_DATABASE_URL="${PRISMA_DATABASE_URL/&/?}"
fi
PRISMA_DATABASE_URL="${PRISMA_DATABASE_URL%[?&]}"

# Custom archives from pg_dump 18 are not readable by pg_restore 17.
# The local Docker server is Postgres 17, so dump with a 17 client.
PG_MAJOR=""
if command -v pg_dump >/dev/null 2>&1; then
  PG_MAJOR="$(pg_dump --version | sed -n 's/.* \([0-9][0-9]*\)\..*/\1/p')"
fi

if [[ "$PG_MAJOR" == "17" ]]; then
  pg_dump "$PRISMA_DATABASE_URL" --format=custom --no-owner --no-acl --file="$OUT"
else
  echo "Host pg_dump is ${PG_MAJOR:-missing}; using postgres:17 client." >&2
  docker run --rm --user "$(id -u):$(id -g)" \
    -e HOME=/tmp \
    -e PRISMA_DATABASE_URL \
    -e OUT_NAME="$(basename "$OUT")" \
    -v "$OUT_DIR:/dumps:rw" \
    --entrypoint bash \
    postgres:17 \
    -c 'pg_dump "$PRISMA_DATABASE_URL" --format=custom --no-owner --no-acl --file="/dumps/$OUT_NAME"'
fi

echo "Wrote $OUT"
