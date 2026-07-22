mod commands;
mod powershell;
mod winget;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir; Windows binary'sine
// girmez. Tersi de geçerli — Windows'a özel kod Linux'ta derlenmez.
#[cfg(target_os = "linux")]
mod linux;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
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

    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
            // Uygulamadan çıkılırken süren winget süreci arkada sahipsiz kalmasın.
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
}
