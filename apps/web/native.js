export async function chooseAndImport({ bridge, kind, importGrant, browserFiles }) {
  if (bridge) {
    const paths = kind === 'folder' ? await bridge.pickFolder() : await bridge.pickFiles()
    if (!Array.isArray(paths) || paths.length === 0) return { cancelled: true, added: 0, items: [] }
    return importGrant(paths, kind)
  }
  return { cancelled: false, browser: true, files: browserFiles || [] }
}

export function playbackUrl(item) {
  return `/media/${encodeURIComponent(item.id)}`
}
