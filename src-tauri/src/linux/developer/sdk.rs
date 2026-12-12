//! Yalnız standart, kararlı SDK kurulumları için tekil işlemler.
use super::{support::*, *};
use serde_json::Value;
const FLUTTER: &str =
    "https://storage.googleapis.com/flutter_infra_release/releases/releases_linux.json";
const RUST: &str = "https://static.rust-lang.org/dist/channel-rust-stable.toml";

fn invalid() -> String {
    crate::local(
        "SDK sürümü doğrulanamadı. Yeniden tarayın.",
        "Could not verify SDK version. Rescan.",
    )
    .into()
}
fn manifest(text: &str) -> Option<Version> {
    stable(
        text.split_once("[pkg.rustc]")?
            .1
            .trim_start()
            .strip_prefix("version = \"")?
            .split_whitespace()
            .next()?,
    )
}
fn release(text: &str) -> Option<(Version, Option<Version>, String)> {
    let data: Value = serde_json::from_str(text).ok()?;
    let hash = data["current_release"]["stable"].as_str()?;
    if hash.len() != 40 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        _ => return None,
    };
    let row = data["releases"]
        .as_array()?
        .iter()
        .find(|r| r["channel"] == "stable" && r["hash"] == hash && r["dart_sdk_arch"] == arch)?;
    Some((
        stable(row["version"].as_str()?)?,
        row["dart_sdk_version"].as_str().and_then(stable),
        hash.into(),
    ))
}
fn local_flutter(home: &Path) -> Option<Value> {
    let data: Value = serde_json::from_str(&read(
        &home.join("flutter/bin/cache/flutter.version.json"),
        65536,
    )?)
    .ok()?;
    (data["channel"] == "stable"
        && data["repositoryUrl"] == "https://github.com/flutter/flutter.git")
        .then_some(data)
}
fn git(home: &Path, args: &[&str]) -> Result<String> {
    let mut cmd = clean(Path::new("/usr/bin/git"), home);
    cmd.current_dir(home.join("flutter"))
        .args(["--no-optional-locks", "-c", "core.fsmonitor=false"])
        .args(args);
    Ok(run(cmd, 12)?.trim().into())
}
fn guard_flutter(home: &Path, current: &str) -> Result<()> {
    let data = local_flutter(home).ok_or_else(invalid)?;
    if !exact(&home.join("flutter/bin/flutter"))
        || !exact(&home.join("flutter/.git"))
        || data["flutterVersion"] != current
        || git(home, &["branch", "--show-current"])? != "stable"
        || git(home, &["remote", "get-url", "origin"])? != "https://github.com/flutter/flutter.git"
        || data["frameworkRevision"] != git(home, &["rev-parse", "HEAD"])?
        || !git(home, &["status", "--porcelain", "--untracked-files=normal"])?.is_empty()
    {
        return Err(crate::local(
            "Flutter SDK kaynağı, dalı veya çalışma dizini değişmiş.",
            "Flutter SDK origin, branch or working tree changed.",
        )
        .into());
    }
    Ok(())
}
pub fn flutter(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    if local_flutter(home).is_none() {
        return Ok(());
    }
    let remote = get(FLUTTER).and_then(|s| release(&s).ok_or_else(invalid));
    for row in items.iter_mut().filter(|r| r.source == "Flutter SDK") {
        row.channel = "stable".into();
        let Ok((version, dart, _)) = &remote else {
            row.check_failed = true;
            row.note = invalid();
            continue;
        };
        if row.name == "Dart" {
            if let Some(v) = dart {
                row.candidate(v)
            }
            row.note = crate::local(
                "Flutter SDK ile birlikte güncellenir.",
                "Updated with the Flutter SDK.",
            )
            .into();
        } else {
            row.candidate(version);
            row.note=crate::local("Kararlı kanal. SDK ve paket önbelleği değişebilir. Projeleri önce test edin.", "Stable channel. SDK and package cache may change. Test project compatibility first.").into();
            if !row.target.is_empty()
                && row.change != "Major"
                && exact(&home.join("flutter/bin/flutter"))
                && exact(&home.join("flutter/.git"))
            {
                row.single = true;
                row.command = "~/flutter/bin/flutter upgrade".into();
                row.apply = Some(update_flutter);
            }
        }
    }
    remote.map(|_| ())
}
fn update_flutter(home: &Path, row: &Item) -> Result<String> {
    invalidate(FLUTTER)?;
    let (v, _, hash) = release(&get(FLUTTER)?).ok_or_else(invalid)?;
    if v.to_string() != row.target {
        return Err(invalid());
    }
    guard_flutter(home, &row.current)?;
    let mut c = clean(&home.join("flutter/bin/flutter"), home);
    c.current_dir(home.join("flutter"))
        .env("CI", "true")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("upgrade");
    run(c, 1200)?;
    if local_flutter(home)
        .is_none_or(|d| d["flutterVersion"] != row.target || d["frameworkRevision"] != hash)
        || git(home, &["rev-parse", "HEAD"])? != hash
    {
        return Err(invalid());
    }
    Ok(v.to_string())
}
fn rust_prefix(home: &Path) -> std::path::PathBuf {
    home.join(format!(
        ".rustup/toolchains/stable-{}-unknown-linux-gnu",
        std::env::consts::ARCH
    ))
}
fn installed_rust(home: &Path) -> Option<Version> {
    let dir = rust_prefix(home);
    if !exact(&dir.join("bin/rustc")) {
        return None;
    }
    manifest(&read(
        &dir.join("lib/rustlib/multirust-channel-manifest.toml"),
        8 * 1024 * 1024,
    )?)
}
pub fn rust(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let Some(v) = installed_rust(home) else {
        return Ok(());
    };
    let Some(row) = items.iter_mut().find(|r| {
        r.runtime == rust_prefix(home).file_name().unwrap().to_string_lossy()
            && r.current == v.to_string()
    }) else {
        return Ok(());
    };
    let latest = get(RUST)
        .and_then(|s| manifest(&s).ok_or_else(invalid))
        .inspect_err(|_| {
            row.check_failed = true;
            row.note = invalid()
        })?;
    row.candidate(&latest);
    row.note = crate::local(
        "Yalnız kararlı araç zinciri güncellenir. rustup ve diğer kanallar korunur.",
        "Only the stable toolchain is updated. Keeps rustup and other channels.",
    )
    .into();
    if !row.target.is_empty() && latest.major == v.major && exact(&home.join(".cargo/bin/rustup")) {
        row.single = true;
        row.command = format!(
            "~/.cargo/bin/rustup update {} --no-self-update",
            row.runtime
        );
        row.apply = Some(update_rust);
    }
    Ok(())
}
fn update_rust(home: &Path, row: &Item) -> Result<String> {
    let bin = home.join(".cargo/bin/rustup");
    invalidate(RUST)?;
    if !exact(&bin)
        || installed_rust(home) != stable(&row.current)
        || manifest(&get(RUST)?) != stable(&row.target)
        || rust_prefix(home).file_name() != Some(row.runtime.as_ref())
    {
        return Err(invalid());
    }
    let mut c = clean(&bin, home);
    c.args(["update", &row.runtime, "--no-self-update"]);
    run(c, 900)?;
    let mut cmd = clean(&rust_prefix(home).join("bin/rustc"), home);
    cmd.arg("--version");
    if installed_rust(home) != stable(&row.target)
        || run(cmd, 10)?.split_whitespace().nth(1) != Some(row.target.as_str())
    {
        return Err(invalid());
    }
    Ok(row.target.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_only_and_paired_dart() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let home = &tmp.0;
        fs_create(
            home,
            "flutter/bin/cache/flutter.version.json",
            r#"{"channel":"stable","repositoryUrl":"https://github.com/flutter/flutter.git","flutterVersion":"3.1.0","dartSdkVersion":"3.0.0"}"#,
        );
        fs_create(home, "flutter/bin/flutter", "");
        std::fs::create_dir_all(home.join("flutter/.git")).unwrap();
        let hash = "a".repeat(40);
        let data = serde_json::json!({"current_release":{"stable":hash},"releases":[
            {"channel":"beta","hash":hash,"version":"4.1.0","dart_sdk_arch":"x64"},
            {"channel":"stable","hash":hash,"version":"3.2.0","dart_sdk_arch":if cfg!(target_arch="aarch64") {"arm64"}else{"x64"},"dart_sdk_version":"3.1.0"}
        ]});
        fixture(FLUTTER, &data.to_string());
        let mut items = vec![];
        inventory::scan(home, &mut items).unwrap();
        flutter(home, &mut items).unwrap();
        assert_eq!(items[0].target, "3.2.0");
        assert!(items[0].single && items[0].apply.is_some());
        assert_eq!(items[1].target, "3.1.0");
        assert!(items[1].apply.is_none());
        assert!(guard_flutter(home, "3.1.0").is_err());
        assert!(release("{}").is_none());
    }
    fn fs_create(home: &Path, path: &str, body: &str) {
        let p = home.join(path);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, body).unwrap();
    }
    #[test]
    fn rust_plan_never_updates_rustup_or_other_channels() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let home = &tmp.0;
        let dir = rust_prefix(home);
        fs_create(&dir, "bin/rustc", "");
        fs_create(
            &dir,
            "lib/rustlib/multirust-channel-manifest.toml",
            "[pkg.rustc]\nversion = \"1.90.0 (abc)\"",
        );
        fs_create(home, ".cargo/bin/rustup", "");
        fixture(RUST, "[pkg.rustc]\nversion = \"1.91.0 (abc)\"");
        let mut items = vec![];
        inventory::scan(home, &mut items).unwrap();
        rust(home, &mut items).unwrap();
        let row = &items[0];
        assert_eq!(row.target, "1.91.0");
        assert!(row.single && row.command.ends_with("--no-self-update"));
        assert!(manifest("[pkg.rustc]\nversion = \"1.91.0-beta (abc)\"").is_none());
        assert!(update_rust(home, row).is_err());
    }
}
