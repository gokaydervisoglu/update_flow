use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Komut çalışırken konsol penceresi açılmasını engeller.
#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn hidden_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

/// PowerShell betiği çalıştırır ve stdout'u UTF-8 olarak döndürür.
/// Türkçe sistemlerde kod sayfası sorunlarını önlemek için çıktı
/// kodlaması betik başında UTF-8'e zorlanır.
pub fn run_powershell(script: &str) -> Result<String, String> {
    let full = format!(
        "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; {script}"
    );
    let output = hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &full,
        ])
        .output()
        .map_err(|e| format!("PowerShell başlatılamadı: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr.trim();
        return Err(if msg.is_empty() {
            format!("PowerShell {} koduyla sonlandı", output.status)
        } else {
            msg.to_string()
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

/// `ConvertTo-Json` tek öğede dizi yerine nesne döndürür; bu yardımcı
/// her iki durumu da diziye normalleştirir.
pub fn json_as_array(value: serde_json::Value) -> Vec<serde_json::Value> {
    match value {
        serde_json::Value::Array(items) => items,
        serde_json::Value::Null => Vec::new(),
        other => vec![other],
    }
}
