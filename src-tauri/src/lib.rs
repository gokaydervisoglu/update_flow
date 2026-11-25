mod process;

// Aşağıdaki üç modül Linux'ta ya hiç çağrılmıyor ya da kısmen çağrılıyor:
// icons/winget yalnız Windows komutları tarafından, skip_list'in kısayol
// işlevleri de öyle (Linux atlama listesi Faz G'de gelir). Saf kod iki
// platformda da derlenip test edilsin diye kapatmıyor, "never used"
// uyarısını yalnız Linux'ta susuyoruz; Windows'da nitelik etkisizdir.
#[cfg_attr(not(windows), allow(dead_code))]
mod icons;
#[cfg_attr(not(windows), allow(dead_code))]
mod skip_list;
#[cfg_attr(not(windows), allow(dead_code))]
mod winget;

// Windows'a özel süreç ve COM kodu yalnızca Windows derlemelerine girer.
#[cfg(windows)]
mod commands;
#[cfg(windows)]
mod powershell;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir.
#[cfg(target_os = "linux")]
mod linux;

#[cfg(windows)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::{Emitter, Manager};

/// Arayüzün onayıyla uygulamayı kapatır (`close-requested` diyaloğundan çağrılır).
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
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
#[cfg(windows)]
fn request_exit(app: &tauri::AppHandle) {
    if process::active_ops() > 0 {
        show_main_window(app);
        let _ = app.emit("close-requested", ());
    } else {
        app.exit(0);
    }
}

pub fn run() {
    // Tek örnek: ikinci kopya açılırsa kapanır ve mevcut pencere öne gelir.
    // Eklentinin ilk kaydedilen eklenti olması gerekir.
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(
        |app, _argv, _cwd| show_main_window(app),
    ));

    builder = builder
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init())
        // D7: İşlem Günlüğü'ndeki "Tümünü Kopyala" panoya yazar.
        .plugin(tauri_plugin_clipboard_manager::init());

    // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
    #[cfg(windows)]
    {
        builder = builder.manage(commands::UpgradeState::default());
    }

    // Her platformda tam olarak bir invoke_handler çağrısı. Tauri ikinci
    // çağrıyı birincinin yerine koyduğu için listeler dallara ayrıldı; ortak
    // komutlar iki dalda da açıkça listelenir.
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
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
        commands::windows_update_start_install,
        commands::open_windows_update_settings,
        commands::gpu_info,
        commands::system_info,
    ]);

    // Linux komutları yalnızca Linux derlemesinde kaydedilir.
    #[cfg(target_os = "linux")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
        // ── Linux ──
        linux::apt_list_upgrades,
        linux::apt_security_count,
        linux::apt_upgrade,
        linux::application_list_updates,
        linux::snap_list,
        linux::snap_refresh,
        linux::npm_list_outdated,
        linux::npm_upgrade,
        linux::system_info_linux,
    ]);

    // v0.5.0: Sistem tepsisi (tray) — yalnızca Windows. setup içinde AppHandle
    // ile kurulur. X ile pencere gizlenir, uygulama tray'de kalır.
    // Linux'ta tray yok: X uygulamadan çıkarır (master plan kararı).
    #[cfg(windows)]
    {
        builder = builder.setup(|app| {
            // Menü ya da ikon oluşturulamazsa uygulama traysiz çalışır — çökmez.
            let (Ok(show_item), Ok(quit_item), Some(icon)) = (
                MenuItem::with_id(app, "show", "Göster", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Tamamen Çık", true, None::<&str>),
                app.default_window_icon().cloned(),
            ) else {
                eprintln!("tray menüsü oluşturulamadı; uygulama traysiz çalışacak.");
                return Ok(());
            };
            let menu = match Menu::with_items(app, &[&show_item, &quit_item]) {
                Ok(menu) => menu,
                Err(e) => {
                    eprintln!("tray menüsü oluşturulamadı: {e}");
                    return Ok(());
                }
            };
            let tray = TrayIconBuilder::with_id("main")
                .icon(icon)
                .tooltip("UpdateFlow — Güncelleme Merkezi")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => request_exit(app),
                    "show" => show_main_window(app),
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
    }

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
                    // Windows: X pencereyi gizler, uygulama tray'de kalır.
                    #[cfg(windows)]
                    {
                        api.prevent_close();
                        if let Some(window) = app_handle.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    }
                    // Güncelleme sürerken kapatma onaya bağlanır: pencere açık
                    // kalır, arayüz sorar ve onaylanırsa `exit_app` çağrılır.
                    #[cfg(not(windows))]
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
                    commands::kill_active_child(&state);
                }
            }
        });
}
