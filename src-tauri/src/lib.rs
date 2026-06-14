mod commands;
mod powershell;
mod winget;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir; Windows binary'sine
// girmez. Tersi de geçerli — Windows'a özel kod Linux'ta derlenmez.
#[cfg(target_os = "linux")]
mod linux;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_os::init());

    builder = builder.invoke_handler(tauri::generate_handler![
        // Windows komutları — platforma bakılmaksızın kaydedilir; gövdeleri
        // #[cfg(windows)] ile korunduğu için Linux'ta compile error vermez.
        commands::winget_version,
        commands::winget_list_upgrades,
        commands::winget_upgrade,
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
            linux::snap_list,
            linux::snap_refresh,
            linux::npm_list_outdated,
            linux::npm_upgrade,
            linux::system_info_linux,
        ]);
    }

    builder
        .run(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı");
}
