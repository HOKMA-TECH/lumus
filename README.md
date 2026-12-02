# Lumus para Windows
Kit de execução v1.0 · Produto comercial em português do Brasil.

Abra esta pasta no agente de desenvolvimento e envie o conteúdo de PROMPT-CODEX.md. Leia AGENTS.md, depois os documentos numerados em docs/. As cinco imagens em design/ mostram, em ordem, a abertura e os dois caminhos para obter conteúdo. Abra Lumus.html diretamente no navegador para conferir a interface. A prancha e o brandbook atualizados estão em design/. O HTML prevalece sobre as imagens.

A entrega esperada é um instalador Windows testado, um serviço de contas operado na VPS, o código versionado no GitHub e um pacote de fontes e licenças correspondente ao release. Este kit é a especificação de implementação.

Decisões propostas para tornar a primeira entrega executável: Windows 11 x64, experiência local como visitante, conta opcional, API em TypeScript e subdomínio lumus-api.hokmatech.com se disponível. Monetização, assinatura paga, TVs e aplicativos móveis ficam para decisões futuras.

## Como executar esta versão

Pré-requisito: Node.js 24.14.0. Os scripts falham com código de saída diferente de zero quando um passo não conclui.

- `scripts/test.ps1` roda a suíte.
- `scripts/dev.ps1` sobe a interface em `http://127.0.0.1:47321`.
- `scripts/package-windows.ps1` gera o instalador NSIS x64 e o SHA-256.
- `scripts/smoke-api.ps1` consulta `/v1/health/live` e `/v1/health/ready`.
- Avisos e o rascunho de privacidade estão em `compliance/`. Decisões em `docs/adr/`.
