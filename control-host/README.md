# Anazk AI — Control Host

The small helper app that lets a viewer **control** this computer (move the mouse, type)
while they watch your screen — like AnyDesk / Chrome Remote Desktop, but the viewer
just opens **anazk.online/share** in a browser. No app needed on the viewer side.

A browser tab alone cannot move the mouse or type into other apps (browser security),
so the computer *being controlled* runs this native helper. The viewer stays in the browser.

## Consent & safety (built in, not removable)
- Control is **OFF by default**. You must turn on **"Allow remote control"**.
- While control is ON, a **red banner stays visible** and one click (**Stop control**) cuts it instantly.
- Turn it OFF (or **Stop sharing**) and the viewer can only watch again.
- This is for **consensual** remote help/support. Do not use it to control a computer without the owner's knowledge.

## Run it (development)
Requires Node.js 18+.

```bash
npm install
npm start
```

1. Click **Share this screen** → a 5-letter code appears.
2. On the other device, open **anazk.online/share**, enter the code (or open the link).
3. When they connect, flip **Allow remote control** ON. They'll see **🎮 Request control** → they click it and can drive your mouse/keyboard.
4. **Stop control** or **Stop sharing** ends it.

### macOS permissions (required for control)
System Settings → Privacy & Security →
- **Screen Recording** → enable this app (to share the screen)
- **Accessibility** → enable this app (to let the viewer move the mouse / type)

Quit and reopen the app after granting.

### Windows
Works without extra permissions for normal windows. To control apps running as
administrator, run this helper as administrator too.

## Build installers
```bash
npm run dist:mac    # .dmg  (build on a Mac)
npm run dist:win    # .exe  (build on Windows)
```
Output goes to `dist/`. Unsigned builds show an OS warning on first launch
(right-click → Open on macOS; "More info → Run anyway" on Windows).

## How it works
- Screen is captured with Electron's `desktopCapturer` and streamed to the viewer over **WebRTC** (same signaling as anazk.online/share: Supabase Realtime + a public TURN relay).
- The viewer's mouse/keyboard events travel back over a WebRTC **data channel**.
- The main process injects them into the OS with **@nut-tree-fork/nut-js** — only while you've allowed control.
