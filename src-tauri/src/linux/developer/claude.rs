//! Native kurulumun güncelleme kararı ve kilitleri Claude'a aittir.
use super::{support::*, *};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};

fn native(home: &Path) -> Result<(PathBuf, Version)> {
    let link = home.join(".local/bin/claude");
    let path = link.canonicalize().map_err(|_| {
        crate::local(
            "Native bağlantı okunamadı.",
            "Could not read native symlink.",
        )
    })?;
    if path.parent() != Some(home.join(".local/share/claude/versions").as_path())
        || !path.is_file()
        || !link.is_symlink()
    {
        return Err(crate::local(
            "Native kurulum doğrulanamadı.",
            "Could not verify native installation.",
        )
        .into());
    }
    let v = path
        .file_name()
        .and_then(|s| s.to_str())
        .and_then(stable)
        .ok_or(crate::local(
            "Native sürüm okunamadı.",
            "Could not read native version.",
        ))?;
    Ok((path, v))
}
fn integrity(path: &Path, v: &Version) -> Result<()> {
    let platform = match std::env::consts::ARCH {
        "x86_64" => "linux-x64",
        "aarch64" => "linux-arm64",
        _ => {
            return Err(crate::local("Desteklenmeyen mimari.", "Unsupported architecture.").into())
        }
    };
    let data = get(&format!(
        "https://downloads.claude.ai/claude-code-releases/{v}/manifest.json"
    ))?;
    let m: Value = serde_json::from_str(&data)
        .map_err(|_| crate::local("Manifest okunamadı.", "Could not read manifest."))?;
    let mut c = clean(Path::new("/usr/bin/sha256sum"), Path::new("/"));
    c.arg("--").arg(path);
    let hash = run(c, 30)?;
    let expected = m["platforms"][platform]["checksum"]
        .as_str()
        .ok_or(crate::local("Özet bulunamadı.", "Digest not found."))?;
    if m["version"] != v.to_string() || hash.split_whitespace().next() != Some(expected) {
        return Err(crate::local(
            "Native binary doğrulanamadı.",
            "Could not verify native binary.",
        )
        .into());
    }
    Ok(())
}
fn parse(text: &str) -> Result<(&'static str, &'static str)> {
    let mut auto = None;
    let mut channel = None;
    for line in text.lines().map(str::trim) {
        if let Some(value) = line.strip_prefix("Auto-updates: ") {
            auto = match value {
                "enabled" => Some("enabled"),
                s if s == "disabled" || s.starts_with("disabled (") => Some("disabled"),
                _ => None,
            };
        }
        if let Some(value) = line.strip_prefix("Auto-update channel: ") {
            channel = match value {
                "latest" => Some("latest"),
                "stable" => Some("stable"),
                _ => None,
            };
        }
    }
    auto.zip(channel).ok_or_else(|| {
        crate::local(
            "Otomatik güncelleme ve kanal doğrulanamadı.",
            "Could not verify automatic updates or channel.",
        )
        .into()
    })
}
fn settings(home: &Path) -> Result<Value> {
    let path = home.join(".claude/settings.json");
    let config: Value = if path
        .try_exists()
        .map_err(|_| crate::local("Ayar okunamadı.", "Could not read the setting."))?
    {
        serde_json::from_str(&read(&path, 1024 * 1024).ok_or(crate::local(
            "Ayar okunamadı.",
            "Could not read the setting.",
        ))?)
        .map_err(|_| {
            crate::local(
                "Ayar biçimi doğrulanamadı.",
                "Could not verify the settings format.",
            )
        })?
    } else {
        json!({})
    };
    if !config.is_object() || config.get("env").is_some_and(|v| !v.is_object()) {
        return Err(crate::local("Geçersiz yerel ayarlar.", "Invalid local settings.").into());
    }
    let mut safe = json!({"env":{}});
    if let Some(c) = config.get("autoUpdatesChannel") {
        if c != "stable" && c != "latest" {
            return Err(crate::local("Bilinmeyen kanal.", "Unknown channel.").into());
        }
        safe["autoUpdatesChannel"] = c.clone();
    }
    for key in [
        "DISABLE_AUTOUPDATER",
        "DISABLE_UPDATES",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC",
    ] {
        if let Some(val) = std::env::var(key)
            .ok()
            .map(Value::String)
            .or_else(|| config["env"].get(key).cloned())
        {
            if !matches!(val.as_str(), Some("1" | "true" | "0" | "false")) {
                return Err(crate::local(
                    "Güncelleme politikası belirsiz.",
                    "Unknown update policy.",
                )
                .into());
            }
            safe["env"][key] = val;
        }
    }
    if std::env::var_os("CLAUDE_CONFIG_DIR").is_some() || config.get("minimumVersion").is_some() {
        return Err(crate::local(
            "Özel profil veya sürüm kısıtı doğrulanamadı.",
            "Could not verify custom profile or version constraint.",
        )
        .into());
    }
    Ok(safe)
}
fn doctor(bin: &Path, config: &Value) -> Result<(&'static str, &'static str)> {
    // doctor dosya oluşturabiliyor. Yalnızca izinli alanlar geçici profile aktarılır.
    let tmp = Scratch::new(Path::new("/tmp"))?;
    let profile = tmp.0.join(".claude");
    fs::create_dir(&profile)
        .and_then(|_| fs::write(profile.join("settings.json"), config.to_string()))
        .map_err(|_| {
            crate::local(
                "Tanılama profili açılamadı.",
                "Could not open diagnostic profile.",
            )
        })?;
    let mut c = clean(bin, &tmp.0);
    c.current_dir(&tmp.0)
        .env("TERM", "dumb")
        .env("DISABLE_TELEMETRY", "1")
        .env("HTTP_PROXY", "http://127.0.0.1:1")
        .env("HTTPS_PROXY", "http://127.0.0.1:1")
        .arg("doctor");
    parse(&run(c, 12)?)
}
fn locked(home: &Path) -> Result<bool> {
    let lock = home.join(".claude/.update.lock");
    match lock.symlink_metadata() {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        _ => Err(crate::local(
            "Güncelleme kilidi denetlenemedi.",
            "Could not check the update lock.",
        )
        .into()),
    }
}
fn channel_url(channel: &str) -> Result<&'static str> {
    match channel {
        "stable" => Ok("https://downloads.claude.ai/claude-code-releases/stable"),
        "latest" => Ok("https://downloads.claude.ai/claude-code-releases/latest"),
        _ => Err(crate::local("Bilinmeyen kanal.", "Unknown channel.").into()),
    }
}
fn fresh_channel(channel: &str) -> Result<Version> {
    invalidate(channel_url(channel)?)?;
    latest(channel)
}
fn latest(channel: &str) -> Result<Version> {
    let url = channel_url(channel)?;
    stable(get(url)?.trim()).ok_or_else(|| {
        crate::local(
            "Kanal sürümü doğrulanamadı.",
            "Could not verify channel version.",
        )
        .into()
    })
}
pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    if !home.join(".local/bin/claude").is_symlink() {
        return Ok(());
    }
    let (path, v) = native(home)?;
    let mut row = Item::new("Claude Code", "Native", &v.to_string());
    row.category = "ai".into();
    row.active = true;
    row.install_path = path.display().to_string();
    row.skip_key = "dev:native:claude".into();
    row.bin_names = vec!["claude".into()];
    row.note = format!("{}\n", path.display());
    let result = (|| -> Result<()> {
        integrity(&path, &v)?;
        let cfg = settings(home)?;
        let (auto, channel) = doctor(&path, &cfg)?;
        row.channel = channel.into();
        row.automatic = Some(auto == "enabled");
        let auto = if auto == "enabled" {
            crate::local("Açık", "Enabled")
        } else {
            crate::local("Kapalı", "Disabled")
        };
        row.note += &local_format!(
            "Otomatik güncelleme: {auto} (yerel ayarlar, kuruluş politikası hariç). ",
            "Automatic updates: {auto} (local settings excluding organization policies). "
        );
        if locked(home)? {
            row.note += crate::local("Güncelleme kilidi var. ", "An update lock exists. ");
            return Ok(());
        }
        let target = latest(channel)?;
        row.candidate(&target);
        if target <= v {
            row.note += crate::local(
                "Kanalda daha yeni sürüm yok. ",
                "No newer version on this channel. ",
            )
        }
        if matches!(cfg["env"]["DISABLE_UPDATES"].as_str(), Some("true" | "1")) {
            row.note += crate::local("Güncellemeler engelli.", "Updates blocked.");
            return Ok(());
        }
        row.single = true;
        row.command = "~/.local/bin/claude update".into();
        row.apply = Some(update);
        Ok(())
    })();
    if result.is_err() {
        row.check_failed = true;
        row.note += crate::local("Kontrol tamamlanamadı.", "Could not complete check.")
    }
    items.push(row);
    result
}
fn verify_update(
    before: &Version,
    after: &Version,
    target: &Version,
    output: &str,
) -> Result<String> {
    let text = output.to_ascii_lowercase();
    if [
        "another process",
        "in progress",
        "locked",
        "failed",
        "error:",
    ]
    .iter()
    .any(|s| text.contains(s))
    {
        return Err(crate::local(
            "Güncelleyici işlemi tamamlamadı. Kilit veya hata bildirildi.",
            "The updater did not finish. Lock or error reported.",
        )
        .into());
    }
    if after == before && target <= before && text.contains("up to date") {
        return Ok(crate::local(
            "Sürüm değişmedi. Güncelleyici yeni sürüm bildirmedi.",
            "Version unchanged. The updater reported no new version.",
        )
        .into());
    }
    if after <= before || after != target {
        return Err(crate::local(
            "Beklenen native sürüm doğrulanamadı.",
            "Could not verify the expected native version.",
        )
        .into());
    }
    Ok(local_format!("{after} doğrulandı.", "Verified {after}."))
}
fn update(home: &Path, row: &Item) -> Result<String> {
    let (path, before) = native(home)?;
    if before.to_string() != row.current || locked(home)? {
        return Err(crate::local(
            "Kurulum değişti veya güncelleniyor.",
            "Installation changed or is being updated.",
        )
        .into());
    }
    let cfg = settings(home)?;
    integrity(&path, &before)?;
    let (_, channel) = doctor(&path, &cfg)?;
    if channel != row.channel
        || matches!(cfg["env"]["DISABLE_UPDATES"].as_str(), Some("true" | "1"))
    {
        return Err(
            crate::local("Politika veya kanal değişti.", "Policy or channel changed.").into(),
        );
    }
    let target = fresh_channel(channel)?;
    if (target > before && row.target != target.to_string())
        || (target <= before && !row.target.is_empty())
        || locked(home)?
    {
        return Err(crate::local("Güncelleme planı değişti.", "Update plan changed.").into());
    }
    if native(home)?.0 != path {
        return Err(crate::local("Başlatıcı değişti.", "Launcher changed.").into());
    }
    let mut c = clean(&path, home);
    for (key, value) in cfg["env"].as_object().ok_or(crate::local(
        "Ayar okunamadı.",
        "Could not read the setting.",
    ))? {
        c.env(
            key,
            value
                .as_str()
                .ok_or(crate::local("Ayar geçersiz.", "Invalid setting."))?,
        );
    }
    c.arg("update");
    let out = crate::process::run_scan(c, "Claude Code", Duration::from_secs(600))
        .map_err(|_| crate::local("Güncelleme doğrulanamadı.", "Could not verify update."))?;
    let (new_path, after) = native(home)?;
    if !out.success() {
        return Err(crate::local(
            "Resmî güncelleyici başarısız oldu.",
            "Official updater failed.",
        )
        .into());
    }
    let tmp = Scratch::new(Path::new("/tmp"))?;
    integrity(&new_path, &after)?;
    let mut cmd = clean(&new_path, &tmp.0);
    cmd.arg("--version");
    if run(cmd, 10)?.split_whitespace().next() != Some(after.to_string().as_str()) {
        return Err(crate::local(
            "Binary sürümü doğrulanamadı.",
            "Could not verify binary version.",
        )
        .into());
    }
    verify_update(
        &before,
        &after,
        &target,
        &format!("{}\n{}", out.stdout, out.stderr),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn doctor_output() {
        assert_eq!(
            parse("Auto-updates: enabled\nAuto-update channel: latest").unwrap(),
            ("enabled", "latest")
        );
        assert_eq!(parse("Auto-updates: disabled (set by env: DISABLE_AUTOUPDATER)\nAuto-update channel: stable").unwrap(),("disabled","stable"));
        assert!(parse("Auto-updates: enabled").is_err());
    }
    #[test]
    fn native_lock_and_result() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        fs::create_dir(tmp.0.join(".claude")).unwrap();
        fs::write(tmp.0.join(".claude/.update.lock"), "123").unwrap();
        assert!(locked(&tmp.0).unwrap());
        let a = stable("2.1.0").unwrap();
        let b = stable("2.1.1").unwrap();
        assert!(verify_update(&a, &a, &b, "success").is_err());
        assert!(verify_update(&a, &b, &b, "Another process is currently installing").is_err());
        assert!(verify_update(&a, &b, &b, "updated").is_ok());
    }
}
