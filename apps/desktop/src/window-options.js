export function browserWindowOptions(preloadPath) {
  return {
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 640,
    autoHideMenuBar: true,
    backgroundColor: '#0c1016',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: preloadPath
    }
  }
}

export function attachGuards(windowHandle) {
  windowHandle.webContents.on('will-navigate', (event) => event.preventDefault())
  windowHandle.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
