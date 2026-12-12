use super::{support::*, *};
use std::{fs, os::unix::fs::MetadataExt};

fn unknown() -> String {
    crate::local(
        "Kullanım doğrulanamadı. Kaldırma engellendi.",
        "Usage could not be verified. Removal blocked.",
    )
    .into()
}

fn running(proc_dir: &Path, prefix: &Path) -> Result<bool> {
    let uid = fs::metadata("/proc/self").map_err(|_| unknown())?.uid();
    let mut incomplete = false;
    for entry in fs::read_dir(proc_dir).map_err(|_| unknown())? {
        let e = entry.map_err(|_| unknown())?;
        if !e
            .file_name()
            .as_encoded_bytes()
            .iter()
            .all(u8::is_ascii_digit)
        {
            continue;
        }
        let dir = e.path();
        let Ok(m) = dir.metadata() else { continue };
        if m.uid() != uid {
            continue;
        }
        match fs::read_link(dir.join("exe")) {
            Ok(exe) if exe.starts_with(prefix) => return Ok(true),
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => incomplete = true,
            _ => {}
        }
        if let Ok(args) = fs::read(dir.join("cmdline")) {
            if args.split(|b| *b == 0).any(|arg| {
                arg.starts_with(prefix.as_os_str().as_encoded_bytes())
                    && arg.get(prefix.as_os_str().len()) == Some(&b'/')
            }) {
                return Ok(true);
            }
        }
    }
    if incomplete {
        return Err(unknown());
    }
    Ok(false)
}

fn projects(dir: &Path, v: &str, depth: u8, left: &mut usize) -> Result<bool> {
    let major = v.split('.').next().ok_or_else(unknown)?;
    for name in [".nvmrc", ".node-version", ".tool-versions", "package.json"] {
        let path = dir.join(name);
        if !path.try_exists().map_err(|_| unknown())? {
            continue;
        }
        let text = read(&path, 1048576).ok_or_else(unknown)?;
        if text.contains(v) {
            return Ok(true);
        }
        let pin = match name {
            "package.json" => {
                let json: serde_json::Value = serde_json::from_str(&text).map_err(|_| unknown())?;
                if json["engines"]["node"]
                    .as_str()
                    .is_some_and(|s| s.contains(major))
                    || json["volta"]["node"]
                        .as_str()
                        .is_some_and(|s| s.starts_with(major))
                {
                    return Ok(true);
                }
                continue;
            }
            ".tool-versions" => text
                .lines()
                .find_map(|l| l.strip_prefix("nodejs "))
                .unwrap_or(""),
            _ => text.trim(),
        };
        if pin.trim_start_matches('v').split('.').next() == Some(major) {
            return Ok(true);
        }
    }
    if depth == 0 {
        return Ok(false);
    }
    for entry in fs::read_dir(dir).map_err(|_| unknown())? {
        let e = entry.map_err(|_| unknown())?;
        let name = e.file_name();
        if name.as_encoded_bytes().starts_with(b".")
            || matches!(
                name.to_str(),
                Some("node_modules" | "target" | "dist" | "build" | "vendor")
            )
        {
            continue;
        }
        if !e.file_type().map_err(|_| unknown())?.is_dir() {
            continue;
        }
        *left = left.checked_sub(1).ok_or_else(unknown)?;
        if projects(&e.path(), v, depth - 1, left)? {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(super) fn review(home: &Path, source: &Item) -> Result<Item> {
    let old = stable(&source.current).ok_or_else(unknown)?;
    let newer = stable(&source.target).ok_or_else(unknown)?;
    let installed = nvm::versions(home)?;
    if !source.target_installed
        || old.major != newer.major
        || old >= newer
        || !installed.contains(&old)
        || !installed.contains(&newer)
        || !exact(&home.join(".nvm/nvm.sh"))
    {
        return Err(unknown());
    }
    let mut row = source.clone();
    row.id = format!("remove-{}", source.id);
    row.node_action = Some(NodeAction::Remove);
    row.single = true;
    row.apply = None;
    row.command.clear();
    let mut reasons = vec![];
    let default = nvm::default_version(home)
        .filter(|d| installed.contains(d))
        .ok_or_else(unknown)?;
    if default == old {
        reasons.push(crate::local("Varsayılan sürüm.", "Default version.").to_owned())
    }
    for entry in fs::read_dir(home.join(".nvm/alias")).map_err(|_| unknown())? {
        let e = entry.map_err(|_| unknown())?;
        if e.file_name() == "default"
            || (e.file_name() == "lts" && e.file_type().is_ok_and(|t| t.is_dir()))
        {
            continue;
        }
        let value = read(&e.path(), 128).ok_or_else(unknown)?;
        if stable(value.trim().trim_start_matches('v')).is_none_or(|a| a == old) {
            reasons.push(
                crate::local(
                    "Bağlı veya çözümlenemeyen NVM alias’ı.",
                    "Linked or unresolved NVM alias.",
                )
                .into(),
            );
            break;
        }
    }
    let lts = home.join(".nvm/alias/lts");
    if lts.try_exists().map_err(|_| unknown())? {
        if !exact(&lts) {
            return Err(unknown());
        }
        for file in fs::read_dir(lts).map_err(|_| unknown())? {
            let value = read(&file.map_err(|_| unknown())?.path(), 128).ok_or_else(unknown)?;
            if value.trim().trim_start_matches('v') == source.current {
                reasons.push(
                    crate::local(
                        "LTS alias’ı bu sürüme bağlı.",
                        "An LTS alias points to this version.",
                    )
                    .into(),
                );
                break;
            }
        }
    }
    let root = nvm::root(home);
    let src = root.join(format!("v{old}"));
    let dest = root.join(format!("v{newer}"));
    row.packages = npm::packages(&src)?;
    row.target_packages = npm::packages(&dest)?;
    let extras = npm::extras(&row.packages)
        .map(|(n, v)| format!("{n}@{v}"))
        .collect::<Vec<_>>();
    if npm::extras(&row.packages).any(|(n, v)| row.target_packages.get(n) != Some(v)) {
        reasons.push(
            crate::local(
                "Yeni sürümde eksik veya farklı global paketler var.",
                "Global packages are missing or differ on the newer version.",
            )
            .into(),
        )
    }
    let pinned = nvm::launchers(home, &source.current);
    if !pinned.is_empty() {
        reasons.push(local_format!(
            "Sabit başlatıcılar: {}",
            "Pinned launchers: {}",
            pinned.join(", ")
        ))
    }
    #[cfg(test)]
    let proc_dir = home.join("mock-proc");
    #[cfg(not(test))]
    let proc_dir = std::path::PathBuf::from("/proc");
    match running(&proc_dir, &src) {
        Ok(false) => {}
        Err(_) => reasons.push(
            crate::local(
                "Bazı süreçlerin yolu okunamadı. Kullanım doğrulanamadı.",
                "Some process paths could not be read. Usage is unknown.",
            )
            .into(),
        ),
        Ok(true) => reasons.push(
            crate::local(
                "Çalışan süreç bu sürümü kullanıyor.",
                "A running process uses this version.",
            )
            .into(),
        ),
    }
    if projects(home, &source.current, 0, &mut 1)? {
        reasons.push(
            crate::local(
                "Ev dizininde sürüm bağımlılığı var.",
                "Version dependency in home directory.",
            )
            .into(),
        )
    }
    for name in [
        "Desktop",
        "Projects",
        "projects",
        "Documents",
        "Code",
        "code",
        "Developer",
        "workspace",
        "repos",
    ] {
        let dir = home.join(name);
        if dir.try_exists().map_err(|_| unknown())?
            && (!exact(&dir) || projects(&dir, &source.current, 3, &mut 1500).unwrap_or(true))
        {
            reasons.push(local_format!(
                "Proje bağımlılığı olabilir: ~/{name}",
                "Possible project dependency in ~/{name}"
            ));
            break;
        }
    }
    if reasons.is_empty() {
        row.apply = Some(remove);
        row.command = format!("nvm uninstall {old}");
    }
    row.note = reasons.join("\n");
    if !extras.is_empty() {
        row.note += &local_format!(
            "\nBu kurulumun global paketleri: {}",
            "\nGlobal packages in this installation: {}",
            extras.join(", ")
        )
    }
    Ok(row)
}
fn remove(home: &Path, row: &Item) -> Result<String> {
    let fresh = review(home, row)?;
    if fresh.apply.is_none()
        || fresh.packages != row.packages
        || fresh.target_packages != row.target_packages
    {
        return Err(unknown());
    }
    let alias = nvm::default_version(home);
    let mut cmd = clean(Path::new("/bin/bash"), home);
    cmd.env("NVM_DIR", home.join(".nvm"))
        .args([
            "--noprofile",
            "--norc",
            "-c",
            r#". "$1" --no-use && nvm uninstall "$2""#,
            "updateflow",
        ])
        .arg(home.join(".nvm/nvm.sh"))
        .arg(&row.current);
    run(cmd, 90)?;
    if !matches!(nvm::root(home).join(format!("v{}",row.current)).symlink_metadata(),Err(e) if e.kind()==std::io::ErrorKind::NotFound)
        || alias != nvm::default_version(home)
        || !nvm::versions(home)?
            .iter()
            .any(|v| v.to_string() == row.target)
    {
        return Err(crate::local(
            "Kaldırma sonucu doğrulanamadı.",
            "Removal could not be verified.",
        )
        .into());
    }
    Ok(local_format!(
        "Node.js {} kaldırıldı.",
        "Removed Node.js {}.",
        row.current
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blockers_and_repeat_check() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let home = &tmp.0;
        let root = nvm::root(home);
        for name in ["v24.1.0", "v24.2.0"] {
            let path = root.join(name);
            fs::create_dir_all(path.join("bin")).unwrap();
            fs::create_dir_all(path.join("lib/node_modules")).unwrap();
            fs::write(path.join("bin/node"), "fixture").unwrap();
        }
        let mut row = Item::new("Node.js", "NVM", "24.1.0");
        row.target_installed = true;
        row.target = "24.2.0".into();
        row.id = "demo".into();
        fs::create_dir_all(home.join(".nvm/alias")).unwrap();
        fs::create_dir_all(home.join("mock-proc")).unwrap();
        let alias = home.join(".nvm/alias/default");
        fs::write(&alias, "24.1.0").unwrap();
        fs::write(home.join(".nvm/nvm.sh"),r#"nvm() {
            test "$1" = uninstall && test "$2" = "24.1.0" && mv "$NVM_DIR/versions/node/v24.1.0" "$NVM_DIR/fixture-removed"
        }"#).unwrap();
        assert!(review(home, &row).unwrap().command.is_empty());
        fs::write(&alias, "24.2.0").unwrap();
        let process = home.join("mock-proc/42");
        fs::create_dir(&process).unwrap();
        std::os::unix::fs::symlink(root.join("v24.1.0/bin/node"), process.join("exe")).unwrap();
        assert!(review(home, &row).unwrap().apply.is_none());
        fs::remove_dir_all(process).unwrap();
        let plan = review(home, &row).unwrap();
        assert!(plan.apply.is_some());
        assert!(selection(
            std::slice::from_ref(&plan),
            std::slice::from_ref(&plan.id),
            false
        )
        .is_err());
        fs::create_dir_all(home.join(".local/bin")).unwrap();
        let launch = home.join(".local/bin/codex-t3");
        fs::write(&launch, "exec ~/.nvm/versions/node/v24.1.0/bin/codex").unwrap();
        assert!(review(home, &row).unwrap().note.contains("codex-t3"));
        assert!(remove(home, &plan).is_err());
        fs::remove_file(launch).unwrap();
        fs::create_dir_all(home.join("Projects/demo")).unwrap();
        let pin = home.join("Projects/demo/.nvmrc");
        fs::write(&pin, "24.1.0").unwrap();
        assert!(review(home, &row).unwrap().apply.is_none());
        fs::remove_file(pin).unwrap();
        let tool = root.join("v24.1.0/lib/node_modules/example");
        fs::create_dir(&tool).unwrap();
        fs::write(
            tool.join("package.json"),
            r#"{"name":"example","version":"1.0.0"}"#,
        )
        .unwrap();
        assert!(review(home, &row).unwrap().apply.is_none());
        fs::remove_dir_all(tool).unwrap();
        remove(home, &plan).unwrap();
        assert!(root.join("v24.2.0/bin/node").exists());
        assert_eq!(fs::read_to_string(alias).unwrap(), "24.2.0");
    }
}
