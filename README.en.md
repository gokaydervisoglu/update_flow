# UpdateFlow

[English](README.en.md) · [Türkçe](README.md)

UpdateFlow is a desktop update manager for Windows and Debian-based Linux. It brings available updates, package selection and the operation log into one window. This document describes the development branch. Published builds may have fewer features.

| Platform | What you can do |
| --- | --- |
| Windows | Review WinGet updates, pin or skip packages, inspect Windows Update results and open Settings to install them. View GPU details and open NVIDIA App. |
| Linux | Review desktop applications, APT security updates and Snap packages. Skip packages by source. Check developer tools separately. |
| Both | Follow progress in the log. Run diagnostics and save a JSON report to Downloads. |

![UpdateFlow overview on Linux with sample packages](docs/overview.en.png)

## Language

UpdateFlow uses Turkish when the system language is Turkish and English otherwise. Choose **Settings → Interface language** to follow the system or save an explicit choice. If the app opens in Turkish, choose **Ayarlar → Arayüz dili → English**. The window title, Windows tray menu and new notifications follow your choice. Existing scan messages keep their original language until the next scan. Copied logs preserve raw command output.

## Install

Download a package from [GitHub Releases](https://github.com/gokaydervisoglu/update_flow/releases).

- **Windows 10 or 11** — Run the x64 NSIS installer. If WebView2 is missing, its bootstrapper requires an internet connection. Install [App Installer](https://aka.ms/getwinget) for WinGet. Windows 10 installation still needs validation on a clean machine.
- **Ubuntu or Debian** — Install the downloaded Debian package with APT. Replace the example filename with the file you downloaded. The package includes the privileged helper and polkit policy. System updates require systemd and a desktop authentication agent. Snap is optional.

```bash
sudo apt install ./UpdateFlow_VERSION_amd64.deb
```

The AppImage can display updates. It cannot perform privileged system updates without a compatible helper installed by the Debian package.

## Use the app

Open **Overview** to review pending updates. **Update all** starts the system queue. On Linux, **Developer Tools** has its own selection and confirmation. You can hide this section in **Settings**. Choose **Developer Tools → Version management** to review a Node.js version switch. Routine NVM updates stay within each major version. Node.js version management lets you install newer major releases separately and choose a default for new shells. Each action requires separate confirmation. Existing runtimes are kept. Global npm packages are tracked per runtime. Native Claude Code updates use the official updater. Stable Rust and Flutter updates require individual confirmation. Expand a tool for commands and security details. Dart follows Flutter.

**Skip** hides a package from direct update requests. **Skipped** restores it. Other applications and dependency resolution can still change its version.

**Activity Log** shows progress and command output. **Diagnostics** checks local update components and the most recent scan states. JSON reports omit hostnames, package lists, file paths and raw logs. Review copied logs separately before sharing.

## Build and test

Use Node.js 22, npm, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system. On Ubuntu, the build requires WebKitGTK 4.1 development files, AppIndicator, librsvg and patchelf.

```sh
npm ci
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri dev
```

Run `npm run tauri build` for a local installer. The Linux-only command `python3 tests/apt-simulation.py` checks dependency resolution against a temporary test repository without installing packages.
