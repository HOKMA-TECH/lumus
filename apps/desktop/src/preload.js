import { contextBridge, ipcRenderer } from 'electron'
import { PRELOAD_API } from './contract.js'

const api = {}
for (const name of PRELOAD_API) {
  api[name] = (...args) => ipcRenderer.invoke(name, ...args)
}

contextBridge.exposeInMainWorld('lumus', api)
