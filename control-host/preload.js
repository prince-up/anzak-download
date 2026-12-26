'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Minimal bridge. The renderer can check injection availability, forward a
// control event, pick a monitor, and sync the clipboard. Nothing else.
contextBridge.exposeInMainWorld('ctrlAPI', {
  status: () => ipcRenderer.invoke('nut-status'),
  inject: (msg) => ipcRenderer.send('inject', msg),
  listScreens: () => ipcRenderer.invoke('list-screens'),
  selectScreen: (id) => ipcRenderer.send('select-screen', id),
  setClipboard: (text) => ipcRenderer.send('set-clipboard', text),
  getClipboard: () => ipcRenderer.invoke('get-clipboard')
});
