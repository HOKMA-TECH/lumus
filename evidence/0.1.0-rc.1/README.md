# Evidências 0.1.0-rc.1

Ambiente observado: Windows 10.0.26200, Node.js 24.14.0, Electron 45.5.0, electron-builder 26.18.0, Rust 1.95.0.

`npm test` terminou com 33 testes aprovados. A comparação visual com `Lumus.html` aprovou 8 capturas em 1280×720 e 1920×1080. As imagens estão em `visual/`.

O instalador não assinado está em `dist/release/Lumus-Setup-0.1.0-rc.1.exe`.

- SHA-256 do instalador: `900532FB4FFB8868EE6218EE6365B99E3CAC240A0A314691B455D9899B09E8FA`
- SHA-256 do motor: `F9368C574D573CC8402F53A00EB60E29859C10EB3AD3CD038CEF17A6891B4C19`
- Motor: `stream-server` commit `f585ab6eda9b1411034548c131bb0dc30c6f5f9e`, backend `librqbit`

Neste perfil, a instalação silenciosa por usuário criou `%LOCALAPPDATA%\Programs\Lumus`, a segunda execução preservou um marcador em `%APPDATA%\Lumus` e a desinstalação removeu o executável sem apagar esse dado. Não houve ensaio numa VM limpa. O aplicativo foi desinstalado ao final do ensaio.

A API já estava publicada. No inventário somente leitura, o usuário `lumus`, `/opt/lumus`, a porta `127.0.0.1:18731` e os containers `lumus-api` e `lumus-cloudflared` já existiam. `/v1/health/live` e `/v1/health/ready` responderam 200 a partir da própria VPS. Nada foi recriado. O endereço público `https://lumus-api.hokmatech.com` respondeu 403 para o cliente de linha de comando. O ensaio de restauração num banco descartável não foi executado.
