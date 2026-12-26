use super::{support::*, *};
use serde_json::Value;
use std::fs;

fn add(items: &mut Vec<Item>, name: &str, source: &str, v: &str) {
    if stable(v).is_some() {
        let mut row = Item::new(name, source, v);
        row.note = crate::local(
            "Yerel envanter · Uzak sürüm kontrol edilmedi.",
            "Local inventory · Remote version not checked.",
        )
        .into();
        items.push(row);
    }
}
pub fn scan(home: &Path, items: &mut Vec<Item>) -> Result<()> {
    let flutter = home.join("flutter/bin/cache/flutter.version.json");
    if let Some(data) = read(&flutter, 65536) {
        if let Ok(m) = serde_json::from_str::<Value>(&data) {
            for (name, key) in [("Flutter", "flutterVersion"), ("Dart", "dartSdkVersion")] {
                if let Some(v) = m[key].as_str() {
                    add(items, name, "Flutter SDK", v);
                    if let Some(last) = items.last_mut() {
                        if last.name == name && last.source == "Flutter SDK" {
                            last.skip_key = format!("dev:flutter:{}", name.to_ascii_lowercase());
                        }
                    }
                }
            }
        }
    }
    for e in fs::read_dir(home.join(".local/share/uv/python"))
        .into_iter()
        .flatten()
        .flatten()
    {
        let p = e.path();
        if !exact(&p) || !p.join("bin/python3").is_file() {
            continue;
        }
        if let Some(v) = e
            .file_name()
            .to_str()
            .and_then(|s| s.strip_prefix("cpython-"))
            .and_then(|s| s.split('-').next())
        {
            add(items, "Python", "uv", v);
            if let Some(last) = items.last_mut() {
                if last.name == "Python" && last.source == "uv" {
                    last.skip_key = format!("dev:uv:python:{v}");
                }
            }
        }
    }
    for e in fs::read_dir(home.join(".rustup/toolchains"))
        .into_iter()
        .flatten()
        .flatten()
    {
        let p = e.path();
        if !exact(&p) || !p.join("bin/rustc").is_file() {
            continue;
        }
        if let Some(data) = read(
            &p.join("lib/rustlib/multirust-channel-manifest.toml"),
            8 * 1024 * 1024,
        ) {
            if let Some(v) = data
                .split_once("[pkg.rustc]")
                .and_then(|(_, s)| s.trim_start().strip_prefix("version = \""))
                .and_then(|s| s.split_whitespace().next())
            {
                let channel = e.file_name();
                let source = if channel.to_string_lossy().starts_with("stable-") {
                    "rustup · stable"
                } else {
                    "rustup"
                };
                if stable(v).is_some() {
                    add(items, "Rust", source, v);
                    let last = items.last_mut().unwrap();
                    last.runtime = channel.to_string_lossy().into_owned();
                    last.skip_key = format!("dev:rustup:{}", last.runtime);
                }
            }
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inventory_only() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let mut items = vec![];
        scan(&tmp.0, &mut items).unwrap();
        assert!(items.is_empty());
        let p = tmp.0.join("flutter/bin/cache");
        fs::create_dir_all(&p).unwrap();
        fs::write(
            p.join("flutter.version.json"),
            r#"{"flutterVersion":"3.41.5","dartSdkVersion":"3.11.3"}"#,
        )
        .unwrap();
        scan(&tmp.0, &mut items).unwrap();
        assert_eq!(items.len(), 2);
        assert!(items.iter().all(|i| i.apply.is_none()));
    }
}
