import path from 'node:path'

export function createNativeDialogs({ showOpenDialog }) {
  return {
    async pickFiles() {
      const result = await showOpenDialog({
        title: 'Selecionar vídeos',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Vídeo', extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'ogv'] }]
      })
      if (!result || result.canceled) return []
      return (result.filePaths || []).map((item) => path.resolve(item))
    },
    async pickFolder() {
      const result = await showOpenDialog({
        title: 'Selecionar pasta',
        properties: ['openDirectory']
      })
      if (!result || result.canceled) return []
      return (result.filePaths || []).map((item) => path.resolve(item))
    }
  }
}
