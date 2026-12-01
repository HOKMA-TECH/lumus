const VIDEO = /\.(mp4|mkv|webm|mov|avi|m4v|ogv)$/i

export function isVideoFile(file) {
  return Boolean(file?.type?.startsWith?.('video/') || VIDEO.test(file?.name || ''))
}

export function mediaKey(file) {
  const name = file.webkitRelativePath || file.path || file.name
  return [name, file.size, file.lastModified].join('|')
}

export function addUnique(existing, incoming) {
  const local = existing.slice()
  let added = 0
  for (const file of incoming.filter(isVideoFile)) {
    const key = mediaKey(file)
    if (local.some((item) => item.key === key)) continue
    local.push({ key, name: file.name, path: file.path || '', size: file.size, lastModified: file.lastModified, file: file.file ?? null })
    added += 1
  }
  return { local, added }
}

export function searchItems(items, query) {
  const q = String(query || '').toLocaleLowerCase()
  if (!q) return items.slice()
  return items.filter((item) => String(item.name || '').toLocaleLowerCase().includes(q))
}

export function mergeSearch(parts) {
  const items = []
  const errors = []
  for (const part of parts) {
    if (part.ok) items.push(...part.items.map((item) => ({ ...item, origin: part.origin })))
    else errors.push({ origin: part.origin, message: part.message })
  }
  return { items, errors }
}

export function groupEpisodes(videos) {
  const seasons = new Map()
  for (const video of videos || []) {
    const season = Number(video.season) || 1
    const list = seasons.get(season) || []
    list.push(video)
    seasons.set(season, list)
  }
  return [...seasons.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, episodes]) => ({
      season,
      episodes: episodes.sort((a, b) => (Number(a.episode) || 0) - (Number(b.episode) || 0))
    }))
}

export function progressKey(item, episode) {
  return [item?.addonId || 'local', item?.type || 'movie', episode?.id || item?.id || item?.key].join(':')
}

export function debounce(fn, wait = 200) {
  let timer
  let token = 0
  return (...args) => {
    const current = ++token
    clearTimeout(timer)
    return new Promise((resolve) => {
      timer = setTimeout(() => {
        if (current === token) resolve(fn(...args))
      }, wait)
    })
  }
}
