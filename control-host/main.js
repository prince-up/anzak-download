'use strict';
const { app, BrowserWindow, session, desktopCapturer, ipcMain, clipboard, dialog, systemPreferences, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');
const { exec } = require('child_process');

let selectedScreenId = null; // chosen monitor for multi-monitor hosts

// ---- persistent config + audit log (in the app's userData folder) ----
function cfgPath(){ return path.join(app.getPath('userData'), 'anazk-config.json'); }
function auditPath(){ return path.join(app.getPath('userData'), 'anazk-audit.log'); }
function readConfig(){ try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch (e) { return { unattended:false, code:'', autostart:false }; } }
function writeConfig(c){ try { fs.writeFileSync(cfgPath(), JSON.stringify(c, null, 2)); } catch (e) {} }
function appendAudit(evt){
  try {
    const line = JSON.stringify({ t: new Date().toISOString(), ...evt }) + '\n';
    fs.appendFileSync(auditPath(), line);
  } catch (e) {}
}

// nut-js (community fork) — OS-level input injection. Loaded lazily so the app
// still opens (in view-only mode) even if the native module is unavailable.
let nut = null, nutErr = null;
try { nut = require('@nut-tree-fork/nut-js'); }
catch (e) { nutErr = e.message; }

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 480,
    height: 680,
    resizable: true,
    title: 'Anazk AI Control Host',
    backgroundColor: '#0e0a1a',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Grant the chosen screen (or the primary one) to getDisplayMedia — no picker.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
      let src = sources[0];
      if (selectedScreenId) { const m = sources.find(s => s.id === selectedScreenId); if (m) src = m; }
      callback({ video: src, audio: 'loopback' });
    }).catch(() => callback({}));
  }, { useSystemPicker: false });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  createWindow();
  ipcMain.handle('nut-status', () => ({ ok: !!nut, error: nutErr }));
  // Multi-monitor: list screens (id + name + thumbnail) for the renderer picker.
  ipcMain.handle('list-screens', async () => {
    try {
      const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 240, height: 140 } });
      return srcs.map((s, i) => ({ id: s.id, name: s.name || ('Screen ' + (i + 1)), thumb: s.thumbnail ? s.thumbnail.toDataURL() : null }));
    } catch (e) { return []; }
  });
  ipcMain.on('select-screen', (_e, id) => { selectedScreenId = id || null; });
  // Clipboard sync (both directions, each gated on the renderer side by consent).
  ipcMain.on('set-clipboard', (_e, text) => { if (typeof text === 'string') clipboard.writeText(text); });
  ipcMain.handle('get-clipboard', () => clipboard.readText());

  // ---- File transfer: save an incoming file to Downloads ----
  ipcMain.handle('save-file', async (_e, name, bytes) => {
    try {
      const safe = String(name || 'file').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';
      let dest = path.join(app.getPath('downloads'), safe);
      let i = 1; const ext = path.extname(safe); const base = safe.slice(0, safe.length - ext.length);
      while (fs.existsSync(dest)) { dest = path.join(app.getPath('downloads'), base + ' (' + (i++) + ')' + ext); }
      fs.writeFileSync(dest, Buffer.from(bytes));
      appendAudit({ event: 'file_received', name: safe, bytes: bytes.byteLength || bytes.length });
      return { ok: true, path: dest };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  // Host picks a file to send to the viewer
  ipcMain.handle('pick-file', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    try { const buf = fs.readFileSync(p); return { name: path.basename(p), bytes: buf }; }
    catch (e) { return null; }
  });

  // ---- Wake-on-LAN: send a magic packet to a MAC address on the LAN ----
  ipcMain.handle('wol', async (_e, mac) => {
    try {
      const clean = String(mac).replace(/[^0-9a-fA-F]/g, '');
      if (clean.length !== 12) return { ok: false, error: 'Enter a valid MAC address' };
      const macBuf = Buffer.from(clean, 'hex');
      const packet = Buffer.alloc(102);
      packet.fill(0xff, 0, 6);
      for (let i = 1; i <= 16; i++) macBuf.copy(packet, i * 6);
      await new Promise((res, rej) => {
        const s = dgram.createSocket('udp4');
        s.once('error', rej);
        s.bind(() => { s.setBroadcast(true);
          s.send(packet, 0, packet.length, 9, '255.255.255.255', (err) => { s.close(); err ? rej(err) : res(); });
        });
      });
      appendAudit({ event: 'wake_on_lan', mac: clean });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  // ---- Reboot this computer (owner action; may need privileges) ----
  ipcMain.handle('reboot', async () => {
    appendAudit({ event: 'reboot_requested' });
    const cmd = process.platform === 'win32' ? 'shutdown /r /t 3'
      : process.platform === 'darwin' ? "osascript -e 'tell app \"System Events\" to restart'"
      : 'systemctl reboot';
    return new Promise((res) => exec(cmd, (err) => res({ ok: !err, error: err && err.message })));
  });

  // ---- Config (unattended access) + auto-start + audit ----
  ipcMain.handle('get-config', () => readConfig());
  ipcMain.handle('set-config', (_e, c) => { const cur = readConfig(); const next = { ...cur, ...c }; writeConfig(next); return next; });
  ipcMain.on('set-autostart', (_e, on) => {
    try { app.setLoginItemSettings({ openAtLogin: !!on, name: 'Anazk AI Control Host' }); } catch (e) {}
  });
  ipcMain.on('audit', (_e, evt) => appendAudit(evt || {}));

  // ---- macOS permission checks + a cursor self-test ----
  ipcMain.handle('check-access', () => {
    if (process.platform !== 'darwin') return { mac: false, accessibility: true, screen: 'granted' };
    let acc = false, scr = 'unknown';
    try { acc = systemPreferences.isTrustedAccessibilityClient(false); } catch (e) {}
    try { scr = systemPreferences.getMediaAccessStatus('screen'); } catch (e) {}
    return { mac: true, accessibility: acc, screen: scr };
  });
  ipcMain.on('prompt-access', () => { try { if (process.platform === 'darwin') systemPreferences.isTrustedAccessibilityClient(true); } catch (e) {} });
  ipcMain.on('open-access-settings', () => {
    if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
  });
  ipcMain.on('open-screen-settings', () => {
    if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
  });
  // Move the cursor to the screen centre so the user can SEE if injection works.
  ipcMain.handle('test-cursor', async () => {
    if (!nut) return { ok: false, error: 'injection module not loaded' };
    try {
      const w = await nut.screen.width(), h = await nut.screen.height();
      await nut.mouse.setPosition(new nut.Point(Math.round(w / 2), Math.round(h / 2)));
      await new Promise(r => setTimeout(r, 250));
      await nut.mouse.setPosition(new nut.Point(Math.round(w / 2) + 120, Math.round(h / 2) + 80));
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('get-audit', () => {
    try { return fs.readFileSync(auditPath(), 'utf8').trim().split('\n').slice(-200).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean).reverse(); }
    catch (e) { return []; }
  });

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------------------------------------------------------------------------
// Input injection. The renderer forwards control events here ONLY while the
// user has allowed control and a session is active; main re-checks nothing but
// trusts that gate (renderer is the sole, trusted local UI).
// ---------------------------------------------------------------------------
let cachedW = 0, cachedH = 0, lastSize = 0;
async function screenSize() {
  const now = Date.now();
  if (!cachedW || now - lastSize > 4000) {
    cachedW = await nut.screen.width();
    cachedH = await nut.screen.height();
    lastSize = now;
  }
  return { w: cachedW, h: cachedH };
}

// Serialize injection so events apply in order.
let chain = Promise.resolve();
function queue(fn) { chain = chain.then(fn).catch(() => {}); return chain; }

function btn(b) {
  const B = nut.Button;
  return b === 2 ? B.RIGHT : (b === 1 ? B.MIDDLE : B.LEFT);
}

// Map a browser KeyboardEvent.code to a nut-js Key.
function mapKey(code, key) {
  if (!nut) return null;
  const K = nut.Key;
  const m = {
    Enter: K.Enter, NumpadEnter: K.Enter, Tab: K.Tab, Backspace: K.Backspace,
    Delete: K.Delete, Escape: K.Escape, Space: K.Space,
    ArrowLeft: K.Left, ArrowRight: K.Right, ArrowUp: K.Up, ArrowDown: K.Down,
    Home: K.Home, End: K.End, PageUp: K.PageUp, PageDown: K.PageDown,
    ControlLeft: K.LeftControl, ControlRight: K.RightControl,
    ShiftLeft: K.LeftShift, ShiftRight: K.RightShift,
    AltLeft: K.LeftAlt, AltRight: K.RightAlt,
    MetaLeft: K.LeftSuper, MetaRight: K.RightSuper,
    CapsLock: K.CapsLock,
    F1: K.F1, F2: K.F2, F3: K.F3, F4: K.F4, F5: K.F5, F6: K.F6,
    F7: K.F7, F8: K.F8, F9: K.F9, F10: K.F10, F11: K.F11, F12: K.F12
  };
  if (m[code]) return m[code];
  // Letters / digits by code
  if (/^Key[A-Z]$/.test(code)) return K[code.slice(3)];
  if (/^Digit[0-9]$/.test(code)) return K['Num' + code.slice(5)];
  return null;
}

ipcMain.on('inject', (_e, msg) => {
  if (!nut || !msg) return;
  const t = msg.t;
  if (t === 'm') {
    queue(async () => {
      const { w, h } = await screenSize();
      await nut.mouse.setPosition(new nut.Point(Math.round(msg.x * w), Math.round(msg.y * h)));
    });
  } else if (t === 'd') {
    queue(() => nut.mouse.pressButton(btn(msg.b)));
  } else if (t === 'u') {
    queue(() => nut.mouse.releaseButton(btn(msg.b)));
  } else if (t === 'c') {
    queue(async () => { await nut.mouse.click(btn(msg.b)); });
  } else if (t === 'dc') {
    queue(async () => { await nut.mouse.doubleClick(btn(msg.b)); });
  } else if (t === 'w') {
    queue(async () => {
      const amt = Math.max(1, Math.round(Math.abs(msg.dy) / 40));
      if (msg.dy > 0) await nut.mouse.scrollDown(amt); else await nut.mouse.scrollUp(amt);
    });
  } else if (t === 'k') {
    const nk = mapKey(msg.code, msg.key);
    if (nk != null) {
      queue(() => (msg.down ? nut.keyboard.pressKey(nk) : nut.keyboard.releaseKey(nk)));
    } else if (msg.down && typeof msg.key === 'string' && msg.key.length === 1 && !msg.mods.c && !msg.mods.m && !msg.mods.a) {
      // Printable character with no command/ctrl/alt modifier → type it.
      queue(() => nut.keyboard.type(msg.key));
    }
  }
});
