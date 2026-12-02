#!/bin/sh
set -eu
umask 077
: "${DATABASE_URL:?DATABASE_URL ausente}"
: "${LUMUS_BACKUP_KEY_FILE:?LUMUS_BACKUP_KEY_FILE ausente}"
dest=${LUMUS_BACKUP_DIR:-/var/backups/lumus}
mkdir -p "$dest/daily" "$dest/weekly"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$dest/daily/lumus-$stamp.dump"
pg_dump --format=custom --file="$file.plain" "$DATABASE_URL"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$file.plain" -out "$file" -pass "file:$LUMUS_BACKUP_KEY_FILE"
rm -f "$file.plain"
ls -1t "$dest/daily"/lumus-*.dump 2>/dev/null | awk 'NR>7' | xargs -r rm -f
if [ "$(date -u +%u)" = "7" ]; then
  cp "$file" "$dest/weekly/lumus-$stamp.dump"
  ls -1t "$dest/weekly"/lumus-*.dump 2>/dev/null | awk 'NR>4' | xargs -r rm -f
fi
echo "backup retenção 7 diários e 4 semanais"
