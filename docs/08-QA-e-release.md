# Validação final
Usar conta Windows padrão e VM limpa. Manter uma segunda VM para atualização. QA reproduzível usa vídeos próprios, addon HTTP controlado com fixtures de catálogo/filme/série/legendas, arquivo torrent próprio com seeder local e caixa de e-mail de testes. Dados simulados entram apenas no ambiente de testes.

|Ensaio|Resultado esperado|
|---|---|
|Instalação limpa e primeiro início offline|Visível a tela aprovada com duas opções; sem catálogos externos instalados.|
|Pasta com Unicode, arquivos repetidos, mídia ausente e acesso negado|Indexação continua; um item por arquivo e erros acionáveis. Remoção da biblioteca preserva original.|
|MP4 H.264/AAC, MKV com múltiplas faixas, legenda SRT e torrent de teste|Primeiro quadro, seek a 50%, alternância de faixa, pausa e retomada após fechar. Registrar arquivo e resultado real por formato.|
|Manifesto válido/configurado, inválido, lento, duplicado e desinstalado|Validação, isolamento, deduplicação, cancelamento e remoção sem segredos em logs.|
|Série com 2 temporadas e episódios|Lista correta, ID de episódio chega ao stream e progresso pertence ao episódio.|
|Queda do motor, rede interrompida, cache cheio|UI se recupera ou orienta nova tentativa. Fechar app encerra filhos e libera locks.|
|Cadastro, verificação, login, recuperação, logout, exportação e exclusão|E-mails de teste entregues; usuário B não acessa recursos de A. Revogação encerra sessão.|
|Duas renovações simultâneas, exclusão repetida e upgrade interrompido|Sem sessão órfã, duplicação ou perda da coleção.|
|Instalador e API|Verificar assinatura, checksum, instalação, upgrade, desinstalação, TLS, readiness, backup restaurado e rollback ensaiado.|
|Revisão visual|Comparar lado a lado capturas do Lumus.html e do build Windows, usando mesmo viewport, zoom, conteúdo e estado. Registrar diferenças e corrigir divergências visuais. Usar design/ como apoio, conferir foco, contraste, zoom e leitura de labels.|
|Auditoria comercial|Inventário cobre arquivos instalados; fontes reproduzem build e avisos estão acessíveis ao comprador.|

Salvar evidências por tag em evidence/<versao> com OS/build, hardware, dependências, resultado esperado/observado e artefato. Classificar como passou, falhou ou não executado. Para entrega comercial, comprovar os P01–P10, resolver falhas bloqueantes, documentar limites de codecs e concluir autorização de distribuição dos binários finais.
