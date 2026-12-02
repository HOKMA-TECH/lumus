# Operação da API Lumus

O serviço escuta só em 127.0.0.1. O proxy público encaminha `lumus-api.hokmatech.com` para essa porta, depois da checagem de colisão.

## Inventário

`scripts/deploy-api.ps1 -Mode Inventory` lê a configuração local fora do Git, conecta por SSH e apenas consulta usuário, banco, unidade systemd, porta e server name. Sem colisão, o modo Apply pode criar `/opt/lumus`, o papel `lumus`, o banco `lumus` e a regra exclusiva de proxy. Ele não altera PostgreSQL global nem Cloudflare.

## Backup

`infra/backup/lumus-backup.sh` gera `pg_dump` no formato custom, cifra com a chave apontada por `LUMUS_BACKUP_KEY_FILE` e conserva 7 cópias diárias e 4 semanais.

## Restore

`infra/backup/lumus-restore-test.sh` restaura numa base descartável de nome único e remove essa base ao final. Não usa a base de produção como destino.

## Smoke

`node scripts/smoke-api.mjs` confere HTTPS, o cadastro com o adaptador de e-mail de teste e a limpeza dos dados criados. Segredos não entram no log.
