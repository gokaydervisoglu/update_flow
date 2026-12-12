use super::{nvm, support::*, *};
use serde_json::Value;
use std::{collections::BTreeMap, fs};
type Packages = BTreeMap<String, String>;
fn public(name: &str) -> bool {
    matches!(
        name,
        "@openai/codex"
            | "vercel"
            | "ui-ux-pro-max-cli"
            | "typescript"
            | "prettier"
            | "eslint"
            | "pnpm"
            | "foreman"
            | "@google/gemini-cli"
    )
}
fn valid(name: &str) -> bool {
    let part = |s: &str| {
        !s.is_empty()
            && s.as_bytes()[0].is_ascii_alphanumeric()
            && s.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-._".contains(&b))
    };
    name.len() <= 214
        && match name.strip_prefix('@') {
            Some(s) => s
                .split_once('/')
                .is_some_and(|(scope, p)| part(scope) && part(p)),
            None => part(name),
        }
}
fn manifest(path: &Path) -> Result<Value> {
    if !exact(path) {
        return Err(crate::local(
            "Bağlantılı global paket algılandı.",
            "Found a linked global package.",
        )
        .into());
    }
    serde_json::from_str(
        &read(&path.join("package.json"), 1024 * 1024).ok_or(crate::local(
            "Paket kaydı okunamadı.",
            "Could not read package record.",
        ))?,
    )
    .map_err(|_| crate::local("Geçersiz paket kaydı.", "Invalid package record.").into())
}
fn entries(dir: &Path) -> Result<Vec<String>> {
    if !exact(dir) {
        return Err(crate::local(
            "Global paket dizini doğrulanamadı.",
            "Could not verify global package directory.",
        )
        .into());
    }
    fs::read_dir(dir)
        .map_err(|_| crate::local("Paketler okunamadı.", "Could not read packages."))?
        .map(|e| {
            e.map_err(|_| crate::local("Paket okunamadı.", "Could not read package.").to_string())
                .map(|e| e.file_name().to_string_lossy().into_owned())
        })
        .filter(|e| !matches!(e,Ok(n) if n.starts_with('.')))
        .collect()
}
pub fn packages(prefix: &Path) -> Result<Packages> {
    let dir = prefix.join("lib/node_modules");
    let mut names = vec![];
    for name in entries(&dir)? {
        if name.starts_with('@') {
            for sub in entries(&dir.join(&name))? {
                names.push(format!("{name}/{sub}"))
            }
        } else {
            names.push(name)
        }
    }
    let mut map = Packages::new();
    for name in names {
        if !valid(&name) {
            return Err(crate::local("Geçersiz paket adı.", "Invalid package name.").into());
        }
        let m = manifest(&dir.join(&name))?;
        if m["name"] != name {
            return Err(crate::local(
                "Paket adı ile dizin uyuşmuyor.",
                "Package name does not match directory.",
            )
            .into());
        }
        let v = m["version"].as_str().and_then(stable).ok_or(crate::local(
            "Kararlı paket sürümü okunamadı.",
            "Could not read stable package version.",
        ))?;
        map.insert(name, v.to_string());
    }
    Ok(map)
}
pub(super) fn extras(map: &Packages) -> impl Iterator<Item = (&String, &String)> {
    map.iter()
        .filter(|(n, _)| !matches!(n.as_str(), "npm" | "corepack"))
}
fn compatible(name: &str, v: &str) -> Result<Version> {
    if !public(name) || (v != "latest" && stable(v).is_none()) {
        return Err(crate::local("Kayıt sorgusu engellendi.", "Registry request blocked.").into());
    }
    let url = format!(
        "https://registry.npmjs.org/{}/{}",
        name.replace('/', "%2f"),
        v
    );
    let m: Value = serde_json::from_str(&get(&url)?)
        .map_err(|_| crate::local("Kayıt yanıtı geçersiz.", "Invalid registry response."))?;
    if m["name"] != name
        || ["preinstall", "install", "postinstall"]
            .iter()
            .any(|k| !m["scripts"][k].is_null())
        || m["deprecated"].is_string()
    {
        return Err(crate::local(
            "Kurulum betiği veya destek durumu nedeniyle işlem kapalı.",
            "Update disabled due to install scripts or support status.",
        )
        .into());
    }
    let version = m["version"].as_str().and_then(stable).ok_or(crate::local(
        "Hedef sürüm geçersiz.",
        "Invalid target version.",
    ))?;
    if v != "latest" && v != version.to_string() {
        return Err(crate::local("Hedef değişti.", "Target changed.").into());
    }
    Ok(version)
}
pub(super) fn compare(a: &Packages, b: &Packages) -> String {
    let mut diffs = vec![];
    for (n, v) in extras(a) {
        if b.get(n) != Some(v) {
            diffs.push(format!(
                "{n} {v} → {}",
                b.get(n)
                    .map(String::as_str)
                    .unwrap_or(crate::local("yok", "missing"))
            ))
        }
    }
    for (n, v) in extras(b) {
        if !a.contains_key(n) {
            diffs.push(local_format!(
                "{n} yalnız hedefte ({v})",
                "{n} only on target ({v})"
            ))
        }
    }
    if diffs.is_empty() {
        crate::local(
            "Ek global paketler aynı.",
            "Additional global packages match.",
        )
        .into()
    } else {
        local_format!(
            "Birleştirme yapılmaz. {}",
            "Packages will not be merged. {}",
            diffs.join(", ")
        )
    }
}
pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let mut errors = vec![];
    let root = nvm::root(home);
    for v in nvm::versions(home)? {
        let prefix = root.join(format!("v{v}"));
        let map = packages(&prefix);
        for row in items
            .iter_mut()
            .filter(|r| r.node_action.is_none() && r.source == "NVM" && r.current == v.to_string())
        {
            if let Ok(set) = &map {
                row.packages = set.clone();
                if row.apply.is_some() {
                    let list = extras(set)
                        .map(|(n, v)| format!("{n}@{v}"))
                        .collect::<Vec<_>>();
                    if extras(set).any(|(n, _)| !public(n)) {
                        row.apply = None;
                        row.command.clear();
                        row.note += crate::local(
                            " Aktarımı belirsiz paket var. İşlem kapalı.",
                            " Some packages cannot be migrated reliably. Update disabled.",
                        )
                    } else if !list.is_empty() {
                        row.note += &local_format!(
                            " Aynı sürümler taşınacak: {}",
                            " These exact versions will be migrated: {}",
                            list.join(", ")
                        );
                    }
                } else if !row.target.is_empty() && root.join(format!("v{}", row.target)).exists() {
                    row.note.push('\n');
                    row.note += &packages(&root.join(format!("v{}", row.target)))
                        .map(|target| compare(set, &target))
                        .unwrap_or_else(|_| {
                            crate::local("Hedef karşılaştırılamadı.", "Could not compare target.")
                                .into()
                        });
                }
            } else {
                row.apply = None;
                row.command.clear();
                row.note += crate::local(" Paketler doğrulanamadı.", " Could not verify packages.")
            }
        }
        let set = match map {
            Ok(m) => m,
            Err(e) => {
                errors.push(format!("Node {v} · {e}"));
                continue;
            }
        };
        for (name, current) in &set {
            let mut row = Item::new(name, &format!("npm · Node {v}"), current);
            row.runtime = v.to_string();
            if matches!(name.as_str(), "npm" | "corepack") {
                row.note = crate::local(
                    "Runtime ile birlikte yönetilir.",
                    "Managed with the runtime.",
                )
                .into()
            } else if !public(name) {
                row.note = crate::local(
                    "Kaynak doğrulanmadı. Yalnızca yerel envanter.",
                    "Unverified source. Local inventory only.",
                )
                .into()
            } else {
                match compatible(name, "latest") {
                    Ok(target) => {
                        row.candidate(&target);
                        if row.target.is_empty() {
                            row.note = crate::local(
                                "Daha yeni latest sürümü yok.",
                                "No newer version on the latest channel.",
                            )
                            .into()
                        } else {
                            row.command = format!(
                                r#""$HOME/.nvm/versions/node/v{v}/bin/node" "$HOME/.nvm/versions/node/v{v}/lib/node_modules/npm/bin/npm-cli.js" install -g --prefix "$HOME/.nvm/versions/node/v{v}" --ignore-scripts --engine-strict --no-audit --no-fund --registry=https://registry.npmjs.org/ {name}@{target}"#
                            );
                            row.apply = Some(update);
                        }
                    }
                    Err(e) => {
                        row.check_failed = true;
                        row.note = e;
                        errors.push(local_format!(
                            "{name} · Hedef doğrulanamadı.",
                            "{name} · Could not verify target."
                        ))
                    }
                }
            }
            items.push(row);
        }
    }
    errors.sort();
    errors.dedup();
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join(" "))
    }
}
fn install(tmp: &Path, prefix: &Path, name: &str, v: &str) -> Result<()> {
    compatible(name, v)?;
    let node = prefix.join("bin/node");
    let cli = prefix.join("lib/node_modules/npm/bin/npm-cli.js");
    if !exact(&node) || !exact(&cli) {
        return Err(crate::local("npm yolu değişti.", "npm path changed.").into());
    }
    let mut c = clean(&node, tmp);
    c.current_dir(tmp)
        .env("npm_config_globalconfig", tmp.join("global.npmrc"))
        .arg(cli)
        .args(["install", "-g", "--prefix"])
        .arg(prefix)
        .args([
            "--ignore-scripts",
            "--engine-strict",
            "--no-audit",
            "--no-fund",
            "--registry=https://registry.npmjs.org/",
            "--fetch-retries=1",
            "--userconfig=/dev/null",
        ])
        .arg(format!("{name}@{v}"));
    run(c, 180)?;
    let dir = prefix.join("lib/node_modules").join(name);
    let m = manifest(&dir)?;
    if m["version"] != v || m["name"] != name {
        return Err(crate::local(
            "Paket sürümü doğrulanamadı.",
            "Could not verify package version.",
        )
        .into());
    }
    let bins = match &m["bin"] {
        Value::String(_) => vec![name.rsplit('/').next().unwrap_or_default()],
        Value::Object(o) => o.keys().map(String::as_str).collect(),
        _ => vec![],
    };
    for bin in bins {
        if !valid(bin)
            || !prefix
                .join("bin")
                .join(bin)
                .canonicalize()
                .is_ok_and(|p| p.starts_with(&dir) && p.is_file())
        {
            return Err(
                crate::local("Başlatıcı doğrulanamadı.", "Could not verify launcher.").into(),
            );
        }
    }
    Ok(())
}
fn update(home: &Path, row: &Item) -> Result<String> {
    let prefix = nvm::root(home).join(format!("v{}", row.runtime));
    nvm::verify(home, &prefix, &row.runtime)?;
    let mut expected = packages(&prefix)?;
    if expected.get(&row.name) != Some(&row.current) {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    let tmp = Scratch::new(Path::new("/tmp"))?;
    install(&tmp.0, &prefix, &row.name, &row.target)?;
    expected.insert(row.name.clone(), row.target.clone());
    if packages(&prefix)? != expected {
        return Err(crate::local(
            "Global paket seti doğrulanamadı.",
            "Could not verify global packages.",
        )
        .into());
    }
    Ok(local_format!("{} doğrulandı.", "Verified {}.", row.target))
}
pub fn check_transfer(prefix: &Path, expected: &Packages) -> Result<()> {
    let found = packages(prefix)?;
    if extras(expected).any(|(n, v)| found.get(n) != Some(v)) {
        return Err(crate::local(
            "Global aktarım eksik.",
            "Global package migration incomplete.",
        )
        .into());
    }
    Ok(())
}
pub fn migrate(tmp: &Path, prefix: &Path, expected: &Packages) -> Result<()> {
    for (name, v) in extras(expected) {
        install(tmp, prefix, name, v)?
    }
    check_transfer(prefix, expected)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_arguments() {
        for n in [
            "--x",
            "@x/../a",
            "bad;id",
            "@scope/a b",
            "a\n",
            "file:abc",
            "../../x",
        ] {
            assert!(!valid(n))
        }
        assert!(valid("@openai/codex"));
        assert!(!public("@private/key"));
    }
    #[test]
    fn runtime_differences() {
        let a = Packages::from([("@openai/codex".into(), "0.177.3".into())]);
        let b = Packages::from([("@openai/codex".into(), "0.175.0".into())]);
        assert!(compare(&a, &b).contains("0.177.3 → 0.175.0"));
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let dir = tmp.0.join("lib/node_modules/@openai/codex");
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("package.json"),
            r#"{"name":"@openai/codex","version":"0.175.0"}"#,
        )
        .unwrap();
        assert!(check_transfer(&tmp.0, &a).is_err());
        assert!(check_transfer(&tmp.0, &b).is_ok());
    }
}

#[cfg(test)]
mod isolated {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    #[test]
    fn exact_runtime_and_no_false_success() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        for v in ["24.11.0", "26.14.0"] {
            let prefix = nvm::root(h).join(format!("v{v}"));
            let dir = prefix.join("lib/node_modules");
            fs::create_dir_all(dir.join("npm/bin")).unwrap();
            fs::write(dir.join("npm/bin/npm-cli.js"), "").unwrap();
            fs::write(
                dir.join("npm/package.json"),
                r#"{"name":"npm","version":"11.0.0"}"#,
            )
            .unwrap();
            fs::create_dir_all(dir.join("prettier")).unwrap();
            fs::write(
                dir.join("prettier/package.json"),
                r#"{"name":"prettier","version":"3.0.0"}"#,
            )
            .unwrap();
            fs::create_dir_all(prefix.join("bin")).unwrap();
            let node = prefix.join("bin/node");
            fs::write(&node, format!("#!/bin/sh\necho v{v}\n")).unwrap();
            fs::set_permissions(&node, fs::Permissions::from_mode(0o700)).unwrap();
        }
        let mut row = Item::new("prettier", "npm", "3.0.0");
        row.target = "3.0.1".into();
        row.runtime = "24.11.0".into();
        let other = nvm::root(h).join("v26.14.0");
        let node = nvm::root(h).join("v24.11.0/bin/node");
        let mock = r#"#!/bin/sh
if [ "$1" = "--version" ];then echo v24.11.0; exit;fi
test -f "$5/ready" || exit 0
test "$1" = "$5/lib/node_modules/npm/bin/npm-cli.js" || exit 2
test "$4" = "--prefix" || exit 3
test "$6" = "--ignore-scripts" || exit 4
echo '{"name":"prettier","version":"3.0.1"}' > "$5/lib/node_modules/prettier/package.json"
"#;
        super::super::support::fixture(
            "https://registry.npmjs.org/prettier/3.0.1",
            r#"{"name":"prettier","version":"3.0.1"}"#,
        );
        fs::write(&node, mock).unwrap();
        assert!(update(h, &row).is_err());
        fs::write(nvm::root(h).join("v24.11.0/ready"), "").unwrap();
        update(h, &row).unwrap();
        assert_eq!(packages(&other).unwrap()["prettier"], "3.0.0");
        assert!(update(h, &row).is_err());
    }
}
