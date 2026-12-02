# 0002. Fronteira local de segurança

O renderer nasce com `nodeIntegration` desligado, `contextIsolation` ligado e `sandbox` ligado. Navegação e novas janelas são recusadas. O preload expõe somente operações nomeadas e valores serializáveis.

O host HTTP e o motor escutam apenas em `127.0.0.1`. Cada execução do aplicativo gera um bearer efêmero. O processo principal injeta esse bearer nas chamadas locais; o renderer não o lê. Caminhos entram na biblioteca somente depois de um seletor nativo ou de um prefixo concedido, passam por `realpath` e não atravessam links que escapem da concessão.

Segredos de conta e URLs de addon com configuração ficam no cofre do Electron (`safeStorage`), gravados como texto cifrado. O refresh token não volta ao renderer. Logs não registram senha, token, caminho local, título assistido nem URL configurada.
