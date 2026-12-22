use std::time::Duration;
use tauri::{utils::config::BundleType, AppHandle};
use tauri_plugin_updater::{Update, UpdaterExt};

fn channel() -> Result<(), &'static str> {
    match tauri::utils::platform::bundle_type() {
        #[cfg(windows)]
        Some(BundleType::Nsis) if crate::elevation::elevation_status() => Err("elevated"),
        #[cfg(windows)]
        Some(BundleType::Nsis) => Ok(()),
        #[cfg(target_os = "linux")]
        Some(BundleType::AppImage) if std::env::var_os("APPIMAGE").is_some() => Ok(()),
        #[cfg(target_os = "linux")]
        Some(BundleType::Deb) => Ok(()),
        _ => Err("unsupported"),
    }
}

async fn available(app: &AppHandle) -> Result<Option<Update>, &'static str> {
    channel()?;
    app.updater_builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| "configuration")?
        .check()
        .await
        .map_err(|_| "check")
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<String>, &'static str> {
    Ok(available(&app).await?.map(|update| update.version))
}

#[tauri::command]
pub async fn install_update(app: AppHandle, version: String) -> Result<(), String> {
    // Re-check the trusted feed and require approval again if the release changed.
    let mut update = available(&app)
        .await?
        .filter(|update| update.version == version)
        .ok_or("changed")?;

    // Debian/Ubuntu (.deb) kurulumları imzalı APT deposu + pkexec yardımcı hizmeti ile güncellenir.
    #[cfg(target_os = "linux")]
    if matches!(tauri::utils::platform::bundle_type(), Some(BundleType::Deb)) {
        if crate::process::active_ops() > 0 {
            return Err("busy".into());
        }
        let handle = app.clone();
        let outcome = tauri::async_runtime::spawn_blocking(move || {
            crate::linux::polkit::run_helper(&handle, "session-apt", &["update-flow".to_string()])
        })
        .await
        .map_err(|_| "install".to_string())?
        .map_err(|_| "install".to_string())?;
        if matches!(
            outcome.status,
            crate::linux::polkit::UpgradeStatus::Success
        ) {
            app.restart();
        }
        return Err("install".into());
    }

    update.timeout = Some(Duration::from_secs(600));
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|_| "download")?;
    // Reserve installation only after signature verification. A package operation
    // that began during the download takes priority.
    let _exclusive = crate::process::exclusive_install()?;
    update.install(bytes).map_err(|_| "install")?;
    #[cfg(target_os = "linux")]
    app.restart();
    #[cfg(windows)]
    Ok(())
}
