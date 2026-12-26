'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Minimal, one-way bridge: the renderer can ask whether injection is available
// and can forward a control event. Nothing else is exposed.
contextBridge.exposeInMainWorld('ctrlAPI', {
  status: () => ipcRenderer.invoke('nut-status'),
  inject: (msg) => ipcRenderer.send('inject', msg)
});
