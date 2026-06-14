//! `npm outdated -g --depth=0 --json` çıktısını ayrıştırır.
//!
//! Örnek çıktı:
//! ```json
//! {
//!   "typescript": { "current": "5.0.4", "wanted": "5.0.4", "latest": "5.4.5", "location": "..." },
//!   "npm": { "current": "9.6.7", "wanted": "9.6.7", "latest": "10.5.2" }
//! }
//! ```
//! Boş obje `{}` = güncellenebilir paket yok.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NpmPackage {
    pub name: String,
    pub current: String,
    pub wanted: String,
    pub latest: String,
}

/// `npm outdated -g --json` çıktısını `NpmPackage` listesine çevirir.
///
/// Boş veya geçersiz JSON → boş vektör. `npm outdated` güncellenebilir paket
/// yoksa exit code 1 döndürür ama stdout yine de geçerli JSON içerir (genelde
/// `{}`).
pub fn parse_npm_outdated(text: &str) -> Vec<NpmPackage> {
    let text = text.trim();
    if text.is_empty() {
        return Vec::new();
    }
    let value: serde_json::Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let obj = match value.as_object() {
        Some(o) => o,
        None => return Vec::new(),
    };
    obj.iter()
        .map(|(name, info)| NpmPackage {
            name: name.clone(),
            current: item_str(item_get(item_root(info), "current")),
            wanted: item_str(item_get(item_root(info), "wanted")),
            latest: item_str(item_get(item_root(info), "latest")),
        })
        .collect()
}

fn item_root<'a>(item: &'a serde_json::Value) -> &'a serde_json::Value {
    item
}

fn item_get<'a>(item: &'a serde_json::Value, key: &str) -> Option<&'a serde_json::Value> {
    item.get(key)
}

fn item_str(v: Option<&serde_json::Value>) -> String {
    v.and_then(|val| val.as_str())
        .unwrap_or_default()
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_typical_output() {
        let json = r#"{
  "typescript": { "current": "5.0.4", "wanted": "5.0.4", "latest": "5.4.5", "location": "global" },
  "npm": { "current": "9.6.7", "wanted": "9.6.7", "latest": "10.5.2" }
}"#;
        let pkgs = parse_npm_outdated(json);
        assert_eq!(pkgs.len(), 2);

        // serde_json::Map anahtarları sıralı (BTreeMap) döner; npm çıktısının
        // anahtar sırası rastgele olduğu için sıraya güvenmeyip isimle bul.
        let ts = pkgs
            .iter()
            .find(|p| p.name == "typescript")
            .expect("typescript paketi eksik");
        assert_eq!(ts.current, "5.0.4");
        assert_eq!(ts.latest, "5.4.5");

        let npm = pkgs
            .iter()
            .find(|p| p.name == "npm")
            .expect("npm paketi eksik");
        assert_eq!(npm.current, "9.6.7");
        assert_eq!(npm.latest, "10.5.2");
    }

    #[test]
    fn handles_empty_object() {
        assert!(parse_npm_outdated("{}").is_empty());
    }

    #[test]
    fn handles_empty_string() {
        assert!(parse_npm_outdated("").is_empty());
    }

    #[test]
    fn handles_invalid_json() {
        assert!(parse_npm_outdated("not json").is_empty());
        assert!(parse_npm_outdated("npm err! something").is_empty());
    }

    #[test]
    fn handles_missing_fields() {
        // bazı paketlerde current olmayabilir (manuel kurulmuş)
        let json = r#"{ "foo": { "latest": "2.0.0" } }"#;
        let pkgs = parse_npm_outdated(json);
        assert_eq!(pkgs.len(), 1);
        assert_eq!(pkgs[0].name, "foo");
        assert_eq!(pkgs[0].current, "");
        assert_eq!(pkgs[0].wanted, "");
        assert_eq!(pkgs[0].latest, "2.0.0");
    }
}
