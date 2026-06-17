//! Komut çıktısını satır satır `"update-log"` olayıyla arayüze akıtır.
//!
//! Bu, `commands.rs`'teki winget stream mantığının jenerikleştirilmiş halidir.
//! Hem kullanıcı yetkisindeki komutları (npm) hem pkexec ile çalışan helper
//! çıktısını akıtabilir.

use std::io::Read;
use std::process::{Command, Stdio};

use tauri::{AppHandle, Emitter};

/// `update-log` olayıyla arayüze gönderilen satır.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct LogLine {
    line: String,
    kind: String,
}

fn emit(app: &AppHandle, line: String, kind: &str) {
    let _ = app.emit(
        "update-log",
        LogLine {
            line,
            kind: kind.to_string(),
        },
    );
}

/// Bir komutu çalıştırır, stdout'unu satır satır `"update-log"` olayıyla akıtır.
/// Komutun başarılı olup olmadığını (exit code 0) döndürür.
pub fn run_and_stream(app: &AppHandle, program: &str, args: &[&str]) -> Result<bool, String> {
    let mut child = Command::new(program)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{program} başlatılamadı: {e}"))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| format!("{program} çıktısı okunamadı"))?;

    let mut buf: Vec<u8> = Vec::new();
    let mut last_emitted = String::new();
    for byte in stdout.bytes() {
        let b = byte.map_err(|e| format!("{program} çıktısı okunamadı: {e}"))?;
        if b == b'\n' || b == b'\r' {
            flush_line(app, &mut buf, &mut last_emitted);
        } else {
            buf.push(b);
        }
    }
    flush_line(app, &mut buf, &mut last_emitted);

    let status = child
        .wait()
        .map_err(|e| format!("{program} beklenirken hata: {e}"))?;

    if !status.success() {
        let mut err = String::new();
        if let Some(mut stderr) = child.stderr.take() {
            let _ = stderr.read_to_string(&mut err);
        }
        let err = err.trim();
        if !err.is_empty() {
            emit(app, err.to_string(), "error");
        }
    }
    Ok(status.success())
}

fn flush_line(app: &AppHandle, buf: &mut Vec<u8>, last_emitted: &mut String) {
    if buf.is_empty() {
        return;
    }
    let raw = String::from_utf8_lossy(buf).to_string();
    buf.clear();
    // Kontrol karakterlerini ve apt/snap spinner'larını ayıkla.
    let clean: String = raw
        .chars()
        .filter(|c| !c.is_control())
        .collect();
    let clean = clean.trim().to_string();
    if clean.is_empty() || clean == *last_emitted {
        return;
    }
    *last_emitted = clean.clone();
    let kind = if clean.contains('%') || clean.contains('█') || clean.contains('▒') {
        "progress"
    } else {
        "info"
    };
    emit(app, clean, kind);
}
