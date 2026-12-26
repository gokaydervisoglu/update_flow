//! Doğrudan AI kodlama ortamları (OpenCode, Antigravity CLI, T3 Code / t3,
//! bağımsız Codex CLI, Copilot VS Code shim) ve PyPI `uv`/`pipx` araçları.
//! Tüm taramalar salt okunur; güncellemeler açık onay ve sürüm/SHA-256 doğrulamalıdır.

use super::{support::*, *};
use serde_json::Value;
use std::{fs, os::unix::fs::PermissionsExt, path::PathBuf};

const AI_PYTHON_TOOLS: &[&str] = &[
    "serena-agent",
    "aider-chat",
    "kimi-cli",
    "open-interpreter",
    "llm",
    "claude-monitor",
    "smolagents",
    "crewai",
    "autogen",
];

fn is_ai_python_tool(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    AI_PYTHON_TOOLS.iter().any(|t| *t == lower)
}

fn is_elf_file(path: &Path) -> bool {
    let Ok(mut f) = fs::File::open(path) else {
        return false;
    };
    use std::io::Read;
    let mut magic = [0u8; 4];
    f.read_exact(&mut magic).is_ok() && &magic == b"\x7fELF"
}

fn is_trusted_native_bin(path: &Path) -> bool {
    exact(path) && path.is_file() && (cfg!(test) || is_elf_file(path))
}

fn is_valid_appimage(path: &Path) -> bool {
    let Ok(mut f) = fs::File::open(path) else {
        return false;
    };
    use std::io::Read;
    let mut magic = [0u8; 11];
    f.read_exact(&mut magic).is_ok()
        && &magic[0..4] == b"\x7fELF"
        && (&magic[8..11] == b"AI\x02" || &magic[8..11] == b"AI\x01")
}

fn github_release_version(url: &str) -> Result<(Version, Value)> {
    let json: Value = serde_json::from_str(&get_github(url)?)
        .map_err(|_| crate::local("Yayın yanıtı geçersiz.", "Invalid release response."))?;
    if json["prerelease"] != false || json["draft"] != false {
        return Err(crate::local(
            "Kararlı yayın doğrulanamadı.",
            "Could not verify stable release.",
        )
        .into());
    }
    let tag = json["tag_name"]
        .as_str()
        .ok_or(crate::local("Yayın etiketi eksik.", "Missing release tag."))?;
    let clean_tag = tag
        .strip_prefix("rust-v")
        .or_else(|| tag.strip_prefix('v'))
        .or_else(|| tag.strip_prefix('V'))
        .unwrap_or(tag);
    let version = stable(clean_tag)
        .ok_or(crate::local("Sürüm doğrulanamadı.", "Could not verify release."))?;
    Ok((version, json))
}

fn has_updater_error(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    ["error:", "failed", "locked", "permission denied"]
        .iter()
        .any(|needle| lower.contains(needle))
}

// ─── 1. OpenCode Native ──────────────────────────────────────────────────────

fn opencode_bin(home: &Path) -> PathBuf {
    home.join(".opencode/bin/opencode")
}

fn read_bin_version(bin: &Path, home: &Path, timeout_secs: u64) -> Result<Version> {
    let mut cmd = clean(bin, home);
    cmd.env("NO_UPDATE_NOTIFIER", "1")
        .env("DO_NOT_TRACK", "1")
        .arg("--version");
    let out = run(cmd, timeout_secs)?;
    parse_semver_text(&out).ok_or_else(|| {
        crate::local("Sürüm okunamadı.", "Could not read version.").into()
    })
}

const OPENCODE_RELEASE_URL: &str = "https://api.github.com/repos/anomalyco/opencode/releases/latest";

fn scan_opencode(home: &Path, items: &mut Vec<Item>, errors: &mut Vec<String>) {
    let bin = opencode_bin(home);
    if !is_trusted_native_bin(&bin) {
        return;
    }
    let cur = match read_bin_version(&bin, home, 6) {
        Ok(v) => v,
        Err(e) => {
            errors.push(format!("OpenCode · {e}"));
            let mut row = Item::new("OpenCode", "Native", "—");
            row.category = "ai".into();
            row.active = true;
            row.check_failed = true;
            row.install_path = bin.display().to_string();
            row.skip_key = "dev:native:opencode".into();
            row.bin_names = vec!["opencode".into()];
            row.note = e;
            items.push(row);
            return;
        }
    };
    let mut row = Item::new("OpenCode", "Native", &cur.to_string());
    row.category = "ai".into();
    row.active = true;
    row.install_path = bin.display().to_string();
    row.skip_key = "dev:native:opencode".into();
    row.bin_names = vec!["opencode".into()];
    match github_release_version(OPENCODE_RELEASE_URL) {
        Ok((latest, _)) => {
            row.candidate(&latest);
            if row.target.is_empty() {
                row.note = crate::local(
                    "Resmî GitHub yayınında daha yeni sürüm yok.",
                    "No newer version on official GitHub releases.",
                )
                .into();
            } else {
                row.note = crate::local(
                    "Onayınızla resmî opencode upgrade komutu çalıştırılır ve sürüm yeniden doğrulanır.",
                    "Runs the official opencode upgrade command with your confirmation and verifies the version.",
                )
                .into();
                row.command = format!("~/.opencode/bin/opencode upgrade {}", row.target);
                row.apply = Some(update_opencode);
            }
        }
        Err(e) => {
            row.check_failed = true;
            row.note = e.clone();
            errors.push(format!("OpenCode · {e}"));
        }
    }
    items.push(row);
}

fn update_opencode(home: &Path, row: &Item) -> Result<String> {
    let bin = opencode_bin(home);
    if !is_trusted_native_bin(&bin) {
        return Err(crate::local("OpenCode yolu değişti.", "OpenCode path changed.").into());
    }
    let before = read_bin_version(&bin, home, 6)?;
    if before.to_string() != row.current {
        return Err(crate::local("OpenCode sürümü değişti.", "OpenCode version changed.").into());
    }
    #[cfg(not(test))]
    invalidate(OPENCODE_RELEASE_URL)?;
    let (latest, _) = github_release_version(OPENCODE_RELEASE_URL)?;
    if latest.to_string() != row.target {
        return Err(crate::local("Güncelleme planı değişti.", "Update plan changed.").into());
    }
    let mut cmd = clean(&bin, home);
    cmd.env("NO_UPDATE_NOTIFIER", "1")
        .env("DO_NOT_TRACK", "1")
        .args(["upgrade", &row.target]);
    let out = crate::process::run_scan(cmd, "OpenCode", Duration::from_secs(300))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    if !out.success() || has_updater_error(&format!("{}\n{}", out.stdout, out.stderr)) {
        return Err(crate::local(
            "OpenCode güncelleyici başarısız oldu.",
            "OpenCode updater failed.",
        )
        .into());
    }
    let after = read_bin_version(&bin, home, 10)?;
    if after.to_string() != row.target {
        return Err(crate::local(
            "Beklenen OpenCode sürümü doğrulanamadı.",
            "Could not verify the expected OpenCode version.",
        )
        .into());
    }
    Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
}

// ─── 2. Antigravity CLI (agy) ────────────────────────────────────────────────

fn agy_bin(home: &Path) -> PathBuf {
    home.join(".local/bin/agy")
}

fn scan_agy(home: &Path, items: &mut Vec<Item>, errors: &mut Vec<String>) {
    let bin = agy_bin(home);
    if !is_trusted_native_bin(&bin) {
        return;
    }
    let cur = match read_bin_version(&bin, home, 6) {
        Ok(v) => v,
        Err(e) => {
            errors.push(format!("Antigravity CLI · {e}"));
            return;
        }
    };
    let mut row = Item::new("Antigravity CLI", "Native", &cur.to_string());
    row.category = "ai".into();
    row.active = true;
    row.checked = false;
    row.single = true;
    row.install_path = bin.display().to_string();
    row.skip_key = "dev:native:agy".into();
    row.bin_names = vec!["agy".into()];
    row.command = "~/.local/bin/agy update".into();
    row.note = crate::local(
        "Yerel sürüm doğrulandı. Halka açık sürüm akışı bulunmadığından onayınızla resmî agy update çalıştırılabilir.",
        "Local version verified. No public release feed is available; you can run official agy update with your confirmation.",
    )
    .into();
    row.apply = Some(update_agy);
    items.push(row);
}

fn update_agy(home: &Path, row: &Item) -> Result<String> {
    let bin = agy_bin(home);
    if !is_trusted_native_bin(&bin) {
        return Err(crate::local("agy yolu değişti.", "agy path changed.").into());
    }
    let before = read_bin_version(&bin, home, 6)?;
    if before.to_string() != row.current {
        return Err(crate::local("agy sürümü değişti.", "agy version changed.").into());
    }
    let mut cmd = clean(&bin, home);
    cmd.arg("update");
    let out = crate::process::run_scan(cmd, "Antigravity CLI", Duration::from_secs(300))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    if !out.success() || has_updater_error(&format!("{}\n{}", out.stdout, out.stderr)) {
        return Err(crate::local(
            "agy güncelleyici başarısız oldu.",
            "agy updater failed.",
        )
        .into());
    }
    let after = read_bin_version(&bin, home, 10)?;
    if after > before {
        Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
    } else if after == before {
        Ok(crate::local(
            "Sürüm değişmedi. Güncelleyici yeni sürüm bildirmedi.",
            "Version unchanged. The updater reported no new version.",
        )
        .into())
    } else {
        Err(crate::local(
            "Beklenmeyen agy sürümü döndü.",
            "Unexpected agy version returned.",
        )
        .into())
    }
}

// ─── 3. T3 Code & t3 CLI ─────────────────────────────────────────────────────

const T3_RELEASE_URL: &str = "https://api.github.com/repos/pingdotgg/t3code/releases/latest";

fn find_t3_appimage(home: &Path) -> Option<PathBuf> {
    let dir = home.join("Applications");
    if !exact(&dir) || !dir.is_dir() {
        return None;
    }
    let mut candidates = Vec::new();
    for entry in fs::read_dir(&dir).into_iter().flatten().flatten().take(128) {
        let fname = entry.file_name().to_string_lossy().to_string();
        let lower = fname.to_ascii_lowercase();
        if lower.starts_with("t3-code") && lower.ends_with(".appimage") {
            let path = entry.path();
            if exact(&path)
                && path.symlink_metadata().is_ok_and(|m| m.is_file())
                && is_valid_appimage(&path)
            {
                candidates.push(path);
            }
        }
    }
    candidates.sort();
    candidates.into_iter().next()
}

fn is_t3_appimage_wrapper(t3_cli: &Path, app_path: &Path) -> bool {
    if !exact(t3_cli) || !t3_cli.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return false;
    }
    let Some(content) = read(t3_cli, 16384) else {
        return false;
    };
    let expected_app = format!("app='{}'", app_path.display());
    content.starts_with("#!/bin/sh\n")
        && content.contains("# Written by T3 Code:")
        && content.lines().any(|l| l.trim() == expected_app)
        && !content
            .lines()
            .any(|l| l.trim().starts_with("source ") || l.trim().starts_with(". "))
}

fn read_t3_desktop_version(home: &Path) -> Option<Version> {
    let dir = home.join(".local/share/applications");
    for entry in fs::read_dir(dir).into_iter().flatten().flatten().take(128) {
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if !name.contains("t3") || !name.ends_with(".desktop") {
            continue;
        }
        let Some(text) = read(&entry.path(), 16384) else {
            continue;
        };
        for line in text.lines() {
            if let Some(val) = line.trim().strip_prefix("X-AppImage-Version=") {
                if let Some(v) = parse_semver_text(val) {
                    return Some(v);
                }
            }
        }
    }
    None
}

fn find_t3_appimage_asset(json: &Value) -> Option<(String, String)> {
    let arch_tokens: &[&str] = match std::env::consts::ARCH {
        "x86_64" => &["x86_64", "amd64"],
        "aarch64" => &["arm64", "aarch64"],
        _ => return None,
    };
    let assets = json["assets"].as_array()?;
    let target = assets.iter().find(|asset| {
        let Some(name) = asset["name"].as_str() else {
            return false;
        };
        let lower = name.to_ascii_lowercase();
        lower.ends_with(".appimage") && arch_tokens.iter().any(|tok| lower.contains(tok))
    })?;
    let name = target["name"].as_str()?;
    let url = target["browser_download_url"].as_str()?;
    if !url.starts_with("https://github.com/pingdotgg/t3code/releases/download/") {
        return None;
    }
    let sha = target["digest"]
        .as_str()
        .and_then(|d| d.strip_prefix("sha256:"))
        .filter(|h| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(|h| h.to_ascii_lowercase())
        .or_else(|| {
            let sums_asset = assets
                .iter()
                .find(|a| a["name"].as_str() == Some("SHA256SUMS"))?;
            let sums_url = sums_asset["browser_download_url"].as_str()?;
            if !sums_url.starts_with("https://github.com/pingdotgg/t3code/releases/download/") {
                return None;
            }
            let body = get_following_redirects(sums_url, 262_144).ok()?;
            parse_sha256sums(&body, name)
        })?;
    Some((url.to_string(), sha))
}

fn parse_sha256sums(body: &str, filename: &str) -> Option<String> {
    for line in body.lines() {
        let mut parts = line.split_whitespace();
        let (Some(hash), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        let clean_name = name.trim_start_matches('*').trim_start_matches("./");
        if clean_name == filename
            && hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn t3_proc_dir(home: &Path) -> PathBuf {
    if cfg!(test) {
        home.join("mock-proc")
    } else {
        PathBuf::from("/proc")
    }
}

fn verify_and_replace_appimage(
    home: &Path,
    target_path: &Path,
    downloaded: &Path,
    expected_sha: &str,
) -> Result<()> {
    if !exact(target_path) || !target_path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err(crate::local("T3 Code yolu değişti.", "T3 Code path changed.").into());
    }
    let proc_dir = t3_proc_dir(home);
    if process_uses_path(&proc_dir, target_path)? {
        return Err(crate::local(
            "Güncellemek için önce T3 Code uygulamasını kapatın.",
            "Close T3 Code before updating it.",
        )
        .into());
    }
    if !is_valid_appimage(downloaded) {
        return Err(crate::local(
            "İndirilen AppImage doğrulanamadı.",
            "Could not verify the downloaded AppImage.",
        )
        .into());
    }
    let actual_sha = sha256_file(downloaded)?;
    if actual_sha != expected_sha.to_ascii_lowercase() {
        return Err(crate::local(
            "AppImage SHA-256 özeti uyuşmuyor.",
            "AppImage SHA-256 checksum mismatch.",
        )
        .into());
    }
    fs::set_permissions(downloaded, fs::Permissions::from_mode(0o755)).map_err(|_| {
        crate::local(
            "AppImage izinleri ayarlanamadı.",
            "Could not set AppImage permissions.",
        )
    })?;
    if process_uses_path(&proc_dir, target_path)? {
        return Err(crate::local(
            "Güncellemek için önce T3 Code uygulamasını kapatın.",
            "Close T3 Code before updating it.",
        )
        .into());
    }
    fs::rename(downloaded, target_path).map_err(|_| {
        crate::local(
            "AppImage dosyası değiştirilemedi.",
            "Could not replace the AppImage file.",
        )
    })?;
    Ok(())
}

fn scan_t3(home: &Path, items: &mut Vec<Item>, errors: &mut Vec<String>) {
    let appimage = find_t3_appimage(home);
    let t3_cli = home.join(".t3/bin/t3");
    if let Some(app_path) = appimage {
        let cli_version = if is_t3_appimage_wrapper(&t3_cli, &app_path) {
            read_bin_version(&t3_cli, home, 10).ok()
        } else {
            None
        };
        let cur = cli_version
            .or_else(|| read_t3_desktop_version(home))
            .or_else(|| {
                app_path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .and_then(parse_semver_text)
            });
        let cur_str = cur
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_else(|| "—".into());

        let mut row = Item::new("T3 Code", "AppImage", &cur_str);
        row.category = "ai".into();
        row.active = true;
        row.install_path = app_path.display().to_string();
        row.skip_key = "dev:appimage:t3-code".into();
        row.bin_names = vec!["t3".into()];
        match github_release_version(T3_RELEASE_URL) {
            Ok((latest, json)) => {
                if cur.is_some() {
                    row.candidate(&latest);
                    if row.target.is_empty() {
                        row.note = crate::local(
                            "pingdotgg/t3code üzerinde daha yeni kararlı sürüm yok.",
                            "No newer stable release on pingdotgg/t3code.",
                        )
                        .into();
                    } else if find_t3_appimage_asset(&json).is_some() {
                        row.single = true;
                        row.command = format!("GitHub pingdotgg/t3code v{} (SHA-256)", row.target);
                        row.note = crate::local(
                            "T3 Code kapalıyken SHA-256 doğrulamalı AppImage indirilip atomik olarak güncellenir.",
                            "While T3 Code is closed, downloads the SHA-256 verified AppImage and replaces it atomically.",
                        )
                        .into();
                        row.apply = Some(update_t3_appimage);
                    } else {
                        row.note = crate::local(
                            "Yeni sürüm bulundu ancak doğrulanmış AppImage SHA-256 özeti eksik.",
                            "New version found, but a verified AppImage SHA-256 checksum is missing.",
                        )
                        .into();
                    }
                } else {
                    row.note = local_format!(
                        "Kurulu AppImage sürümü doğrulanamadı. Son yayın: v{latest}.",
                        "Could not verify the installed AppImage version. Latest release: v{latest}."
                    );
                }
            }
            Err(e) => {
                row.check_failed = true;
                row.note = e.clone();
                errors.push(format!("T3 Code · {e}"));
            }
        }
        items.push(row);
        return;
    }

    // Standalone t3 CLI (yalnız güvenilir ELF ikili; shell wrapper açılışta çalıştırılmaz).
    if !is_trusted_native_bin(&t3_cli) {
        return;
    }
    let cur = match read_bin_version(&t3_cli, home, 10) {
        Ok(v) => v,
        Err(e) => {
            errors.push(format!("T3 CLI · {e}"));
            return;
        }
    };
    let mut row = Item::new("T3 CLI", "Native", &cur.to_string());
    row.category = "ai".into();
    row.active = true;
    row.install_path = t3_cli.display().to_string();
    row.skip_key = "dev:native:t3-cli".into();
    row.bin_names = vec!["t3".into()];
    match github_release_version(T3_RELEASE_URL) {
        Ok((latest, _)) => {
            row.candidate(&latest);
            if row.target.is_empty() {
                row.note = crate::local(
                    "pingdotgg/t3code üzerinde daha yeni kararlı sürüm yok.",
                    "No newer stable release on pingdotgg/t3code.",
                )
                .into();
            } else {
                row.single = true;
                row.command = "~/.t3/bin/t3 update".into();
                row.note = crate::local(
                    "Onayınızla resmî t3 update çalıştırılır ve sürüm yeniden doğrulanır.",
                    "Runs official t3 update with your confirmation and verifies the version.",
                )
                .into();
                row.apply = Some(update_t3_cli);
            }
        }
        Err(e) => {
            row.check_failed = true;
            row.note = e.clone();
            errors.push(format!("T3 CLI · {e}"));
        }
    }
    items.push(row);
}

fn update_t3_appimage(home: &Path, row: &Item) -> Result<String> {
    let target_path = PathBuf::from(&row.install_path);
    let expected_dir = home.join("Applications");
    if !exact(&expected_dir)
        || !exact(&target_path)
        || !target_path.symlink_metadata().is_ok_and(|m| m.is_file())
        || target_path.parent() != Some(expected_dir.as_path())
        || !is_valid_appimage(&target_path)
    {
        return Err(crate::local("T3 Code yolu değişti.", "T3 Code path changed.").into());
    }
    let proc_dir = t3_proc_dir(home);
    if process_uses_path(&proc_dir, &target_path)? {
        return Err(crate::local(
            "Güncellemek için önce T3 Code uygulamasını kapatın.",
            "Close T3 Code before updating it.",
        )
        .into());
    }
    invalidate(T3_RELEASE_URL)?;
    let (latest, json) = github_release_version(T3_RELEASE_URL)?;
    if latest.to_string() != row.target {
        return Err(crate::local("Güncelleme planı değişti.", "Update plan changed.").into());
    }
    let (url, sha) = find_t3_appimage_asset(&json).ok_or(crate::local(
        "Doğrulanmış AppImage varlığı bulunamadı.",
        "Verified AppImage asset not found.",
    ))?;
    let tmp = Scratch::new(&expected_dir)?;
    let staged = tmp.0.join("T3-Code.AppImage");
    download_file(&url, &staged, 536_870_912, 600)?;
    verify_and_replace_appimage(home, &target_path, &staged, &sha)?;
    let t3_cli = home.join(".t3/bin/t3");
    if is_t3_appimage_wrapper(&t3_cli, &target_path) {
        let after = read_bin_version(&t3_cli, home, 15)?;
        if after.to_string() != row.target {
            return Err(crate::local(
                "T3 Code sürümü doğrulanamadı.",
                "Could not verify T3 Code version.",
            )
            .into());
        }
    }
    Ok(local_format!("{} doğrulandı.", "Verified {}.", row.target))
}

fn update_t3_cli(home: &Path, row: &Item) -> Result<String> {
    let bin = home.join(".t3/bin/t3");
    if !is_trusted_native_bin(&bin) {
        return Err(crate::local("t3 yolu değişti.", "t3 path changed.").into());
    }
    let before = read_bin_version(&bin, home, 10)?;
    if before.to_string() != row.current {
        return Err(crate::local("t3 sürümü değişti.", "t3 version changed.").into());
    }
    let mut cmd = clean(&bin, home);
    cmd.arg("update");
    let out = crate::process::run_scan(cmd, "T3 CLI", Duration::from_secs(300))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    if !out.success() || has_updater_error(&format!("{}\n{}", out.stdout, out.stderr)) {
        return Err(crate::local(
            "t3 güncelleyici başarısız oldu.",
            "t3 updater failed.",
        )
        .into());
    }
    let after = read_bin_version(&bin, home, 10)?;
    if after.to_string() != row.target {
        return Err(crate::local(
            "Beklenen t3 sürümü doğrulanamadı.",
            "Could not verify expected t3 version.",
        )
        .into());
    }
    Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
}

// ─── 4. Codex CLI Bağımsız ELF Binary ────────────────────────────────────────

const CODEX_RELEASE_URL: &str = "https://api.github.com/repos/openai/codex/releases/latest";

fn scan_standalone_codex(home: &Path, items: &mut Vec<Item>, errors: &mut Vec<String>) {
    let bin = home.join(".local/bin/codex");
    if !exact(&bin) || !bin.is_file() || !is_elf_file(&bin) {
        return;
    }
    let cur = match read_bin_version(&bin, home, 6) {
        Ok(v) => v,
        Err(e) => {
            errors.push(format!("Codex CLI · {e}"));
            return;
        }
    };
    let mut row = Item::new("Codex CLI", "Native", &cur.to_string());
    row.category = "ai".into();
    row.active = true;
    row.install_path = bin.display().to_string();
    row.skip_key = "dev:native:codex".into();
    row.bin_names = vec!["codex".into()];
    match github_release_version(CODEX_RELEASE_URL) {
        Ok((latest, _)) => {
            row.candidate(&latest);
            row.note = crate::local(
                "Bağımsız binary. Yalnızca takip edilir; kurulum kaynağınızla güncelleyin.",
                "Standalone binary. Tracking only; update using the original installer.",
            )
            .into();
        }
        Err(e) => {
            row.check_failed = true;
            row.note = e.clone();
            errors.push(format!("Codex CLI · {e}"));
        }
    }
    items.push(row);
}

// ─── 5. GitHub Copilot CLI VS Code Shim ──────────────────────────────────────

fn scan_copilot_shim(items: &mut Vec<Item>) {
    if items.iter().any(|r| r.name == "@github/copilot") {
        return;
    }
    let bin = Path::new("/usr/bin/copilot");
    let Ok(canon) = bin.canonicalize() else {
        return;
    };
    if !canon.starts_with(Path::new("/usr/share/code/")) {
        return;
    }
    let mut row = Item::new("GitHub Copilot CLI", "VS Code (APT)", "VS Code");
    row.category = "ai".into();
    row.active = true;
    row.checked = true;
    row.install_path = canon.display().to_string();
    row.skip_key = "dev:shim:copilot".into();
    row.bin_names = vec!["copilot".into()];
    row.note = crate::local(
        "VS Code paketiyle birlikte yönetilir; Uygulamalar veya Sistem Paketleri sekmesinden güncelleyin.",
        "Managed with the VS Code package; update it from Applications or System Packages.",
    )
    .into();
    items.push(row);
}

// ─── 6. PyPI uv tool & pipx Zenginleştirme ve Seçmeli Güncelleme ─────────────

fn valid_pypi_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name.as_bytes()[0].is_ascii_alphanumeric()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
}

fn pypi_latest(name: &str) -> Result<Version> {
    if !valid_pypi_name(name) {
        return Err(crate::local("Geçersiz paket adı.", "Invalid package name.").into());
    }
    let url = format!("https://pypi.org/pypi/{name}/json");
    let json: Value = serde_json::from_str(&get(&url)?)
        .map_err(|_| crate::local("PyPI yanıtı geçersiz.", "Invalid PyPI response."))?;
    let info = &json["info"];
    if info["yanked"] == true {
        return Err(crate::local(
            "Hedef sürüm geri çekilmiş.",
            "Target release was yanked.",
        )
        .into());
    }
    let ver = info["version"]
        .as_str()
        .and_then(stable)
        .ok_or(crate::local("Sürüm doğrulanamadı.", "Could not verify release."))?;
    Ok(ver)
}

fn find_uv_bin(home: &Path) -> Option<PathBuf> {
    [
        home.join(".local/bin/uv"),
        PathBuf::from("/usr/local/bin/uv"),
        PathBuf::from("/usr/bin/uv"),
    ]
    .into_iter()
    .find(|p| exact(p) && p.is_file())
}

fn find_pipx_bin(home: &Path) -> Option<PathBuf> {
    [
        home.join(".local/bin/pipx"),
        PathBuf::from("/usr/local/bin/pipx"),
        PathBuf::from("/usr/bin/pipx"),
    ]
    .into_iter()
    .find(|p| exact(p) && p.is_file())
}

fn read_uv_tool_version(home: &Path, name: &str) -> Option<Version> {
    let tool = home.join(".local/share/uv/tools").join(name);
    if !exact(&tool) || !tool.join("uv-receipt.toml").is_file() {
        return None;
    }
    let prefix = format!("{}-", name.replace('-', "_"));
    for lib in fs::read_dir(tool.join("lib")).into_iter().flatten().flatten().take(8) {
        let packages = lib.path().join("site-packages");
        if !exact(&packages) {
            continue;
        }
        if let Some(v) = fs::read_dir(packages)
            .into_iter()
            .flatten()
            .flatten()
            .take(2048)
            .find_map(|f| {
                stable(
                    f.file_name()
                        .to_str()?
                        .strip_prefix(&prefix)?
                        .strip_suffix(".dist-info")?,
                )
            })
        {
            return Some(v);
        }
    }
    None
}

fn read_pipx_tool_version(home: &Path, name: &str) -> Option<Version> {
    for base in [".local/share/pipx/venvs", ".local/pipx/venvs"] {
        let path = home.join(base).join(name).join("pipx_metadata.json");
        if let Some(data) = read(&path, 262144).and_then(|s| serde_json::from_str::<Value>(&s).ok())
        {
            if let Some(v) = data["main_package"]["package_version"]
                .as_str()
                .and_then(stable)
            {
                return Some(v);
            }
        }
    }
    None
}

fn enrich_python_tools(home: &Path, items: &mut [Item], errors: &mut Vec<String>) {
    let uv_bin = find_uv_bin(home);
    let pipx_bin = find_pipx_bin(home);

    for row in items.iter_mut() {
        if row.source != "uv" && row.source != "pipx" {
            continue;
        }
        if row.name == "Python" {
            continue;
        }
        if is_ai_python_tool(&row.name) {
            row.category = "ai".into();
        }
        if !valid_pypi_name(&row.name) {
            continue;
        }
        match pypi_latest(&row.name) {
            Ok(latest) => {
                row.candidate(&latest);
                if row.target.is_empty() {
                    row.note = crate::local(
                        "PyPI üzerinde daha yeni kararlı sürüm yok.",
                        "No newer stable version on PyPI.",
                    )
                    .into();
                } else if row.source == "uv" && uv_bin.is_some() {
                    row.command = format!("uv tool upgrade {}=={}", row.name, row.target);
                    row.note = crate::local(
                        "Onayınızla uv tool upgrade çalıştırılır ve sürüm yeniden doğrulanır.",
                        "Runs uv tool upgrade with your confirmation and verifies the version.",
                    )
                    .into();
                    row.apply = Some(update_uv_tool);
                } else if row.source == "pipx" && pipx_bin.is_some() {
                    row.command = format!("pipx upgrade {}", row.name);
                    row.note = crate::local(
                        "Onayınızla pipx upgrade çalıştırılır ve sürüm yeniden doğrulanır.",
                        "Runs pipx upgrade with your confirmation and verifies the version.",
                    )
                    .into();
                    row.apply = Some(update_pipx_tool);
                }
            }
            Err(e) => {
                row.check_failed = true;
                row.note = e.clone();
                errors.push(format!("{} · {e}", row.name));
            }
        }
    }
}

fn update_uv_tool(home: &Path, row: &Item) -> Result<String> {
    let uv = find_uv_bin(home).ok_or(crate::local("uv bulunamadı.", "uv not found."))?;
    if !valid_pypi_name(&row.name) || stable(&row.target).is_none() {
        return Err(crate::local("Geçersiz paket adı.", "Invalid package name.").into());
    }
    if read_uv_tool_version(home, &row.name).map(|v| v.to_string()).as_deref()
        != Some(row.current.as_str())
    {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    let spec = format!("{}=={}", row.name, row.target);
    let mut cmd = clean(&uv, home);
    cmd.env("UV_TOOL_DIR", home.join(".local/share/uv/tools"))
        .env("UV_TOOL_BIN_DIR", home.join(".local/bin"))
        .args(["tool", "upgrade", &spec]);
    let out = crate::process::run_scan(cmd, "uv", Duration::from_secs(300))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    if !out.success() {
        return Err(crate::local("uv tool upgrade başarısız oldu.", "uv tool upgrade failed.").into());
    }
    let after = read_uv_tool_version(home, &row.name).ok_or(crate::local(
        "Paket sürümü doğrulanamadı.",
        "Could not verify package version.",
    ))?;
    if after.to_string() != row.target {
        return Err(crate::local(
            "Beklenen paket sürümü doğrulanamadı.",
            "Could not verify expected package version.",
        )
        .into());
    }
    Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
}

fn update_pipx_tool(home: &Path, row: &Item) -> Result<String> {
    let pipx = find_pipx_bin(home).ok_or(crate::local("pipx bulunamadı.", "pipx not found."))?;
    if !valid_pypi_name(&row.name) {
        return Err(crate::local("Geçersiz paket adı.", "Invalid package name.").into());
    }
    if read_pipx_tool_version(home, &row.name)
        .map(|v| v.to_string())
        .as_deref()
        != Some(row.current.as_str())
    {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    let mut cmd = clean(&pipx, home);
    cmd.args(["upgrade", &row.name]);
    let out = crate::process::run_scan(cmd, "pipx", Duration::from_secs(300))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    if !out.success() {
        return Err(crate::local("pipx upgrade başarısız oldu.", "pipx upgrade failed.").into());
    }
    let after = read_pipx_tool_version(home, &row.name).ok_or(crate::local(
        "Paket sürümü doğrulanamadı.",
        "Could not verify package version.",
    ))?;
    if after.to_string() != row.target {
        return Err(crate::local(
            "Beklenen paket sürümü doğrulanamadı.",
            "Could not verify expected package version.",
        )
        .into());
    }
    Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
}

pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let mut errors = Vec::new();
    scan_opencode(home, items, &mut errors);
    scan_agy(home, items, &mut errors);
    scan_t3(home, items, &mut errors);
    scan_standalone_codex(home, items, &mut errors);
    scan_copilot_shim(items);
    enrich_python_tools(home, items, &mut errors);
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_exec(path: &Path, body: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, body).unwrap();
        fs::set_permissions(path, fs::Permissions::from_mode(0o700)).unwrap();
    }

    #[test]
    fn opencode_scan_and_upgrade_verify_version() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let bin = opencode_bin(h);
        let state = h.join("opencode-ver");
        fs::write(&state, "2.6.0").unwrap();
        write_exec(
            &bin,
            &format!(
                "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"opencode v$(cat '{s}')\"; exit 0; fi\nif [ \"$1\" = \"upgrade\" ] && [ \"$2\" = \"2.6.7\" ]; then echo '2.6.7' > '{s}'; exit 0; fi\nexit 1\n",
                s = state.display()
            ),
        );
        fixture(
            OPENCODE_RELEASE_URL,
            r#"{"draft":false,"prerelease":false,"tag_name":"v2.6.7"}"#,
        );
        let mut items = vec![];
        let mut errors = vec![];
        scan_opencode(h, &mut items, &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(items[0].category, "ai");
        assert_eq!(items[0].current, "2.6.0");
        assert_eq!(items[0].target, "2.6.7");
        update_opencode(h, &items[0]).unwrap();
        assert_eq!(fs::read_to_string(&state).unwrap().trim(), "2.6.7");

        // Yanlış sürüm üreten güncelleyici başarı sayılmaz.
        fs::write(&state, "2.6.0").unwrap();
        write_exec(
            &bin,
            &format!(
                "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"opencode v$(cat '{s}')\"; exit 0; fi\necho '2.6.5' > '{s}'; exit 0\n",
                s = state.display()
            ),
        );
        assert!(update_opencode(h, &items[0]).is_err());
    }

    #[test]
    fn agy_upgrade_checks_errors_and_version_change() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let bin = agy_bin(h);
        let state = h.join("agy-ver");
        fs::write(&state, "1.6.4").unwrap();
        write_exec(
            &bin,
            &format!(
                "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then cat '{s}'; exit 0; fi\nif [ \"$1\" = \"update\" ]; then echo '1.6.5' > '{s}'; exit 0; fi\nexit 1\n",
                s = state.display()
            ),
        );
        let mut items = vec![];
        let mut errors = vec![];
        scan_agy(h, &mut items, &mut errors);
        assert!(errors.is_empty());
        assert_eq!(items[0].name, "Antigravity CLI");
        assert!(items[0].single);
        assert!(update_agy(h, &items[0]).unwrap().contains("1.6.5"));

        // Hata metni içeren çıktı başarı sayılmaz.
        fs::write(&state, "1.6.4").unwrap();
        write_exec(
            &bin,
            &format!(
                "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then cat '{s}'; exit 0; fi\necho 'error: locked'\nexit 0\n",
                s = state.display()
            ),
        );
        assert!(update_agy(h, &items[0]).is_err());
    }

    #[test]
    fn t3_appimage_verifies_sha256_and_blocks_while_running() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let app_dir = h.join("Applications");
        fs::create_dir_all(&app_dir).unwrap();
        let target = app_dir.join("T3-Code-x86_64.AppImage");
        let old_bytes = b"\x7fELF\x00\x00\x00\x00AI\x02old";
        fs::write(&target, old_bytes).unwrap();

        let new_file = h.join("new.AppImage");
        let new_bytes = b"\x7fELF\x00\x00\x00\x00AI\x02new";
        fs::write(&new_file, new_bytes).unwrap();
        let good_sha = sha256_file(&new_file).unwrap();

        // /proc yoksa guvenli sekilde reddeder (fail-closed).
        assert!(verify_and_replace_appimage(h, &target, &new_file, &good_sha).is_err());
        assert_eq!(fs::read(&target).unwrap(), old_bytes);
        fs::create_dir_all(h.join("mock-proc")).unwrap();

        // Yanlış SHA-256 reddedilir, hedef değişmez.
        assert!(verify_and_replace_appimage(h, &target, &new_file, &"0".repeat(64)).is_err());
        assert_eq!(fs::read(&target).unwrap(), old_bytes);

        // Symlink ust dizindeki AppImage kabul edilmez.
        let real_apps = h.join("real-apps");
        fs::create_dir_all(&real_apps).unwrap();
        let sym_home = h.join("sym-home");
        fs::create_dir_all(&sym_home).unwrap();
        std::os::unix::fs::symlink(&real_apps, sym_home.join("Applications")).unwrap();
        fs::write(real_apps.join("T3-Code-x86_64.AppImage"), old_bytes).unwrap();
        assert!(find_t3_appimage(&sym_home).is_none());

        // Çalışan süreç varsa engellenir.
        let proc_pid = h.join("mock-proc/99");
        fs::create_dir_all(&proc_pid).unwrap();
        std::os::unix::fs::symlink(&target, proc_pid.join("exe")).unwrap();
        assert!(verify_and_replace_appimage(h, &target, &new_file, &good_sha).is_err());
        assert_eq!(fs::read(&target).unwrap(), old_bytes);

        // Süreç kapanıp SHA-256 tuttuğunda atomik değiştirilir.
        fs::remove_dir_all(proc_pid).unwrap();
        verify_and_replace_appimage(h, &target, &new_file, &good_sha).unwrap();
        assert_eq!(fs::read(&target).unwrap(), new_bytes);

        // ELF olmayan shell betigi native olarak reddedilir.
        let sh_file = h.join("fake-cli");
        fs::write(&sh_file, "#!/bin/sh\necho 1.0.0\n").unwrap();
        assert!(!is_elf_file(&sh_file));
        let elf_file = h.join("real-cli");
        fs::write(&elf_file, b"\x7fELF\x02\x01\x01\x00").unwrap();
        assert!(is_elf_file(&elf_file));

        // SHA256SUMS ayrıştırıcı.
        let sums = format!("{good_sha}  *T3-Code-0.2.0-x86_64.AppImage\n");
        assert_eq!(
            parse_sha256sums(&sums, "T3-Code-0.2.0-x86_64.AppImage"),
            Some(good_sha)
        );
    }

    #[test]
    fn uv_ai_tool_enriches_from_pypi_and_verifies_upgrade() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let sp = h.join(".local/share/uv/tools/serena-agent/lib/python3.13/site-packages");
        fs::create_dir_all(sp.join("serena_agent-2.1.0.dist-info")).unwrap();
        fs::write(
            h.join(".local/share/uv/tools/serena-agent/uv-receipt.toml"),
            "",
        )
        .unwrap();
        let uv = h.join(".local/bin/uv");
        write_exec(
            &uv,
            &format!(
                "#!/bin/sh\ntest \"$1\" = \"tool\" && test \"$2\" = \"upgrade\" && test \"$3\" = \"serena-agent==2.2.0\" || exit 2\nmv '{sp}/serena_agent-2.1.0.dist-info' '{sp}/serena_agent-2.2.0.dist-info'\n",
                sp = sp.display()
            ),
        );
        fixture(
            "https://pypi.org/pypi/serena-agent/json",
            r#"{"info":{"version":"2.2.0","yanked":false}}"#,
        );
        let mut row = Item::new("serena-agent", "uv", "2.1.0");
        let mut items = vec![row.clone()];
        let mut errors = vec![];
        enrich_python_tools(h, &mut items, &mut errors);
        assert!(errors.is_empty());
        assert_eq!(items[0].category, "ai");
        assert_eq!(items[0].target, "2.2.0");
        assert!(items[0].apply.is_some());
        row = items[0].clone();
        assert!(update_uv_tool(h, &row).unwrap().contains("2.2.0"));
    }
}
