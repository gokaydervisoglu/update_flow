# UpdateFlow

[English](README.md) · [Türkçe](README.tr.md)

<p>
  <a href="https://getupdateflow.vercel.app/en/"><img alt="Website" src="https://img.shields.io/badge/Website-updateflow-7c5cff?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://github.com/gokaydervisoglu/update_flow/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/gokaydervisoglu/update_flow?style=for-the-badge&label=Release&color=18181b"></a>
</p>

UpdateFlow is a free desktop update manager for Windows and Debian-based Linux. It shows available updates in one window, installs the ones you pick in order with a single approval, and logs every command it runs.

![UpdateFlow v0.18.0 overview on Linux with security and AI tool updates](docs/overview.en.png)

| Platform | What you can do |
| --- | --- |
| Windows | Update apps with WinGet, pin or skip packages, see Windows Update results and open Settings to install them, check GPU drivers and open NVIDIA App. |
| Linux | Update desktop apps, APT system packages (security updates marked) and Snap packages. Skip packages by source. Manage developer tools separately. |
| Both | Follow progress in the live log, copy the matching terminal command, run diagnostics and save a JSON report. |

![UpdateFlow screenshots collage: AI & coding environments, Windows WinGet apps, Linux APT security updates, and customizable light/dark themes](docs/collage.en.png)

This page describes the `main` branch. Published builds may have fewer features.

## Install

Download the latest package from the [website](https://getupdateflow.vercel.app/en/) or [GitHub Releases](https://github.com/gokaydervisoglu/update_flow/releases).

- **Windows 10 (1809+) or 11.** Run `UpdateFlow_*_x64-setup.exe`. You need [WinGet](https://aka.ms/getwinget) 1.2+ (1.5+ for pinning, see the [compatibility notes](docs/phase-g.md), Turkish). If [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) is missing, the installer downloads it, so it needs internet. Installation on a clean Windows 10 machine still needs validation.
- **Ubuntu 22.04+ or Debian 12+** (and derivatives such as Linux Mint and Pop!_OS). Install the `.deb` with APT, using the name of the file you downloaded:

  ```bash
  sudo apt install ./UpdateFlow_VERSION_amd64.deb
  ```

  Use `apt install`, not `dpkg -i` alone. APT also installs what the package needs: `policykit-1` (pkexec) with a desktop authentication agent, `apt`, `systemd` 240+ and WebKitGTK, plus `snapd` when available. `dpkg -i` can fail with errors such as "policykit-1 not found". The `.deb` also installs the root helper, its worker and the polkit action, so system updates work with no extra steps. You'll find the app in the menu as "UpdateFlow".
- **AppImage** can show updates, but it can't install system packages without the helper that the `.deb` installs.

UpdateFlow detects what your system supports. Without `snapd`, the Snap panel stays empty without an error.

### Updating UpdateFlow

Install 0.14.1 or later once to enable updates. The Windows installer and writable AppImage check for new releases at startup. Use the sidebar to check again or approve installation and restart after other package operations finish. On Windows, start UpdateFlow as a standard user for this step.

The amd64 `.deb` adds a signed APT source in `/etc/apt/sources.list.d/updateflow.sources`. Refresh APT and upgrade `update-flow` through the system package manager. The signing key is scoped to that source. To disable the source, set `Enabled: no` in that file.

## Features

### Both platforms

- 📊 **Overview** shows pending updates and each scan's state (succeeded, failed, not scanned). **Update all** starts the queue.
- 📜 **Live log** streams command output, including download percentages. Select text or use **Copy all**.
- ⌨️ **Terminal commands** are shown for every section and package, so you can do the same work in a terminal.
- 🩺 **Diagnostics** checks update components and recent scans, and saves a JSON report to Downloads. Reports leave out hostnames, package lists, file paths and raw logs. Review copied logs yourself before sharing them.
- 🛡️ **Safe close and single instance.** Closing during an update asks for confirmation. Starting UpdateFlow again brings the open window to the front.
- 🏷️ **Version and release notes** are at the bottom of the sidebar.
- 🎨 **Customizable corporate theme** with independent surface (Midnight, Carbon, Pure OLED, Light) and accent (Indigo, Monochrome, Steel Blue, Violet) options plus simplified 3-dot (`⋯`) action menus.

### Windows

- 📦 **App updates (WinGet).** Search, select one or many, pin (`winget pin`), skip permanently or update in bulk. Works with Turkish and English WinGet output.
- 🔐 **One administrator prompt per queue.** UpdateFlow asks once before a WinGet queue starts (you can turn this off on the Applications page). If you accept, it reopens elevated with the same queue, so installers don't ask for UAC one by one. If you decline, the queue runs without elevation.
- 🚦 **Live status per package:** *Queued → Updating (%) → Updated / Failed / Cancelled / Skipped*. Finished packages stay in "Updated in this session".
- ⏹ **Stop and Skip.** Stop the queue gradually (*Stop queue*, *Force stop*) or skip the active package. Only WinGet processes started by UpdateFlow are stopped, so standalone installers may keep running. Failed packages stay visible.
- 🔔 **System tray.** Closing with X hides the window to the tray, and you get a notification when updates finish.
- 🪟 **Windows Update** is scanned at startup (KB number, size, severity). You install and restart in Windows Settings, which UpdateFlow opens for you.
- 🎮 **Drivers / GPU** shows graphics cards and driver versions (NVIDIA versions in the familiar `560.94` format), updates NVIDIA packages found by WinGet and opens the official NVIDIA App download page.
- 🚀 **NVIDIA App** opens by itself after an NVIDIA package update (you can turn this off), or from the Drivers tab.

### Linux (Ubuntu/Debian)

- 🖥️ **Applications** lists APT updates for desktop apps with a `.desktop` entry (such as Chrome or VS Code), with their icons.
- 🛡️ **System packages (APT)** lists upgradable packages, marks security updates with a badge and shows the `apt-check` summary.
- 📦 **Snap packages** can be refreshed one by one or together.
- ⏭️ **Skip and Skipped.** Applications and System packages share one APT skip list, and Snap has its own. Skipping only removes a package from UpdateFlow's targets. It doesn't lock the version system-wide, so dependencies and other tools can still change it.
- 🧰 **Developer Tools & AI Environments** has its own selection and confirmation, and you can hide it in Settings. It puts AI coding environments first (Codex CLI, Claude Code, Gemini CLI, OpenCode, Antigravity CLI, T3 Code, Copilot CLI, and `uv`/`pipx` AI tools), links wrappers such as `codex-t3` to their active installation without reading `.env` files, covers Node.js through NVM (with **Version management**), extra global npm/`bun`/`pnpm` prefixes, and stable Rust and Flutter (Dart follows Flutter). `Minor (0.x)` updates can be selected individually or in batches with explicit confirmation, while major updates require separate approval. Startup/scheduled read-only tracking, history logging, and per-version skip/snooze are supported. See the [security limits and support table](docs/developer-tools.md) (Turkish).
- 🔐 **One password prompt.** APT and Snap updates need root, so your desktop's own password dialog (GNOME/KDE) opens through pkexec and polkit. Linux has no tray, so X quits the app.

## Language

UpdateFlow opens in Turkish on Turkish systems and in English otherwise. Change it in **Settings → Interface language** (in Turkish: **Ayarlar → Arayüz dili**). The window title, tray menu and new notifications follow your choice, and earlier scan messages switch at the next scan. Copied logs keep the raw command output.

## Authorization on Linux

1. **Scanning doesn't need root.** It only reads package lists.
2. **Updating needs root.** When APT and Snap are selected together, UpdateFlow makes one `pkexec` call. Whether a password is asked depends on your system's polkit policy.
3. **Keeps running if you close the window** (helper and worker from v0.8.0+). The job runs as a system service, session logs are kept in `/var/log/updateflow/` (root only), and the app checks for an active job when reopened.
4. **APT scope.** Required dependencies can be installed, but anything that would remove packages is refused. There is no automatic cleanup or repair. Packages still listed after an update, security notices and read-only diagnostic commands are on the System packages screen. See the [Phase F decisions](docs/phase-f.md) (Turkish).
5. **Skips with APT and Snap together** need the helper and worker from v0.10.0+, and an older helper refuses the request. A skipped package can still change as a dependency or through the system's own automatic updates. See [Phase H](docs/phase-h.md) (Turkish).

On headless servers without polkit, pkexec doesn't work and the app shows a clear error.

## Development

UpdateFlow is built with Tauri 2, React, TypeScript and Tailwind CSS. Instead of Electron it uses the system's WebView (WebView2 on Windows, WebKitGTK on Linux). You need Node.js 22, npm, stable Rust ([rustup](https://rustup.rs)) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). On Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

```bash
npm ci
npm test                 # frontend tests (Vitest + Testing Library)
npm run build            # typecheck and frontend build
cargo test --locked --manifest-path src-tauri/Cargo.toml   # backend unit tests
npm run tauri dev        # desktop window with hot reload
npm run tauri build      # local installer (NSIS on Windows, .deb and AppImage on Linux)
```

On Linux, `python3 tests/apt-simulation.py` checks dependency resolution against a temporary test repository without installing packages. `npm run dev` opens only the UI in a browser. Tauri commands aren't available there, so data stays empty and the platform shows as "unknown".

### CI and releases

`.github/workflows/build.yml` runs on pull requests, pushes to `main`, `v*` tags and manual runs. Changes that only touch Markdown files, `docs/`, `LICENSE` or the website (`site/`) don't start a run.

- **frontend:** `npm run build` and `npm test`.
- **rust-tests:** `cargo test` on `windows-latest` and `ubuntu-22.04`, plus the APT simulation on Linux.
- **windows:** builds the NSIS installer, checks that it needs no external VC++ runtime and that the main window opens.
- **linux:** builds the `.deb` and AppImage on `ubuntu-22.04`.
- **publish:** after all four jobs pass on `main`, reads the app version from `src-tauri/tauri.conf.json` and publishes each new stable version as a `vX.Y.Z` tag and GitHub release. The Windows installer, `.deb` and AppImage are uploaded before the release becomes public. A matching `vX.Y.Z` tag or a manual run with that tag can also publish the version.

For a new release, update the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock` together. The site reads the latest release for its version and download links.

### Architecture

```
src/                      React UI (TypeScript + Tailwind v4)
 ├─ store.tsx             Shared state (StoreContext + separate LogContext)
 ├─ i18n/                 Turkish and English strings, release notes
 ├─ lib/                  api, scan status, manual commands, changelog, activity
 └─ components/           Dashboard, Sidebar, platform views, dialogs and tests

src-tauri/                Rust backend (Tauri 2)
 ├─ src/lib.rs            Per-platform invoke handler, single-instance lock, Windows tray
 ├─ src/process.rs        Scan timeout, hidden commands, active process counter
 ├─ src/skip_list.rs      Persistent skip list (Windows and Linux)
 ├─ src/diagnostics.rs    Diagnostics report
 ├─ src/commands.rs       Windows commands (WinGet, WUA COM, Settings, GPU)
 ├─ src/elevation.rs      Windows administrator prompt for the update queue
 ├─ src/powershell.rs     PowerShell runner (forced UTF-8)
 ├─ src/winget.rs         WinGet table parser and ID validation
 ├─ src/linux/            Linux commands: apt, applications, snap, system, polkit,
 │                        stream, developer/ (NVM, npm, Claude Code, SDKs)
 └─ resources/            polkit policy, root helper and worker, deb maintainer scripts
```

- The platform is detected at startup with `@tauri-apps/plugin-os` and the matching panels are shown. Windows and Linux code is split with `#[cfg(target_os = ...)]`, so each binary only contains its own code.
- WinGet output is localized, so the parser relies on the table structure, not on column names.
- Command output (including `\r` progress) reaches the UI line by line as the `update-log` event. The log lives in its own `LogContext`, so new lines don't re-render other panels.
- Windows Update is scanned through the `Microsoft.Update.Session` COM API, without administrator rights.
- On Linux, `/usr/share/updateflow/updateflow-helper` runs through `pkexec`. Package names are validated in Rust and in the script and passed after a `--` separator.

## License

UpdateFlow is released under the [MIT License](LICENSE).
