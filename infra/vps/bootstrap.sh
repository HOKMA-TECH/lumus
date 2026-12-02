#!/bin/bash
set -euo pipefail
PG=$(docker ps --format '{{.Names}}' | grep '^hokma-postgres' | head -n 1)
if [ -z "$PG" ]; then
  echo 'Postgres Hokma não encontrado'
  exit 1
fi
echo "PG_CONTAINER=$PG"
echo '---SAUDE-ANTES---'
docker ps --filter health=unhealthy --format '{{.Names}}' || true
curl -fsS -o /dev/null -w 'api.hokmatech.com %{http_code}\n' https://api.hokmatech.com/health/ready || echo 'api.hokmatech.com indisponível no teste'

if ! id lumus >/dev/null 2>&1; then
  sudo useradd --system --home-dir /opt/lumus --create-home --shell /usr/sbin/nologin lumus
fi
sudo mkdir -p /opt/lumus/app /opt/lumus/backups
sudo chown lumus:lumus /opt/lumus /opt/lumus/backups
sudo chmod 750 /opt/lumus

exists=$(docker exec "$PG" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d postgres -tAc "SELECT datname FROM pg_database WHERE datname='\''lumus'\''"')
if [ "$exists" = "lumus" ]; then
  echo 'BANCO lumus já existe; nenhuma exclusão foi feita'
else
  app_pw=$(openssl rand -hex 24)
  mig_pw=$(openssl rand -hex 24)
  token=$(openssl rand -hex 32)
  umask 077
  sudo tee /opt/lumus/api.env >/dev/null <<EOF
BIND_HOST=127.0.0.1
PORT=18731
DATABASE_URL=postgres://lumus_app:${app_pw}@127.0.0.1:5433/lumus
DATABASE_MIGRATOR_URL=postgres://lumus_migrator:${mig_pw}@127.0.0.1:5433/lumus
PUBLIC_BASE_URL=https://lumus-api.hokmatech.com
TOKEN_SECRET=${token}
MAIL_FROM=nao-responda@hokmatech.com
SMTP_URL=
LOG_RETENTION_DAYS=30
EOF
  sudo chown lumus:lumus /opt/lumus/api.env
  sudo chmod 600 /opt/lumus/api.env
  umask 077
  cat > /tmp/lumus-init.sql <<SQL
CREATE ROLE lumus_migrator LOGIN PASSWORD '${mig_pw}';
CREATE ROLE lumus_app LOGIN PASSWORD '${app_pw}';
CREATE DATABASE lumus OWNER lumus_migrator;
REVOKE ALL ON DATABASE lumus FROM PUBLIC;
GRANT CONNECT ON DATABASE lumus TO lumus_migrator, lumus_app;
SQL
  dbs=$(docker exec "$PG" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d postgres -tAc "SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> '\''lumus'\''"')
  for db in $dbs; do
    printf 'REVOKE CONNECT ON DATABASE "%s" FROM lumus_app, lumus_migrator;\n' "$db" >> /tmp/lumus-init.sql
  done
  docker exec -i "$PG" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1' < /tmp/lumus-init.sql
  cat > /tmp/lumus-schema.sql <<'SQL'
GRANT ALL ON SCHEMA public TO lumus_migrator;
GRANT USAGE ON SCHEMA public TO lumus_app;
ALTER DEFAULT PRIVILEGES FOR ROLE lumus_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lumus_app;
ALTER DEFAULT PRIVILEGES FOR ROLE lumus_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO lumus_app;
SQL
  docker exec -i "$PG" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d lumus -v ON_ERROR_STOP=1' < /tmp/lumus-schema.sql
  rm -f /tmp/lumus-init.sql /tmp/lumus-schema.sql
  echo 'BANCO lumus criado e isolado'
fi
echo '---SAUDE-DEPOIS---'
docker ps --filter health=unhealthy --format '{{.Names}}' || true
curl -fsS -o /dev/null -w 'api.hokmatech.com %{http_code}\n' https://api.hokmatech.com/health/ready || true
