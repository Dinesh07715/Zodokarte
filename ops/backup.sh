#!/usr/bin/env bash
# Saves a copy of the whole database in one file, encrypted if BACKUP_PASSPHRASE is set.
#   DATABASE_URL=postgresql://… BACKUP_PASSPHRASE=… ops/backup.sh [folder]
# The file holds customers' names, phone numbers and addresses. Keep it private and never in this repository.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the database to copy}"
folder="${1:-.}"
file="$folder/zodokarte-$(date -u +%Y%m%d-%H%M%S).dump"
umask 077
mkdir -p "$folder"
trap 'rm -f "$file.part"' EXIT

if [ -n "${BACKUP_PASSPHRASE:-}" ]; then
  export BACKUP_PASSPHRASE
  file="$file.enc"
  pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" |
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$file.part"
else
  echo "Warning: BACKUP_PASSPHRASE is not set, so this file is not encrypted." >&2
  pg_dump --format=custom --no-owner --no-privileges --file="$file.part" "$DATABASE_URL"
fi
mv "$file.part" "$file"
echo "Saved $file ($(du -h "$file" | cut -f1))"
