const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  setMinSize: (width, height) => ipcRenderer.send('set-min-size', { width, height }),
  growIfNeeded: (width, height) => ipcRenderer.send('grow-if-needed', { width, height }),
});
