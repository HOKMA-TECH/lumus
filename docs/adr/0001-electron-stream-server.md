# 0001. Shell Electron e motor stream-server

O release candidate Windows usa Electron 45 com o renderer isolado e o processo auxiliar `stremio-native/stream-server` fixado no commit `f585ab6eda9b1411034548c131bb0dc30c6f5f9e`.

O shell Stremio foi recusado porque a interface exigida é a de `Lumus.html` e as licenças GPL do Shell e do Stremio Web não autorizam esta combinação. Tauri e .NET foram recusados porque afastariam o player HTML5 e o host Node já comprovados. O host em Edge, registrado na decisão anterior de fundação, permanece utilizável em desenvolvimento; o instalador do release candidate passa a abrir a mesma interface dentro do Electron.

O motor atende torrent, adaptação e cache. O Lumus aplica um patch local que restringe o serviço ao loopback e bloqueia destinos privados no proxy antes de distribuir o binário. FFmpeg não é copiado para o pacote: quando estiver no PATH da máquina, o motor ou o host podem usá-lo.
