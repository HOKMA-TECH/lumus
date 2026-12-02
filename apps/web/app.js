import { acceptsId, catalogUrl, classifyStream, hasResource, metaUrl, parseManifest, streamUrl, subtitlesUrl } from './protocol.js'
import { previewAddon, isDuplicateAddon, protectConfiguredUrl, collectSearch } from './addons.js'
import { addUnique, groupEpisodes, progressKey, searchItems } from './logic.js'
import { chooseAndImport, playbackUrl } from './native.js'
import { createPlayer } from './player.js'

const $ = (s) => document.querySelector(s)
const app = $('#app')
let page = 'Início'
let source = null
let tab = 'movie'
let items = []
let seq = 0
let save = false
let remote = true
let hosted = false
let apiBase = ''
let account = null
const local = []
const sources = []
let lastFocus = null

const safe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
function act(id, fn) { document.getElementById(id)?.addEventListener('click', fn) }
function btn(id, t, cls = '') { return `<button id="${id}" class="${cls}">${t}</button>` }
function center(s) { app.innerHTML = `<section class="center">${s}</section>` }
function back() { act('back', () => go('Início')) }

function go(p) {
  page = p
  seq++
  $('#menu').hidden = true
  $('#profile').setAttribute('aria-expanded', 'false')
  $('#search').value = ''
  draw()
}

function draw() {
  if (page === 'Início') {
    if (local.length || sources.length) { go('Biblioteca'); return }
    center(`<h1>Aqui começa o nosso show.</h1><div class="row">${btn('loc', '▱　Minhas mídias <b>→</b>', 'choice')}${btn('add', '⊞　Addons personalizados <b>→</b>', 'choice')}</div>`)
    act('loc', () => go('Importar'))
    act('add', () => go('Adicionar addon'))
    return
  }
  if (page === 'Importar') {
    center(`<div class="panel"><h1>Adicionar mídias</h1>${btn('f', 'Selecionar arquivos', 'blue')}${btn('d', 'Selecionar pasta')}${btn('back', 'Voltar')}<small id="status"></small></div>`)
    act('f', () => startNativeImport('files'))
    act('d', () => startNativeImport('folder'))
    back()
    return
  }
  if (page === 'Adicionar addon') {
    center(`<form class="panel" id="form"><h1>Adicionar addon</h1><label>Link do manifesto<input type="url" required placeholder="https://exemplo.com/manifest.json" id="url"></label><button class="blue">Adicionar addon</button><small id="status" role="status"></small></form><div class="row">${btn('back', 'Voltar')}</div>`)
    $('#form').onsubmit = install
    back()
    return
  }
  if (page === 'Biblioteca' || page === 'Busca') {
    app.innerHTML = `<div class="top"><h1>${page}</h1><div class="row">${btn('f', 'Adicionar mídia')}${btn('a', 'Adicionar addon', 'blue')}</div></div><div id="tabs" class="row"></div><div id="results"></div>`
    act('f', () => go('Importar'))
    act('a', () => go('Adicionar addon'))
    const tabs = $('#tabs')
    for (const src of [null, ...sources]) {
      const b = document.createElement('button')
      b.textContent = src?.name || 'Minhas mídias'
      if (source === src) b.className = 'active'
      b.onclick = () => { source = src; tab = src?.catalogs?.[0]?.type || 'movie'; items = []; go('Biblioteca') }
      tabs.append(b)
    }
    if (source && !source.demo) {
      const sel = document.createElement('select')
      sel.style = 'background:#202735;padding:10px'
      source.catalogs.forEach((c, i) => sel.add(new Option(c.name || c.id, i)))
      sel.value = source.index || 0
      sel.onchange = () => { source.index = +sel.value; loadCatalog() }
      if (source.catalogs.length) tabs.append(sel)
      loadCatalog()
    } else {
      items = source ? [] : local
      grid()
    }
    return
  }
  if (page === 'Addons') {
    center(`<div class="panel"><h1>Addons</h1>${sources.map((s, i) => `<div class="row"><span>${safe(s.name)}</span>${btn(`rm${i}`, 'Remover')}</div>`).join('')}${sources.length ? '' : '<p>Nenhum addon instalado.</p>'}${btn('a', 'Adicionar addon', 'blue')}</div>`)
    sources.forEach((s, i) => act(`rm${i}`, () => removeSource(s, i)))
    act('a', () => go('Adicionar addon'))
    return
  }
  if (page === 'Licenças') {
    center(`<div class="panel"><h1>Licenças</h1><p>Lumus usa a fonte Segoe UI instalada no Windows. O código original e os avisos de terceiros acompanham o instalador em compliance/.</p><p>Esta compilação não inclui Stremio Web, Stremio Shell, FFmpeg nem codecs redistribuídos.</p>${btn('back', 'Voltar')}</div>`)
    back()
    return
  }
  const extra = page === 'Segurança'
    ? accountPanel()
    : page === 'Configurações'
      ? `<label><input style="width:auto" type="checkbox" id="auto"> Reproduzir automaticamente ao abrir um vídeo</label>${btn('licenses', 'Licenças')}`
      : `<label><input style="width:auto" type="checkbox" id="net"> Permitir consultas a addons externos</label><p>${hosted ? 'As mídias e os addons ficam neste dispositivo. A conta, quando você entra, não recebe os arquivos.' : 'As mídias e os addons desta sessão são descartados ao fechar a página.'}</p>`
  center(`<div class="panel"><h1>${page}</h1>${extra}${btn('back', 'Voltar')}</div>`)
  if ($('#auto')) { $('#auto').checked = save; $('#auto').onchange = (e) => { save = e.target.checked; persistSettings() } }
  if ($('#net')) { $('#net').checked = remote; $('#net').onchange = (e) => { remote = e.target.checked; persistSettings() } }
  act('licenses', () => go('Licenças'))
  wireAccount()
  back()
}

function accountPanel() {
  if (!apiBase) return '<p>Sessão de visitante neste navegador.</p><p>Conta opcional indisponível neste modo.</p>'
  if (!account) {
    return `<p>Sessão de visitante neste navegador.</p>
      <form id="login"><label>E-mail<input id="email" type="email" required></label><label>Senha<input id="password" type="password" required minlength="10"></label><label>Nome<input id="nome" required></label>${btn('do-login', 'Entrar', 'blue')}${btn('do-register', 'Criar conta')}<small id="status" role="status"></small></form>`
  }
  return `<p>Conta de ${safe(account.nome)}.</p>${btn('do-logout', 'Sair')}${btn('do-sessions', 'Sessões')}${btn('do-export', 'Exportar dados')}${btn('do-delete', 'Excluir conta')}<small id="status" role="status"></small>`
}

function wireAccount() {
  act('do-login', () => accountCall('login'))
  act('do-register', () => accountCall('register'))
  act('do-logout', logout)
  act('do-export', exportData)
  act('do-delete', deleteAccount)
  act('do-sessions', listSessions)
}

async function accountCall(kind) {
  const status = $('#status')
  if (window.lumus?.login) {
    try {
      account = await window.lumus.login({
        email: $('#email').value,
        senha: $('#password').value,
        nome: kind === 'register' ? $('#nome').value : undefined
      })
      go('Segurança')
    } catch (error) {
      if (status) status.textContent = error.message
    }
    return
  }
  try {
    if (kind === 'register') {
      const res = await api('/v1/auth/register', { email: $('#email').value, senha: $('#password').value, nome: $('#nome').value })
      if (!res.ok) throw new Error((await res.json()).message)
      status.textContent = 'Se o e-mail puder ser usado, enviaremos a confirmação.'
      return
    }
    const res = await api('/v1/auth/login', { email: $('#email').value, senha: $('#password').value, nomeDispositivo: 'Lumus Windows' })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message)
    sessionStorage.setItem('lumus.tokens', JSON.stringify(data))
    account = await (await api('/v1/me', null, data.accessToken)).json()
    go('Segurança')
  } catch (error) {
    if (status) status.textContent = error.message
  }
}

async function logout() {
  if (window.lumus?.logout) {
    await window.lumus.logout()
    account = null
    go('Segurança')
    return
  }
  const tokens = JSON.parse(sessionStorage.getItem('lumus.tokens') || '{}')
  if (tokens.refreshToken) await api('/v1/auth/logout', { refreshToken: tokens.refreshToken })
  sessionStorage.removeItem('lumus.tokens')
  account = null
  go('Segurança')
}

async function exportData() {
  const tokens = JSON.parse(sessionStorage.getItem('lumus.tokens') || '{}')
  const created = await api('/v1/privacy/export', {}, tokens.accessToken)
  const job = await created.json()
  const file = await api(`/v1/privacy/export/${job.id}`, null, tokens.accessToken)
  const payload = await file.json()
  const blob = new Blob([JSON.stringify(payload.download, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'lumus-dados.json'
  link.click()
}

async function deleteAccount() {
  const senha = prompt('Confirme a senha para excluir a conta')
  if (!senha) return
  const tokens = JSON.parse(sessionStorage.getItem('lumus.tokens') || '{}')
  const res = await api('/v1/me', { senha }, tokens.accessToken, 'DELETE')
  const body = await res.json()
  if (!res.ok) { $('#status').textContent = body.message; return }
  sessionStorage.removeItem('lumus.tokens')
  account = null
  $('#status').textContent = `Protocolo ${body.protocol}`
}

async function listSessions() {
  const tokens = JSON.parse(sessionStorage.getItem('lumus.tokens') || '{}')
  const res = await api('/v1/sessions', null, tokens.accessToken)
  const body = await res.json()
  $('#status').textContent = (body.sessions || []).map((item) => item.dispositivo).join(', ') || 'Nenhuma sessão.'
}

async function api(pathname, body, token = '', method) {
  const verb = method || (body && !pathname.endsWith('/me') ? 'POST' : body ? 'PATCH' : 'GET')
  const actual = pathname === '/v1/me' && body?.senha ? 'DELETE' : verb
  return fetch(`${apiBase}${pathname}`, {
    method: actual,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body && actual !== 'GET' ? JSON.stringify(body) : undefined
  })
}

async function selectSource(s) {
  source = sources.find((x) => x.id === s.id && x.base === s.base) || s
  if (!sources.includes(source)) sources.push(source)
  if (hosted && source.manifest) await fetch('/local/v1/addons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manifest: source.manifest, manifestUrl: source.manifestUrl }) })
  items = []
  go('Biblioteca')
}

async function removeSource(s, i) {
  sources.splice(i, 1)
  if (source === s) source = null
  if (hosted && s.localId) await fetch(`/local/v1/addons/${s.localId}`, { method: 'DELETE' })
  draw()
}

async function readJson(url) {
  if (!remote) throw new Error('Consultas externas desativadas em Privacidade.')
  if (hosted) {
    const res = await fetch('/local/v1/fetch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message || 'Falha ao consultar o addon.')
    return data
  }
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) })
  if (!res.ok) throw new Error(`O addon respondeu com erro ${res.status}`)
  return res.json()
}

async function install(e) {
  e.preventDefault()
  const n = seq
  try {
    const u = new URL($('#url').value)
    if (u.protocol !== 'https:' || !u.pathname.endsWith('/manifest.json')) throw new Error('Use um link HTTPS terminado em /manifest.json.')
    $('#status').textContent = 'Consultando manifesto…'
    const value = await readJson(u.href)
    const manifest = parseManifest(value, u.href)
    if (n !== seq) return
    if (isDuplicateAddon(sources, manifest)) {
      $('#status').textContent = 'Este addon já está instalado.'
      return
    }
    const preview = previewAddon(manifest, u.href)
    center(`<div class="panel"><h1>Confirmar addon</h1><p>${safe(preview.name)}</p><p>${safe(preview.origin)}</p><p>Recursos: ${safe(preview.resources.join(', ') || 'nenhum')}</p><p>Tipos: ${safe(preview.types.join(', ') || 'não informados')}</p>${preview.configurationWarning ? '<p>Esta URL contém configuração e fica no cofre do Windows.</p>' : ''}${btn('ok', 'Confirmar', 'blue')}${btn('cancel', 'Cancelar')}</div>`)
    act('ok', () => confirmAddon(manifest, u.href))
    act('cancel', () => go('Adicionar addon'))
  } catch (err) {
    if (n === seq && $('#status')) $('#status').textContent = err.message === 'Failed to fetch' ? 'O navegador não conseguiu acessar o addon. Verifique a conexão e a permissão CORS do servidor.' : err.message
  }
}

async function confirmAddon(manifest, manifestUrl) {
  const vault = window.lumus?.vaultSet ? { set: (key, value) => window.lumus.vaultSet({ key, value }) } : { set() {} }
  const stored = protectConfiguredUrl(manifest, manifestUrl, vault)
  await selectSource({ ...manifest, manifest, manifestUrl: stored.manifestUrl, configuredUrl: stored.protected ? manifestUrl : '', index: 0 })
}

async function loadCatalog() {
  const token = ++seq
  const s = source
  const c = s.catalogs[s.index || 0]
  items = []
  if (!c) { grid(); return }
  $('#results').textContent = 'Carregando catálogo…'
  try {
    const d = await readJson(catalogUrl(s, c))
    if (token !== seq) return
    items = Array.isArray(d.metas) ? d.metas : []
    grid()
  } catch {
    if (token === seq) $('#results').textContent = 'Catálogo indisponível. Confira a conexão, a privacidade e o acesso CORS.'
  }
}

function grid() {
  const q = $('#search').value.toLocaleLowerCase()
  const list = searchItems(items, q).map((v) => ({ v, i: items.indexOf(v) }))
  $('#results').innerHTML = list.length
    ? `<div class="grid">${list.map(({ v, i }) => `<button class="tile" data-i="${i}">${v.file || v.path ? `<video muted preload="metadata" src="${safe(v.url || `/media/${v.id}`)}"></video>` : v.poster && (v.demo || /^https:\/\//i.test(v.poster)) ? `<img loading="lazy" alt="" src="${safe(v.poster)}">` : ''}<strong>${safe(v.name)}</strong></button>`).join('')}</div>`
    : `<p>${q ? 'Nenhuma mídia encontrada.' : source ? 'Esta fonte não retornou títulos.' : 'Sua coleção está vazia.'}</p>`
  document.querySelectorAll('.tile').forEach((b) => b.onclick = () => openItem(items[+b.dataset.i]))
}

async function openItem(v) {
  lastFocus = document.activeElement
  const detail = $('#detail')
  detail.innerHTML = `<h2>${safe(v.name)}</h2>`
  $('#modal').showModal()
  const play = async (url, ref, tracks = []) => {
    detail.querySelectorAll('video, #player-status, .audio').forEach((node) => node.remove())
    const vid = document.createElement('video')
    vid.controls = true
    const status = document.createElement('small')
    status.id = 'player-status'
    const player = createPlayer(vid, {
      autoplay: save,
      onStatus: (text) => { status.textContent = text },
      onProgress: (position, duration) => remember(ref, position, duration),
      isFullscreen: () => document.fullscreenElement,
      exitFullscreen: () => document.exitFullscreen?.()
    })
    detail.append(status, vid)
    for (const track of tracks) {
      const created = player.addSubtitle(track)
      if (created?.src && !vid.querySelector('track')) {
        const node = document.createElement('track')
        node.kind = 'subtitles'
        node.label = track.lang || 'Legenda'
        node.srclang = track.lang || 'pt'
        node.src = created.src
        vid.append(node)
      }
    }
    player.load(url)
    vid.onloadedmetadata = () => player.restore(() => savedPosition(ref))
    vid.addEventListener('keydown', (event) => player.key(event))
    const audio = player.audioChoices()
    const label = document.createElement('p')
    label.className = 'audio'
    label.textContent = audio.mode === 'engine' ? audio.label : audio.tracks.map((track) => track.label || track.language).join(', ')
    detail.append(label)
    vid.focus()
  }
  if (v.file || v.path || (v.id && v.key)) {
    const route = hosted ? await resolvePlayback({ fileId: v.id }) : { kind: 'direct', url: v.url || playbackUrl(v) }
    if (route.kind === 'consent') {
      detail.insertAdjacentHTML('beforeend', `<p>${safe(route.details?.reason || 'A reprodução P2P pede confirmação e pode revelar o IP aos pares.')}</p>${btn('p2p', 'Confirmar reprodução P2P', 'blue')}`)
      act('p2p', async () => {
        await fetch('/local/v1/p2p/consent', { method: 'POST' })
        const next = await resolvePlayback({ fileId: v.id })
        if (next.url) await play(next.url, progressKey(v))
      })
    } else if (route.url) await play(route.url, progressKey(v))
    else detail.insertAdjacentHTML('beforeend', `<p>${safe(route.reason || 'Formato ou fonte incompatível com este navegador.')}</p>`)
    if (v.path || v.id) detail.insertAdjacentHTML('beforeend', btn('drop', 'Remover da biblioteca'))
    act('drop', async () => {
      if (hosted && v.id) await fetch(`/local/v1/items/${v.id}`, { method: 'DELETE' })
      const index = local.indexOf(v)
      if (index >= 0) local.splice(index, 1)
      $('#modal').close()
      go('Biblioteca')
    })
    return
  }
  if (v.demo) {
    detail.insertAdjacentHTML('beforeend', '<p>Título ilustrativo do catálogo de demonstração.</p>')
    return
  }
  detail.insertAdjacentHTML('beforeend', `<p>${safe(v.description || 'Consultando fontes…')}</p>`)
  const key = ++seq
  try {
    if (hasResource(source, 'meta')) {
      const meta = await readJson(metaUrl(source, v.type || 'movie', v.id))
      if (key !== seq || !$('#modal').open) return
      const info = meta.meta || {}
      if (info.description) detail.insertAdjacentHTML('beforeend', `<p>${safe(info.description)}</p>`)
      const seasons = groupEpisodes(info.videos)
      for (const season of seasons) {
        const block = document.createElement('div')
        block.innerHTML = `<h3>Temporada ${season.season}</h3>`
        for (const episode of season.episodes) {
          const button = document.createElement('button')
          button.textContent = `${episode.episode || ''} ${episode.title || episode.name || episode.id}`
          button.onclick = () => playEpisode(v, episode, detail, play, key)
          block.append(button)
        }
        detail.append(block)
      }
    }
    await showStreams(v, v.id, v.type || 'movie', detail, play, key)
  } catch {
    if (key === seq) detail.append('Não foi possível consultar fontes neste addon.')
  }
}

async function playEpisode(v, episode, detail, play, key) {
  detail.querySelectorAll('video, #player-status').forEach((node) => node.remove())
  await showStreams({ ...v, addonId: source?.id }, episode.id, v.type || 'series', detail, play, key)
}

async function showStreams(v, id, type, detail, play, key) {
  const providers = sources.filter((item) => hasResource(item, 'stream') && acceptsId(item, 'stream', id))
  const list = source && hasResource(source, 'stream') ? [source, ...providers.filter((item) => item !== source)] : providers
  const choices = []
  const tracks = []
  for (const addon of list) {
    try {
      const data = await readJson(streamUrl(addon, type, id))
      if (key !== seq || !$('#modal').open) return
      for (const stream of data.streams || []) choices.push({ addon, stream, classified: classifyStream(stream, { allowHttp: hosted }) })
    } catch (error) {
      const row = document.createElement('p')
      row.textContent = error.message
      detail.append(row)
    }
  }
  if (hasResource(source || {}, 'subtitles')) {
    try {
      const subs = await readJson(subtitlesUrl(source, type, id))
      for (const track of subs.subtitles || []) tracks.push({ url: track.url, lang: track.lang })
    } catch { /* a legenda ausente não impede a faixa de vídeo */ }
  }
  const playable = []
  for (const choice of choices) {
    const route = await presentChoice(choice, detail, async (url) => {
      await play(url, progressKey({ addonId: choice.addon.id, type, id }), tracks)
    })
    if (route) playable.push({ ...choice, route })
  }
  if (playable.length === 1) await play(playable[0].route, progressKey({ addonId: playable[0].addon.id, type, id }), tracks)
  for (const choice of playable) {
    if (playable.length === 1) break
    const button = [...detail.querySelectorAll('button')].find((node) => node.textContent === 'Reproduzir' && !node.dataset.bound)
    if (!button) break
    button.dataset.bound = '1'
    button.onclick = () => play(choice.route, progressKey({ addonId: choice.addon.id, type, id }), tracks)
  }
  if (!playable.length && !choices.some((choice) => choice.classified.kind === 'infohash')) {
    const note = document.createElement('p')
    note.textContent = 'Sem fonte reproduzível neste navegador.'
    const manage = document.createElement('button')
    manage.textContent = 'Gerenciar addons'
    manage.onclick = () => { $('#modal').close(); go('Addons') }
    detail.append(note, manage)
  }
}

async function presentChoice(choice, detail, onPlay) {
  const row = document.createElement('p')
  const classified = choice.classified
  if (classified.kind === 'infohash') {
    row.textContent = classified.reason
    const button = document.createElement('button')
    button.textContent = 'Confirmar reprodução P2P'
    button.onclick = async () => {
      if (hosted) await fetch('/local/v1/p2p/consent', { method: 'POST' })
      const resolved = await resolvePlayback({ stream: choice.stream })
      if (resolved.url) await onPlay(resolved.url)
      else row.textContent = resolved.reason || 'O motor de mídia não está disponível.'
    }
    detail.append(row, button)
    return null
  }
  if (classified.kind !== 'https' && classified.kind !== 'http-local') {
    row.textContent = classified.reason
    detail.append(row)
    return null
  }
  const label = choice.stream.name || choice.stream.title || 'Fonte HTTPS'
  row.textContent = `${label} · ${choice.addon.name || 'addon'}`
  const button = document.createElement('button')
  button.textContent = 'Reproduzir'
  detail.append(row, button)
  return classified.url
}

async function resolvePlayback(body) {
  if (!hosted) {
    if (body.stream?.url) return { kind: 'direct', url: body.stream.url }
    return { kind: 'unsupported', reason: 'Motor indisponível neste modo.' }
  }
  const res = await fetch('/local/v1/playback/resolve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return res.json()
}

function playerKeys(event) {
  const vid = event.currentTarget
  if (event.key === ' ') { event.preventDefault(); vid.paused ? vid.play() : vid.pause() }
  if (event.key === 'ArrowRight') vid.currentTime += 5
  if (event.key === 'ArrowLeft') vid.currentTime -= 5
  if (event.key === 'f') vid.requestFullscreen?.()
  if (event.key === 'Escape' && document.fullscreenElement) document.exitFullscreen()
  if (event.key === 'm') vid.muted = !vid.muted
}

async function savedPosition(ref) {
  if (!hosted || !ref) return 0
  const res = await fetch(`/local/v1/progress/${encodeURIComponent(ref)}`)
  if (!res.ok) return 0
  return Number((await res.json()).position) || 0
}

function remember(ref, position, duration) {
  if (!hosted || !ref) return
  fetch('/local/v1/progress', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref, position, duration }) })
}

async function persistSettings() {
  if (!hosted) return
  await fetch('/local/v1/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ autoplay: save, consultasExternas: remote }) })
}

for (const id of ['files', 'folder']) {
  $(`#${id}`).onchange = async (e) => {
    if (window.lumus || hosted) {
      const kind = id === 'folder' ? 'folder' : 'files'
      const bridge = window.lumus || null
      const outcome = bridge
        ? await chooseAndImport({
          bridge,
          kind,
          importGrant: async (paths, selected) => {
            const res = await fetch('/local/v1/grants/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths, kind: selected }) })
            return res.json()
          }
        })
        : { cancelled: true }
      e.target.value = ''
      if (outcome.cancelled) return
      local.splice(0, local.length, ...(outcome.items || []).map((item) => ({ ...item, url: playbackUrl(item) })))
      source = null
      go('Biblioteca')
      return
    }
    const batch = [...e.target.files].map((file) => ({
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      type: file.type,
      webkitRelativePath: file.webkitRelativePath,
      file
    }))
    const n = seq
    const chunks = []
    for (let i = 0; i < batch.length; i += 20) chunks.push(batch.slice(i, i + 20))
    const status = $('#status')
    let index = 0
    const step = () => {
      if (n !== seq) return
      const { local: next } = addUnique(local, chunks[index] || [])
      local.splice(0, local.length, ...next.map((item) => item.url || !item.file ? item : { ...item, url: URL.createObjectURL(item.file) }))
      index += 1
      if (index < chunks.length) {
        if (status) status.textContent = `Indexando ${index * 20}…`
        setTimeout(step, 0)
        return
      }
      e.target.value = ''
      if (!local.length) { if (status) status.textContent = 'Nenhum vídeo encontrado.'; return }
      source = null
      go('Biblioteca')
    }
    if (!chunks.length) { if (status) status.textContent = 'Nenhum vídeo encontrado.'; return }
    step()
  }
}

act('home', () => go('Início'))
act('library', () => go('Biblioteca'))
act('close', () => $('#modal').close())
$('#modal').onclose = () => {
  seq++
  $('#detail').replaceChildren()
  lastFocus?.focus?.()
}
for (const p of ['Addons', 'Biblioteca', 'Configurações', 'Segurança', 'Privacidade']) {
  const b = document.createElement('button')
  b.textContent = p
  b.onclick = () => go(p)
  $('#menu').append(b)
}
act('profile', () => {
  $('#menu').hidden = !$('#menu').hidden
  $('#profile').setAttribute('aria-expanded', String(!$('#menu').hidden))
})
function hideMenu() {
  $('#menu').hidden = true
  $('#profile').setAttribute('aria-expanded', 'false')
}
document.addEventListener('click', (e) => { if (!e.target.closest('#menu,#profile')) hideMenu() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideMenu() })
let searchTimer
let searchAbort
$('#search').oninput = () => {
  clearTimeout(searchTimer)
  searchAbort?.abort()
  searchAbort = new AbortController()
  const signal = searchAbort.signal
  searchTimer = setTimeout(async () => {
    const query = $('#search').value.trim()
    if (!query) { if ($('#results')) grid(); return }
    if (!$('#results')) { page = 'Busca'; draw() }
    try {
      const result = await collectSearch({
        query,
        localItems: local,
        addons: sources,
        signal,
        fetchCatalog: (addon, catalog, extra) => readJson(catalogUrl(addon, catalog, extra))
      })
      if (signal.aborted || !$('#results')) return
      items = result.items
      grid()
      if (result.errors.length && $('#results')) {
        const note = document.createElement('p')
        note.textContent = 'Uma fonte falhou. Os outros resultados foram mantidos.'
        $('#results').append(note)
      }
    } catch { /* consulta substituída */ }
  }, 300)
}

async function startNativeImport(kind) {
  if (window.lumus) {
    const outcome = await chooseAndImport({
      bridge: window.lumus,
      kind,
      importGrant: async (paths, selected) => {
        const res = await fetch('/local/v1/grants/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ paths, kind: selected })
        })
        return res.json()
      }
    })
    if (outcome.cancelled) return
    local.splice(0, local.length, ...(outcome.items || []).map((item) => ({ ...item, url: playbackUrl(item) })))
    source = null
    go('Biblioteca')
    return
  }
  if (hosted && window.lumusHost?.pick) return window.lumusHost.pick(kind)
  $(kind === 'folder' ? '#folder' : '#files').click()
}

async function boot() {
  try {
    const res = await fetch('/local/v1/state')
    if (!res.ok) throw new Error('sem host')
    const state = await res.json()
    hosted = true
    apiBase = state.apiBase || ''
    if (state.nativeDialog) {
      window.lumusHost = {
        pick: async (kind) => {
          await fetch('/local/v1/pick', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind }) })
          location.reload()
        }
      }
    }
    save = Boolean(state.settings?.autoplay)
    remote = state.settings?.consultasExternas !== false
    for (const item of state.items || []) local.push({ ...item, url: `/media/${item.id}` })
    for (const addon of state.addons || []) {
      sources.push({ ...addon.manifest, localId: addon.id, manifest: addon.manifest, manifestUrl: addon.manifestUrl, index: 0 })
    }
  } catch { hosted = false }
  draw()
}

boot()
