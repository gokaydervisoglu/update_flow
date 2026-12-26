//! Sabit kullanıcı yolları. Yönetici veya yükleyici tahminiyle dosya değiştirilmez.
use super::{support::*, *};
use serde_json::Value;
use std::fs;

fn tracked(name: &str, source: &str, v: &str) -> Item {
    let mut row = Item::new(name, source, v);
    row.skip_key = format!(
        "dev:{}:{}",
        source.to_ascii_lowercase(),
        name.to_ascii_lowercase()
    );
    row.note = crate::local(
        "Yalnızca takip. Güncelleme için kurulum kaynağını kullanın.",
        "Tracking only. Use the original installer to update.",
    )
    .into();
    row
}
fn latest(repo: &str) -> Result<Version> {
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let json = serde_json::from_str::<Value>(&get_github(&url)?).ok();
    json.and_then(|v| {
        if v["prerelease"] != false || v["draft"] != false {
            return None;
        }
        let tag = v["tag_name"].as_str()?;
        let tag = tag.strip_prefix("bun-").unwrap_or(tag);
        stable(tag.strip_prefix('v').unwrap_or(tag))
    })
    .ok_or_else(|| crate::local("Sürüm doğrulanamadı.", "Could not verify release.").into())
}
fn check(row: &mut Item, repo: &str, errors: &mut Vec<String>) {
    match latest(repo) {
        Ok(v) => row.candidate(&v),
        Err(e) => {
            row.check_failed = true;
            row.note = e.clone();
            errors.push(format!("{} · {e}", row.name))
        }
    }
}
fn version(text: &str) -> Option<Version> {
    text.lines()
        .next()?
        .split_whitespace()
        .find_map(|s| stable(s.strip_prefix('v').unwrap_or(s)))
}
fn environments(home: &Path, items: &mut Vec<Item>) {
    for (path, source) in [
        (".local/share/uv/tools", "uv"),
        (".local/share/pipx/venvs", "pipx"),
        (".local/pipx/venvs", "pipx"),
    ] {
        for dir in fs::read_dir(home.join(path))
            .into_iter()
            .flatten()
            .flatten()
            .take(128)
        {
            let p = dir.path();
            let name = dir.file_name().to_string_lossy().into_owned();
            if !exact(&p)
                || !name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
            {
                continue;
            }
            if source == "pipx" {
                if let Some(m) = read(&p.join("pipx_metadata.json"), 262144)
                    .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                {
                    if let Some(v) = m["main_package"]["package_version"]
                        .as_str()
                        .and_then(stable)
                    {
                        items.push(tracked(&name, source, &v.to_string()))
                    }
                }
            } else if p.join("uv-receipt.toml").is_file() {
                for lib in fs::read_dir(p.join("lib"))
                    .into_iter()
                    .flatten()
                    .flatten()
                    .take(8)
                {
                    let prefix = format!("{}-", name.replace('-', "_"));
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
                        items.push(tracked(&name, source, &v.to_string()));
                        break;
                    }
                }
            }
        }
    }
}
pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    environments(home, items);
    if let Some(data) = read(&home.join(".cargo/.crates2.json"), 2097152)
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
    {
        if let Some(installs) = data["installs"].as_object() {
            for (key, info) in installs.iter().take(256) {
                let mut parts = key.split_whitespace();
                let (Some(name), Some(v)) = (parts.next(), parts.next().and_then(stable)) else {
                    continue;
                };
                if name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
                    && info["bins"].as_array().is_some_and(|bins| {
                        bins.iter().filter_map(Value::as_str).any(|bin| {
                            bin.bytes()
                                .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
                                && home.join(".cargo/bin").join(bin).is_file()
                        })
                    })
                {
                    items.push(tracked(name, "Cargo", &v.to_string()))
                }
            }
        }
    }
    let mut errors = vec![];
    if let Some(row) = items
        .iter_mut()
        .find(|r| r.name == "NVM" && r.source != "NVM")
    {
        check(row, "nvm-sh/nvm", &mut errors)
    }
    for (name, path, repo) in [
        ("Supabase CLI", ".local/bin/supabase", "supabase/cli"),
        (
            "cloudflared",
            ".local/bin/cloudflared",
            "cloudflare/cloudflared",
        ),
        ("uv", ".local/bin/uv", "astral-sh/uv"),
        ("Deno", ".deno/bin/deno", "denoland/deno"),
        ("Bun", ".bun/bin/bun", "oven-sh/bun"),
    ] {
        let bin = home.join(path);
        if !exact(&bin) || !bin.is_file() {
            continue;
        }
        let mut c = clean(&bin, Path::new("/"));
        c.env("NO_UPDATE_NOTIFIER", "1")
            .env("DENO_NO_UPDATE_CHECK", "1")
            .env("DO_NOT_TRACK", "1")
            .arg("--version");
        match run(c, 4).ok().and_then(|s| version(&s)) {
            Some(v) => {
                let mut row = tracked(name, "~/.local/bin", &v.to_string());
                row.source = match name {
                    "Bun" | "Deno" => "Native",
                    _ => "~/.local/bin",
                }
                .into();
                check(&mut row, repo, &mut errors);
                items.push(row)
            }
            None => errors.push(local_format!(
                "{name} sürümü okunamadı.",
                "Could not read {name} version."
            )),
        }
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn isolated_inventory_and_release_validation() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;
        let tool = h.join(".local/share/uv/tools/serena-agent");
        fs::create_dir_all(tool.join("lib/python3.13/site-packages/serena_agent-2.1.0.dist-info"))
            .unwrap();
        fs::write(tool.join("uv-receipt.toml"), "").unwrap();
        let mut items = vec![];
        scan(h, &mut items).unwrap();
        assert_eq!(items[0].current, "2.1.0");
        assert!(items[0].apply.is_none());
        assert_eq!(
            version("cloudflared version 2026.12.0 (built)")
                .unwrap()
                .major,
            2026
        );
        assert!(version("1.2.3;id").is_none());
        fixture(
            "https://api.github.com/repos/test/tool/releases/latest",
            r#"{"prerelease":true,"draft":false,"tag_name":"v3.0.0"}"#,
        );
        assert!(latest("test/tool").is_err());
    }
}
