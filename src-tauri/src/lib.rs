mod commands;
mod icons;
mod powershell;
// process.rs öğeleri Görev 3, 4 ve 7'de aşama aşama kullanıma girer. Bu geçici izin,
// hepsi kullanımda olduktan sonra, Görev 7'nin 8. adımında (lib.rs yeniden yazılırken) kalkar.
#[allow(dead_code)]
mod process;
mod skip_list;
mod winget;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir; Windows binary'sine
// girmez. Tersi de geçerli — Windows'a özel kod Linux'ta derlenmez.
#[cfg(target_os = "linux")]
mod linux;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init())
        // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
        .manage(commands::UpgradeState::default());

    builder = builder.invoke_handler(tauri::generate_handler![
        // Windows komutları — platforma bakılmaksızın kaydedilir; gövdeleri
        // #[cfg(windows)] ile korunduğu için Linux'ta compile error vermez.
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
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
    ]);

    // Linux komutları yalnızca Linux derlemesinde kaydedilir.
    #[cfg(target_os = "linux")]
    {
        builder = builder.invoke_handler(tauri::generate_handler![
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
    }

    // v0.5.0: Sistem tepsisi (tray) ikonu — setup içinde AppHandle ile kurulur
    // (Builder Manager trait'ini implement etmez). X ile pencere gizlenir, tray'de kalır.
    builder = builder.setup(|app| {
        let quit_item = MenuItem::with_id(app, "quit", "Tamamen Çık", true, None::<&str>)
            .expect("menü öğesi oluşturulamadı");
        let show_item = MenuItem::with_id(app, "show", "Göster", true, None::<&str>)
            .expect("menü öğesi oluşturulamadı");
        let menu = Menu::with_items(app, &[&show_item, &quit_item])
            .expect("tray menüsü oluşturulamadı");
        let _tray = TrayIconBuilder::with_id("main")
            .icon(app.default_window_icon().cloned().expect("ikon yok"))
            .tooltip("UpdateFlow — Güncelleme Merkezi")
            .menu(&menu)
            .on_menu_event(|app, event| match event.id.as_ref() {
                "quit" => {
                    app.exit(0);
                }
                "show" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                // Sola tık: pencereyi göster/gizle (Windows tek tık davranışı).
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
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                }
            })
            .build(app)
            .expect("tray ikonu oluşturulamadı");
        Ok(())
    });

    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
            // X butonu: uygulamayı kapatma, pencereyi gizle (tray'de kal).
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } = &event
            {
                if label == "main" {
                    api.prevent_close();
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.hide();
                    }
                }
            }
            // Uygulamadan çıkılırken süren winget süreci arkada sahipsiz kalmasın.
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
}
