use std::ffi::OsStr;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::process::{
    emit, failure_message, hidden_command, run_scan, stderr_kind, OpGuard, SCAN_TIMEOUT,
};
use crate::powershell::{json_as_array, run_powershell};
use crate::winget::{
    clean_log_line, collect_winget_candidates, extract_percent, format_winget_probe_error,
    is_failed_scan, is_valid_winget_id, parse_pin_list, parse_upgrade_table, WingetPackage,
};

/// Süren güncelleme kuyruğunun paylaşılan durumu: iptal/atlama bayrakları ve
/// aktif winget alt sürecinin tanıtıcısı (zorla durdurma için).
#[derive(Default)]
pub struct UpgradeState {
    pub child: Mutex<Option<std::process::Child>>,
    pub cancel_requested: AtomicBool,
    pub force_kill: AtomicBool,
    /// Mevcut paketi atla, sıradakilere geç (cancel'dan farklı: kuyruk durmaz).
    pub skip_requested: AtomicBool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatusEvent {
    pub id: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProgressEvent {
    pub id: String,
    pub percent: u8,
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

/// Çözümlenmiş çalışan `winget` yolu. "Tekrar Dene" veya sonradan kurulumda
/// yenilenebilmesi için `OnceLock` yerine `Mutex<Option<PathBuf>>` tutulur.
static RESOLVED_WINGET: Mutex<Option<PathBuf>> = Mutex::new(None);

const WINGET_PROBE_TIMEOUT: Duration = Duration::from_secs(20);

enum ProbeFailure {
    NotFound,
    ExecFailed(String),
}

fn probe_winget(program: &OsStr) -> Result<String, ProbeFailure> {
    let mut cmd = hidden_command(program);
    cmd.arg("--version");
    match run_scan(cmd, "winget --version", WINGET_PROBE_TIMEOUT) {
        Ok(out) => {
            let ver = out.stdout.trim().to_string();
            if out.success() && !ver.is_empty() {
                Ok(ver)
            } else {
                Err(ProbeFailure::ExecFailed(failure_message("winget --version", &out)))
            }
        }
        Err(e) => {
            let path = Path::new(program);
            let exists = path.is_absolute() && path.exists();
            if exists || !e.contains("başlatılamadı") {
                Err(ProbeFailure::ExecFailed(e))
            } else {
                Err(ProbeFailure::NotFound)
            }
        }
    }
}

fn appx_winget_candidates() -> Vec<PathBuf> {
    let script = r#"Get-AppxPackage -Name Microsoft.DesktopAppInstaller -ErrorAction SilentlyContinue | ForEach-Object { $_.InstallLocation }"#;
    let Ok(out) = run_powershell(script) else {
        return Vec::new();
    };
    out.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|loc| PathBuf::from(loc).join("winget.exe"))
        .collect()
}

fn resolve_winget(force_refresh: bool) -> Result<(PathBuf, String), String> {
    if !force_refresh {
        if let Ok(guard) = RESOLVED_WINGET.lock() {
            if let Some(cached) = guard.as_ref() {
                if let Ok(ver) = probe_winget(cached.as_os_str()) {
                    return Ok((cached.clone(), ver));
                }
            }
        }
    }

    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let user_profile = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let program_files = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let mut candidates = collect_winget_candidates(
        local_app_data.as_deref(),
        user_profile.as_deref(),
        program_files.as_deref(),
    );

    let mut found_on_disk = false;
    let mut last_exec_error: Option<String> = None;

    for candidate in &candidates {
        if candidate.is_absolute() && candidate.exists() {
            found_on_disk = true;
        }
        match probe_winget(candidate.as_os_str()) {
            Ok(ver) => {
                if let Ok(mut guard) = RESOLVED_WINGET.lock() {
                    *guard = Some(candidate.clone());
                }
                return Ok((candidate.clone(), ver));
            }
            Err(ProbeFailure::ExecFailed(err)) => {
                found_on_disk = true;
                last_exec_error = Some(err);
            }
            Err(ProbeFailure::NotFound) => {}
        }
    }

    // Standart kullanıcıda Program Files\WindowsApps listeleme yetkisi olmasa bile
    // Get-AppxPackage paket yolunu döndürebilir; bu ek adayları da dene.
    for extra in appx_winget_candidates() {
        if candidates.contains(&extra) {
            continue;
        }
        if extra.exists() {
            found_on_disk = true;
        }
        match probe_winget(extra.as_os_str()) {
            Ok(ver) => {
                if let Ok(mut guard) = RESOLVED_WINGET.lock() {
                    *guard = Some(extra.clone());
                }
                return Ok((extra, ver));
            }
            Err(ProbeFailure::ExecFailed(err)) => {
                found_on_disk = true;
                last_exec_error = Some(err);
            }
            Err(ProbeFailure::NotFound) => {}
        }
        candidates.push(extra);
    }

    if let Ok(mut guard) = RESOLVED_WINGET.lock() {
        *guard = None;
    }
    Err(format_winget_probe_error(
        found_on_disk,
        last_exec_error.as_deref(),
    ))
}

fn winget_command() -> Result<Command, String> {
    if let Ok(guard) = RESOLVED_WINGET.lock() {
        if let Some(cached) = guard.as_ref() {
            return Ok(hidden_command(cached));
        }
    }
    let (path, _) = resolve_winget(false)?;
    Ok(hidden_command(path))
}

// ── Askıya alma (pin/hold) ─────────────────────────────────────────────────
//
// winget'in native `pin` komutunu sarmalar. Pin'lenen paketler `winget
// upgrade --all` tarafından otomatik olarak atlanır; bu yüzden `winget_upgrade`
// ve `stream_winget` kodu dokunulmaz. Pin kalıcılığını winget kendi saklar,
// ekstra bir veri katmanı gerekmez.

/// Bir paketi askıya alır. `winget upgrade --all` bu paketi atlar.
#[tauri::command]
pub async fn winget_pin_add(id: String) -> Result<(), String> {
    if !is_valid_winget_id(&id) {
        return Err(format!("Geçersiz paket kimliği reddedildi: {id}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = winget_command()?;
        let out = cmd
            .args(["pin", "add", "--id", &id])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| format!("winget pin add çalıştırılamadı: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("{id} askıya alınamadı.")
            } else {
                err
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Askıdaki paketi sürdürür (pin'i kaldırır).
#[tauri::command]
pub async fn winget_pin_remove(id: String) -> Result<(), String> {
    if !is_valid_winget_id(&id) {
        return Err(format!("Geçersiz paket kimliği reddedildi: {id}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = winget_command()?;
        let out = cmd
            .args(["pin", "remove", "--id", &id])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| format!("winget pin remove çalıştırılamadı: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("{id} sürdürülemiyor (pin kaldırılamadı).")
            } else {
                err
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Askıdaki (pin'li) paket ID'lerini döndürür. `winget pin` komutu eski
/// winget sürümlerinde yoksa boş vektör döner — uygulama crash olmaz.
#[tauri::command]
pub async fn winget_pin_list() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = winget_command()?;
        cmd.args(["pin", "list"]).args(WINGET_COMMON_ARGS);
        let out = run_scan(cmd, "winget pin list", SCAN_TIMEOUT)?;
        // Eski winget'te `pin` komutu yoktur: başarısızlık boş liste sayılır.
        if !out.success() {
            return Ok(Vec::new());
        }
        Ok(parse_pin_list(&out.stdout))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn winget_version() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| resolve_winget(true).map(|(_, ver)| ver))
        .await
        .map_err(|e| e.to_string())?
}

fn list_upgrades_blocking(app: &AppHandle) -> Result<Vec<WingetPackage>, String> {
    let mut cmd = winget_command()?;
    cmd.args(["upgrade", "--include-unknown"])
        .args(WINGET_COMMON_ARGS);
    let out = run_scan(cmd, "winget", SCAN_TIMEOUT)?;
    let mut pkgs = parse_upgrade_table(&out.stdout);
    // Tarama başarısız olduysa ve hiç paket çözümlenemediyse "güncel" gibi
    // gösterme; hatayı ilet. Kısmi sonuç varsa elde olan döner.
    if is_failed_scan(out.success(), &out.stderr, pkgs.len()) {
        return Err(failure_message("winget taraması", &out));
    }
    // Kalıcı atlama listesindeki paketleri ele (kullanıcı bunları gizledi).
    let (skipped, warning) = crate::skip_list::ids();
    if let Some(warning) = warning {
        emit(app, warning, "error");
    }
    pkgs.retain(|p| !skipped.contains(&p.id));
    // Her pakete publisher bazlı Lucide icon adı çözümle.
    for pkg in &mut pkgs {
        let publisher = pkg.id.split('.').next().unwrap_or("");
        pkg.icon_path = crate::icons::resolve_icon(&pkg.id, publisher);
    }
    Ok(pkgs)
}

#[tauri::command]
pub async fn winget_list_upgrades(app: AppHandle) -> Result<Vec<WingetPackage>, String> {
    tauri::async_runtime::spawn_blocking(move || list_upgrades_blocking(&app))
        .await
        .map_err(|e| e.to_string())?
}

/// Paketi kalıcı atlama listesine ekler. Yazma hatası ve okuma uyarısı günlüğe düşer;
/// liste sıfırlandıysa kullanıcı bunu görür.
fn add_to_skip_list(app: &AppHandle, id: &str, name: &str, reason: &str) {
    match crate::skip_list::add(id, name, reason) {
        Ok(Some(warning)) => emit(app, warning, "error"),
        Ok(None) => {}
        Err(e) => emit(app, format!("Atlama listesine eklenemedi: {e}"), "error"),
    }
}

/// Paketleri sırayla günceller; `ids` boşsa önce liste alınıp tamamı kuyruğa
/// konur. Sıralı çalışmak, paket başına `update-status` / `update-progress`
/// olayları yayınlamayı ve kuyruğun iptalini mümkün kılar.
#[tauri::command]
pub async fn winget_upgrade(app: AppHandle, ids: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        for id in &ids {
            if !is_valid_winget_id(id) {
                return Err(format!("Geçersiz paket kimliği reddedildi: {id}"));
            }
        }
        // Kuyruk boyunca bir güncelleme sürüyor sayılır (kapatma onayı için).
        let _guard = OpGuard::enter();
        let state = app.state::<UpgradeState>();
        let state = state.inner();
        state.cancel_requested.store(false, Ordering::SeqCst);
        state.force_kill.store(false, Ordering::SeqCst);
        state.skip_requested.store(false, Ordering::SeqCst);

        // ID → name haritası (otomatik pin için paket adı gerekli).
        let all_pkgs = list_upgrades_blocking(&app)?;
        let name_map: std::collections::HashMap<String, String> = all_pkgs
            .iter()
            .map(|p| (p.id.clone(), p.name.clone()))
            .collect();
        let queue: Vec<String> = if ids.is_empty() {
            let found: Vec<String> = all_pkgs.into_iter().map(|p| p.id).collect();
            // Arayüz kuyruğu görebilsin diye tüm paketler önce "queued" yayınlanır
            for id in &found {
                emit_status(&app, id, "queued", None);
            }
            found
        } else {
            ids
        };

        let mut all_ok = true;
        for (i, id) in queue.iter().enumerate() {
            if state.cancel_requested.load(Ordering::SeqCst) {
                for rest in &queue[i..] {
                    emit_status(&app, rest, "cancelled", Some("Kuyruk iptal edildi"));
                }
                emit(&app, "⏹ Güncelleme kuyruğu iptal edildi.".to_string(), "info");
                return Ok(false);
            }

            emit_status(&app, id, "running", None);
            emit(&app, format!("— {id} —"), "info");

            match stream_winget(&app, state, &["upgrade", "--exact", "--id", id], id) {
                Ok(true) => emit_status(&app, id, "success", None),
                Ok(false) => {
                    // Skip öncelikli: kullanıcı bu paketi atladı, sıradakilere geç.
                    // all_ok değişmez (skip = başarısızlık değil). Kalıcı listeye ekle.
                    if state.skip_requested.swap(false, Ordering::SeqCst) {
                        let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                        add_to_skip_list(&app, id, &name, "manual");
                        emit(&app, format!("⏭ {} kalıcı atlama listesine eklendi.", id), "info");
                        emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
                        continue;
                    }
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
                    } else {
                        // BAŞARISIZ → otomatik kalıcı atlama listesine ekle.
                        let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                        add_to_skip_list(&app, id, &name, "auto-failed");
                        emit(&app, format!("📌 {} başarısız oldu, atlama listesine eklendi.", id), "info");
                        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
                    }
                }
                Err(e) => {
                    all_ok = false;
                    let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                    add_to_skip_list(&app, id, &name, "auto-failed");
                    emit(&app, format!("📌 {} hatası, atlama listesine eklendi: {}", id, e), "info");
                    emit_status(&app, id, "failed", Some(e.as_str()));
                }
            }
        }
        // Güncelleme bitti — pencere gizliyse sistem bildirimi göster.
        let visible = app
            .get_webview_window("main")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(true);
        if !visible {
            let _ = app
                .notification()
                .builder()
                .title("Güncelleme tamamlandı")
                .body(if all_ok {
                    "Tüm paketler başarıyla güncellendi.".to_string()
                } else {
                    "Güncelleme tamamlandı; bazı paketler başarısız olabilir.".to_string()
                })
                .show();
        }
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Süren güncellemeyi iptal eder. `force=false`: mevcut paket biter, sıradakiler
/// başlamaz (güvenli). `force=true`: aktif winget süreci hemen sonlandırılır
/// (o paketin kurulumu yarım kalabilir).
#[tauri::command]
pub async fn cancel_upgrade(app: AppHandle, force: bool) -> Result<(), String> {
    let state = app.state::<UpgradeState>();
    state.cancel_requested.store(true, Ordering::SeqCst);
    if force {
        state.force_kill.store(true, Ordering::SeqCst);
        kill_active_child(&state);
    }
    Ok(())
}

/// Mevcut paketi atlar: aktif winget sürecini öldürür ve sıradaki pakete geçer.
/// `cancel_upgrade`'den farklı olarak kuyruk durmaz — sadece bu paket atlanır.
#[tauri::command]
pub async fn skip_package(app: AppHandle) -> Result<(), String> {
    let state = app.state::<UpgradeState>();
    state.skip_requested.store(true, Ordering::SeqCst);
    kill_active_child(&state);
    Ok(())
}

/// Aktif winget alt sürecini, başlattığı kurulum süreçleriyle birlikte
/// (süreç ağacı) sonlandırır. Uygulama kapanışında da çağrılır.
pub fn kill_active_child(state: &UpgradeState) {
    let Ok(mut guard) = state.child.lock() else {
        return;
    };
    if let Some(child) = guard.as_mut() {
        let pid = child.id().to_string();
        let _ = hidden_command("taskkill")
            .args(["/F", "/T", "/PID", &pid])
            .status();
        let _ = child.kill();
    }
}

/// Sistemdeki TÜM winget süreçlerini (önceki oturumdan sahipsiz kalanlar
/// dahil) süreç ağaçlarıyla birlikte sonlandırır ve kuyruktaki işlemleri
/// iptal eder.
#[tauri::command]
pub async fn kill_all_winget(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<UpgradeState>();
        let state = state.inner();
        state.cancel_requested.store(true, Ordering::SeqCst);
        state.force_kill.store(true, Ordering::SeqCst);
        kill_active_child(state);

        let out = hidden_command("taskkill")
            .args(["/F", "/T", "/IM", "winget.exe"])
            .output()
            .map_err(|e| format!("taskkill çalıştırılamadı: {e}"))?;
        if out.status.success() {
            Ok("Tüm winget süreçleri durduruldu.".to_string())
        } else if out.status.code() == Some(128) {
            // 128: eşleşen süreç yok
            Ok("Çalışan winget süreci bulunamadı.".to_string())
        } else {
            let err = String::from_utf8_lossy(&out.stderr);
            Err(format!(
                "winget süreçleri durdurulamadı: {}",
                err.trim()
            ))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn emit_status(app: &AppHandle, id: &str, status: &str, message: Option<&str>) {
    let _ = app.emit(
        "update-status",
        StatusEvent {
            id: id.to_string(),
            status: status.to_string(),
            message: message.map(|m| m.to_string()),
        },
    );
}

fn stream_winget(
    app: &AppHandle,
    state: &UpgradeState,
    args: &[&str],
    pkg_id: &str,
) -> Result<bool, String> {
    let mut cmd = winget_command()?;
    let mut child = cmd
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
    // stderr eşzamanlı okunur: boru tamponu dolarsa winget kilitlenmesin.
    // stderr satırları başarılı çıkışta da günlüğe düşer.
    if let Some(stderr) = child.stderr.take() {
        let stderr_app = app.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                let line = line.trim();
                if !line.is_empty() {
                    emit(&stderr_app, line, stderr_kind(&line));
                }
            }
        });
    }

    // Zorla iptal edilebilmesi için süreç tanıtıcısı paylaşılan duruma konur
    *state
        .child
        .lock()
        .map_err(|_| "Süreç durumu kilitlenemedi".to_string())? = Some(child);

    // winget ilerlemeyi \r ile aynı satıra yazar; \r ve \n'i satır sonu sayarak
    // her parçayı ayrı olay olarak yayınlarız. Spinner (Braille) karakterleri ayıklanır.
    let reader = std::io::BufReader::new(stdout);
    let mut buf: Vec<u8> = Vec::new();
    let mut last_emitted = String::new();
    let mut last_percent: Option<u8> = None;
    for byte in reader.bytes() {
        // Skip: kullanıcı bu paketi atlamak istedi. Aktif süreç zaten
        // skip_package tarafından öldürüldü; kalan çıktıyı okumayı bırak.
        if state.skip_requested.load(Ordering::SeqCst) {
            break;
        }
        // Süreç zorla öldürüldüğünde okuma hatası normaldir; döngüden çıkılır
        let b = match byte {
            Ok(b) => b,
            Err(_) => break,
        };
        if b == b'\n' || b == b'\r' {
            flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);
        } else {
            buf.push(b);
        }
    }
    flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);

    let mut child = state
        .child
        .lock()
        .map_err(|_| "Süreç durumu kilitlenemedi".to_string())?
        .take()
        .ok_or_else(|| "winget süreci kayboldu".to_string())?;

    let status = child
        .wait()
        .map_err(|e| format!("winget beklenirken hata: {e}"))?;

    Ok(status.success())
}

fn flush_line(
    app: &AppHandle,
    buf: &mut Vec<u8>,
    last_emitted: &mut String,
    pkg_id: &str,
    last_percent: &mut Option<u8>,
) {
    if buf.is_empty() {
        return;
    }
    let raw = String::from_utf8_lossy(buf).to_string();
    buf.clear();
    // Gürültü (ANSI dizileri, spinner kareleri, yüzdesiz çubuklar) elenir
    let Some(clean) = clean_log_line(&raw) else {
        return;
    };
    if clean == *last_emitted {
        return;
    }
    *last_emitted = clean.clone();
    let is_progress = clean.contains('%') || clean.contains('█') || clean.contains('▒');
    if is_progress {
        if let Some(percent) = extract_percent(&clean) {
            if *last_percent != Some(percent) {
                *last_percent = Some(percent);
                let _ = app.emit(
                    "update-progress",
                    ProgressEvent {
                        id: pkg_id.to_string(),
                        percent,
                    },
                );
            }
        }
    }
    emit(app, clean, if is_progress { "progress" } else { "info" });
}

/// NVIDIA App'i (yoksa GeForce Experience'ı) başlatır. Bilinen kurulum
/// yolları denenir; bulunamazsa Başlat menüsü kayıtlarından aranır.
#[tauri::command]
pub async fn launch_nvidia_app() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let candidates = [
            r"C:\Program Files\NVIDIA Corporation\NVIDIA app\CEF\NVIDIA app.exe",
            r"C:\Program Files\NVIDIA Corporation\NVIDIA App\CEF\NVIDIA App.exe",
            r"C:\Program Files\NVIDIA Corporation\NVIDIA GeForce Experience\NVIDIA GeForce Experience.exe",
        ];
        for path in candidates {
            if std::path::Path::new(path).exists() {
                hidden_command(path)
                    .spawn()
                    .map_err(|e| format!("NVIDIA App başlatılamadı: {e}"))?;
                return Ok("started".to_string());
            }
        }
        let script = r#"
$app = Get-StartApps | Where-Object { $_.Name -like '*NVIDIA*' } | Select-Object -First 1
if ($app) { Start-Process ("shell:AppsFolder\" + $app.AppID); 'started' } else { 'notfound' }
"#;
        let out = run_powershell(script)?;
        if out.contains("started") {
            Ok("started".to_string())
        } else {
            Err("NVIDIA App bulunamadı. Sürücüler sekmesinden winget ile kurabilirsiniz (Nvidia.App).".to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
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

/// Microsoft Store'da App Installer (winget) sayfasını açar; Store açılamazsa
/// varsayılan tarayıcıda `https://aka.ms/getwinget` adresine düşer.
#[tauri::command]
pub async fn open_app_installer_store() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        let store = hidden_command("cmd")
            .args(["/C", "start", "", "ms-windows-store://pdp/?ProductId=9NBLGGH4NNS1"])
            .status();
        if store.is_ok_and(|s| s.success()) {
            return Ok(());
        }
        let web = hidden_command("cmd")
            .args(["/C", "start", "", "https://aka.ms/getwinget"])
            .status()
            .map_err(|e| format!("Microsoft Store ve tarayıcı açılamadı: {e}"))?;
        if !web.success() {
            return Err("Microsoft Store ve tarayıcı açılamadı.".to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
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
