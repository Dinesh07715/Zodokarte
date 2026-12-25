#!/usr/bin/env bash
# Puts a copy made by backup.sh into an EMPTY database and checks it.
#   TARGET_DATABASE_URL=postgresql://… BACKUP_PASSPHRASE=… ops/restore.sh file
# It refuses a database that already has tables, so it can never overwrite the live one.
set -euo pipefail
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to an empty database}"
file="${1:?Name the backup file}"
query() { psql -X -v ON_ERROR_STOP=1 -At "$TARGET_DATABASE_URL" -c "$1"; }

if [ "$(query "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")" != 0 ]; then
  echo "This database is not empty. Create a new one and restore into that." >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dump="$file"
if [[ "$file" == *.enc ]]; then
  : "${BACKUP_PASSPHRASE:?This copy is encrypted: set BACKUP_PASSPHRASE}"
  export BACKUP_PASSPHRASE
  dump="$work/copy.dump"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$file" -out "$dump"
fi
# All or nothing: a damaged file leaves the database empty.
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$TARGET_DATABASE_URL" "$dump"

echo "Restored. Compare these with what you expect:"
query "SELECT 'customers: ' || count(*) FROM users WHERE role = 'CUSTOMER'
  UNION ALL SELECT 'bookings: ' || count(*) || ', latest ' || coalesce(max(created_at)::text, 'none') FROM bookings
  UNION ALL SELECT 'snack orders: ' || count(*) || ', latest ' || coalesce(max(created_at)::text, 'none') FROM snack_orders
  UNION ALL SELECT 'payments: ' || count(*) FROM payments
  UNION ALL SELECT 'migrations: ' || count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL"
