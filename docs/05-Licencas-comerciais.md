# Plano comercial e inventário
Adotar distribuição comercial com cumprimento do copyleft aplicável ao desktop. Preço e modelo de receita são decisões do proprietário. Repositório GitHub privado durante desenvolvimento é uma opção; distribuir a versão final com a forma de acesso ao código correspondente exigida pela licença. Preservar direitos dos destinatários. Registrar decisão sobre a licença do código original e direitos da marca separadamente. A licença de um repositório não estabelece automaticamente as licenças de seus binários, dependências ou ativos.

|Componente|Evidência inicial e decisão de engenharia|
|---|---|
|Stremio Web|Projeto declara GPL-2.0. Ler licença e cabeçalhos do commit para distinguir only/or-later. Guardar histórico do fork e fontes de construção.|
|Stremio Shell|Projeto indica GPL-3.0. Analisar combinação com frontend GPL-2.0, mecanismo de ligação e entrega. Um processo separado não resolve automaticamente compatibilidade. Alternativa de host em 02.|
|Stremio Core / ponte WASM|Core indica MIT. Verificar separadamente crate de ponte, glue JS, artefato WASM e crates transitivas.|
|Stremio Video|Verificar licença expressa na versão realmente resolvida de npm/Git. Se inconclusiva, remover dependência inclusive do bundle transitivo e implementar adaptador próprio.|
|Addon SDK / BeamUp|SDK indica MIT, útil a fixtures de addons. BeamUp opcional para hospedagem; não incorporar serviço externo ao instalador.|
|Translations / Icons|Conferir autorização separada para traduções, fontes e ícones. Preferir strings PT-BR próprias e ícones próprios quando o direito de uso estiver indefinido.|
|stremio-native/stream-server|Repositório declara MIT. Auditar backend de torrent habilitado, features Rust/C++, dependências nativas e ferramentas efetivamente embarcadas.|
|FFmpeg, FFprobe, libmpv/mpv, Qt, codecs|Guardar configuração de build, origem, patches e lista de DLLs/plugins. Flags GPL, nonfree, bibliotecas externas e módulos Qt mudam a avaliação. Verificar condições de LGPL como substituição/relink e fontes quando aplicáveis. Avaliar patentes por mercado de distribuição.|
|Imagens, logo, fonte e marca|Registrar procedência, termos de uso e permissão de cada ativo final. Usar Segoe UI instalada no sistema. Validar nome comercial e titular antes da publicação.|

**Evidência por release.** Para cada item registrar nome, versão e SHA, URL, arquivo de licença e copyright, expressão SPDX verificada, forma de uso, modificação, obrigações, responsável e evidência. Gerar SBOM SPDX ou CycloneDX a partir da instalação final, incluindo executáveis, fontes, plugins, assets, JS e WASM. Conciliar SBOM com arquivos do instalador. Publicar avisos em Sobre > Licenças e junto ao pacote. Entregar fontes correspondentes, scripts e patches conforme a licença da versão efetivamente distribuída. Fazer build de verificação a partir do arquivo de fontes publicado. Excluir segredos das fontes e evidências. Resolver itens ambíguos por revisão especializada ou substituição antes do release; continuar trabalho independente.

Fontes para conferir no commit fixado:
- https://github.com/Stremio/stremio-web
- https://github.com/Stremio/stremio-shell
- https://github.com/Stremio/stremio-core
- https://github.com/Stremio/stremio-video
- https://github.com/Stremio/stremio-icons
- https://github.com/Stremio/stremio-translations
- https://github.com/Stremio/stremio-addon-sdk
- https://github.com/stremio-native/stream-server
- https://ffmpeg.org/legal.html
- https://www.gnu.org/licenses/gpl-faq.html
- https://www.qt.io/licensing/open-source-lgpl-obligations
