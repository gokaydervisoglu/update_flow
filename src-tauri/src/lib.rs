mod commands;
mod powershell;
mod winget;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::winget_version,
            commands::winget_list_upgrades,
            commands::winget_upgrade,
            commands::windows_updates_scan,
            commands::windows_update_start_install,
            commands::open_windows_update_settings,
            commands::gpu_info,
            commands::system_info,
        ])
        .run(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı");
}
