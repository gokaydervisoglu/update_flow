use std::sync::atomic::{AtomicBool, Ordering};

static ENGLISH: AtomicBool = AtomicBool::new(false);

fn local(tr: &'static str, en: &'static str) -> &'static str {
    if ENGLISH.load(Ordering::Relaxed) {
        en
    } else {
        tr
    }
}

// Rust her iki dildeki biçim dizelerini ve parametreleri derlerken denetler.
macro_rules! local_format {
    ($tr:literal, $en:literal $(, $arg:expr)* $(,)?) => {{
        if crate::ENGLISH.load(std::sync::atomic::Ordering::Relaxed) {
            format!($en $(, $arg)*)
        } else {
            format!($tr $(, $arg)*)
        }
    }};
}

#[cfg(any(windows, target_os = "linux"))]
struct TrayLabels(
    MenuItem<tauri::Wry>,
    MenuItem<tauri::Wry>,
    MenuItem<tauri::Wry>,
);

#[tauri::command]
fn set_language(app: tauri::AppHandle, language: String) -> Result<(), String> {
    let english = match language.as_str() {
        "en" => true,
        "tr" => false,
        _ => return Err("Unsupported language".into()),
    };
    ENGLISH.store(english, Ordering::Relaxed);
    let title = local(
        "UpdateFlow — Güncelleme Merkezi",
        "UpdateFlow — Update Center",
    );
    if let Some(window) = app.get_webview_window("main") {
        window.set_title(title).map_err(|e| e.to_string())?;
    }
    #[cfg(any(windows, target_os = "linux"))]
    if let Some(labels) = app.try_state::<TrayLabels>() {
        labels
            .0
            .set_text(local("Göster", "Show"))
            .map_err(|e| e.to_string())?;
        labels
            .1
            .set_text(local("Şimdi Tara", "Check Now"))
            .map_err(|e| e.to_string())?;
        labels
            .2
            .set_text(local("Tamamen Çık", "Quit"))
            .map_err(|e| e.to_string())?;
        if let Some(tray) = app.tray_by_id("main") {
            tray.set_tooltip(Some(title)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

mod diagnostics;
mod process;
mod self_update;
mod tracking;

// Aşağıdaki üç modül Linux'ta ya hiç çağrılmıyor ya da kısmen çağrılıyor:
// icons/winget yalnız Windows komutları tarafından, skip_list'in kısayol
// işlevleri de öyle. Saf kod iki
// platformda da derlenip test edilsin diye kapatmıyor, "never used"
// uyarısını yalnız Linux'ta susuyoruz; Windows'da nitelik etkisizdir.
#[cfg_attr(not(windows), allow(dead_code))]
mod icons;
#[cfg_attr(not(windows), allow(dead_code))]
mod skip_list;
#[cfg_attr(not(windows), allow(dead_code))]
mod winget;
// Yönetici iznini kuyruk başında bir kez alma. Komut satırı ayrıştırma saf
// koddur ve iki platformda test edilir; komutlar yalnız Windows'tadır.
#[cfg_attr(not(windows), allow(dead_code))]
mod elevation;

// Windows'a özel süreç ve COM kodu yalnızca Windows derlemelerine girer.
#[cfg(windows)]
mod commands;
#[cfg(any(windows, all(test, unix)))]
mod owned_child;
#[cfg(windows)]
mod powershell;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir.
#[cfg(target_os = "linux")]
mod linux;

#[cfg(any(windows, target_os = "linux"))]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::{Emitter, Manager};

/// Arayüzün onayıyla uygulamayı kapatır (`close-requested` diyaloğundan çağrılır).
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    if !process::installing_update() {
        app.exit(0);
    }
}

/// Ana pencereyi gösterir, küçültülmüşse geri getirir ve odaklar.
fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Uygulamadan çıkar. Bir güncelleme sürüyorsa doğrudan kapatmaz: pencereyi
/// gösterir ve arayüzden onay ister (`close-requested` olayı).
#[cfg(any(windows, target_os = "linux"))]
fn request_exit(app: &tauri::AppHandle) {
    if process::installing_update() {
        return;
    }
    if process::active_ops() > 0 {
        show_main_window(app);
        let _ = app.emit("close-requested", ());
    } else {
        app.exit(0);
    }
}

pub fn run() {
    tracking::init_runtime_from_disk();
    // Yönetici olarak yeniden açıldıysak eski örneğin kapanmasını bekle. Bu,
    // tek örnek eklentisi kaydedilmeden önce olmalı; yoksa yeni örnek kendini
    // "ikinci kopya" sanıp kapanır.
    #[cfg(windows)]
    let elevated_queue = elevation::startup_request();

    // Tek örnek: ikinci kopya açılırsa kapanır ve mevcut pencere öne gelir.
    // Eklentinin ilk kaydedilen eklenti olması gerekir.
    let mut builder =
        tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main_window(app)
        }));

    builder = builder
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init())
        // D7: İşlem Günlüğü'ndeki "Tümünü Kopyala" panoya yazar.
        .plugin(tauri_plugin_clipboard_manager::init());

    // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
    #[cfg(windows)]
    {
        builder = builder
            .plugin(
                tauri_plugin_opener::Builder::new()
                    .open_js_links_on_click(false)
                    .build(),
            )
            .manage(commands::UpgradeState::default())
            .manage(elevation::PendingUpgrade(std::sync::Mutex::new(
                elevated_queue,
            )));
    }

    // Her platformda tam olarak bir invoke_handler çağrısı. Tauri ikinci
    // çağrıyı birincinin yerine koyduğu için listeler dallara ayrıldı; ortak
    // komutlar iki dalda da açıkça listelenir.
    #[cfg(windows)]
    let mut builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        self_update::check_update,
        self_update::install_update,
        set_language,
        diagnostics::diagnostics,
        diagnostics::export_diagnostics,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
        tracking::tracking_get_settings,
        tracking::tracking_save_settings,
        tracking::tracking_environment_status,
        tracking::tracking_get_state,
        tracking::tracking_record_scan,
        tracking::history_list,
        tracking::history_record,
        tracking::history_clear,
        // ── Windows ──
        commands::winget_version,
        commands::winget_list_upgrades,
        commands::winget_upgrade,
        commands::cancel_upgrade,
        commands::skip_package,
        commands::kill_all_winget,
        commands::winget_pin_add,
        commands::winget_pin_remove,
        commands::winget_pin_list,
        commands::launch_nvidia_app,
        commands::windows_updates_scan,
        commands::open_nvidia_download,
        commands::open_windows_update_settings,
        commands::open_app_installer_store,
        commands::gpu_info,
        commands::system_info,
        elevation::elevation_status,
        elevation::relaunch_elevated,
        elevation::take_elevated_upgrade,
    ]);

    // Linux komutları yalnızca Linux derlemesinde kaydedilir.
    #[cfg(target_os = "linux")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        self_update::check_update,
        self_update::install_update,
        set_language,
        diagnostics::diagnostics,
        diagnostics::export_diagnostics,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
        tracking::tracking_get_settings,
        tracking::tracking_save_settings,
        tracking::tracking_environment_status,
        tracking::tracking_get_state,
        tracking::tracking_record_scan,
        tracking::history_list,
        tracking::history_record,
        tracking::history_clear,
        // ── Linux ──
        linux::apt_list_upgrades,
        linux::apt_security_count,
        linux::apt_upgrade,
        linux::linux_upgrade_all,
        linux::linux_health,
        linux::application_list_updates,
        linux::snap_list,
        linux::snap_refresh,
        linux::sources::linux_sources_scan,
        linux::developer::developer_scan,
        linux::developer::review_removal,
        linux::developer::developer_update,
        linux::developer::versions::developer_versions_scan,
        linux::developer::versions::developer_version_switch,
        linux::developer::versions::developer_project_paths_pick,
        linux::developer::versions::developer_project_paths_add,
        linux::developer::versions::developer_project_paths_remove,
        linux::system_info_linux,
    ]);

    // Faz N (v0.16.0): Sistem tepsisi (tray) — Windows ve Linux.
    // Pencere kapatma (X) davranışı Ayarlar > "Pencere kapatılınca arka planda aktif et"
    // tercihine bağlıdır (varsayılan: kapalı).
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.setup(|app| {
        // Menü ya da ikon oluşturulamazsa uygulama traysiz çalışır — çökmez.
        let (Ok(show_item), Ok(scan_item), Ok(quit_item), Some(icon)) = (
            MenuItem::with_id(app, "show", local("Göster", "Show"), true, None::<&str>),
            MenuItem::with_id(
                app,
                "scan",
                local("Şimdi Tara", "Check Now"),
                true,
                None::<&str>,
            ),
            MenuItem::with_id(
                app,
                "quit",
                local("Tamamen Çık", "Quit"),
                true,
                None::<&str>,
            ),
            app.default_window_icon().cloned(),
        ) else {
            eprintln!("tray menüsü oluşturulamadı; uygulama traysiz çalışacak.");
            return Ok(());
        };
        let menu = match Menu::with_items(app, &[&show_item, &scan_item, &quit_item]) {
            Ok(menu) => menu,
            Err(e) => {
                eprintln!("tray menüsü oluşturulamadı: {e}");
                return Ok(());
            }
        };
        app.manage(TrayLabels(show_item, scan_item, quit_item));
        let tray = TrayIconBuilder::with_id("main")
            .icon(icon)
            .tooltip(local(
                "UpdateFlow — Güncelleme Merkezi",
                "UpdateFlow — Update Center",
            ))
            .menu(&menu)
            .on_menu_event(|app, event| match event.id.as_ref() {
                "quit" => request_exit(app),
                "show" => show_main_window(app),
                "scan" => {
                    let _ = app.emit("tray-scan-requested", ());
                }
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                // Sola tık: pencereyi göster/gizle.
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    let app = tray.app_handle();
                    if let Some(window) = app.get_webview_window("main") {
                        if window.is_visible().unwrap_or(false) {
                            let _ = window.hide();
                        } else {
                            show_main_window(app);
                        }
                    }
                }
            })
            .build(app);
        if let Err(e) = tray {
            eprintln!("tray ikonu oluşturulamadı: {e}");
        }
        Ok(())
    });

    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
            // Pencere kapatma isteği (X).
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } = &event
            {
                if label == "main" {
                    if process::installing_update() {
                        api.prevent_close();
                        return;
                    }
                    // Ayar açıksa X pencereyi gizler ve uygulama sistem tepsisinde arka planda kalır.
                    if tracking::close_to_tray_enabled() {
                        api.prevent_close();
                        if let Some(window) = app_handle.get_webview_window("main") {
                            let _ = window.hide();
                        }
                        return;
                    }
                    // Güncelleme sürerken kapatma onaya bağlanır: pencere açık
                    // kalır, arayüz sorar ve onaylanırsa `exit_app` çağrılır.
                    if process::active_ops() > 0 {
                        api.prevent_close();
                        let _ = app_handle.emit("close-requested", ());
                    }
                }
            }
            // Uygulamadan çıkılırken UpdateFlow'un başlattığı winget süreci
            // arkada sahipsiz kalmasın.
            #[cfg(windows)]
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    let _ = state.stop(false);
                }
            }
        });
}
