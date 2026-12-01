# Serviço de contas
TypeScript + Fastify, PostgreSQL existente, migrações SQL versionadas. Publicar OpenAPI 3.1 validado em CI a partir dos schemas de entrada e saída. Prefixo /v1. Datas UTC RFC3339, UUID para IDs. Erro comum {code,message,requestId}. 400 validação, 401 sessão inválida, 403 acesso negado, 404 recurso ausente, 409 conflito, 429 excesso de tentativas. Limitar corpo e paginação.

|Método e rota|Contrato mínimo|
|---|---|
|POST /auth/register|email, senha, nome → 202 genérico e e-mail de verificação|
|POST /auth/verify|token de uso único → 204|
|POST /auth/login|email, senha, nomeDispositivo → accessToken, refreshToken, expiresIn|
|POST /auth/refresh|refreshToken → novo par por rotação atômica|
|POST /auth/logout|refreshToken → revogar sessão, 204 idempotente|
|POST /auth/forgot e /auth/reset|email → 202 genérico; token e novaSenha → 204, invalida sessões|
|GET/PATCH /me|perfil autenticado; atualizar nome e preferências permitidas|
|GET /sessions e DELETE /sessions/{id}|listar dispositivos próprios; revogar somente sessão própria|
|POST /privacy/export e GET /privacy/export/{id}|202 com ID; estado e download temporário autenticado|
|DELETE /me|reautenticação, revogar sessões, excluir/anomizar dados conforme política; 202 com protocolo|
|GET /health/live e /health/ready|liveness do processo e readiness do banco, sem detalhes secretos|

Banco: users(id PK,email_normalizado UNIQUE,password_hash,nome,verified_at,created_at); sessions(id PK,user_id FK,device_label,family_id,refresh_hash UNIQUE,expires_at,revoked_at); action_tokens(token_hash PK,user_id FK,purpose,expires_at,used_at); preferences(user_id PK/FK,settings JSONB,updated_at); privacy_jobs(id PK,user_id FK,status,type,expires_at); audit_events(id PK,subject_id anulável,event_type,request_id,occurred_at). Indexar sessões por usuário, tokens por expiração e auditoria por data. Definir cascatas explícitas para exclusão e anonimizar auditoria quando cabível. Exportações expiram e são apagadas. Migrações transacionais com controle de execução única.

Hash de senhas Argon2id parametrizado e aferido na VPS. Segredos aleatórios de alta entropia nos tokens opacos; armazenar apenas hashes dos segredos persistidos no servidor. Acesso curto e refresh com rotação e detecção de reutilização; cliente serializa refresh concorrente. Revogação deve invalidar sessões sensíveis imediatamente. Rate limit por conta e origem nas rotas de autenticação. E-mail transacional fora de logs. Não aceitar user_id do cliente como autoridade. Fluxos de exclusão e exportação autenticados, com confirmação explícita para exclusão.

Log estruturado com requestId, rota normalizada, evento, latência e status. Excluir senha, token, URL configurada, títulos assistidos e caminhos locais. Proposta de retenção inicial de logs operacionais: 30 dias, com rotação automática; formalizar finalidade, prazo de cada classe, aviso de privacidade, canal do titular e procedimento de incidente antes da publicação. Registrar operação de restore e reaplicar exclusões ocorridas após o backup. Referência: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
