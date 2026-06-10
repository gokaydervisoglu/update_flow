mod commands;
mod powershell;
mod winget;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(commands::UpgradeState::default())
        .invoke_handler(tauri::generate_handler![
            commands::winget_version,
            commands::winget_list_upgrades,
            commands::winget_upgrade,
            commands::cancel_upgrade,
            commands::kill_all_winget,
            commands::launch_nvidia_app,
            commands::windows_updates_scan,
            commands::windows_update_start_install,
            commands::open_windows_update_settings,
            commands::gpu_info,
            commands::system_info,
        ])
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
            // Uygulamadan çıkılırken süren winget süreci arkada sahipsiz kalmasın
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
}
