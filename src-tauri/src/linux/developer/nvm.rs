use super::{support::*, *};
use serde_json::Value;
use std::{fs, path::PathBuf};

pub fn root(home: &Path) -> PathBuf {
    home.join(".nvm/versions/node")
}
pub fn versions(home: &Path) -> Result<Vec<Version>> {
    let dir = root(home);
    if !dir.try_exists().map_err(|_| {
        crate::local(
            "NVM dizinine erişilemedi.",
            "Could not access NVM directory.",
        )
    })? {
        return Ok(vec![]);
    }
    if !exact(&dir) {
        return Err(crate::local(
            "Bağlantılı NVM kökü desteklenmiyor.",
            "Symlinked NVM roots are unsupported.",
        )
        .into());
    }
    let mut versions = vec![];
    for entry in
        fs::read_dir(dir).map_err(|_| crate::local("NVM okunamadı.", "Could not read NVM."))?
    {
        let p = entry
            .map_err(|_| crate::local("Kurulum okunamadı.", "Could not read installation."))?
            .path();
        if let Some(v) = p
            .file_name()
            .and_then(|s| s.to_str())
            .and_then(|s| s.strip_prefix('v'))
            .and_then(stable)
        {
            if !exact(&p.join("bin/node")) {
                return Err(crate::local(
                    "Eksik veya bağlantılı Node kurulumu.",
                    "Missing or symlinked Node installation.",
                )
                .into());
            }
            versions.push(v);
        }
    }
    versions.sort();
    Ok(versions)
}
pub(super) fn launchers(home: &Path, v: &str) -> Vec<String> {
    let mut names = vec![];
    for dir in [".local/bin", "bin", ".local/share/applications"] {
        for e in fs::read_dir(home.join(dir))
            .into_iter()
            .flatten()
            .flatten()
            .take(1024)
        {
            let p = e.path();
            let needle = format!("/versions/node/v{v}/");
            if fs::read_link(&p).is_ok_and(|l| l.to_string_lossy().contains(&needle))
                || read(&p, 65536).is_some_and(|s| s.contains(&needle))
            {
                let name = e.file_name().to_string_lossy().to_string();
                if !name.chars().any(char::is_control) {
                    names.push(name)
                }
            }
        }
    }
    names
}
fn releases(data: &str) -> Result<Vec<(Version, String, bool)>> {
    let rows: Vec<Value> = serde_json::from_str(data)
        .map_err(|_| crate::local("Node dizini geçersiz.", "Invalid Node directory."))?;
    let arch = match std::env::consts::ARCH {
        "x86_64" => "linux-x64",
        "aarch64" => "linux-arm64",
        _ => {
            return Err(crate::local("Mimari desteklenmiyor.", "Unsupported architecture.").into())
        }
    };
    Ok(rows
        .iter()
        .filter_map(|r| {
            let v = stable(r["version"].as_str()?.strip_prefix('v')?)?;
            if !r["files"].as_array()?.iter().any(|s| s == arch) {
                return None;
            }
            Some((
                v,
                if r["lts"].is_string() {
                    "LTS"
                } else {
                    "Current"
                }
                .into(),
                r["security"] == true,
            ))
        })
        .collect())
}
pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let all = versions(home)?;
    if all.is_empty() {
        return Ok(());
    }
    if let Some(text) = read(&home.join(".nvm/nvm.sh"), 1024 * 1024) {
        if let Some(version) = text
            .lines()
            .find_map(|line| stable(line.trim().strip_prefix("nvm_echo '")?.strip_suffix("'")?))
        {
            let mut manager = Item::new(
                "NVM",
                crate::local("Yönetici", "Manager"),
                &version.to_string(),
            );
            manager.skip_key = "dev:nvm:manager".into();
            manager.note = crate::local(
                "Node.js kurulumlarından ayrı izlenir.",
                "Tracked separately from Node.js installations.",
            )
            .into();
            items.push(manager);
        }
    }
    let remote = get("https://nodejs.org/dist/index.json").and_then(|s| releases(&s));
    inventory(home, items, &all, remote.as_deref().unwrap_or_default());
    remote.map(|_| ())
}
fn inventory(
    home: &Path,
    items: &mut Vec<Item>,
    all: &[Version],
    remote: &[(Version, String, bool)],
) {
    let default = read(&home.join(".nvm/alias/default"), 128).unwrap_or_default();
    for v in all {
        let mut row = Item::new("Node.js", "NVM", &v.to_string());
        row.skip_key = format!("dev:nvm:node:{v}");
        let pinned = launchers(home, &row.current);
        if default.trim().trim_start_matches('v') == row.current {
            row.is_default = true;
            row.note
                .push_str(crate::local("Varsayılan sürüm. ", "Default version. "))
        }
        if !pinned.is_empty() {
            row.note += &local_format!(
                "Sabit yol kullanan başlatıcılar değişmeyecek: {}. ",
                "Launchers using fixed paths will not change: {}. ",
                pinned.join(", ")
            )
        }
        if let Some((target, channel, _)) = remote
            .iter()
            .filter(|(r, _, _)| r.major == v.major)
            .max_by_key(|r| &r.0)
        {
            row.channel = channel.clone();
            row.candidate(target);
            row.security = remote
                .iter()
                .any(|(r, _, sec)| *sec && r.major == v.major && r > v && r <= target);
            if row.security
                && ((v.major == 24
                    && v < &Version::new(24, 24, 0)
                    && target >= &Version::new(24, 24, 0))
                    || (v.major == 26
                        && v < &Version::new(26, 15, 0)
                        && target >= &Version::new(26, 15, 0)))
            {
                row.advisory = Some(
                    "https://nodejs.org/en/blog/vulnerability/december-2026-security-releases"
                        .into(),
                );
                row.note += crate::local(
                    "9 Aralık 2026 · CVE-2026-143941 (yüksek), 22.x / 24.x / 26.x. ",
                    "9 December 2026 · CVE-2026-143941 (high), 22.x / 24.x / 26.x. ",
                );
            }
            if target == v {
                row.note += crate::local("Güncel.", "Up to date.")
            } else if target < v {
                row.note += crate::local(
                    "Dizinden daha yeni. Sürüm düşürülmez.",
                    "Newer than the index. No downgrade.",
                )
            } else if all.contains(target) {
                row.target_installed = true;
                row.note += crate::local(
                    "Eski sürüm ve varsayılan seçim korunuyor.",
                    "Target installed. Previous version and default preserved.",
                )
            } else if stable(default.trim().trim_start_matches('v'))
                .is_none_or(|v| !all.contains(&v))
            {
                row.note += crate::local(
                    "Varsayılan alias sabit değil. Kurulum engellendi.",
                    "Default alias is not fixed. Installation blocked.",
                )
            } else if all.iter().filter(|r| r.major == v.major).max() != Some(v) {
                row.note += crate::local(
                    "Kurulum için ailenin en yeni satırını kullanın.",
                    "Use the newest entry in this major release to install.",
                )
            } else if exact(&home.join(".nvm/nvm.sh")) {
                row.single = true;
                row.command = format!("nvm install -b --skip-default-packages {target}");
                row.note += crate::local(
                    "Yeni kurulum ayrı hazırlanır. Eski sürüm etkin kalır.",
                    "New installation prepared separately. Previous version stays active.",
                );
                row.apply = Some(install);
            }
        } else {
            row.check_failed = true;
            row.note += crate::local(
                "Bu aile için uzak sürüm doğrulanamadı.",
                "Could not verify the remote version for this major release.",
            )
        }
        items.push(row)
    }
    management(home, items, all, remote);
}

pub(super) fn default_version(home: &Path) -> Option<Version> {
    let alias = home.join(".nvm/alias/default");
    if !exact(&alias) {
        return None;
    }
    let value = read(&alias, 128)?;
    let value = value.trim();
    stable(value.strip_prefix('v').unwrap_or(value))
}

fn management(
    home: &Path,
    items: &mut Vec<Item>,
    all: &[Version],
    remote: &[(Version, String, bool)],
) {
    let Some(current) = default_version(home).filter(|v| all.contains(v)) else {
        return;
    };
    if !exact(&home.join(".nvm/nvm.sh")) {
        return;
    }
    let src = root(home).join(format!("v{current}"));
    let packages = npm::packages(&src);
    let pinned = launchers(home, &current.to_string());
    for target in all.iter().rev().filter(|v| **v != current) {
        let mut row = Item::new("Node.js", "NVM", &current.to_string());
        row.node_action = Some(NodeAction::SetDefault);
        row.single = true;
        row.target = target.to_string();
        let dest = root(home).join(format!("v{target}"));
        if let (Ok(from), Ok(to)) = (&packages, npm::packages(&dest)) {
            row.note = npm::compare(from, &to);
            row.packages = from.clone();
            row.target_packages = to;
            row.command = format!("nvm alias default {target}");
            row.apply = Some(set_default);
        } else {
            row.note = crate::local(
                "Global paketler karşılaştırılamadı. Geçiş kapalı.",
                "Cannot compare global packages. Switching disabled.",
            )
            .into();
        }
        if !pinned.is_empty() {
            row.note += &local_format!(
                " Sabit yolda kalacak: {}",
                " Fixed paths will remain: {}",
                pinned.join(", ")
            );
        }
        items.push(row);
    }
    let Some(highest) = all.iter().max() else {
        return;
    };
    let mut families = std::collections::BTreeMap::new();
    for (v, channel, _) in remote {
        if v.major > highest.major {
            let best = families.entry(v.major).or_insert((v, channel));
            if v > best.0 {
                *best = (v, channel);
            }
        }
    }
    for (_, (target, channel)) in families.into_iter().rev() {
        let mut row = Item::new("Node.js", "NVM", &current.to_string());
        row.node_action = Some(NodeAction::InstallMajor);
        row.candidate(target);
        row.channel = channel.clone();
        row.note = crate::local("Ayrı kurulur. Varsayılan ve eski sürümler korunur. Global paketler kopyalanmaz.", "Installs separately. Keeps your default and existing versions. Global packages are not copied.").into();
        row.command = format!("nvm install -b --skip-default-packages {target}");
        row.apply = Some(install);
        items.push(row);
    }
}

fn set_default(home: &Path, row: &Item) -> Result<String> {
    let changed = crate::local(
        "NVM kurulumu veya paketler değişti. Yeniden tarayın.",
        "NVM installation or packages changed. Rescan.",
    );
    let target = stable(&row.target).ok_or(changed)?;
    let script = home.join(".nvm/nvm.sh");
    let from = root(home).join(format!("v{}", row.current));
    let to = root(home).join(format!("v{target}"));
    if row.node_action != Some(NodeAction::SetDefault)
        || !row.single
        || !exact(&script)
        || !versions(home)?.contains(&target)
        || stable(&row.current).is_none()
        || default_version(home) != stable(&row.current)
    {
        return Err(changed.into());
    }
    verify(home, &to, &row.target)?;
    if npm::packages(&from)? != row.packages
        || npm::packages(&to)? != row.target_packages
        || default_version(home) != stable(&row.current)
    {
        return Err(changed.into());
    }
    let mut cmd = clean(Path::new("/bin/bash"), home);
    cmd.env("NVM_DIR", home.join(".nvm"))
        .args([
            "--noprofile",
            "--norc",
            "-c",
            r#". "$1" --no-use && nvm alias default "$2""#,
            "updateflow",
        ])
        .arg(script)
        .arg(&row.target);
    run(cmd, 15)?;
    if default_version(home) != Some(target) {
        return Err(crate::local(
            "Varsayılan sürüm doğrulanamadı. Yeniden tarayın.",
            "Could not verify default. Rescan.",
        )
        .into());
    }
    Ok(local_format!(
        "Yeni terminaller için varsayılan Node.js {}.",
        "Default Node.js for new terminals is {}.",
        row.target
    ))
}

pub fn verify(home: &Path, p: &Path, v: &str) -> Result<()> {
    let node = p.join("bin/node");
    if !exact(&node) {
        return Err(crate::local("Node yolu değişti.", "Node path changed.").into());
    }
    let mut c = clean(&node, home);
    c.arg("--version");
    if run(c, 8)?.trim() != format!("v{v}") {
        return Err(crate::local(
            "Node sürümü doğrulanamadı.",
            "Could not verify Node version.",
        )
        .into());
    }
    Ok(())
}
fn install(home: &Path, row: &Item) -> Result<String> {
    let root = root(home);
    let alias = home.join(".nvm/alias/default");
    let before = read(&alias, 128).ok_or(crate::local(
        "Varsayılan okunamadı.",
        "Could not read default.",
    ))?;
    let src = root.join(format!("v{}", row.current));
    let dest = root.join(format!("v{}", row.target));
    let script = home.join(".nvm/nvm.sh");
    let major = row.node_action == Some(NodeAction::InstallMajor);
    if major
        && (!row.single
            || !row.packages.is_empty()
            || default_version(home) != stable(&row.current)
            || versions(home)?
                .iter()
                .any(|v| stable(&row.target).is_none_or(|t| t.major <= v.major)))
    {
        return Err(crate::local(
            "Kurulum değişti. Yeniden tarayın.",
            "Installation changed. Rescan.",
        )
        .into());
    }
    if stable(&row.current)
        .zip(stable(&row.target))
        .is_none_or(|(a, b)| (a.major != b.major) != major || a >= b)
        || !exact(&script)
        || stable(before.trim().trim_start_matches('v'))
            .is_none_or(|v| !exact(&root.join(format!("v{v}/bin/node"))))
        || dest.symlink_metadata().is_ok()
    {
        return Err(crate::local(
            "Kurulum değişti. Yeniden tarayın.",
            "Installation changed. Rescan.",
        )
        .into());
    }
    verify(home, &src, &row.current)?;
    if !major && super::npm::packages(&src)? != row.packages {
        return Err(crate::local("Global paketler değişti.", "Global packages changed.").into());
    }
    let tmp = Scratch::new(&root)?;
    let mut c = clean(Path::new("/bin/bash"), &tmp.0);
    c.current_dir(&tmp.0)
        .env("NVM_DIR", &tmp.0)
        .args([
            "--noprofile",
            "--norc",
            "-c",
            r#". "$1" --no-use && nvm install -b --skip-default-packages "$2""#,
            "updateflow",
        ])
        .arg(script)
        .arg(&row.target);
    run(c, 300)?;
    let staged = tmp.0.join(format!("versions/node/v{}", row.target));
    verify(&tmp.0, &staged, &row.target)?;
    super::npm::migrate(&tmp.0, &staged, &row.packages)?;
    if !major && super::npm::packages(&src)? != row.packages {
        return Err(crate::local("Kaynak paketler değişti.", "Source packages changed.").into());
    }
    if read(&alias, 128).as_ref() != Some(&before) {
        return Err(crate::local("Varsayılan değişti.", "Default changed.").into());
    }
    let mut publish = clean(Path::new("/usr/bin/mv"), home);
    publish.args(["-Tn", "--"]).arg(&staged).arg(&dest);
    run(publish, 30)?;
    if staged.exists() {
        return Err(crate::local(
            "Hedef kurulu. Üzerine yazılmadı.",
            "Target already installed. Nothing overwritten.",
        )
        .into());
    }
    verify(home, &dest, &row.target)?;
    super::npm::check_transfer(&dest, &row.packages)?;
    Ok(local_format!(
        "{} doğrulandı. Varsayılan değiştirilmedi.",
        "Verified {}. Default unchanged.",
        row.target
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn release_data_filters_unstable_and_unsupported_platforms() {
        let releases=releases(r#"[{"version":"v26.15.0","lts":"Lithium","security":true,"files":["linux-x64","linux-arm64"]},{"version":"v26.16.0-beta","files":["linux-x64"]},{"version":"v26.16.0","files":["win-x64"]}]"#).unwrap();
        assert_eq!(
            releases,
            vec![(Version::new(26, 15, 0), "LTS".into(), true)]
        );
    }
    #[test]
    fn families_and_launcher() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        assert!(versions(h).unwrap().is_empty());
        fs::create_dir_all(h.join(".local/bin")).unwrap();
        fs::write(
            h.join(".local/bin/codex-t3"),
            "exec $HOME/.nvm/versions/node/v24.11.0/bin/codex",
        )
        .unwrap();
        fs::create_dir_all(h.join(".nvm/alias")).unwrap();
        fs::write(h.join(".nvm/alias/default"), "24.11.0").unwrap();
        let mut rows = vec![];
        let all = ["24.11.0", "24.24.0", "26.14.0"].map(|s| stable(s).unwrap());
        inventory(
            h,
            &mut rows,
            &all,
            &[
                (all[1].clone(), "LTS".into(), true),
                (stable("27.0.0").unwrap(), "Current".into(), false),
            ],
        );
        assert!(
            rows[0].security
                && rows[0].note.contains("codex-t3")
                && rows[0].note.contains("Varsayılan")
        );
        assert!(rows[0].command.is_empty());
        assert_eq!(rows[0].target, "24.24.0");
        assert_eq!(rows[0].skip_key, "dev:nvm:node:24.11.0");
        assert_eq!(rows[1].skip_key, "dev:nvm:node:24.24.0");
        assert_ne!(rows[0].skip_key, rows[1].skip_key);
        assert!(rows[1].target.is_empty() && rows[2].target.is_empty());
        assert_eq!(read(&h.join(".nvm/alias/default"), 128).unwrap(), "24.11.0");
    }
}

#[cfg(test)]
mod staged_tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    #[test]
    fn isolated_install_and_partial_failure() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let src = root(h).join("v24.11.0");
        fs::create_dir_all(src.join("bin")).unwrap();
        fs::create_dir_all(src.join("lib/node_modules")).unwrap();
        fs::write(src.join("bin/node"), "#!/bin/sh\necho v24.11.0\n").unwrap();
        fs::set_permissions(src.join("bin/node"), fs::Permissions::from_mode(0o700)).unwrap();
        fs::create_dir_all(h.join(".nvm/alias")).unwrap();
        let alias = h.join(".nvm/alias/default");
        fs::write(&alias, "24.11.0").unwrap();
        let script = h.join(".nvm/nvm.sh");
        let mut row = Item::new("Node.js", "NVM", "24.11.0");
        row.target = "24.24.0".into();
        let dest = root(h).join("v24.24.0");
        for (answer, ok) in [
            ("return 2", false),
            ("echo v24.10.0", false),
            ("echo v24.24.0", true),
        ] {
            let fake = r#"nvm() {
 test "$1" = install && test "$2" = -b && test "$3" = --skip-default-packages || return 1
 path="$NVM_DIR/versions/node/v$4"
 mkdir -p "$path/bin" "$path/lib/node_modules"
 printf '#!/bin/sh\nANSWER\n' > "$path/bin/node"
 chmod 700 "$path/bin/node"
}"#;
            fs::write(&script, fake.replace("ANSWER", answer)).unwrap();
            assert_eq!(install(h, &row).is_ok(), ok);
            assert_eq!(dest.exists(), ok);
            assert!(src.join("bin/node").exists());
            assert_eq!(fs::read_to_string(&alias).unwrap(), "24.11.0");
        }
        assert!(install(h, &row).is_err());
    }
    #[test]
    fn major_install_and_default_require_separate_confirmations() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let home = &tmp.0;
        let src = root(home).join("v24.11.0");
        fs::create_dir_all(src.join("bin")).unwrap();
        fs::create_dir_all(src.join("lib/node_modules/example")).unwrap();
        fs::write(
            src.join("lib/node_modules/example/package.json"),
            r#"{"name":"example","version":"1.0.0"}"#,
        )
        .unwrap();
        fs::write(src.join("bin/node"), "#!/bin/sh\necho v24.11.0\n").unwrap();
        fs::set_permissions(src.join("bin/node"), fs::Permissions::from_mode(0o700)).unwrap();
        fs::create_dir_all(home.join(".nvm/alias")).unwrap();
        let alias = home.join(".nvm/alias/default");
        fs::write(&alias, "24.11.0").unwrap();
        let script = home.join(".nvm/nvm.sh");
        fs::write(
            &script,
            r#"nvm() {
          if test "$1" = alias; then
            test "$2" = default && echo "$3" > "$NVM_DIR/alias/default"
            return
          fi
          path="$NVM_DIR/versions/node/v$4"
          mkdir -p "$path/bin" "$path/lib/node_modules"
          printf '#!/bin/sh\necho v%s\n' "$4" > "$path/bin/node"
          chmod 700 "$path/bin/node"
        }"#,
        )
        .unwrap();
        let remote = ["26.1.0", "26.0.0"].map(|v| (stable(v).unwrap(), "Current".into(), false));
        let mut rows = vec![];
        management(home, &mut rows, &versions(home).unwrap(), &remote);
        assert_eq!(rows.len(), 1);
        rows[0].id = "major".into();
        assert_eq!(rows[0].target, "26.1.0");
        assert!(selection(&rows, &["major".into()], false).is_err());
        let mut invalid = rows[0].clone();
        invalid.node_action = None;
        assert!(install(home, &invalid).is_err());
        install(home, &rows[0]).unwrap();
        assert_eq!(default_version(home), stable("24.11.0"));
        assert!(npm::packages(&root(home).join("v26.1.0"))
            .unwrap()
            .is_empty());
        rows.clear();
        management(home, &mut rows, &versions(home).unwrap(), &remote);
        assert_eq!(rows.len(), 1);
        assert!(rows[0].note.contains("example"));
        assert!(rows[0].single);
        let mut stale = rows[0].clone();
        stale.packages.clear();
        assert!(set_default(home, &stale).is_err());
        fs::write(&script, "nvm() { return 0; }").unwrap();
        assert!(set_default(home, &rows[0]).is_err());
        fs::write(
            &script,
            r#"nvm() { echo "$3" > "$NVM_DIR/alias/default"; }"#,
        )
        .unwrap();
        set_default(home, &rows[0]).unwrap();
        assert_eq!(default_version(home), stable("26.1.0"));
        assert!(set_default(home, &rows[0]).is_err());
        rows.clear();
        management(home, &mut rows, &versions(home).unwrap(), &remote);
        set_default(home, &rows[0]).unwrap();
        assert_eq!(default_version(home), stable("24.11.0"));
        assert!(src.join("lib/node_modules/example/package.json").exists());
    }
}
