import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlayer, sanitizeSubtitleUrl } from './player.js'

function fakeMedia() {
  const listeners = {}
  return {
    src: '',
    currentTime: 0,
    duration: 100,
    volume: 1,
    muted: false,
    paused: true,
    audioTracks: [{ label: 'Português', language: 'pt' }],
    textTracks: [],
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn) },
    emit(name) { for (const fn of listeners[name] || []) fn() },
    play() { this.paused = false; this.emit('playing') },
    pause() { this.paused = true; this.emit('pause') },
    requestFullscreen() { this.fullscreen = true },
    addTextTrack(_kind, label, language) {
      const track = { label, language, mode: 'disabled', src: '' }
      this.textTracks.push(track)
      return track
    }
  }
}

test('player moves through loading, playing, reconnecting and error', () => {
  const media = fakeMedia()
  const seen = []
  const player = createPlayer(media, { onStatus: (_label, status) => seen.push(status) })
  player.load('/media/1')
  assert.equal(player.status, 'loading')
  media.emit('playing')
  media.emit('waiting')
  media.emit('error')
  assert.deepEqual(seen, ['loading', 'playing', 'reconnecting', 'error'])
})

test('seek, volume, mute, fullscreen escape and throttled resume are episode specific', async () => {
  const media = fakeMedia()
  let now = 0
  const stored = {}
  const player = createPlayer(media, {
    now: () => now,
    onProgress: (position) => { stored.episode = position }
  })
  player.seek(5)
  player.setVolume(0.4)
  assert.equal(player.toggleMute(), true)
  assert.equal(media.currentTime, 5)
  assert.equal(media.volume, 0.4)
  let fullscreen = false
  const keyed = createPlayer(media, {
    isFullscreen: () => fullscreen,
    exitFullscreen: () => { fullscreen = false }
  })
  media.requestFullscreen = () => { fullscreen = true }
  keyed.key({ key: 'f' })
  assert.equal(fullscreen, true)
  keyed.key({ key: 'Escape' })
  assert.equal(fullscreen, false)
  now = 5000
  media.currentTime = 8
  media.emit('timeupdate')
  now = 6000
  media.currentTime = 9
  media.emit('timeupdate')
  assert.equal(stored.episode, 8)
  now = 11000
  media.currentTime = 15
  media.emit('timeupdate')
  assert.equal(stored.episode, 15)
  media.currentTime = 0
  const restored = await player.restore(async () => 15)
  assert.equal(restored, 15)
  const other = {}
  const second = createPlayer(media, { onProgress: (position) => { other.position = position } })
  media.currentTime = 3
  second.flush()
  assert.notEqual(other.position, stored.episode)
})

test('subtitles keep safe tracks and audio falls back to the engine label', () => {
  const media = fakeMedia()
  const player = createPlayer(media)
  const track = player.addSubtitle({ url: 'https://cdn.example/legenda.srt', lang: 'pt' })
  assert.equal(track.src, 'https://cdn.example/legenda.srt')
  assert.equal(player.addSubtitle({ url: 'javascript:alert(1)' }), null)
  assert.equal(sanitizeSubtitleUrl('file:///c/segredo.srt'), null)
  assert.equal(player.audioChoices().tracks.length, 1)
  media.audioTracks = []
  assert.equal(player.audioChoices().label, 'Áudio definido pelo motor')
})
