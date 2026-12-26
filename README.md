# Anazk AI — Downloads

Public download home for the **Anazk AI Control Host** — the small helper app that
lets a viewer control a computer (mouse & keyboard) while they watch its screen at
**[anazk.online/share](https://anazk.online/share)**. Consensual by design: control is
off until the host allows it, a visible banner stays up the whole time, and one click stops it.

## Download
- **Latest installers:** https://github.com/prince-up/anzak-download/releases/latest
  - macOS: `Anazk-AI-Control-Host-mac.dmg`
  - Windows: `Anazk-AI-Control-Host-win.exe`
- Or open `index.html` (a simple download page you can host on GitHub Pages).

> **Unsigned build (one-time warning):**
> - **macOS** — if it says *“…is damaged and can’t be opened”*, it isn’t damaged; macOS quarantines unsigned apps. Run once in Terminal:
>   ```bash
>   xattr -cr "/Applications/Anazk AI Control Host.app"
>   ```
>   then open it again. Grant **Screen Recording** + **Accessibility** under System Settings → Privacy & Security.
> - **Windows** — SmartScreen → **More info → Run anyway**.
>
> Full step-by-step is on the [download page](index.html) (`#install`).

## How a release is produced
Installers are built automatically by GitHub Actions and attached to a Release.

1. Bump the version in `control-host/package.json` if needed.
2. Create a tag and push it:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   (or run the **“Build Control Host installers”** workflow from the Actions tab.)
3. Actions builds on macOS + Windows runners and uploads the `.dmg` / `.exe` to the release.

The app source lives in [`control-host/`](control-host). The screen-share web app lives in
[prince-up/anazk-ai-screen-share](https://github.com/prince-up/anazk-ai-screen-share).
