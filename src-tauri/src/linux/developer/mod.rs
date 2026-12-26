//! Kullanıcı araçları. IPC'den komut, yol veya sürüm kabul edilmez.
use semver::Version;
use serde::Serialize;
use std::{
    path::Path,
    sync::Mutex,
    time::{Duration, Instant},
};

type Result<T> = std::result::Result<T, String>;
type Provider = fn(&Path, &mut Vec<Item>) -> Result<()>;
type Apply = fn(&Path, &Item) -> Result<String>;
mod ai_tools;
mod claude;
mod inventory;
mod launchers;
mod npm;
mod nvm;
mod removal;
mod sdk;
mod standalone;
mod support;
pub mod versions;
const PROVIDERS: &[(&str, Provider)] = &[
    ("NVM", nvm::scan),
    ("npm", npm::scan),
    ("Claude Code", claude::scan),
    ("CLI", inventory::scan),
    ("Flutter", sdk::flutter),
    ("Rust", sdk::rust),
    ("CLI", standalone::scan),
    ("AI CLI", ai_tools::scan),
];

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum NodeAction {
    SetDefault,
    InstallMajor,
    Remove,
}

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    id: String,
    name: String,
    source: String,
    current: String,
    target: String,
    channel: String,
    change: String,
    security: bool,
    advisory: Option<String>,
    note: String,
    command: String,
    single: bool,
    node_action: Option<NodeAction>,
    is_default: bool,
    checked: bool,
    check_failed: bool,
    target_installed: bool,
    automatic: Option<bool>,
    category: String,
    active: bool,
    launchers: Vec<String>,
    install_path: String,
    skip_key: String,
    #[serde(skip)]
    target_packages: std::collections::BTreeMap<String, String>,
    #[serde(skip)]
    runtime: String,
    #[serde(skip)]
    runtime_prefix: std::path::PathBuf,
    #[serde(skip)]
    package_manager: String,
    #[serde(skip)]
    bin_names: Vec<String>,
    #[serde(skip)]
    packages: std::collections::BTreeMap<String, String>,
    #[serde(skip)]
    apply: Option<Apply>,
}
impl Item {
    fn new(name: &str, source: &str, current: &str) -> Self {
        Self {
            name: name.into(),
            source: source.into(),
            current: current.into(),
            ..Self::default()
        }
    }
    fn candidate(&mut self, v: &Version) {
        let Some(old) = stable(&self.current) else {
            return;
        };
        self.checked = true;
        if v <= &old {
            return;
        }
        self.target = v.to_string();
        self.change = if v.major != old.major {
            "Major"
        } else if v.minor != old.minor {
            if old.major == 0 {
                "Minor (0.x)"
            } else {
                "Minor"
            }
        } else {
            "Patch"
        }
        .into();
        self.single = v.major != old.major;
    }
}

fn stable(s: &str) -> Option<Version> {
    let v = Version::parse(s).ok()?;
    (v.pre.is_empty() && v.build.is_empty()).then_some(v)
}

#[derive(Default, Serialize)]
pub struct Report {
    items: Vec<Item>,
    errors: Vec<String>,
}
fn collect(home: &Path, providers: &[(&str, Provider)], generation: u64) -> Report {
    let mut report = Report::default();
    for (name, scan) in providers {
        if let Err(e) = scan(home, &mut report.items) {
            report.errors.push(format!("{name} · {e}"));
        }
    }
    launchers::annotate(home, &mut report.items);
    for (i, row) in report.items.iter_mut().enumerate() {
        if row.category.is_empty() {
            row.category = if row.source == "NVM"
                || row.source == "Flutter SDK"
                || row.source.starts_with("rustup")
                || (row.source == "uv" && row.name == "Python")
            {
                "runtime"
            } else {
                "cli"
            }
            .into();
        }
        if row.skip_key.is_empty() {
            row.skip_key = format!(
                "dev:{}:{}",
                row.source.to_ascii_lowercase(),
                row.name.to_ascii_lowercase()
            );
        }
        row.id = format!("{generation}-{i}");
    }
    report
}
#[derive(Default)]
struct Session {
    generation: u64,
    plan: Option<(Instant, Vec<Item>)>,
}
static SESSION: Mutex<Session> = Mutex::new(Session {
    generation: 0,
    plan: None,
});

#[tauri::command]
pub async fn developer_scan() -> Result<Report> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut session = SESSION
            .try_lock()
            .map_err(|_| crate::local("Devam eden işlem var.", "An operation is in progress."))?;
        session.generation += 1;
        let report = collect(
            &dirs::home_dir().ok_or(crate::local(
                "Ev dizini bulunamadı.",
                "Home directory not found.",
            ))?,
            PROVIDERS,
            session.generation,
        );
        session.plan = Some((Instant::now(), report.items.clone()));
        Ok(report)
    })
    .await
    .map_err(|_| crate::local("Tarama tamamlanamadı.", "Could not complete scan."))?
}

fn selection<'a>(items: &'a [Item], ids: &[String], risk: bool) -> Result<Vec<&'a Item>> {
    if ids.is_empty() || ids.len() > items.len() {
        return Err(crate::local("Geçersiz seçim.", "Invalid selection.").into());
    }
    let mut rows = vec![];
    for id in ids {
        let row = items
            .iter()
            .find(|r| r.id == *id && r.apply.is_some())
            .ok_or(crate::local(
                "Plan değişti. Yeniden tarayın.",
                "Plan changed. Rescan.",
            ))?;
        if (row.single && (!risk || ids.len() != 1)) || rows.iter().any(|r: &&Item| r.id == *id) {
            return Err(
                crate::local("Ayrı onay gerekiyor.", "Separate confirmation required.").into(),
            );
        }
        rows.push(row);
    }
    Ok(rows)
}

#[tauri::command]
pub async fn review_removal(id: String) -> Result<Item> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut session = SESSION
            .try_lock()
            .map_err(|_| crate::local("İşlem sürüyor.", "Operation in progress."))?;
        let (time, items) = session
            .plan
            .as_mut()
            .ok_or(crate::local("Yeniden tarayın.", "Rescan."))?;
        if time.elapsed() > Duration::from_secs(300) {
            return Err(crate::local("Yeniden tarayın.", "Rescan.").into());
        }
        let source = items
            .iter()
            .find(|r| {
                r.id == id && r.source == "NVM" && r.target_installed && r.node_action.is_none()
            })
            .ok_or(crate::local("Geçersiz seçim.", "Invalid selection."))?;
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory unavailable.",
        ))?;
        let review = removal::review(&home, source)?;
        items.retain(|r| r.node_action != Some(NodeAction::Remove));
        if review.apply.is_some() {
            items.push(review.clone())
        }
        Ok(review)
    })
    .await
    .map_err(|_| crate::local("Kontrol başarısız.", "Check failed."))?
}

#[tauri::command]
pub async fn developer_update(
    ids: Vec<String>,
    risk: bool,
    removal_confirmation: Option<String>,
) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut session = SESSION
            .try_lock()
            .map_err(|_| crate::local("Devam eden işlem var.", "An operation is in progress."))?;
        let (time, items) = session
            .plan
            .take()
            .ok_or(crate::local("Yeniden tarayın.", "Rescan."))?;
        if time.elapsed() > Duration::from_secs(300) {
            return Err(crate::local(
                "Planın süresi doldu. Yeniden tarayın.",
                "Plan expired. Rescan.",
            )
            .into());
        }
        let rows = selection(&items, &ids, risk)?;
        if rows
            .iter()
            .any(|r| r.node_action == Some(NodeAction::Remove))
            && (rows.len() != 1
                || !risk
                || removal_confirmation.as_deref() != Some(rows[0].current.as_str()))
        {
            return Err(
                crate::local("Kaldırma onayı eksik.", "Removal confirmation required.").into(),
            );
        }
        // Kullanıcı araçları yükseltilmiş bir oturumda çalıştırılamaz.
        let mut id = support::clean(Path::new("/usr/bin/id"), Path::new("/"));
        id.arg("-u");
        let uid = support::run(id, 3)?;
        if !matches!(uid.trim().parse::<u32>(), Ok(1..)) {
            return Err(crate::local(
                "Geliştirici araçları root olarak çalıştırılamaz.",
                "Developer tools cannot run as root.",
            )
            .into());
        }
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        apply_selection(&home, rows)
    })
    .await
    .map_err(|_| crate::local("İşlem doğrulanamadı.", "Could not verify operation."))?
}

// APT ve Snap hizmetlerinden farklı olarak bu adımlar uygulama sürecine
// bağlıdır. Doğrulama dahil tüm sıra boyunca kapatma onayı iste.
fn apply_selection(home: &Path, rows: Vec<&Item>) -> Result<Vec<String>> {
    let _guard = crate::process::OpGuard::enter()?;
    let mut results = vec![];
    for row in rows {
        let apply = row.apply.ok_or(crate::local(
            "İşlem desteklenmiyor.",
            "Operation unsupported.",
        ))?;
        match apply(home, row) {
            Ok(msg) => results.push(format!("{} · {} — {msg}", row.name, row.source)),
            Err(e) => {
                results.push(local_format!(
                    "{} · {} — {e} Kalan işlemler başlatılmadı.",
                    "{} · {} — {e} Remaining operations were not started.",
                    row.name,
                    row.source
                ));
                return Err(results.join("\n"));
            }
        }
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn developer_updates_guard_close_and_stop_after_failure() {
        let _lock = crate::process::GUARD_TEST.lock().unwrap();
        let before = crate::process::active_ops();
        let mut row = Item::new("demo", "npm", "1.0.0");
        row.apply = Some(|_, _| {
            assert!(crate::process::active_ops() > 0);
            Ok("doğrulandı".into())
        });
        let mut failed = row.clone();
        failed.apply = Some(|_, _| {
            assert!(crate::process::active_ops() > 0);
            Err("doğrulanamadı".into())
        });
        let mut never = row.clone();
        never.apply = Some(|_, _| panic!("hata sonrası yeni işlem başladı"));
        let home = Path::new("/");
        assert!(apply_selection(home, vec![&row]).is_ok());
        assert_eq!(crate::process::active_ops(), before);
        let error = apply_selection(home, vec![&row, &failed, &never]).unwrap_err();
        assert!(error.contains("doğrulandı") && error.contains("doğrulanamadı"));
        assert_eq!(crate::process::active_ops(), before);
    }

    #[test]
    fn independent_sources() {
        let r = collect(
            Path::new("/"),
            &[
                ("a", |_, _| Err("Ağ".into())),
                ("b", |_, v| {
                    v.push(Item::new("B", "b", "1.0.0"));
                    Ok(())
                }),
            ],
            1,
        );
        assert_eq!(r.errors.len(), 1);
        assert_eq!(r.items.len(), 1);
        assert!(collect(Path::new("/"), &[], 2).items.is_empty());
    }
    #[test]
    fn batch_never_accepts_individual_or_repeated_plans() {
        let mut one = Item::new("Claude Code", "Native", "2.1.0");
        one.id = "1-0".into();
        one.apply = Some(|_, _| Ok(String::new()));
        let mut two = one.clone();
        two.id = "1-1".into();
        two.single = true;
        let items = [one, two];
        for ids in [["1-0", "1-1"], ["1-0", "1-0"], ["1-0", "0-1"]] {
            assert!(selection(&items, &ids.map(String::from), true).is_err());
        }
        assert!(selection(&items, &["1-1".into()], true).is_ok());
    }
    #[test]
    fn risk_and_selection() {
        for (old, new, single, change) in [
            ("0.1.0", "0.2.0", false, "Minor (0.x)"),
            ("0.1.0", "0.1.1", false, "Patch"),
            ("1.0.0", "2.0.0", true, "Major"),
            ("1.1.0", "1.2.0", false, "Minor"),
        ] {
            let mut r = Item::new("x", "npm", old);
            r.candidate(&stable(new).unwrap());
            r.apply = Some(|_, _| Ok(String::new()));
            assert_eq!(r.single, single);
            assert_eq!(r.change, change);
            let items = [r];
            assert_eq!(selection(&items, &[String::new()], false).is_err(), single);
            assert!(selection(&items, &[], true).is_err());
            assert!(selection(&items, &[";id".into()], true).is_err());
        }
        assert!(stable("1.0.0-beta").is_none());
    }
}
