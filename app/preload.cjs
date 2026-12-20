const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('grab', {
  platform: process.platform,
  state: () => ipcRenderer.invoke('state'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  pickFolder: (start) => ipcRenderer.invoke('pick-folder', start),
  install: (payload) => ipcRenderer.invoke('install', payload),
  setupTool: (which) => ipcRenderer.invoke('setup', which),
  openFolder: (dir) => ipcRenderer.invoke('open-folder', dir),
});
