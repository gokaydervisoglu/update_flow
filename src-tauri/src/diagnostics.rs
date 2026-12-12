//! Yalnız sabit anahtar ve durumlar dışa aktarılır. İstemci dosya yolu veremez.
use serde::{Deserialize, Serialize};
use std::{
    fs::OpenOptions,
    io::Write,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
enum Status {
    Ok,
    Failed,
    Unknown,
    Busy,
    Missing,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Snapshot {
    packages: Status,
    secondary: Status,
    system: Status,
    preferences: Status,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Report {
    timestamp: u64,
    snapshot: Snapshot,
    #[cfg(target_os = "linux")]
    helper: Status,
    #[cfg(target_os = "linux")]
    worker: Status,
    #[cfg(target_os = "linux")]
    systemd: Status,
    #[cfg(target_os = "linux")]
    snap: Status,
    #[cfg(windows)]
    winget: Status,
}

#[cfg(target_os = "linux")]
fn file_status(path: impl AsRef<Path>, executable: bool) -> Status {
    use std::os::unix::fs::MetadataExt;
    match std::fs::symlink_metadata(path) {
        Ok(m)
            if m.is_file()
                && m.uid() == 0
                && m.mode() & 0o022 == 0
                && (!executable || m.mode() & 0o111 != 0) =>
        {
            Status::Ok
        }
        Ok(_) => Status::Failed,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Status::Missing,
        Err(_) => Status::Unknown,
    }
}

// Ubuntu, snap komutunu doğrudan snapd ikilisine bağlayabilir.
// Yetkili UpdateFlow dosyaları için bağlantı kabul etme.
#[cfg(target_os = "linux")]
fn snap_status(path: &Path, expected: &Path) -> Status {
    if path.is_symlink() {
        if !path.canonicalize().is_ok_and(|target| target == expected) {
            return Status::Failed;
        }
        return file_status(expected, true);
    }
    file_status(path, true)
}

#[tauri::command]
pub async fn diagnostics(snapshot: Snapshot) -> Result<Report, String> {
    Ok(Report {
        timestamp: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| crate::local("Sistem saati okunamadı.", "Could not read system clock."))?
            .as_secs(),
        snapshot,
        #[cfg(target_os = "linux")]
        helper: file_status("/usr/share/updateflow/updateflow-helper", true),
        #[cfg(target_os = "linux")]
        worker: file_status("/usr/share/updateflow/updateflow-worker", false),
        #[cfg(target_os = "linux")]
        systemd: if Path::new("/run/systemd/system").is_dir() {
            file_status("/usr/bin/systemd-run", true)
        } else {
            Status::Missing
        },
        #[cfg(target_os = "linux")]
        snap: snap_status(
            Path::new("/usr/bin/snap"),
            Path::new("/usr/lib/snapd/snapd"),
        ),
        #[cfg(windows)]
        winget: if crate::commands::winget_version().await.is_ok() {
            Status::Ok
        } else {
            Status::Failed
        },
    })
}

fn save(dir: &Path, report: &Report) -> Result<String, String> {
    let name = format!("UpdateFlow-{}.json", report.timestamp);
    let path = dir.join(&name);
    let body = serde_json::json!({
        "schema": 1, "version": env!("CARGO_PKG_VERSION"),
        "platform": std::env::consts::OS, "arch": std::env::consts::ARCH,
        "checks": report
    });
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&path).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => crate::local(
            "Bu rapor zaten kaydedildi. Yeni tanı çalıştırın.",
            "Report already saved. Run diagnostics again.",
        ),
        _ => crate::local(
            "İndirilenler klasöründe dosya oluşturulamadı.",
            "Could not create file in Downloads.",
        ),
    })?;
    if file
        .write_all(body.to_string().as_bytes())
        .and_then(|_| file.sync_all())
        .is_err()
    {
        let _ = std::fs::remove_file(path);
        return Err(crate::local("Rapor yazılamadı.", "Could not write report.").into());
    }
    Ok(name)
}

#[tauri::command]
pub async fn export_diagnostics(report: Report) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save(
            &dirs::download_dir().ok_or(crate::local(
                "İndirilenler klasörü bulunamadı.",
                "Downloads folder not found.",
            ))?,
            &report,
        )
    })
    .await
    .map_err(|_| crate::local("Rapor kaydedilemedi.", "Could not save report."))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_private_or_arbitrary_data() {
        let mut data = serde_json::json!({"packages":"ok","secondary":"unknown","system":"busy","preferences":"ok"});
        assert!(serde_json::from_value::<Snapshot>(data.clone()).is_ok());
        data["logs"] = "private".into();
        assert!(serde_json::from_value::<Snapshot>(data).is_err());
        assert!(serde_json::from_str::<Status>(r#""/home/demo""#).is_err());
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn snap_link_checks_the_expected_binary_only() {
        let dir = std::env::temp_dir().join(format!("uf-snap-link-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let link = dir.join("snap");
        let target = Path::new("/usr/bin/true");
        std::os::unix::fs::symlink(target, &link).unwrap();
        assert!(matches!(snap_status(&link, target), Status::Ok));
        assert!(matches!(
            snap_status(&link, Path::new("/usr/lib/snapd/snapd")),
            Status::Failed
        ));
        assert!(matches!(file_status(&link, true), Status::Failed));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn exports_once_without_paths() {
        let dir = std::env::temp_dir().join(format!("uf-report-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let report = Report {
            timestamp: 42,
            helper: Status::Failed,
            worker: Status::Missing,
            systemd: Status::Ok,
            snap: Status::Unknown,
            snapshot: Snapshot {
                packages: Status::Busy,
                secondary: Status::Ok,
                system: Status::Ok,
                preferences: Status::Unknown,
            },
        };
        let path = dir.join(save(&dir, &report).unwrap());
        assert!(save(&dir, &report).is_err());
        let text = std::fs::read_to_string(path).unwrap();
        assert!(!text.contains('/'));
        let json: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(json["checks"]["snapshot"]["packages"], "busy");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
