/// PowerShell betiği çalıştırır ve stdout'u UTF-8 olarak döndürür.
/// Türkçe sistemlerde kod sayfası sorunlarını önlemek için çıktı
/// kodlaması betik başında UTF-8'e zorlanır. Tarama zaman aşımı geçerlidir
/// (`crate::process::SCAN_TIMEOUT`).
pub fn run_powershell(script: &str) -> Result<String, String> {
    let full = format!(
        "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; {script}"
    );
    let mut cmd = crate::process::hidden_command("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &full,
    ]);
    let out = crate::process::run_scan(cmd, "powershell.exe", crate::process::SCAN_TIMEOUT)?;

    if !out.success() {
        let msg = out.stderr.trim();
        return Err(if msg.is_empty() {
            local_format!(
                "PowerShell {} koduyla sonlandı",
                "PowerShell exited with code {}",
                out.code
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "bilinmeyen".to_string())
            )
        } else {
            msg.to_string()
        });
    }
    Ok(out.stdout.trim().to_string())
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
