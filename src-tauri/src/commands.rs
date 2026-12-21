use std::ffi::OsStr;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::powershell::{json_as_array, run_powershell};
use crate::process::{
    emit, failure_message, hidden_command, run_scan, stderr_kind, OpGuard, SCAN_TIMEOUT,
};
use crate::winget::{
    clean_log_line, collect_winget_candidates, extract_percent, format_winget_probe_error,
    is_failed_scan, is_valid_winget_id, parse_pin_list, parse_upgrade_table, WingetPackage,
};

pub use crate::owned_child::UpgradeState;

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

type ResolvedWinget = (PathBuf, String);
static RESOLVED_WINGET: Mutex<Option<ResolvedWinget>> = Mutex::new(None);
static PROBE_LOCK: Mutex<()> = Mutex::new(());

const WINGET_PROBE_TIMEOUT: Duration = Duration::from_secs(20);

enum ProbeFailure {
    NotFound,
    ExecFailed(String),
}

fn probe_winget(program: &OsStr) -> Result<String, ProbeFailure> {
    let mut cmd = hidden_command(program);
    cmd.arg("--version");
    let child = crate::process::start_scan(cmd).map_err(|e| {
        let path = Path::new(program);
        if e.kind() == std::io::ErrorKind::NotFound && !(path.is_absolute() && path.exists()) {
            ProbeFailure::NotFound
        } else {
            ProbeFailure::ExecFailed(local_format!(
                "winget --version başlatılamadı: {e}",
                "Could not start winget --version: {e}"
            ))
        }
    })?;
    let out = crate::process::finish_scan(child, "winget --version", WINGET_PROBE_TIMEOUT)
        .map_err(ProbeFailure::ExecFailed)?;
    let ver = out.stdout.trim().to_string();
    if out.success() && crate::winget::version_pair(&ver).is_some() {
        Ok(ver)
    } else {
        Err(ProbeFailure::ExecFailed(failure_message(
            "winget --version",
            &out,
        )))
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
    let _probe = PROBE_LOCK.lock().map_err(|_| {
        crate::local(
            "winget denetimi kilitlenemedi.",
            "Could not lock the WinGet check.",
        )
    })?;
    if !force_refresh {
        if let Some(cached) = RESOLVED_WINGET
            .lock()
            .map_err(|_| {
                crate::local(
                    "winget önbelleği okunamadı.",
                    "Could not read WinGet cache.",
                )
            })?
            .clone()
        {
            return Ok(cached);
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
                    *guard = Some((candidate.clone(), ver.clone()));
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
                    *guard = Some((extra.clone(), ver.clone()));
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

fn winget_command() -> Result<(Command, (u32, u32)), String> {
    let (path, raw) = resolve_winget(false)?;
    let version = crate::winget::version_pair(&raw).ok_or(crate::local(
        "winget sürümü okunamadı.",
        "Could not read WinGet version.",
    ))?;
    if version < (1, 2) {
        return Err(crate::local(
            "App Installer sürümü çok eski. Microsoft Store üzerinden güncelleyin.",
            "App Installer is too old. Update it in Microsoft Store.",
        )
        .into());
    }
    Ok((hidden_command(path), version))
}

/// Bir paketi askıya alır. `winget upgrade --all` bu paketi atlar.
#[tauri::command]
pub async fn winget_pin_add(id: String) -> Result<(), String> {
    if !is_valid_winget_id(&id) {
        return Err(local_format!(
            "Geçersiz paket kimliği reddedildi: {id}",
            "Rejected invalid package ID: {id}"
        ));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (mut cmd, version) = winget_command()?;
        if version < (1, 5) {
            return Err(crate::local(
                "Askıya almak için App Installer uygulamasını güncelleyin.",
                "Update App Installer to pin packages.",
            )
            .into());
        }
        let out = cmd
            .args(["pin", "add", "--id", &id])
            .args(crate::winget::common_args(version))
            .output()
            .map_err(|e| {
                local_format!(
                    "winget pin add çalıştırılamadı: {e}",
                    "Could not run winget pin add: {e}"
                )
            })?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                local_format!("{id} askıya alınamadı.", "Could not pin {id}.")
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
        return Err(local_format!(
            "Geçersiz paket kimliği reddedildi: {id}",
            "Rejected invalid package ID: {id}"
        ));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (mut cmd, version) = winget_command()?;
        if version < (1, 5) {
            return Err(crate::local(
                "Askıya almak için App Installer uygulamasını güncelleyin.",
                "Update App Installer to pin packages.",
            )
            .into());
        }
        let out = cmd
            .args(["pin", "remove", "--id", &id])
            .args(crate::winget::common_args(version))
            .output()
            .map_err(|e| {
                local_format!(
                    "winget pin remove çalıştırılamadı: {e}",
                    "Could not run winget pin remove: {e}"
                )
            })?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                local_format!(
                    "{id} sürdürülemiyor (pin kaldırılamadı).",
                    "Could not resume {id} (failed to remove pin)."
                )
            } else {
                err
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn pin_list_blocking() -> Result<Vec<String>, String> {
    let (mut cmd, version) = winget_command()?;
    if version < (1, 5) {
        return Ok(Vec::new());
    }
    cmd.args(["pin", "list"])
        .args(crate::winget::common_args(version));
    let out = run_scan(cmd, "winget pin list", SCAN_TIMEOUT)?;
    if !out.success() {
        return Err(failure_message(
            crate::local(
                "Askıdaki paketler doğrulanamadı",
                "Could not verify pinned packages",
            ),
            &out,
        ));
    }
    let ids = parse_pin_list(&out.stdout)?;
    if ids.is_empty() && out.stdout.contains("-----") {
        return Err(crate::local(
            "Askıdaki paketlerin kimlikleri okunamadı.",
            "Could not read pinned package IDs.",
        )
        .into());
    }
    Ok(ids)
}

#[tauri::command]
pub async fn winget_pin_list() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(pin_list_blocking)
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
    let (mut cmd, version) = winget_command()?;
    cmd.args(["upgrade", "--include-unknown"])
        .args(crate::winget::common_args(version));
    let out = run_scan(cmd, "winget", SCAN_TIMEOUT)?;
    let mut pkgs = parse_upgrade_table(&out.stdout);
    // Tarama başarısız olduysa ve hiç paket çözümlenemediyse "güncel" gibi
    // gösterme; hatayı ilet. Kısmi sonuç varsa elde olan döner.
    let partial = is_failed_scan(out.code, &out.stderr);
    // Kalıcı atlama listesindeki paketleri ele (kullanıcı bunları gizledi).
    let (skipped, warning) = crate::skip_list::ids();
    if let Some(warning) = warning {
        emit(app, warning, "error");
    }
    pkgs.retain(|p| !skipped.contains(&p.id));
    if partial {
        if pkgs.is_empty() {
            return Err(failure_message(
                crate::local("winget taraması", "WinGet scan"),
                &out,
            ));
        }
        emit(
            app,
            crate::local(
                "WinGet taraması eksik. Yalnız alınabilen sonuçlar gösteriliyor.",
                "WinGet scan incomplete. Only available results are shown.",
            ),
            "error",
        );
    }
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
                return Err(local_format!(
                    "Geçersiz paket kimliği reddedildi: {id}",
                    "Rejected invalid package ID: {id}"
                ));
            }
        }
        // Kuyruk boyunca bir güncelleme sürüyor sayılır (kapatma onayı için).
        let _guard = OpGuard::enter()?;
        let state = app.state::<UpgradeState>();
        let state = state.inner();
        let _queue = state.queue.try_lock().map_err(|_| {
            crate::local(
                "Bir güncelleme kuyruğu zaten çalışıyor.",
                "An update queue is already running.",
            )
        })?;
        state.reset();

        // Açık kullanıcı isteğiyle kalıcı atlama için paket adı.
        let all_pkgs = if ids.is_empty() {
            list_upgrades_blocking(&app)?
        } else {
            Vec::new()
        };
        let name_map: std::collections::HashMap<String, String> = all_pkgs
            .iter()
            .map(|p| (p.id.clone(), p.name.clone()))
            .collect();
        let queue: Vec<String> = if ids.is_empty() {
            all_pkgs.into_iter().map(|p| p.id).collect()
        } else {
            ids
        };

        // Seçimden sonra değişen yerel atlama tercihlerini de koru.
        let (skipped, warning) = crate::skip_list::ids();
        if let Some(warning) = warning {
            return Err(warning);
        }
        let mut excluded = pin_list_blocking()?;
        excluded.extend(skipped);
        let queue = crate::winget::unpinned(queue, &excluded);
        if queue.is_empty() {
            emit(
                &app,
                crate::local(
                    "Güncellenecek uygun paket yok. Askıdaki paketler korunur.",
                    "No eligible packages. Pinned packages will be kept.",
                ),
                "info",
            );
            return Ok(false);
        }
        for id in &queue {
            emit_status(&app, id, "queued", None);
        }
        let mut all_ok = true;
        for (i, id) in queue.iter().enumerate() {
            if state.cancel_requested.load(Ordering::SeqCst) {
                for rest in &queue[i..] {
                    emit_status(&app, rest, "cancelled", Some("Kuyruk iptal edildi"));
                }
                emit(
                    &app,
                    crate::local(
                        "⏹ Güncelleme kuyruğu iptal edildi.",
                        "⏹ Update queue cancelled.",
                    )
                    .to_string(),
                    "info",
                );
                return Ok(false);
            }

            emit_status(&app, id, "running", None);
            emit(&app, format!("— {id} —"), "info");

            match stream_winget(&app, state, &["upgrade", "--exact", "--id", id], id) {
                Ok(true) => {
                    state.skip_requested.store(false, Ordering::SeqCst);
                    emit_status(&app, id, "success", None);
                }
                Ok(false) => {
                    // Skip öncelikli: kullanıcı bu paketi atladı, sıradakilere geç.
                    // Atlanan paket başarı sayılmaz. Kalıcı listeye yalnız elle eklenir.
                    if state.skip_requested.swap(false, Ordering::SeqCst) {
                        all_ok = false;
                        let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                        add_to_skip_list(&app, id, &name, "manual");
                        emit(
                            &app,
                            local_format!(
                                "⏭ {} kalıcı atlama listesine eklendi.",
                                "⏭ Added {} to skipped packages.",
                                id
                            ),
                            "info",
                        );
                        emit_status(
                            &app,
                            id,
                            "skipped",
                            Some(crate::local("Kullanıcı atladı", "Skipped by user")),
                        );
                        continue;
                    }
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(
                            &app,
                            id,
                            "cancelled",
                            Some(crate::local("Kullanıcı durdurdu", "Stopped by user")),
                        );
                    } else {
                        emit(
                            &app,
                            local_format!(
                                "{id} güncellenemedi. Paket görünür kalacak.",
                                "Could not update {id}. Package will remain visible."
                            ),
                            "error",
                        );
                        emit_status(
                            &app,
                            id,
                            "failed",
                            Some(crate::local(
                                "winget hata koduyla sonlandı",
                                "WinGet exited with an error",
                            )),
                        );
                    }
                }
                Err(e) => {
                    all_ok = false;
                    state.skip_requested.store(false, Ordering::SeqCst);
                    emit(
                        &app,
                        local_format!("{id} güncellenemedi: {e}", "Could not update {id}: {e}"),
                        "error",
                    );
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
                .title(crate::local("Güncelleme tamamlandı", "Update complete"))
                .body(if all_ok {
                    crate::local(
                        "Tüm paketler başarıyla güncellendi.",
                        "All packages updated successfully.",
                    )
                    .to_string()
                } else {
                    crate::local(
                        "Kuyruk sona erdi. Bazı paketler güncellenmedi.",
                        "Queue finished. Some packages were not updated.",
                    )
                    .to_string()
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
    if force {
        state.stop(false)?;
    } else {
        state.cancel_requested.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
pub async fn skip_package(app: AppHandle) -> Result<(), String> {
    if !app.state::<UpgradeState>().stop(true)? {
        return Err(
            crate::local("Atlanacak etkin paket yok.", "No active package to skip.").into(),
        );
    }
    Ok(())
}

/// Eski IPC adını korur. Yalnız bu oturumun kuyruğunu ve tanıtıcısını hedefler.
#[tauri::command]
pub async fn kill_all_winget(app: AppHandle) -> Result<String, String> {
    if app.state::<UpgradeState>().stop(false)? {
        Ok(crate::local(
            "Etkin winget için durdurma istendi. Bağımsız yükleyiciler devam edebilir.",
            "Requested WinGet to stop. Separate installers may continue.",
        )
        .into())
    } else {
        Ok("Etkin winget yok. Varsa kuyruk durduruldu.".into())
    }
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
    let (mut cmd, version) = winget_command()?;
    cmd.args(args)
        .args([
            "--silent",
            "--accept-package-agreements",
            "--include-unknown",
        ])
        .args(crate::winget::common_args(version))
        .stdin(Stdio::null());
    let Some((stdout, stderr)) = state.start(&mut cmd)? else {
        return Ok(false);
    };
    // Kurulum programı boruyu miras alsa da winget bitince bekleme sınırlıdır.
    let (tx, rx) = std::sync::mpsc::sync_channel(32);
    let err_tx = tx.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if err_tx.send(Err(line)).is_err() {
                break;
            }
        }
    });
    std::thread::spawn(move || {
        let mut stdout = stdout;
        let mut chunk = [0; 8192];
        while let Ok(n) = stdout.read(&mut chunk) {
            if n == 0 || tx.send(Ok(chunk[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    let mut buf: Vec<u8> = Vec::new();
    let mut last_emitted = String::new();
    let mut last_percent: Option<u8> = None;
    let mut exit: Option<(std::process::ExitStatus, std::time::Instant)> = None;
    let tick = Duration::from_millis(50);
    loop {
        if exit.is_none() {
            exit = state
                .poll()?
                .map(|status| (status, std::time::Instant::now()));
        }
        if exit
            .as_ref()
            .is_some_and(|(_, at)| at.elapsed() >= Duration::from_millis(500))
        {
            break;
        }
        match rx.recv_timeout(tick) {
            Ok(Ok(chunk)) => {
                for b in chunk {
                    if b == b'\r' || b == b'\n' {
                        flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);
                    } else if buf.len() < 16384 {
                        buf.push(b);
                    }
                }
            }
            Ok(Err(line)) => emit(app, &line, stderr_kind(&line)),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => (),
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) if exit.is_some() => break,
            Err(_) => std::thread::sleep(tick),
        }
    }
    flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);
    Ok(exit.is_some_and(|(status, _)| status.success()))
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
                    .map_err(|e| local_format!("NVIDIA App başlatılamadı: {e}", "Could not launch NVIDIA App: {e}"))?;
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
            Err(crate::local("NVIDIA App bulunamadı. Sürücüler sekmesinden resmî indirme sayfasını açabilirsiniz.", "NVIDIA App not found. Open the official download page from Drivers.").to_string())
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
        let value: serde_json::Value = serde_json::from_str(&out).map_err(|e| {
            local_format!(
                "Tarama sonucu çözümlenemedi: {e}",
                "Could not parse scan result: {e}"
            )
        })?;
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

// Ön yüzden URL veya kabuk komutu alınmaz.
fn open_fixed(app: &AppHandle, url: &'static str) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| local_format!("Bağlantı açılamadı: {e}", "Could not open link: {e}"))
}

#[tauri::command]
pub async fn open_windows_update_settings(app: AppHandle) -> Result<(), String> {
    open_fixed(&app, "ms-settings:windowsupdate")
}

#[tauri::command]
pub async fn open_nvidia_download(app: AppHandle) -> Result<(), String> {
    open_fixed(&app, "https://www.nvidia.com/en-us/software/nvidia-app/")
}

#[tauri::command]
pub async fn open_app_installer_store(app: AppHandle) -> Result<(), String> {
    open_fixed(&app, "ms-windows-store://pdp/?ProductId=9NBLGGH4NNS1")
        .or_else(|_| open_fixed(&app, "https://aka.ms/getwinget"))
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
        let value: serde_json::Value = serde_json::from_str(&out).map_err(|e| {
            local_format!(
                "GPU bilgisi çözümlenemedi: {e}",
                "Could not parse GPU information: {e}"
            )
        })?;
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
        let v: serde_json::Value = serde_json::from_str(&out).map_err(|e| {
            local_format!(
                "Sistem bilgisi çözümlenemedi: {e}",
                "Could not parse system information: {e}"
            )
        })?;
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
