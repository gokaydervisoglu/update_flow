# UpdateFlow

[English](README.md) · [Türkçe](README.tr.md)

<p>
  <a href="https://updateflow-opal.vercel.app/en/"><img alt="Website" src="https://img.shields.io/badge/Website-updateflow-7c5cff?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://github.com/gokaydervisoglu/update_flow/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/gokaydervisoglu/update_flow?style=for-the-badge&label=Release&color=18181b"></a>
</p>

UpdateFlow is a desktop update manager for Windows and Debian-based Linux. It brings available updates, package selection and the operation log into one window. This document describes the `main` branch. Published builds may have fewer features.

| Platform | What you can do |
| --- | --- |
| Windows | Review WinGet updates, pin or skip packages, inspect Windows Update results and open Settings to install them. View GPU details and open NVIDIA App. |
| Linux | Review desktop applications, APT security updates and Snap packages. Skip packages by source. Check developer tools separately. |
| Both | Follow progress in the log. Run diagnostics and save a JSON report to Downloads. |

![UpdateFlow overview on Linux with sample packages](docs/overview.en.png)

> Built with Tauri 2, React, TypeScript and Tailwind CSS. Instead of Electron, UpdateFlow uses the operating system's built-in WebView (WebView2 on Windows, WebKitGTK on Linux). The app detects the operating system at startup and shows the panels for that platform.

## Language

UpdateFlow uses Turkish when the system language is Turkish and English otherwise. Choose **Settings → Interface language** to follow the system or save an explicit choice. If the app opens in Turkish, choose **Ayarlar → Arayüz dili → English**. The window title, Windows tray menu and new notifications follow your choice. Existing scan messages keep their original language until the next scan. Copied logs preserve raw command output.

## Features

### Both platforms

- 📊 **Overview** shows pending updates and the state of each scan (succeeded, failed, not scanned). **Update all** starts the system queue.
- 📜 **Live activity log** streams command output in real time, including download percentages. You can select the text or copy everything with **Copy all**.
- ⌨️ **Manual terminal commands** are shown for every update section and package row, so you can copy the command and do the same work in a terminal.
- 🩺 **Diagnostics** checks local update components and the most recent scan states. You can save a JSON report to your Downloads folder. Reports omit hostnames, package lists, file paths and raw logs. Review copied logs separately before sharing them.
- 🛡️ **Safe close and single instance.** If you try to close the window during an update, a confirmation dialog opens. Starting a second UpdateFlow brings the existing window to the front.
- 🏷️ **Version and release notes.** The installed version is shown at the bottom of the sidebar, and you can open the release notes from there.
- 🌙 **Dark theme** inspired by Fluent, with gradient accents.

### Windows

- 📦 **App updates (WinGet)** lists newer versions of installed packages. You can search, select one or many, pin (`winget pin`), skip permanently or update in bulk. Works with both Turkish and English WinGet output.
- 🔐 **One administrator prompt per queue.** Before a WinGet queue starts, UpdateFlow asks for administrator rights once (you can turn this off on the Apps page). If you accept, UpdateFlow reopens elevated with the same queue, so WinGet and installers inherit the rights and packages don't ask for UAC one by one. If you decline, the queue runs without elevation as before.
- 🚦 **Live status per package.** In a bulk update each package is processed in turn and its row shows *Queued → Updating (% progress) → Updated / Failed / Cancelled / Skipped*. Finished packages stay in the "Updated in this session" list.
- ⏹ **Cancel and Skip.** You can stop a running update gradually (*Stop queue*, *Force stop*) or skip the active package with **Skip**. Only WinGet processes started by UpdateFlow are stopped. Standalone installers may keep running. Failed packages are not hidden automatically.
- 🔔 **System tray.** On Windows, closing the window with X hides it to the tray, and a notification is sent when updates finish.
- 🪟 **Windows Update** scans the Microsoft Update catalog through the COM API at startup (KB number, size, severity). Installing and restarting happen in Windows Settings, which UpdateFlow opens for you.
- 🎮 **Drivers / GPU** shows graphics cards and driver versions. The NVIDIA WDDM version is converted to the familiar `560.94` format. NVIDIA packages found by WinGet can be updated, and the official NVIDIA App download page can be opened.
- 🚀 **NVIDIA App automation.** After an NVIDIA package update, NVIDIA App opens automatically (you can turn this off). You can also open it from the Drivers tab.

### Linux (Ubuntu/Debian)

- 🖥️ **Applications** lists APT updates for desktop applications that have a `.desktop` entry (such as Chrome or VS Code), with their icons.
- 🛡️ **System packages (APT)** lists upgradable packages from `apt list --upgradable`, marks security updates (`-security` origin) with a badge and shows the summary from `/usr/lib/update-notifier/apt-check`.
- 📦 **Snap packages** lists refreshable snaps from `snap refresh --list` and refreshes them one by one or together. If `snapd` is not installed, the list is simply empty.
- ⏭️ **Skip and Skipped.** Applications and System packages share the same APT preference. Snap is separate. **Skip** removes a package from UpdateFlow's direct update targets, and **Skipped** restores it. No system-wide version lock is created, so other applications and dependency resolution can still change its version.
- 🧰 **Developer Tools** has its own selection and confirmation, and you can hide it in **Settings**. Choose **Developer Tools → Version management** to review a Node.js version switch. Routine NVM updates stay within each major version. Newer major releases are installed separately and you can choose a default for new shells. Each action requires separate confirmation and existing runtimes are kept. Global npm packages are tracked per runtime. Native Claude Code updates use the official updater. Stable Rust and Flutter updates require individual confirmation, Dart follows Flutter, and other tools are tracked for new versions only. See [security limits and the support table](docs/developer-tools.md) (Turkish).
- 🔐 **pkexec + polkit authorization.** APT and Snap updates need root, so your desktop's native password dialog (GNOME/KDE) opens. Linux has no system tray, so X quits the app.

## Requirements

### Windows

- Windows 10 1809 or later, or Windows 11
- [App Installer / WinGet](https://aka.ms/getwinget) 1.2 or later (1.5 or later for pinning, see the [compatibility notes](docs/phase-g.md), Turkish)
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The NSIS installer includes its bootstrapper, which needs an internet connection if the runtime is missing.

### Linux (Ubuntu/Debian)

- Ubuntu 22.04+ or Debian 12+ (or derivatives such as Linux Mint and Pop!_OS)
- `policykit-1` (pkexec, installed by default on GNOME/KDE desktops) and a desktop authentication agent
- `apt` and a running `systemd` 240 or later (for privileged updates)
- `snapd` (optional, for Snap packages; installed by default on Ubuntu desktop)
- WebKitGTK (Tauri runtime dependency, installed with the `.deb`)

UpdateFlow detects what the system supports. If `snapd` is missing, the Snap panel stays empty without an error.

## Install

Download a package from [GitHub Releases](https://github.com/gokaydervisoglu/update_flow/releases).

- **Windows 10 or 11.** Run the x64 NSIS installer (`UpdateFlow_*_x64-setup.exe`). If WebView2 is missing, its bootstrapper downloads it. Installation on a clean Windows 10 machine still needs validation.
- **Ubuntu or Debian.** Install the downloaded Debian package with APT. Replace the example filename with the file you downloaded.

```bash
sudo apt install ./UpdateFlow_VERSION_amd64.deb
```

> **Why `apt install` and not `dpkg -i` alone?** APT installs the dependencies the `.deb` declares: `policykit-1` (pkexec), `apt` and `systemd` are required, and `snapd` is recommended (installed if available, otherwise the Snap panel stays empty). `dpkg -i` does not resolve dependencies and can fail with errors such as "policykit-1 not found".

The `.deb` installs the root helper (`updateflow-helper`), its worker and the polkit action file with the right permissions, so UpdateFlow can update system packages without extra steps. You can find it in the application menu as "UpdateFlow".

The AppImage can display updates. It cannot perform privileged system updates without a compatible helper installed by the Debian package.

## Build and test

Use Node.js 22, npm, stable Rust ([rustup](https://rustup.rs)) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system. On Ubuntu, the build needs WebKitGTK 4.1 development files, AppIndicator, librsvg and patchelf:

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

```bash
npm ci
npm test                 # frontend tests (Vitest + Testing Library)
npm run build            # typecheck and frontend build
cargo test --locked --manifest-path src-tauri/Cargo.toml   # backend unit tests
npm run tauri dev        # desktop window with hot reload
```

Run `npm run tauri build` for a local installer (NSIS on Windows, `.deb` and AppImage on Linux). The Linux-only command `python3 tests/apt-simulation.py` checks dependency resolution against a temporary test repository without installing packages.

To work only on the UI, `npm run dev` opens it in a browser. Tauri commands are not available there, so data fields stay empty and the platform shows as "unknown".

## CI and releases

`.github/workflows/build.yml` runs on pull requests, on pushes to `main` and `v*` tags, and on manual dispatch. Changes that only touch documentation (Markdown files, `docs/`, `LICENSE`) don't start a run.

- **frontend** runs `npm run build` and `npm test`.
- **rust-tests** runs `cargo test` on `windows-latest` and `ubuntu-22.04`. On Linux it also runs the isolated APT simulation.
- **windows** builds the NSIS installer, checks that it doesn't need an external VC++ runtime and that the main window opens, then uploads the installer as an artifact.
- **linux** builds the `.deb` and AppImage on `ubuntu-22.04` and uploads them as artifacts.
- **publish** runs for `v*` tags or a manual run with a release tag. It needs all four jobs above to pass and publishes the packages to GitHub Releases.

## Architecture

```
src/                      React UI (TypeScript + Tailwind v4)
 ├─ store.tsx             Shared state (StoreContext + separate LogContext)
 ├─ i18n/                 Turkish and English strings, release notes
 ├─ lib/                  api, scan status, manual commands, changelog, activity
 └─ components/           Dashboard, Sidebar, platform views, dialogs and tests

src-tauri/                Rust backend (Tauri 2)
 ├─ src/lib.rs            Per-platform invoke handler, single-instance lock, Windows tray
 ├─ src/process.rs        Scan timeout, hidden commands, active process counter
 ├─ src/skip_list.rs      Persistent skip list (Windows and Linux, isolated tests)
 ├─ src/diagnostics.rs    Diagnostics report
 ├─ src/commands.rs       Windows commands (WinGet, WUA COM, Settings, GPU)
 ├─ src/elevation.rs      Windows administrator prompt for the update queue
 ├─ src/powershell.rs     PowerShell runner (forced UTF-8)
 ├─ src/winget.rs         WinGet table parser and ID validation
 ├─ src/linux/            Linux commands (guarded by cfg(target_os = "linux"))
 │   ├─ apt.rs            apt list --upgradable parser
 │   ├─ applications.rs   .desktop matching and application icons
 │   ├─ snap.rs           snap refresh --list parser
 │   ├─ system.rs         /etc/os-release, hostnamectl, uptime
 │   ├─ polkit.rs         pkexec wrapper (validated package names, structured result)
 │   ├─ stream.rs         chunk/line based update-log event stream
 │   └─ developer/        Developer Tools (NVM, npm, Claude Code, SDKs, inventory)
 └─ resources/            polkit policy, root helper and worker, deb maintainer scripts
```

**Design notes**

- At startup the app detects the platform with `@tauri-apps/plugin-os`, and the Sidebar and Dashboard show the matching panels. Windows and Linux code is separated with `#[cfg(target_os = ...)]`, so each platform binary only contains its own code.
- WinGet output is localized, so the parser relies on the table *structure* rather than column *names*.
- During an update, command output (including `\r` based progress) is split into lines and sent to the UI as the `update-log` Tauri event. Log state lives in a separate `LogContext`, so new lines don't re-render the other panels.
- **Windows:** scanning Windows Update doesn't need administrator rights (`Microsoft.Update.Session` COM). The user starts installation in Windows Settings.
- **Linux:** APT and Snap updates need root. `/usr/share/updateflow/updateflow-helper` runs through `pkexec` with a single password dialog. Package names are validated on both the Rust and the script side and passed after a `--` separator.

## Authorization on Linux

Updating system packages (APT, Snap) on Linux needs root. UpdateFlow handles this with `pkexec` and polkit:

1. **Scanning doesn't need root.** Reading package lists is a read-only operation.
2. **Updating needs root.** `pkexec` opens the native GNOME/KDE password dialog.
3. **One authorization request.** When APT and Snap are selected together, UpdateFlow makes a single `pkexec` call. Whether a password is asked depends on the system's polkit policy.
4. **Independent session.** This needs the helper and worker shipped with v0.8.0 or later. Once the job is handed to a system service, it continues even if the window is closed. Session logs are kept under `/var/log/updateflow/` with root-only access. When the app is reopened, it checks for an active service.
5. **APT scope.** Required dependencies can be installed. Operations that would remove packages are refused. There is no automatic cleanup or repair. Packages still listed after an update, security notices and read-only diagnostic commands are shown on the System packages screen. See the [Phase F decisions](docs/phase-f.md) (Turkish).
6. **Skip preferences.** When APT and Snap are updated together with skipped packages, the helper and worker from v0.10.0 or later are needed. Only the visible targets of both sources are sent to one session, and an older helper refuses the request. A skipped package can still change as a dependency of another package or through the system's own automatic updates. See [Phase H behavior and tests](docs/phase-h.md) (Turkish).

On headless servers without polkit, pkexec doesn't work and the app shows a clear error message.

## License

UpdateFlow is released under the [MIT License](LICENSE).
