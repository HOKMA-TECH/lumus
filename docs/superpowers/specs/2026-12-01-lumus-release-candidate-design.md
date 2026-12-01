# Lumus Windows Release Candidate — Design

## Objetivo

Entregar um release candidate Windows x64 instalável e não assinado do Lumus, com interface fiel ao `Lumus.html`, catálogo inicial vazio, biblioteca local persistente, addons compatíveis com o protocolo Stremio, reprodução local e remota, torrent, contas opcionais e serviço de API isolado.

## Decisões aprovadas

- O shell Windows será Electron com `contextIsolation` habilitado e Node desabilitado no renderer.
- O motor local será `stremio-native/stream-server`, fixado por commit e distribuído como processo auxiliar.
- O `stream-server` ficará restrito ao loopback, será iniciado e encerrado pelo Lumus e terá cache e diretório próprios.
- O renderer usará o player HTML5 para os fluxos HTTP/HLS entregues pelo host e pelo motor.
- A entrega será identificada como release candidate não assinado.
- O catálogo de produção começará vazio. Conteúdo demonstrativo existirá somente em fixtures de teste.

## Arquitetura

### Electron main

Cria a janela, controla o ciclo de vida, abre seletores nativos de arquivos e pastas, protege segredos com `safeStorage`, aplica permissões mínimas e supervisiona os processos auxiliares. Somente uma API estreita e tipada será exposta pelo preload.

### Host local

Servidor HTTP restrito ao loopback com credencial efêmera por execução. Mantém biblioteca, addons, configurações e progresso em SQLite por perfil. Autoriza somente caminhos escolhidos pelo usuário e entrega mídia local com HTTP Range quando não for necessária adaptação.

### Frontend

Reproduz os estados, textos, medidas, cores, responsividade e interações do `Lumus.html`. Não possui acesso direto a Node, sistema de arquivos ou credenciais. Comunica-se com o host e com o preload por contratos explícitos.

### Motor de mídia

O `stream-server` atende torrents, cache, busca temporal, HLS, FFmpeg/FFprobe e extração de legendas. O fork/revisão fixada deve corrigir ou mitigar a superfície de proxy/SSRF antes da distribuição. O processo usa porta loopback dinâmica, diretório exclusivo e limites de recursos.

### API remota

Fastify e PostgreSQL permanecem separados do aplicativo local. A API atende contas, sessões, preferências, exportação e exclusão. O aplicativo funciona como visitante e reproduz mídia local sem rede.

## Fluxos

### Primeira abertura

Banco vazio e nenhuma fonte instalada. A interface mostra somente as duas escolhas aprovadas: mídia própria e addon personalizado.

### Mídia própria

O seletor nativo retorna caminhos autorizados. O host indexa em segundo plano, deduplica por identidade estável e persiste no SQLite. Cancelar preserva o estado anterior. Remover uma referência nunca remove o arquivo original.

### Addons

O host consulta e valida o manifesto, preserva o prefixo configurado, apresenta nome, origem e recursos antes da confirmação e protege material sensível com o cofre do sistema. Catálogo, meta, stream e subtitles seguem o protocolo e mantêm identidade composta por addon, tipo, item e episódio.

### Reprodução

Arquivos compatíveis usam entrega direta com Range. Formatos que exigem adaptação e torrents passam pelo `stream-server`. O primeiro uso P2P exige confirmação explícita sobre exposição do IP. O player oferece pausa, seek, volume, tela cheia, áudio, legendas, estados de carregamento/reconexão/erro e retomada persistida.

### Contas e offline

Contas são opcionais. Refresh tokens ficam protegidos no cofre do Windows. Biblioteca e progresso local continuam funcionando offline. Falhas remotas não removem resultados válidos de outras fontes.

## Segurança e falhas

- Renderer sem Node e sem acesso direto ao sistema operacional.
- Host e motor limitados ao loopback e protegidos por credenciais efêmeras quando o protocolo permitir.
- URLs, redirects, tamanhos e destinos de rede são validados; redes privadas ficam bloqueadas salvo autorização local explícita.
- Uma queda do motor permite uma reinicialização controlada; falhas repetidas geram mensagem acionável.
- Cache cheio, formato incompatível e fonte lenta têm estados distintos.
- Logs excluem tokens, senhas, caminhos, títulos assistidos e URLs configuradas.
- Processos filhos e locks são encerrados ao fechar o aplicativo.

## Qualidade e aceite

- Testes seguem TDD e usam fixtures próprias.
- P01–P10 são validados em Windows, incluindo reinício, offline e falhas parciais.
- MP4, MKV, SRT e torrent próprio são testados com primeiro quadro, seek a 50%, pausa e retomada.
- Cada estado do build é comparado visualmente com o mesmo estado do `Lumus.html`.
- Teclado, foco, Narrador, 1280×720, 1920×1080, 100% e 150% são verificados.
- Instalador, atualização e desinstalação são testados sem ferramentas de desenvolvimento.
- API é testada em PostgreSQL isolado, com e-mail de teste, concorrência, backup e restore.

## Release e operação

- Empacotamento Windows por NSIS, marcado como release candidate não assinado.
- Repositório GitHub privado próprio, CI com versões e actions fixadas por SHA e release por tag.
- SBOM, inventário de arquivos, avisos legais, fontes correspondentes, checksums e evidências sanitizadas acompanham a tag.
- A implantação usa somente recursos novos do Lumus após verificar colisões de domínio, porta, banco, proxy e serviços.
- Acesso à VPS usa agente SSH; credenciais Cloudflare permanecem fora do repositório e dos logs.

## Limites da entrega

Ficam fora deste release candidate: assinatura Authenticode, cobrança, publicidade, loja de addons, aplicativos móveis, TV e sincronização de arquivos de mídia entre dispositivos.
