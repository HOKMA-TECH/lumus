const SAFE_SUBTITLE = /^(https:\/\/|\/media\/|\/engine\/)/i

export function sanitizeSubtitleUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 2000) return null
  const value = url.trim()
  if (/^(javascript|data|file|blob):/i.test(value)) return null
  if (!SAFE_SUBTITLE.test(value)) return null
  return value
}

const STATUS_LABEL = {
  loading: 'Carregando…',
  playing: '',
  reconnecting: 'Reconectando…',
  error: 'Formato ou fonte incompatível com este navegador.'
}

export function createPlayer(media, hooks = {}) {
  let status = 'idle'
  let lastWrite = 0
  const writes = []
  function setStatus(next) {
    status = next
    hooks.onStatus?.(STATUS_LABEL[next] ?? '', next)
  }
  function write(force) {
    const now = hooks.now?.() ?? Date.now()
    if (!force && now - lastWrite < 5000) return
    lastWrite = now
    const sample = { position: media.currentTime, duration: media.duration }
    writes.push(sample)
    hooks.onProgress?.(sample.position, sample.duration)
  }
  media.addEventListener?.('loadstart', () => setStatus('loading'))
  media.addEventListener?.('playing', () => setStatus('playing'))
  media.addEventListener?.('waiting', () => setStatus('reconnecting'))
  media.addEventListener?.('stalled', () => setStatus('reconnecting'))
  media.addEventListener?.('error', () => setStatus('error'))
  media.addEventListener?.('pause', () => write(true))
  media.addEventListener?.('timeupdate', () => write(false))
  return {
    get status() { return status },
    get writes() { return writes },
    load(url) {
      setStatus('loading')
      media.src = url
      if (hooks.autoplay) media.play?.()
    },
    async restore(read) {
      const saved = Number(await read()) || 0
      if (saved > 0 && Number.isFinite(media.duration) && saved < media.duration - 1) media.currentTime = saved
      return media.currentTime
    },
    seek(delta) { media.currentTime += delta },
    setVolume(value) { media.volume = Math.min(1, Math.max(0, value)) },
    toggleMute() { media.muted = !media.muted; return media.muted },
    toggleFullscreen() {
      if (hooks.isFullscreen?.()) hooks.exitFullscreen?.()
      else media.requestFullscreen?.()
    },
    addSubtitle(track) {
      const url = sanitizeSubtitleUrl(track?.url)
      if (!url) return null
      if (typeof media.addTextTrack === 'function') {
        const created = media.addTextTrack('subtitles', track.label || track.lang || 'Legenda', track.lang || 'pt')
        created.src = url
        created.mode = 'showing'
        return created
      }
      return { kind: 'track', src: url, label: track.label || track.lang || 'Legenda' }
    },
    audioChoices() {
      const tracks = media.audioTracks ? [...media.audioTracks] : []
      if (!tracks.length) return { mode: 'engine', label: 'Áudio definido pelo motor' }
      return { mode: 'browser', tracks }
    },
    flush() { write(true) },
    key(event) {
      if (event.key === ' ') { event.preventDefault?.(); media.paused ? media.play?.() : media.pause?.() }
      if (event.key === 'ArrowRight') this.seek(5)
      if (event.key === 'ArrowLeft') this.seek(-5)
      if (event.key === 'ArrowUp') this.setVolume((media.volume || 0) + 0.1)
      if (event.key === 'ArrowDown') this.setVolume((media.volume || 0) - 0.1)
      if (event.key === 'f') this.toggleFullscreen()
      if (event.key === 'Escape' && hooks.isFullscreen?.()) hooks.exitFullscreen?.()
      if (event.key === 'm') this.toggleMute()
    }
  }
}
