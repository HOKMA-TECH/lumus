# 0002. PostgreSQL isolado e publicação

O Lumus usa o PostgreSQL 16 já existente no container `hokma-postgres-m8qzqg4e55nc5y0xx4mr00cq`, em `127.0.0.1:5433`. O banco `lumus` e os papéis `lumus_migrator` e `lumus_app` são exclusivos. Não há alteração de `postgresql.conf`, nem exposição da porta 5432, nem revogação de `CONNECT` para o papel `PUBLIC` nos bancos dos outros produtos.

A API escuta só em `127.0.0.1:18731`. O nome `lumus-api.hokmatech.com` não existia na zona. A publicação, quando as credenciais permitem, usa um túnel Cloudflare novo, sem editar os túneis do Lumio nem registros de outros hostnames.

Segredos ficam em `/opt/lumus/api.env`, modo 600. O repositório só versiona `.env.example`.
