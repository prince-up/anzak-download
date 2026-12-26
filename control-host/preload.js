'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Minimal bridge. The renderer can check injection availability, forward a
// control event, pick a monitor, sync the clipboard, transfer files, wake
// devices, reboot, manage unattended config, and read/write the audit log.
contextBridge.exposeInMainWorld('ctrlAPI', {
  status: () => ipcRenderer.invoke('nut-status'),
  inject: (msg) => ipcRenderer.send('inject', msg),
  listScreens: () => ipcRenderer.invoke('list-screens'),
  selectScreen: (id) => ipcRenderer.send('select-screen', id),
  setClipboard: (text) => ipcRenderer.send('set-clipboard', text),
  getClipboard: () => ipcRenderer.invoke('get-clipboard'),
  // file transfer
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', name, bytes),
  pickFile: () => ipcRenderer.invoke('pick-file'),
  // utilities
  wol: (mac) => ipcRenderer.invoke('wol', mac),
  reboot: () => ipcRenderer.invoke('reboot'),
  // config / autostart / audit
  getConfig: () => ipcRenderer.invoke('get-config'),
  setConfig: (c) => ipcRenderer.invoke('set-config', c),
  setAutoStart: (on) => ipcRenderer.send('set-autostart', on),
  audit: (evt) => ipcRenderer.send('audit', evt),
  getAudit: () => ipcRenderer.invoke('get-audit'),
  // permissions + self-test
  checkAccess: () => ipcRenderer.invoke('check-access'),
  promptAccess: () => ipcRenderer.send('prompt-access'),
  openAccessSettings: () => ipcRenderer.send('open-access-settings'),
  openScreenSettings: () => ipcRenderer.send('open-screen-settings'),
  testCursor: () => ipcRenderer.invoke('test-cursor')
});
