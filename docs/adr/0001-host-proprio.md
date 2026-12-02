# 0001. Host próprio e licenças

O shell Stremio é GPL-3.0 e o Stremio Web declara GPL-2.0, sem a cláusula “or later” no LICENSE.md. A combinação não é segura, e a interface exigida é a do Lumus.html, não a do Stremio. Esta versão não incorpora Stremio Web, Shell, Core, Video, ícones, traduções nem stream-server.

O aplicativo Windows é um host Node que serve a interface e abre o Edge em modo aplicativo, sobre o WebView2/Edge já instalado no Windows 11. O protocolo de addons foi reimplementado em código próprio. FFmpeg não é redistribuído. Se existir no PATH da máquina, o host pode usá-lo só para remuxar MKV em MP4; a ausência produz erro explícito.

Segoe UI permanece a fonte do sistema. O catálogo inicial continua vazio.
