# Ordem de execução
|Marco|Trabalho|Evidência para avançar|
|---|---|---|
|M0 Fundação|Criar GitHub, ADRs, diretórios e matriz de dependências. Fixar commits e toolchain. Investigar Qt/WebEngine, Web/WASM, player e motor.|Build Windows inicial e relatório de licença por componente.|
|M1 Prova vertical|Implementar shell → UI → autorizar arquivo → motor → primeiro quadro. Depois fonte de addon e torrent próprio.|Gravações e log sanitizado dos três testes em Windows, incluindo seek e saída limpa.|
|M2 Experiência|Implementar as cinco telas, importação indexada em segundo plano, perfis locais, persistência, busca, detalhes e gerência de addons.|P01–P06, navegação por teclado, importação duplicada, falha parcial e reinício.|
|M3 Reprodução|Faixas, legendas, progresso, cache e recuperação. Implementar fallback por formato e mensagens de erro.|P07 e P09 em rede normal, offline e com fonte lenta.|
|M4 Contas|Migrações, API, e-mail, sessões, segurança, privacidade e interface. Testar com PostgreSQL real isolado.|P08, expiração, replay, autorização entre usuários, backup e restore.|
|M5 Entrega|Implantar API isolada, testar instalador, SBOM, fontes e licenças, validar telas Windows e preparar release GitHub.|P10, relatório de QA e links para todos os artefatos.|
M2 e M4 podem evoluir independentemente após definição dos contratos. Resolva bloqueios do motor e de redistribuição antes de investir em polimento dependente do player.

## Handoff e comandos
Entregar scripts documentados de bootstrap e build a partir de checkout limpo. Interface esperada: scripts/dev.ps1, scripts/test.ps1, scripts/build-windows.ps1, scripts/package-windows.ps1, scripts/smoke-api e scripts/deploy-api. Cada um deve informar pré-requisitos, falhar com código de saída útil e esconder segredos. CI deve usar os mesmos entry points. Publicar versões exatas das ferramentas, amostras autorizadas, comandos executados, resultado por teste, problemas conhecidos e procedimento de suporte. Registrar quem responde pela operação, e-mail do titular de dados e assinatura de código antes do lançamento público.
