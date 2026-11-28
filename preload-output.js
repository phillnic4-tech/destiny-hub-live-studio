const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studio', {
  onOutputFrame: cb => ipcRenderer.on('live-output-frame', (_e, f) => cb(f)),
  onOutputSignal: cb => ipcRenderer.on('output-signal', (_e, m) => cb(m)),
  sendOutputSignal: m => ipcRenderer.send('output-signal-to-main', m)
});
