use super::{nvm, support::*, *};
use serde_json::Value;
use std::{collections::BTreeMap, fs, os::unix::fs::MetadataExt, path::PathBuf};
type Packages = BTreeMap<String, String>;

pub fn is_ai_package(name: &str) -> bool {
    matches!(
        name,
        "@openai/codex"
            | "@google/gemini-cli"
            | "@anthropic-ai/claude-code"
            | "@github/copilot"
            | "@opencode/cli"
            | "opencode-ai"
            | "@qwen-code/qwen-code"
            | "@sourcegraph/amp"
            | "cline"
            | "@mariozechner/pi-coding-agent"
    )
}

fn public(name: &str) -> bool {
    is_ai_package(name)
        || matches!(
            name,
            "vercel"
                | "ui-ux-pro-max-cli"
                | "typescript"
                | "prettier"
                | "eslint"
                | "pnpm"
                | "foreman"
        )
}

fn bin_names_for(modules_dir: &Path, name: &str) -> Vec<String> {
    let mut bins = Vec::new();
    if let Ok(m) = manifest(&modules_dir.join(name)) {
        match &m["bin"] {
            Value::String(_) => {
                if let Some(short) = name.rsplit('/').next() {
                    if valid(short) {
                        bins.push(short.to_string());
                    }
                }
            }
            Value::Object(o) => {
                for key in o.keys() {
                    if valid(key) {
                        bins.push(key.clone());
                    }
                }
            }
            _ => {}
        }
    }
    if bins.is_empty() {
        let fallback = match name {
            "@openai/codex" => Some("codex"),
            "@google/gemini-cli" => Some("gemini"),
            "@anthropic-ai/claude-code" => Some("claude"),
            "@github/copilot" => Some("copilot"),
            "@opencode/cli" | "opencode-ai" => Some("opencode"),
            "@qwen-code/qwen-code" => Some("qwen"),
            "@sourcegraph/amp" => Some("amp"),
            "@mariozechner/pi-coding-agent" => Some("pi"),
            _ => None,
        };
        if let Some(b) = fallback {
            bins.push(b.to_string());
        }
    }
    bins.sort();
    bins.dedup();
    bins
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
pub fn packages_in(dir: &Path) -> Result<Packages> {
    let mut names = vec![];
    for name in entries(dir)? {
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
pub fn packages(prefix: &Path) -> Result<Packages> {
    packages_in(&prefix.join("lib/node_modules"))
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
fn user_writable_dir(path: &Path) -> bool {
    let Ok(self_meta) = fs::metadata("/proc/self") else {
        return false;
    };
    let uid = self_meta.uid();
    if uid == 0 {
        return false;
    }
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    meta.is_dir() && meta.uid() == uid && (meta.mode() & 0o200 != 0)
}

fn find_system_bin(home: &Path, candidates: &[PathBuf]) -> Option<PathBuf> {
    let canon_home = home.canonicalize().ok();
    for p in candidates {
        let Ok(canon) = p.canonicalize() else {
            continue;
        };
        if !canon.is_file() {
            continue;
        }
        let trusted = canon.starts_with(Path::new("/usr/"))
            || canon.starts_with(Path::new("/bin/"))
            || canon_home
                .as_deref()
                .is_some_and(|ch| canon.starts_with(ch));
        if trusted {
            return Some(canon);
        }
    }
    None
}

fn packages_in_pnpm(prefix: &Path) -> Result<Packages> {
    let canon_prefix = prefix.canonicalize().map_err(|_| {
        crate::local(
            "Global paket dizini doğrulanamadı.",
            "Could not verify global package directory.",
        )
    })?;
    let dir = prefix.join("node_modules");
    let mut names = vec![];
    for entry in fs::read_dir(&dir)
        .map_err(|_| crate::local("Paketler okunamadı.", "Could not read packages."))?
    {
        let e = entry.map_err(|_| crate::local("Paket okunamadı.", "Could not read package."))?;
        let name = e.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        if name.starts_with('@') {
            for sub in fs::read_dir(dir.join(&name))
                .map_err(|_| crate::local("Paketler okunamadı.", "Could not read packages."))?
            {
                let sub = sub.map_err(|_| crate::local("Paket okunamadı.", "Could not read package."))?;
                let sub_name = sub.file_name().to_string_lossy().into_owned();
                if !sub_name.starts_with('.') {
                    names.push(format!("{name}/{sub_name}"));
                }
            }
        } else {
            names.push(name);
        }
    }
    let mut map = Packages::new();
    for name in names {
        if !valid(&name) {
            return Err(crate::local("Geçersiz paket adı.", "Invalid package name.").into());
        }
        let pkg_path = dir.join(&name);
        let canon_pkg = pkg_path.canonicalize().map_err(|_| {
            crate::local(
                "Bağlantılı global paket doğrulanamadı.",
                "Could not verify linked global package.",
            )
        })?;
        if !canon_pkg.starts_with(&canon_prefix) || !canon_pkg.is_dir() {
            return Err(crate::local(
                "Bağlantılı global paket algılandı.",
                "Found a linked global package.",
            )
            .into());
        }
        let m: Value = serde_json::from_str(
            &read(&canon_pkg.join("package.json"), 1024 * 1024).ok_or(crate::local(
                "Paket kaydı okunamadı.",
                "Could not read package record.",
            ))?,
        )
        .map_err(|_| crate::local("Geçersiz paket kaydı.", "Invalid package record."))?;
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

fn scan_prefix_packages(
    prefix: &Path,
    modules_dir: &Path,
    source_label: &str,
    package_manager: &str,
    only_ai: bool,
    only_public: bool,
    command_prefix: &str,
    apply_fn: Option<Apply>,
    items: &mut Vec<Item>,
    errors: &mut Vec<String>,
) {
    let set = match if package_manager == "pnpm" {
        packages_in_pnpm(prefix)
    } else {
        packages_in(modules_dir)
    } {
        Ok(m) => m,
        Err(e) => {
            if !only_ai {
                errors.push(format!("{source_label} · {e}"));
            }
            return;
        }
    };
    let writable = user_writable_dir(modules_dir);
    for (name, current) in &set {
        if only_ai && !is_ai_package(name) {
            continue;
        }
        if only_public && !public(name) {
            continue;
        }
        let mut row = Item::new(name, source_label, current);
        row.category = if is_ai_package(name) { "ai" } else { "cli" }.into();
        row.runtime_prefix = prefix.to_path_buf();
        row.package_manager = package_manager.into();
        row.install_path = modules_dir.join(name).display().to_string();
        row.skip_key = format!(
            "dev:{}:{}:{name}",
            package_manager,
            prefix.display()
        );
        row.bin_names = bin_names_for(modules_dir, name);
        if matches!(name.as_str(), "npm" | "corepack") {
            row.note = crate::local(
                "Runtime ile birlikte yönetilir.",
                "Managed with the runtime.",
            )
            .into();
        } else if !public(name) {
            row.note = crate::local(
                "Kaynak doğrulanmadı. Yalnızca yerel envanter.",
                "Unverified source. Local inventory only.",
            )
            .into();
        } else {
            match compatible(name, "latest") {
                Ok(target) => {
                    row.candidate(&target);
                    if row.target.is_empty() {
                        row.note = crate::local(
                            "Daha yeni latest sürümü yok.",
                            "No newer version on the latest channel.",
                        )
                        .into();
                    } else if let (true, Some(apply)) = (writable, apply_fn) {
                        row.command = format!("{command_prefix} {name}@{target}");
                        row.apply = Some(apply);
                    } else {
                        row.note = crate::local(
                            "Yalnızca takip. Dizin mevcut kullanıcıya yazılabilir değil.",
                            "Tracking only. Directory is not writable by the current user.",
                        )
                        .into();
                    }
                }
                Err(e) => {
                    row.check_failed = true;
                    row.note = e;
                    errors.push(local_format!(
                        "{name} · Hedef doğrulanamadı.",
                        "{name} · Could not verify target."
                    ));
                }
            }
        }
        items.push(row);
    }
}

fn scan_extra_prefixes(
    home: &Path,
    seen: &mut std::collections::BTreeSet<PathBuf>,
    items: &mut Vec<Item>,
    errors: &mut Vec<String>,
) {
    let mut candidates: Vec<(PathBuf, PathBuf, String, &'static str, bool, bool, String, Option<Apply>)> =
        Vec::new();

    let npm_global = home.join(".npm-global");
    candidates.push((
        npm_global.clone(),
        npm_global.join("lib/node_modules"),
        "npm · ~/.npm-global".into(),
        "npm",
        false,
        true,
        format!(
            "npm install -g --prefix \"{}\" --ignore-scripts --engine-strict --no-audit --no-fund --registry=https://registry.npmjs.org/",
            npm_global.display()
        ),
        Some(update_extra_npm),
    ));

    for (base_rel, label_prefix, nested_install) in [
        (".local/share/fnm/node-versions", "fnm", true),
        (".local/share/mise/installs/node", "mise", false),
    ] {
        let base = home.join(base_rel);
        for entry in fs::read_dir(&base).into_iter().flatten().flatten().take(32) {
            let p = if nested_install {
                entry.path().join("installation")
            } else {
                entry.path()
            };
            let ver = entry.file_name().to_string_lossy().into_owned();
            if p.join("lib/node_modules").is_dir() {
                let cmd = format!(
                    "\"{}\" \"{}\" install -g --prefix \"{}\" --ignore-scripts --engine-strict --no-audit --no-fund --registry=https://registry.npmjs.org/",
                    p.join("bin/node").display(),
                    p.join("lib/node_modules/npm/bin/npm-cli.js").display(),
                    p.display()
                );
                candidates.push((
                    p.clone(),
                    p.join("lib/node_modules"),
                    format!("npm · {label_prefix} {ver}"),
                    "npm",
                    false,
                    true,
                    cmd,
                    Some(update_extra_npm),
                ));
            }
        }
    }

    let bun_global = home.join(".bun/install/global");
    if bun_global.join("node_modules").is_dir() {
        let has_bun = exact(&home.join(".bun/bin/bun")) && home.join(".bun/bin/bun").is_file();
        candidates.push((
            bun_global.clone(),
            bun_global.join("node_modules"),
            "bun global".into(),
            "bun",
            false,
            true,
            "bun add -g --ignore-scripts".into(),
            has_bun.then_some(update_bun as Apply),
        ));
    }

    let pnpm_global = home.join(".local/share/pnpm/global/5");
    if pnpm_global.join("node_modules").is_dir() {
        let has_pnpm = find_system_bin(
            home,
            &[
                home.join(".local/share/pnpm/pnpm"),
                home.join(".local/bin/pnpm"),
                PathBuf::from("/usr/local/bin/pnpm"),
                PathBuf::from("/usr/bin/pnpm"),
            ],
        )
        .is_some();
        candidates.push((
            pnpm_global.clone(),
            pnpm_global.join("node_modules"),
            "pnpm global".into(),
            "pnpm",
            false,
            true,
            "pnpm add -g --ignore-scripts".into(),
            has_pnpm.then_some(update_pnpm as Apply),
        ));
    }

    let usr_local = PathBuf::from("/usr/local");
    if usr_local.join("lib/node_modules").is_dir() {
        let writable = user_writable_dir(&usr_local.join("lib/node_modules"));
        candidates.push((
            usr_local.clone(),
            usr_local.join("lib/node_modules"),
            "npm · /usr/local".into(),
            "npm",
            true,
            true,
            "npm install -g --prefix /usr/local --ignore-scripts --engine-strict --no-audit --no-fund --registry=https://registry.npmjs.org/".into(),
            writable.then_some(update_extra_npm as Apply),
        ));
    }

    for (prefix, modules_dir, label, pm, only_ai, only_public, cmd_prefix, apply_fn) in candidates {
        if !modules_dir.is_dir() {
            continue;
        }
        let Ok(canon) = prefix.canonicalize() else {
            continue;
        };
        if !seen.insert(canon) {
            continue;
        }
        scan_prefix_packages(
            &prefix,
            &modules_dir,
            &label,
            pm,
            only_ai,
            only_public,
            &cmd_prefix,
            apply_fn,
            items,
            errors,
        );
    }
}

pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let mut errors = vec![];
    let mut seen_prefixes = std::collections::BTreeSet::new();
    let root = nvm::root(home);
    for v in nvm::versions(home)? {
        let prefix = root.join(format!("v{v}"));
        if let Ok(canon) = prefix.canonicalize() {
            seen_prefixes.insert(canon);
        }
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
        let modules_dir = prefix.join("lib/node_modules");
        for (name, current) in &set {
            let mut row = Item::new(name, &format!("npm · Node {v}"), current);
            row.runtime = v.to_string();
            row.runtime_prefix = prefix.clone();
            row.package_manager = "nvm".into();
            row.category = if is_ai_package(name) { "ai" } else { "cli" }.into();
            row.install_path = modules_dir.join(name).display().to_string();
            row.skip_key = format!("dev:npm:{v}:{name}");
            row.bin_names = bin_names_for(&modules_dir, name);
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
    scan_extra_prefixes(home, &mut seen_prefixes, items, &mut errors);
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
    let prefix = if !row.runtime_prefix.as_os_str().is_empty() {
        row.runtime_prefix.clone()
    } else {
        nvm::root(home).join(format!("v{}", row.runtime))
    };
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

fn update_extra_npm(home: &Path, row: &Item) -> Result<String> {
    let prefix = row.runtime_prefix.clone();
    if prefix.as_os_str().is_empty() || !exact(&prefix) {
        return Err(crate::local("npm yolu değişti.", "npm path changed.").into());
    }
    let modules_dir = prefix.join("lib/node_modules");
    if !user_writable_dir(&modules_dir) {
        return Err(crate::local(
            "Dizin mevcut kullanıcıya yazılabilir değil.",
            "Directory is not writable by the current user.",
        )
        .into());
    }
    let mut expected = packages(&prefix)?;
    if expected.get(&row.name) != Some(&row.current) {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    let tmp = Scratch::new(Path::new("/tmp"))?;
    if exact(&prefix.join("bin/node")) && exact(&prefix.join("lib/node_modules/npm/bin/npm-cli.js"))
    {
        install(&tmp.0, &prefix, &row.name, &row.target)?;
    } else {
        compatible(&row.name, &row.target)?;
        let npm_bin = find_system_bin(
            home,
            &[
                PathBuf::from("/usr/bin/npm"),
                PathBuf::from("/usr/local/bin/npm"),
            ],
        )
        .ok_or(crate::local("npm bulunamadı.", "npm not found."))?;
        let mut c = clean(&npm_bin, tmp.0.as_path());
        c.current_dir(&tmp.0)
            .env("npm_config_globalconfig", tmp.0.join("global.npmrc"))
            .args(["install", "-g", "--prefix"])
            .arg(&prefix)
            .args([
                "--ignore-scripts",
                "--engine-strict",
                "--no-audit",
                "--no-fund",
                "--registry=https://registry.npmjs.org/",
                "--fetch-retries=1",
                "--userconfig=/dev/null",
            ])
            .arg(format!("{}@{}", row.name, row.target));
        run(c, 180)?;
        let m = manifest(&modules_dir.join(&row.name))?;
        if m["version"] != row.target || m["name"] != row.name {
            return Err(crate::local(
                "Paket sürümü doğrulanamadı.",
                "Could not verify package version.",
            )
            .into());
        }
    }
    expected.insert(row.name.clone(), row.target.clone());
    if packages(&prefix)? != expected {
        return Err(crate::local(
            "Global paket seti doğrulanamadı.",
            "Could not verify global packages.",
        )
        .into());
    }
    let _ = home;
    Ok(local_format!("{} doğrulandı.", "Verified {}.", row.target))
}

fn update_bun(home: &Path, row: &Item) -> Result<String> {
    let bun = home.join(".bun/bin/bun");
    let prefix = row.runtime_prefix.clone();
    let modules_dir = prefix.join("node_modules");
    if !exact(&bun) || !bun.is_file() || !exact(&modules_dir) {
        return Err(crate::local("Bun yolu değişti.", "Bun path changed.").into());
    }
    if !user_writable_dir(&modules_dir) {
        return Err(crate::local(
            "Dizin mevcut kullanıcıya yazılabilir değil.",
            "Directory is not writable by the current user.",
        )
        .into());
    }
    let before = packages_in(&modules_dir)?;
    if before.get(&row.name) != Some(&row.current) {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    compatible(&row.name, &row.target)?;
    let mut c = clean(&bun, home);
    c.env("BUN_INSTALL", home.join(".bun"))
        .args(["add", "-g", "--ignore-scripts"])
        .arg(format!("{}@{}", row.name, row.target));
    run(c, 180)?;
    let after = packages_in(&modules_dir)?;
    if after.get(&row.name) != Some(&row.target) {
        return Err(crate::local(
            "Paket sürümü doğrulanamadı.",
            "Could not verify package version.",
        )
        .into());
    }
    Ok(local_format!("{} doğrulandı.", "Verified {}.", row.target))
}

fn update_pnpm(home: &Path, row: &Item) -> Result<String> {
    let pnpm = find_system_bin(
        home,
        &[
            home.join(".local/share/pnpm/pnpm"),
            home.join(".local/bin/pnpm"),
            PathBuf::from("/usr/local/bin/pnpm"),
            PathBuf::from("/usr/bin/pnpm"),
        ],
    )
    .ok_or(crate::local("pnpm bulunamadı.", "pnpm not found."))?;
    let prefix = row.runtime_prefix.clone();
    let modules_dir = prefix.join("node_modules");
    if !exact(&modules_dir) {
        return Err(crate::local("pnpm yolu değişti.", "pnpm path changed.").into());
    }
    if !user_writable_dir(&modules_dir) {
        return Err(crate::local(
            "Dizin mevcut kullanıcıya yazılabilir değil.",
            "Directory is not writable by the current user.",
        )
        .into());
    }
    let before = packages_in_pnpm(&prefix)?;
    if before.get(&row.name) != Some(&row.current) {
        return Err(crate::local("Paket sürümü değişti.", "Package version changed.").into());
    }
    compatible(&row.name, &row.target)?;
    let mut c = clean(&pnpm, home);
    c.env("PNPM_HOME", home.join(".local/share/pnpm"))
        .args(["add", "-g", "--ignore-scripts"])
        .arg(format!("{}@{}", row.name, row.target));
    run(c, 180)?;
    let after = packages_in_pnpm(&prefix)?;
    if after.get(&row.name) != Some(&row.target) {
        return Err(crate::local(
            "Paket sürümü doğrulanamadı.",
            "Could not verify package version.",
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
        assert!(is_ai_package("@openai/codex"));
        assert!(is_ai_package("@google/gemini-cli"));
        assert!(is_ai_package("@github/copilot"));
        assert!(!is_ai_package("prettier"));
        assert!(!public("@private/key"));
    }

    #[test]
    fn scans_extra_npm_global_and_bun_ai_packages() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let npm_mod = h.join(".npm-global/lib/node_modules/@openai/codex");
        fs::create_dir_all(&npm_mod).unwrap();
        fs::write(
            npm_mod.join("package.json"),
            r#"{"name":"@openai/codex","version":"0.177.4","bin":{"codex":"bin/codex.js"}}"#,
        )
        .unwrap();
        let bun_mod = h.join(".bun/install/global/node_modules/@google/gemini-cli");
        fs::create_dir_all(&bun_mod).unwrap();
        fs::write(
            bun_mod.join("package.json"),
            r#"{"name":"@google/gemini-cli","version":"0.10.0","bin":{"gemini":"bin/gemini.js"}}"#,
        )
        .unwrap();
        fs::create_dir_all(h.join(".bun/bin")).unwrap();
        fs::write(h.join(".bun/bin/bun"), "#!/bin/sh\nexit 0\n").unwrap();

        super::super::support::fixture(
            "https://registry.npmjs.org/@openai%2fcodex/latest",
            r#"{"name":"@openai/codex","version":"0.180.0"}"#,
        );
        super::super::support::fixture(
            "https://registry.npmjs.org/@google%2fgemini-cli/latest",
            r#"{"name":"@google/gemini-cli","version":"0.11.0"}"#,
        );

        let mut items = vec![];
        let mut seen = std::collections::BTreeSet::new();
        let mut errors = vec![];
        scan_extra_prefixes(h, &mut seen, &mut items, &mut errors);
        let codex = items.iter().find(|r| r.name == "@openai/codex").unwrap();
        assert_eq!(codex.category, "ai");
        assert_eq!(codex.target, "0.180.0");
        assert_eq!(codex.change, "Minor (0.x)");
        assert!(!codex.single);
        assert!(codex.apply.is_some());

        let gemini = items.iter().find(|r| r.name == "@google/gemini-cli").unwrap();
        assert_eq!(gemini.category, "ai");
        assert_eq!(gemini.package_manager, "bun");
        assert_eq!(gemini.target, "0.11.0");
        assert!(gemini.apply.is_some());
    }

    #[test]
    fn pnpm_linked_packages_and_readonly_prefix_guard() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let prefix = h.join(".local/share/pnpm/global/5");
        let store_pkg = prefix.join("node_modules/.pnpm/@openai+codex@0.177.4/node_modules/@openai/codex");
        fs::create_dir_all(&store_pkg).unwrap();
        fs::write(
            store_pkg.join("package.json"),
            r#"{"name":"@openai/codex","version":"0.177.4","bin":{"codex":"bin/codex.js"}}"#,
        )
        .unwrap();
        let scope_dir = prefix.join("node_modules/@openai");
        fs::create_dir_all(&scope_dir).unwrap();
        std::os::unix::fs::symlink(&store_pkg, scope_dir.join("codex")).unwrap();

        let pkgs = packages_in_pnpm(&prefix).unwrap();
        assert_eq!(pkgs.get("@openai/codex").map(String::as_str), Some("0.177.4"));

        // Prefix disina kacan symlink reddedilir.
        let outside = h.join("outside-pkg");
        fs::create_dir_all(&outside).unwrap();
        fs::write(
            outside.join("package.json"),
            r#"{"name":"prettier","version":"3.0.0"}"#,
        )
        .unwrap();
        std::os::unix::fs::symlink(&outside, prefix.join("node_modules/prettier")).unwrap();
        assert!(packages_in_pnpm(&prefix).is_err());
        fs::remove_file(prefix.join("node_modules/prettier")).unwrap();

        // Salt okunur prefixte guncelleme kapali kalir.
        let ro_prefix = h.join("ro-prefix");
        let ro_mod = ro_prefix.join("lib/node_modules");
        let ro_pkg = ro_mod.join("@openai/codex");
        fs::create_dir_all(&ro_pkg).unwrap();
        fs::write(
            ro_pkg.join("package.json"),
            r#"{"name":"@openai/codex","version":"0.177.4"}"#,
        )
        .unwrap();
        super::super::support::fixture(
            "https://registry.npmjs.org/@openai%2fcodex/latest",
            r#"{"name":"@openai/codex","version":"0.180.0"}"#,
        );
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&ro_mod, fs::Permissions::from_mode(0o500)).unwrap();
        let mut ro_items = vec![];
        let mut ro_errors = vec![];
        scan_prefix_packages(
            &ro_prefix,
            &ro_mod,
            "npm · ro",
            "npm",
            true,
            true,
            "npm install -g",
            Some(update_extra_npm),
            &mut ro_items,
            &mut ro_errors,
        );
        fs::set_permissions(&ro_mod, fs::Permissions::from_mode(0o700)).unwrap();
        assert_eq!(ro_items.len(), 1);
        assert!(ro_items[0].apply.is_none());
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
