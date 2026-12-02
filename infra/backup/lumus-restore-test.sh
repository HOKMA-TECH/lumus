#!/bin/sh
set -eu
: "${DATABASE_URL:?DATABASE_URL ausente}"
: "${LUMUS_BACKUP_KEY_FILE:?LUMUS_BACKUP_KEY_FILE ausente}"
file=${1:?informe o dump}
name="lumus_restore_$(date -u +%Y%m%d%H%M%S)_$$"
plain=$(mktemp)
openssl enc -d -aes-256-cbc -pbkdf2 -in "$file" -out "$plain" -pass "file:$LUMUS_BACKUP_KEY_FILE"
psql "$DATABASE_URL" -c "CREATE DATABASE $name"
restore_url=$(printf '%s' "$DATABASE_URL" | sed "s#/[^/]*\$#/$name#")
pg_restore --dbname="$restore_url" --no-owner --exit-on-error "$plain"
psql "$DATABASE_URL" -c "DROP DATABASE $name"
rm -f "$plain"
echo "restore descartável concluído"
