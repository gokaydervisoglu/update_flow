//! Platformdan bağımsız süreç yardımcıları.
//!
//! - [`emit`]: `"update-log"` olayıyla arayüze günlük satırı yollar.
//! - [`run_scan`]: salt-okunur tarama komutlarını zaman aşımıyla çalıştırır;
//!   stdout ve stderr eşzamanlı toplanır, boru kilitlenmesi olmaz.
//! - [`active_ops`] / [`OpGuard`]: sürmekte olan güncelleme sayacı. Sıfırdan
//!   büyükken pencere kapatma onaya bağlanır (bkz. `lib.rs`).

use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// `"update-log"` olayının yükü.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub line: String,
    pub kind: String,
}

/// Arayüze bir günlük satırı yollar. `kind`: "info" | "progress" | "error" | "done".
pub fn emit(app: &AppHandle, line: impl Into<String>, kind: &str) {
    let _ = app.emit(
        "update-log",
        LogLine {
            line: line.into(),
            kind: kind.to_string(),
        },
    );
}

/// Konsol penceresi açmadan komut oluşturur (Windows'ta `CREATE_NO_WINDOW`).
pub fn hidden_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Salt-okunur tarama komutlarının zaman aşımı.
pub const SCAN_TIMEOUT: Duration = Duration::from_secs(180);

/// Tarama komutunun sonucu. Çıkış kodu süreç sinyalle bittiyse `None`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScanOutput {
    pub stdout: String,
    pub stderr: String,
    pub code: Option<i32>,
}

impl ScanOutput {
    pub fn success(&self) -> bool {
        self.code == Some(0)
    }
}

/// Salt-okunur bir komutu çalıştırır ve tüm çıktısını döner.
///
/// `label` hata mesajlarında program adı olarak kullanılır. Süreç `timeout`
/// süresinde bitmezse sonlandırılır ve hata döner. Çıkış kodu burada
/// değerlendirilmez; karar çağırana aittir (bkz. [`require_success`]).
pub fn run_scan(mut cmd: Command, label: &str, timeout: Duration) -> Result<ScanOutput, String> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("{label} başlatılamadı: {e}"))?;

    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(format!("{label} çıktısı okunamadı"));
    };

    // İki boru da arka planda boşaltılır: stderr tamponu dolsa da süreç bloke olmaz.
    let out_thread = std::thread::spawn(move || read_all(stdout));
    let err_thread = std::thread::spawn(move || read_all(stderr));

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!(
                        "{label} yanıt vermedi: komut {} saniye içinde bitmedi. Tekrar deneyin.",
                        timeout.as_secs()
                    ));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("{label} beklenirken hata: {e}"));
            }
        }
    };

    // Süreç bitti; borular kapanınca okuyucular da biter.
    let stdout_text = out_thread.join().unwrap_or_default();
    let stderr_text = err_thread.join().unwrap_or_default();
    Ok(ScanOutput {
        stdout: stdout_text,
        stderr: stderr_text,
        code: status.code(),
    })
}

/// Çıkış kodu sıfır değilse kullanıcıya gösterilebilecek bir hata döner.
pub fn require_success(label: &str, out: &ScanOutput) -> Result<(), String> {
    if out.success() {
        Ok(())
    } else {
        Err(failure_message(label, out))
    }
}

/// Başarısız bir komut için kısa hata metni: stderr'in (yoksa stdout'un) boş
/// olmayan son satırı, en fazla 300 karakter.
pub fn failure_message(label: &str, out: &ScanOutput) -> String {
    let code = match out.code {
        Some(code) => code.to_string(),
        None => "sinyal".to_string(),
    };
    match last_line(&out.stderr).or_else(|| last_line(&out.stdout)) {
        Some(detail) => format!("{label} başarısız oldu (çıkış kodu {code}): {detail}"),
        None => format!("{label} başarısız oldu (çıkış kodu {code})."),
    }
}

/// Metnin boş olmayan son satırı, en fazla 300 karakter.
fn last_line(text: &str) -> Option<String> {
    let line = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .last()?;
    Some(line.chars().take(300).collect())
}

fn read_all(mut reader: impl Read) -> String {
    let mut bytes = Vec::new();
    let _ = reader.read_to_end(&mut bytes);
    String::from_utf8_lossy(&bytes).into_owned()
}

static ACTIVE_OPS: AtomicUsize = AtomicUsize::new(0);

/// Sürmekte olan güncelleme sayısı.
pub fn active_ops() -> usize {
    ACTIVE_OPS.load(Ordering::SeqCst)
}

/// Oluşturulduğunda [`active_ops`]'i 1 artıran, düşürülünce azaltan koruma.
/// Güncelleme süresince canlı tutulur.
#[derive(Debug)]
pub struct OpGuard;

impl OpGuard {
    pub fn enter() -> Self {
        ACTIVE_OPS.fetch_add(1, Ordering::SeqCst);
        Self
    }
}

impl Drop for OpGuard {
    fn drop(&mut self) {
        ACTIVE_OPS.fetch_sub(1, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    fn scan(script: &str, timeout: Duration) -> Result<ScanOutput, String> {
        let mut cmd = hidden_command("sh");
        cmd.args(["-c", script]);
        run_scan(cmd, "sh", timeout)
    }

    #[test]
    fn failure_message_uses_last_stderr_line() {
        let out = ScanOutput {
            stdout: "ilk\n".into(),
            stderr: " W: uyarı\nE: bozuk paket\n".into(),
            code: Some(100),
        };
        assert_eq!(
            failure_message("apt", &out),
            "apt başarısız oldu (çıkış kodu 100): E: bozuk paket"
        );
    }

    #[test]
    fn failure_message_falls_back_to_stdout_then_code() {
        let stderr_empty = ScanOutput {
            stdout: "sadece stdout\n".into(),
            stderr: " \n".into(),
            code: Some(2),
        };
        assert_eq!(
            failure_message("x", &stderr_empty),
            "x başarısız oldu (çıkış kodu 2): sadece stdout"
        );
        let both_empty = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: None,
        };
        assert_eq!(
            failure_message("x", &both_empty),
            "x başarısız oldu (çıkış kodu sinyal)."
        );
    }

    #[test]
    fn require_success_passes_only_on_zero_exit() {
        let ok = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: Some(0),
        };
        assert_eq!(require_success("x", &ok), Ok(()));
        let bad = ScanOutput {
            stdout: String::new(),
            stderr: "hata".into(),
            code: Some(1),
        };
        assert!(require_success("x", &bad).is_err());
        let signalled = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: None,
        };
        assert!(!signalled.success());
    }

    #[test]
    fn op_guard_counts_active_operations() {
        let before = active_ops();
        {
            let _g1 = OpGuard::enter();
            assert_eq!(active_ops(), before + 1);
            let _g2 = OpGuard::enter();
            assert_eq!(active_ops(), before + 2);
        }
        assert_eq!(active_ops(), before);
    }

    #[cfg(unix)]
    #[test]
    fn scan_captures_stdout() {
        let out = scan("printf 'a\\nb\\n'", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.stdout, "a\nb\n");
        assert!(out.success());
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_spawn_error() {
        let err =
            run_scan(hidden_command("bu-program-yok-updateflow"), "yok", SCAN_TIMEOUT).unwrap_err();
        assert!(err.contains("başlatılamadı"), "{err}");
    }

    #[cfg(unix)]
    #[test]
    fn scan_times_out_and_kills_slow_command() {
        let started = Instant::now();
        let err = scan("sleep 30", Duration::from_millis(300)).unwrap_err();
        assert!(err.contains("yanıt vermedi"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(5), "zaman aşımı gecikti");
    }

    #[cfg(unix)]
    #[test]
    fn scan_does_not_deadlock_on_large_stderr() {
        // 200 KB stderr, küçük stdout: boru tamponu (64 KB) aşılır ama kilitlenme olmaz.
        let out = scan(
            "head -c 200000 /dev/zero | tr '\\0' 'x' >&2; echo tamam",
            Duration::from_secs(20),
        )
        .unwrap();
        assert_eq!(out.stdout.trim(), "tamam");
        assert_eq!(out.stderr.len(), 200000);
    }
}
