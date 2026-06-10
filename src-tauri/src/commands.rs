use std::io::Read;
use std::process::Stdio;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::powershell::{hidden_command, json_as_array, run_powershell};
use crate::winget::{parse_upgrade_table, WingetPackage};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub line: String,
    pub kind: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WindowsUpdateItem {
    pub title: String,
    pub kb: String,
    pub size_mb: f64,
    pub severity: String,
    pub mandatory: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub driver_version: String,
    pub driver_date: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub os_name: String,
    pub os_version: String,
    pub build: String,
    pub computer_name: String,
    pub last_boot: String,
}

const WINGET_COMMON_ARGS: &[&str] = &[
    "--accept-source-agreements",
    "--disable-interactivity",
];

#[tauri::command]
pub async fn winget_version() -> Result<String, String> {
    let out = hidden_command("winget")
        .arg("--version")
        .output()
        .map_err(|e| format!("winget bulunamadı: {e}"))?;
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
pub async fn winget_list_upgrades() -> Result<Vec<WingetPackage>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = hidden_command("winget")
            .args(["upgrade", "--include-unknown"])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| {
                format!("winget çalıştırılamadı: {e}. App Installer'ın kurulu olduğundan emin olun.")
            })?;
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        Ok(parse_upgrade_table(&text))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// `ids` boşsa `winget upgrade --all` çalışır; doluysa her paket sırayla
/// güncellenir. Çıktı satır satır `update-log` olayıyla arayüze akar.
#[tauri::command]
pub async fn winget_upgrade(app: AppHandle, ids: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut all_ok = true;
        if ids.is_empty() {
            all_ok = stream_winget(&app, &["upgrade", "--all"])?;
        } else {
            for id in &ids {
                emit(&app, format!("— {id} —"), "info");
                let ok = stream_winget(&app, &["upgrade", "--exact", "--id", id])?;
                all_ok = all_ok && ok;
            }
        }
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn emit(app: &AppHandle, line: String, kind: &str) {
    let _ = app.emit(
        "update-log",
        LogLine {
            line,
            kind: kind.to_string(),
        },
    );
}

fn stream_winget(app: &AppHandle, args: &[&str]) -> Result<bool, String> {
    let mut child = hidden_command("winget")
        .args(args)
        .args([
            "--silent",
            "--accept-package-agreements",
            "--include-unknown",
        ])
        .args(WINGET_COMMON_ARGS)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("winget başlatılamadı: {e}"))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "winget çıktısı okunamadı".to_string())?;

    // winget ilerlemeyi \r ile aynı satıra yazar; \r ve \n'i satır sonu sayarak
    // her parçayı ayrı olay olarak yayınlarız. Spinner (Braille) karakterleri ayıklanır.
    let mut buf: Vec<u8> = Vec::new();
    let mut last_emitted = String::new();
    for byte in stdout.bytes() {
        let b = byte.map_err(|e| format!("winget çıktısı okunamadı: {e}"))?;
        if b == b'\n' || b == b'\r' {
            flush_line(app, &mut buf, &mut last_emitted);
        } else {
            buf.push(b);
        }
    }
    flush_line(app, &mut buf, &mut last_emitted);

    let status = child
        .wait()
        .map_err(|e| format!("winget beklenirken hata: {e}"))?;

    if !status.success() {
        let mut err = String::new();
        if let Some(mut stderr) = child.stderr.take() {
            let _ = stderr.read_to_string(&mut err);
        }
        let err = err.trim();
        if !err.is_empty() {
            emit(app, err.to_string(), "error");
        }
    }
    Ok(status.success())
}

fn flush_line(app: &AppHandle, buf: &mut Vec<u8>, last_emitted: &mut String) {
    if buf.is_empty() {
        return;
    }
    let raw = String::from_utf8_lossy(buf).to_string();
    buf.clear();
    let clean: String = raw
        .chars()
        .filter(|c| !('\u{2800}'..='\u{28FF}').contains(c) && !c.is_control())
        .collect();
    let clean = clean.trim().to_string();
    if clean.is_empty() || clean == *last_emitted {
        return;
    }
    *last_emitted = clean.clone();
    let kind = if clean.contains('%') || clean.contains('█') || clean.contains('▒') {
        "progress"
    } else {
        "info"
    };
    emit(app, clean, kind);
}

#[tauri::command]
pub async fn windows_updates_scan() -> Result<Vec<WindowsUpdateItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$session = New-Object -ComObject Microsoft.Update.Session
$searcher = $session.CreateUpdateSearcher()
$result = $searcher.Search("IsInstalled=0 and IsHidden=0")
$items = @($result.Updates | ForEach-Object {
    [pscustomobject]@{
        Title = $_.Title
        KB = ($_.KBArticleIDs -join ',')
        SizeMb = [math]::Round($_.MaxDownloadSize / 1MB, 1)
        Severity = "$($_.MsrcSeverity)"
        Mandatory = [bool]$_.IsMandatory
    }
})
ConvertTo-Json -InputObject $items -Compress
"#;
        let out = run_powershell(script)?;
        if out.is_empty() {
            return Ok(Vec::new());
        }
        let value: serde_json::Value =
            serde_json::from_str(&out).map_err(|e| format!("Tarama sonucu çözümlenemedi: {e}"))?;
        let items = json_as_array(value)
            .into_iter()
            .map(|v| WindowsUpdateItem {
                title: v["Title"].as_str().unwrap_or_default().to_string(),
                kb: v["KB"].as_str().unwrap_or_default().to_string(),
                size_mb: v["SizeMb"].as_f64().unwrap_or(0.0),
                severity: v["Severity"].as_str().unwrap_or_default().to_string(),
                mandatory: v["Mandatory"].as_bool().unwrap_or(false),
            })
            .collect();
        Ok(items)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Windows Update yüklemesini USO istemcisi üzerinden tetikler.
/// Ayrıntılı ilerleme Windows Ayarlar ekranından izlenir.
#[tauri::command]
pub async fn windows_update_start_install() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(|| {
        for phase in ["StartScan", "StartDownload", "StartInstall"] {
            hidden_command("UsoClient")
                .arg(phase)
                .status()
                .map_err(|e| format!("UsoClient çalıştırılamadı: {e}"))?;
        }
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_windows_update_settings() -> Result<(), String> {
    hidden_command("cmd")
        .args(["/C", "start", "ms-settings:windowsupdate"])
        .status()
        .map_err(|e| format!("Ayarlar açılamadı: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn gpu_info() -> Result<Vec<GpuInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
    [pscustomobject]@{
        Name = $_.Name
        DriverVersion = "$($_.DriverVersion)"
        DriverDate = if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }
    }
})
ConvertTo-Json -InputObject $gpus -Compress
"#;
        let out = run_powershell(script)?;
        if out.is_empty() {
            return Ok(Vec::new());
        }
        let value: serde_json::Value =
            serde_json::from_str(&out).map_err(|e| format!("GPU bilgisi çözümlenemedi: {e}"))?;
        Ok(json_as_array(value)
            .into_iter()
            .map(|v| GpuInfo {
                name: v["Name"].as_str().unwrap_or_default().to_string(),
                driver_version: v["DriverVersion"].as_str().unwrap_or_default().to_string(),
                driver_date: v["DriverDate"].as_str().unwrap_or_default().to_string(),
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn system_info() -> Result<SystemInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$os = Get-CimInstance Win32_OperatingSystem
[pscustomobject]@{
    OsName = $os.Caption
    OsVersion = "$($os.Version)"
    Build = "$($os.BuildNumber)"
    ComputerName = $env:COMPUTERNAME
    LastBoot = $os.LastBootUpTime.ToString('yyyy-MM-dd HH:mm')
} | ConvertTo-Json -Compress
"#;
        let out = run_powershell(script)?;
        let v: serde_json::Value =
            serde_json::from_str(&out).map_err(|e| format!("Sistem bilgisi çözümlenemedi: {e}"))?;
        Ok(SystemInfo {
            os_name: v["OsName"].as_str().unwrap_or_default().to_string(),
            os_version: v["OsVersion"].as_str().unwrap_or_default().to_string(),
            build: v["Build"].as_str().unwrap_or_default().to_string(),
            computer_name: v["ComputerName"].as_str().unwrap_or_default().to_string(),
            last_boot: v["LastBoot"].as_str().unwrap_or_default().to_string(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
