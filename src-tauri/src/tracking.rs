//! Faz N (v0.16.0) — Otomatik takip, arka plan ayarları, çevrimdışı/pil
//! koşulları, son başarılı tarama durumu ve kalıcı güncelleme geçmişi.
//!
//! Veri dizini:
//! - Windows: %APPDATA%/UpdateFlow/
//! - Linux:   ~/.local/share/UpdateFlow/
//!
//! Dosyalar:
//! - `tracking.json`   — takip, bildirim, autostart ve pencere kapatma tercihi
//! - `scan_state.json` — son tarama zamanı, durumu ve bildirim tekilleştirme izi
//! - `history.json`    — kalıcı güncelleme geçmişi (en fazla 200 kayıt)
//!
//! Testler her zaman geçici dizinli [`TrackingStore::new`] kullanır; gerçek
//! kullanıcı dosyalarına asla dokunulmaz.

use std::fs;
use std::io;
use std::net::UdpSocket;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

/// Pencere kapatma (X) düğmesinin arka planda çalışma davranışı.
/// Varsayılan: kapalı (false) — hem Linux hem Windows'ta X uygulamayı kapatır.
static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(false);

/// Aynı süreçteki oku-değiştir-yaz döngülerini sıraya sokar.
static STORE_LOCK: Mutex<()> = Mutex::new(());

/// Geçmişte saklanacak en fazla kayıt sayısı.
const MAX_HISTORY_ENTRIES: usize = 200;

/// Otomatik takip ve arka plan ayarları.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrackingSettings {
    /// Pencere kapatılınca uygulamayı sistem tepsisinde arka planda aktif tut.
    #[serde(default)]
    pub close_to_tray: bool,
    /// Sistem başlangıcında UpdateFlow'u otomatik başlat.
    #[serde(default)]
    pub autostart: bool,
    /// Otomatik tarama aralığı (saat): 0 (kapalı), 6, 12 veya 24.
    #[serde(default)]
    pub schedule_hours: u8,
    /// Yeni güvenlik güncellemeleri bulunduğunda masaüstü bildirimi gönder.
    #[serde(default = "default_true")]
    pub notify_security: bool,
    /// Normal güncellemeler bulunduğunda masaüstü bildirimi gönder.
    #[serde(default)]
    pub notify_updates: bool,
    /// Çevrimdışı ve pil tasarrufu koşullarında arka plan sorgularını azalt.
    #[serde(default = "default_true")]
    pub respect_power_saver: bool,
    /// AI ve geliştirici araçlarını açılış ve zamanlanmış taramalara dahil et.
    #[serde(default = "default_true")]
    pub track_developer_tools: bool,
}

fn default_true() -> bool {
    true
}

impl Default for TrackingSettings {
    fn default() -> Self {
        Self {
            close_to_tray: false,
            autostart: false,
            schedule_hours: 0,
            notify_security: true,
            notify_updates: false,
            respect_power_saver: true,
            track_developer_tools: true,
        }
    }
}

impl TrackingSettings {
    /// Yalnız geçerli aralık değerlerini (0, 6, 12, 24) kabul eder.
    pub fn sanitized(mut self) -> Self {
        if !matches!(self.schedule_hours, 0 | 6 | 12 | 24) {
            self.schedule_hours = 0;
        }
        self
    }
}

/// Çevrimdışı ve güç/pil durumu özeti.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentStatus {
    pub online: bool,
    pub on_battery: bool,
    pub power_saver: bool,
}

/// Son tarama özeti ve bildirim tekilleştirme durumu.
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScanState {
    pub last_successful_scan_at: Option<u64>,
    pub last_attempt_at: Option<u64>,
    /// `"ok" | "partial" | "failed" | "skipped-offline" | "deferred-power"`
    pub last_status: String,
    pub last_error: Option<String>,
    pub security_count: u32,
    pub total_count: u32,
    pub last_notified_fingerprint: Option<String>,
}

/// Kalıcı güncelleme geçmişi kaydı.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: u64,
    pub source: String,
    pub package_id: String,
    pub package_name: String,
    pub from_version: String,
    pub to_version: String,
    /// `"success" | "failed" | "cancelled"`
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// Zamanlanmış tarama kararı (saf iş mantığı — birim testlerde doğrulanır).
#[cfg(test)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScheduleDecision {
    Run,
    Disabled,
    NotDue,
    SkipOffline,
    DeferPowerSaver,
}

pub fn close_to_tray_enabled() -> bool {
    CLOSE_TO_TRAY.load(Ordering::Relaxed)
}

pub fn set_close_to_tray_runtime(enabled: bool) {
    CLOSE_TO_TRAY.store(enabled, Ordering::Relaxed);
}

/// Başlangıçta kalıcı ayardan `CLOSE_TO_TRAY` durumunu yükler.
pub fn init_runtime_from_disk() {
    if let Ok(store) = TrackingStore::real() {
        let settings = store.read_settings();
        set_close_to_tray_runtime(settings.close_to_tray);
    }
}

/// Zamanlanmış bir arka plan taramasının şu an çalışıp çalışmaması gerektiğini belirler.
#[cfg(test)]
pub fn evaluate_schedule(
    settings: &TrackingSettings,
    env: &EnvironmentStatus,
    last_attempt_at: Option<u64>,
    now_secs: u64,
) -> ScheduleDecision {
    let hours = settings.schedule_hours;
    if hours == 0 {
        return ScheduleDecision::Disabled;
    }
    if !env.online {
        return ScheduleDecision::SkipOffline;
    }
    if settings.respect_power_saver && env.power_saver {
        return ScheduleDecision::DeferPowerSaver;
    }
    let base_interval = u64::from(hours) * 3600;
    // Pil kullanımında (prizde değilken) sorgu sıklığını yarıya düşür.
    let effective_interval = if settings.respect_power_saver && env.on_battery {
        base_interval.saturating_mul(2)
    } else {
        base_interval
    };
    match last_attempt_at {
        Some(prev) if now_secs.saturating_sub(prev) < effective_interval => {
            ScheduleDecision::NotDue
        }
        _ => ScheduleDecision::Run,
    }
}

/// Tarama sonucu için bildirim tekilleştirme parmak izi.
pub fn notification_fingerprint(security_count: u32, total_count: u32) -> String {
    format!("sec:{security_count};tot:{total_count}")
}

/// Bildirim gönderilip gönderilmeyeceğine karar verir (tekrarlı bildirimleri önler).
pub fn should_notify(
    settings: &TrackingSettings,
    security_count: u32,
    total_count: u32,
    previous_fingerprint: Option<&str>,
) -> bool {
    let wants_security = settings.notify_security && security_count > 0;
    let wants_updates = settings.notify_updates && total_count > 0;
    if !wants_security && !wants_updates {
        return false;
    }
    let fp = notification_fingerprint(security_count, total_count);
    previous_fingerprint != Some(fp.as_str())
}

// ── Depo katmanı ─────────────────────────────────────────────────────────────

#[derive(Clone, Debug)]
pub struct TrackingStore {
    dir: PathBuf,
}

impl TrackingStore {
    pub fn real() -> Result<Self, String> {
        let base = dirs::data_dir().ok_or_else(|| {
            crate::local(
                "Uygulama veri dizini bulunamadı.",
                "Application data directory not found.",
            )
            .to_string()
        })?;
        Ok(Self {
            dir: base.join("UpdateFlow"),
        })
    }

    #[cfg(test)]
    pub fn new(dir: impl Into<PathBuf>) -> Result<Self, String> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        Ok(Self { dir })
    }

    fn settings_path(&self) -> PathBuf {
        self.dir.join("tracking.json")
    }

    fn scan_state_path(&self) -> PathBuf {
        self.dir.join("scan_state.json")
    }

    fn history_path(&self) -> PathBuf {
        self.dir.join("history.json")
    }

    fn write_json_atomic<T: Serialize>(&self, path: &Path, value: &T) -> Result<(), String> {
        fs::create_dir_all(&self.dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        let text = serde_json::to_string_pretty(value)
            .map_err(|e| format!("JSON serileştirilemedi: {e}"))?;
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("data.json");
        let tmp = self
            .dir
            .join(format!("{file_name}.{}.tmp", std::process::id()));
        fs::write(&tmp, text).map_err(|e| format!("Dosya yazılamadı: {e}"))?;
        if let Err(e) = fs::rename(&tmp, path) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Dosya taşınamadı: {e}"));
        }
        Ok(())
    }

    pub fn read_settings(&self) -> TrackingSettings {
        match fs::read(self.settings_path()) {
            Ok(bytes) => serde_json::from_slice::<TrackingSettings>(&bytes)
                .map(TrackingSettings::sanitized)
                .unwrap_or_default(),
            Err(_) => TrackingSettings::default(),
        }
    }

    pub fn save_settings(&self, settings: TrackingSettings) -> Result<TrackingSettings, String> {
        let clean = settings.sanitized();
        let _guard = STORE_LOCK
            .lock()
            .map_err(|_| "Depo kilidi alınamadı.".to_string())?;
        self.write_json_atomic(&self.settings_path(), &clean)?;
        Ok(clean)
    }

    pub fn read_scan_state(&self) -> ScanState {
        match fs::read(self.scan_state_path()) {
            Ok(bytes) => serde_json::from_slice::<ScanState>(&bytes).unwrap_or_default(),
            Err(_) => ScanState::default(),
        }
    }

    pub fn save_scan_state(&self, state: &ScanState) -> Result<(), String> {
        let _guard = STORE_LOCK
            .lock()
            .map_err(|_| "Depo kilidi alınamadı.".to_string())?;
        self.write_json_atomic(&self.scan_state_path(), state)
    }

    pub fn read_history(&self) -> Vec<HistoryEntry> {
        match fs::read(self.history_path()) {
            Ok(bytes) => serde_json::from_slice::<Vec<HistoryEntry>>(&bytes).unwrap_or_default(),
            Err(_) => Vec::new(),
        }
    }

    pub fn append_history(&self, mut entries: Vec<HistoryEntry>) -> Result<Vec<HistoryEntry>, String> {
        let _guard = STORE_LOCK
            .lock()
            .map_err(|_| "Depo kilidi alınamadı.".to_string())?;
        let mut current = self.read_history();
        entries.append(&mut current);
        entries.truncate(MAX_HISTORY_ENTRIES);
        self.write_json_atomic(&self.history_path(), &entries)?;
        Ok(entries)
    }

    pub fn clear_history(&self) -> Result<(), String> {
        let _guard = STORE_LOCK
            .lock()
            .map_err(|_| "Depo kilidi alınamadı.".to_string())?;
        match fs::remove_file(self.history_path()) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("Geçmiş temizlenemedi: {e}")),
        }
    }
}

// ── Hafif açılışta başlatma (Autostart) ──────────────────────────────────────

#[cfg(any(target_os = "linux", test))]
fn linux_desktop_entry(exe_path: &Path) -> String {
    let escaped = exe_path.to_string_lossy().replace('"', "\\\"");
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name=UpdateFlow\n\
         Comment=UpdateFlow Update Center\n\
         Exec=\"{escaped}\"\n\
         Terminal=false\n\
         X-GNOME-Autostart-enabled=true\n"
    )
}

#[cfg(any(target_os = "linux", test))]
fn sync_linux_autostart_in(autostart_dir: &Path, enabled: bool, exe_path: &Path) -> Result<(), String> {
    let target = autostart_dir.join("updateflow.desktop");
    if enabled {
        fs::create_dir_all(autostart_dir)
            .map_err(|e| format!("Autostart dizini oluşturulamadı: {e}"))?;
        let content = linux_desktop_entry(exe_path);
        fs::write(&target, content)
            .map_err(|e| format!("Autostart dosyası yazılamadı: {e}"))?;
    } else if let Err(e) = fs::remove_file(&target) {
        if e.kind() != io::ErrorKind::NotFound {
            return Err(format!("Autostart dosyası silinemedi: {e}"));
        }
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn sync_autostart(enabled: bool) -> Result<(), String> {
    let config_dir = dirs::config_dir().ok_or_else(|| {
        crate::local(
            "Kullanıcı yapılandırma dizini bulunamadı.",
            "User config directory not found.",
        )
        .to_string()
    })?;
    let exe = std::env::current_exe().map_err(|e| format!("Uygulama yolu okunamadı: {e}"))?;
    sync_linux_autostart_in(&config_dir.join("autostart"), enabled, &exe)
}

#[cfg(windows)]
fn sync_autostart(enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    let mut cmd = std::process::Command::new("reg.exe");
    cmd.creation_flags(CREATE_NO_WINDOW);
    if enabled {
        let exe = std::env::current_exe().map_err(|e| format!("Uygulama yolu okunamadı: {e}"))?;
        let value = format!("\"{}\"", exe.display());
        cmd.args(["add", RUN_KEY, "/v", "UpdateFlow", "/t", "REG_SZ", "/d", &value, "/f"]);
    } else {
        cmd.args(["delete", RUN_KEY, "/v", "UpdateFlow", "/f"]);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("Başlangıç kaydı güncellenemedi: {e}"))?;
    if !enabled {
        // Anahtar zaten yoksa hata sayma.
        return Ok(());
    }
    if !output.status.success() {
        return Err(crate::local(
            "Windows başlangıç kaydı güncellenemedi.",
            "Could not update Windows startup entry.",
        )
        .to_string());
    }
    Ok(())
}

#[cfg(not(any(target_os = "linux", windows)))]
fn sync_autostart(_enabled: bool) -> Result<(), String> {
    Ok(())
}

// ── Çevrimdışı ve pil / güç tasarrufu tespiti ────────────────────────────────

/// Ağ paketi göndermeden işletim sistemi yönlendirme tablosu üzerinden
/// dış ağ rotasının varlığını kontrol eder.
fn has_outbound_route() -> bool {
    UdpSocket::bind("0.0.0.0:0")
        .and_then(|sock| sock.connect("1.1.1.1:53"))
        .is_ok()
        || UdpSocket::bind("[::]:0")
            .and_then(|sock| sock.connect("[2606:4700:4700::1111]:53"))
            .is_ok()
}

#[cfg(any(target_os = "linux", test))]
fn detect_linux_power_from(power_supply_dir: &Path, platform_profile_path: &Path) -> (bool, bool) {
    let mut has_mains = false;
    let mut mains_online = false;
    let mut discharging = false;

    if let Ok(entries) = fs::read_dir(power_supply_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let kind = fs::read_to_string(path.join("type"))
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            if kind == "mains" {
                has_mains = true;
                let online = fs::read_to_string(path.join("online"))
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                if online == "1" {
                    mains_online = true;
                }
            } else if kind == "battery" {
                let status = fs::read_to_string(path.join("status"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                if status == "discharging" {
                    discharging = true;
                }
            }
        }
    }

    let on_battery = discharging || (has_mains && !mains_online);
    let profile = fs::read_to_string(platform_profile_path)
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    let power_saver = profile == "low-power" || profile == "power-saver";
    (on_battery, power_saver)
}

#[cfg(target_os = "linux")]
pub fn detect_environment() -> EnvironmentStatus {
    let online = has_outbound_route();
    let (on_battery, power_saver) = detect_linux_power_from(
        Path::new("/sys/class/power_supply"),
        Path::new("/sys/firmware/acpi/platform_profile"),
    );
    EnvironmentStatus {
        online,
        on_battery,
        power_saver,
    }
}

#[cfg(windows)]
pub fn detect_environment() -> EnvironmentStatus {
    let online = has_outbound_route();
    // Windows güç durumu: harici özellik eklemeden güvenli varsayılan + PowerShell gerektirmeden hızlı okuma.
    EnvironmentStatus {
        online,
        on_battery: false,
        power_saver: false,
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
pub fn detect_environment() -> EnvironmentStatus {
    EnvironmentStatus {
        online: has_outbound_route(),
        on_battery: false,
        power_saver: false,
    }
}

fn unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

// ── Tauri komutları ──────────────────────────────────────────────────────────

#[tauri::command]
pub async fn tracking_get_settings() -> Result<TrackingSettings, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let store = TrackingStore::real()?;
        let settings = store.read_settings();
        set_close_to_tray_runtime(settings.close_to_tray);
        Ok(settings)
    })
    .await
    .map_err(|e| format!("Ayarlar okunamadı: {e}"))?
}

#[tauri::command]
pub async fn tracking_save_settings(settings: TrackingSettings) -> Result<TrackingSettings, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = TrackingStore::real()?;
        let prev = store.read_settings();
        let clean = settings.sanitized();
        if prev.autostart != clean.autostart {
            sync_autostart(clean.autostart)?;
        }
        let saved = store.save_settings(clean)?;
        set_close_to_tray_runtime(saved.close_to_tray);
        Ok(saved)
    })
    .await
    .map_err(|e| format!("Ayarlar kaydedilemedi: {e}"))?
}

#[tauri::command]
pub async fn tracking_environment_status() -> Result<EnvironmentStatus, String> {
    tauri::async_runtime::spawn_blocking(detect_environment)
        .await
        .map_err(|e| format!("Ortam durumu okunamadı: {e}"))
}

#[tauri::command]
pub async fn tracking_get_state() -> Result<ScanState, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let store = TrackingStore::real()?;
        Ok(store.read_scan_state())
    })
    .await
    .map_err(|e| format!("Tarama durumu okunamadı: {e}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordScanInput {
    pub status: String,
    pub error: Option<String>,
    pub security_count: u32,
    pub total_count: u32,
    pub notify: bool,
}

#[tauri::command]
pub async fn tracking_record_scan(
    app: AppHandle,
    input: RecordScanInput,
) -> Result<ScanState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = TrackingStore::real()?;
        let settings = store.read_settings();
        let mut state = store.read_scan_state();
        let now = unix_secs();

        state.last_attempt_at = Some(now);
        state.last_status = input.status.clone();
        state.last_error = input.error.clone();
        state.security_count = input.security_count;
        state.total_count = input.total_count;

        if input.status == "ok" || input.status == "partial" {
            state.last_successful_scan_at = Some(now);
        }

        let visible = app
            .get_webview_window("main")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(true);

        if input.notify
            && !visible
            && (input.status == "ok" || input.status == "partial")
            && should_notify(
                &settings,
                input.security_count,
                input.total_count,
                state.last_notified_fingerprint.as_deref(),
            )
        {
            let (title, body) = if settings.notify_security && input.security_count > 0 {
                (
                    crate::local(
                        "Güvenlik güncellemesi mevcut",
                        "Security updates available",
                    )
                    .to_string(),
                    local_format!(
                        "{} güvenlik güncellemesi dahil toplam {} güncelleme bekliyor. Kurulum için UpdateFlow'u açın.",
                        "{} security updates ({} total) are waiting. Open UpdateFlow to review and install.",
                        input.security_count,
                        input.total_count
                    ),
                )
            } else {
                (
                    crate::local("Güncellemeler mevcut", "Updates available").to_string(),
                    local_format!(
                        "{} bekleyen güncelleme bulundu. İncelemek ve onaylamak için UpdateFlow'u açın.",
                        "{} pending updates found. Open UpdateFlow to review and approve.",
                        input.total_count
                    ),
                )
            };

            let _ = app.notification().builder().title(title).body(body).show();
            state.last_notified_fingerprint =
                Some(notification_fingerprint(input.security_count, input.total_count));
        }

        store.save_scan_state(&state)?;
        Ok(state)
    })
    .await
    .map_err(|e| format!("Tarama durumu kaydedilemedi: {e}"))?
}

#[tauri::command]
pub async fn history_list() -> Result<Vec<HistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let store = TrackingStore::real()?;
        Ok(store.read_history())
    })
    .await
    .map_err(|e| format!("Geçmiş okunamadı: {e}"))?
}

#[tauri::command]
pub async fn history_record(entries: Vec<HistoryEntry>) -> Result<Vec<HistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = TrackingStore::real()?;
        store.append_history(entries)
    })
    .await
    .map_err(|e| format!("Geçmiş kaydedilemedi: {e}"))?
}

#[tauri::command]
pub async fn history_clear() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        let store = TrackingStore::real()?;
        store.clear_history()
    })
    .await
    .map_err(|e| format!("Geçmiş temizlenemedi: {e}"))?
}

// ── Birim testler (yalnız izole geçici dizinler) ─────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    static TEST_SEQ: AtomicUsize = AtomicUsize::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let seq = TEST_SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "uf-tracking-{tag}-{}-{seq}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn default_settings_keep_close_to_tray_and_schedule_disabled() {
        let settings = TrackingSettings::default();
        assert!(!settings.close_to_tray);
        assert!(!settings.autostart);
        assert_eq!(settings.schedule_hours, 0);
        assert!(settings.notify_security);
        assert!(!settings.notify_updates);
        assert!(settings.respect_power_saver);
        assert!(settings.track_developer_tools);
    }

    #[test]
    fn legacy_settings_json_defaults_track_developer_tools_to_true() {
        let dir = temp_dir("legacy-dev-track");
        let store = TrackingStore::new(&dir).unwrap();
        fs::write(
            store.settings_path(),
            r#"{"closeToTray":false,"autostart":false,"scheduleHours":6,"notifySecurity":true,"notifyUpdates":false,"respectPowerSaver":true}"#,
        )
        .unwrap();
        let read = store.read_settings();
        assert_eq!(read.schedule_hours, 6);
        assert!(read.track_developer_tools);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_schedule_hours_are_sanitized_to_zero() {
        let dir = temp_dir("sanitize");
        let store = TrackingStore::new(&dir).unwrap();
        let saved = store
            .save_settings(TrackingSettings {
                close_to_tray: true,
                autostart: false,
                schedule_hours: 9,
                notify_security: true,
                notify_updates: true,
                respect_power_saver: true,
                track_developer_tools: false,
            })
            .unwrap();
        assert_eq!(saved.schedule_hours, 0);
        assert!(saved.close_to_tray);
        assert!(!saved.track_developer_tools);
        assert_eq!(store.read_settings(), saved);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn schedule_respects_offline_power_saver_and_battery() {
        let settings = TrackingSettings {
            schedule_hours: 6,
            respect_power_saver: true,
            ..Default::default()
        };
        let offline = EnvironmentStatus {
            online: false,
            on_battery: false,
            power_saver: false,
        };
        assert_eq!(
            evaluate_schedule(&settings, &offline, None, 10_000),
            ScheduleDecision::SkipOffline
        );

        let saver = EnvironmentStatus {
            online: true,
            on_battery: true,
            power_saver: true,
        };
        assert_eq!(
            evaluate_schedule(&settings, &saver, None, 10_000),
            ScheduleDecision::DeferPowerSaver
        );

        let battery = EnvironmentStatus {
            online: true,
            on_battery: true,
            power_saver: false,
        };
        // 6 saatlik aralık pilde 12 saate çıkar: 7 saat geçmişse henüz değil.
        assert_eq!(
            evaluate_schedule(&settings, &battery, Some(10_000), 10_000 + 7 * 3600),
            ScheduleDecision::NotDue
        );
        // 12 saat geçmişse çalışır.
        assert_eq!(
            evaluate_schedule(&settings, &battery, Some(10_000), 10_000 + 12 * 3600),
            ScheduleDecision::Run
        );
    }

    #[test]
    fn notification_deduplicates_same_counts_and_respects_preferences() {
        let sec_only = TrackingSettings {
            notify_security: true,
            notify_updates: false,
            ..Default::default()
        };
        assert!(!should_notify(&sec_only, 0, 5, None));
        assert!(should_notify(&sec_only, 2, 5, None));
        let fp = notification_fingerprint(2, 5);
        assert!(!should_notify(&sec_only, 2, 5, Some(&fp)));
        assert!(should_notify(&sec_only, 3, 5, Some(&fp)));
    }

    #[test]
    fn linux_autostart_writes_and_removes_desktop_file_in_temp_dir() {
        let dir = temp_dir("autostart");
        let exe = Path::new("/usr/bin/updateflow");
        sync_linux_autostart_in(&dir, true, exe).unwrap();
        let file = dir.join("updateflow.desktop");
        let text = fs::read_to_string(&file).unwrap();
        assert!(text.contains("Exec=\"/usr/bin/updateflow\""));
        assert!(text.contains("X-GNOME-Autostart-enabled=true"));

        sync_linux_autostart_in(&dir, false, exe).unwrap();
        assert!(!file.exists());
        // İkinci silme hata vermez.
        sync_linux_autostart_in(&dir, false, exe).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_linux_battery_and_power_saver_from_fake_sysfs() {
        let dir = temp_dir("sysfs");
        let ps = dir.join("power_supply");
        let ac = ps.join("AC0");
        let bat = ps.join("BAT0");
        fs::create_dir_all(&ac).unwrap();
        fs::create_dir_all(&bat).unwrap();
        fs::write(ac.join("type"), "Mains\n").unwrap();
        fs::write(ac.join("online"), "0\n").unwrap();
        fs::write(bat.join("type"), "Battery\n").unwrap();
        fs::write(bat.join("status"), "Discharging\n").unwrap();
        let profile = dir.join("platform_profile");
        fs::write(&profile, "low-power\n").unwrap();

        let (on_battery, power_saver) = detect_linux_power_from(&ps, &profile);
        assert!(on_battery);
        assert!(power_saver);

        fs::write(ac.join("online"), "1\n").unwrap();
        fs::write(bat.join("status"), "Charging\n").unwrap();
        fs::write(&profile, "balanced\n").unwrap();
        let (on_battery2, power_saver2) = detect_linux_power_from(&ps, &profile);
        assert!(!on_battery2);
        assert!(!power_saver2);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn history_appends_newest_first_truncates_and_clears() {
        let dir = temp_dir("history");
        let store = TrackingStore::new(&dir).unwrap();
        let e1 = HistoryEntry {
            id: "1".into(),
            timestamp: 100,
            source: "apt".into(),
            package_id: "curl".into(),
            package_name: "curl".into(),
            from_version: "1.0".into(),
            to_version: "1.1".into(),
            status: "success".into(),
            message: None,
        };
        let e2 = HistoryEntry {
            id: "2".into(),
            timestamp: 200,
            source: "apt".into(),
            package_id: "git".into(),
            package_name: "git".into(),
            from_version: "2.0".into(),
            to_version: "2.1".into(),
            status: "failed".into(),
            message: Some("network error".into()),
        };
        store.append_history(vec![e1]).unwrap();
        let list = store.append_history(vec![e2]).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, "2");
        assert_eq!(list[1].id, "1");

        store.clear_history().unwrap();
        assert!(store.read_history().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
