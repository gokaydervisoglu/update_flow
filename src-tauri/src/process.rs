//! Platformdan bağımsız süreç yardımcıları.
//!
//! - [`emit`]: `"update-log"` olayıyla arayüze günlük satırı yollar.
//! - [`run_scan`]: salt-okunur tarama komutlarını zaman aşımıyla çalıştırır;
//!   stdout ve stderr eşzamanlı toplanır, boru kilitlenmesi olmaz. Sürecin
//!   bitmesi de çıktının okunması da aynı son tarihe bağlıdır; akış başına en
//!   fazla `MAX_CAPTURE_BYTES` bayt tutulur.
//! - [`stderr_kind`]: stderr'e yazılan bir satırın günlük türü ("error" ya da "info").
//! - [`active_ops`] / [`OpGuard`]: sürmekte olan güncelleme sayacı. Sıfırdan
//!   büyükken pencere kapatma onaya bağlanır (bkz. `lib.rs`).

use std::io::{self, Read};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, TryRecvError};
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
pub fn hidden_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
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

/// Bir akıştan (stdout ya da stderr) tutulan en fazla bayt.
const MAX_CAPTURE_BYTES: usize = 16 * 1024 * 1024;

/// Sürecin ve okuyucu sonuçlarının yoklanma aralığı.
const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// `kill()`'dan sonra sürecin çekilmesi için verilen en fazla süre.
const REAP_GRACE: Duration = Duration::from_secs(2);

/// [`reap`] içindeki yoklama adımı.
const REAP_STEP: Duration = Duration::from_millis(20);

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
///
/// Çağrıldığı iş parçacığını en fazla `timeout` kadar bloklar (bir yoklama
/// adımı kadar sapma ve süreç kesmesi için en fazla `REAP_GRACE` hariç); bu
/// yüzden Tauri komutlarında yalnız `spawn_blocking` içinden çağrılmalıdır.
/// Torunlarından biri boruyu açık tutan bir taramanın okuyucu iş parçacıkları,
/// o boru kapanana kadar arka planda kalır (kabul edilmiş; tarama başına en
/// fazla iki).
pub fn run_scan(cmd: Command, label: &str, timeout: Duration) -> Result<ScanOutput, String> {
    let child = start_scan(cmd)
        .map_err(|e| local_format!("{label} başlatılamadı: {e}", "Could not start {label}: {e}"))?;
    finish_scan(child, label, timeout)
}

// WinGet aramasında başlatma hatası çevrilmiş mesajdan çıkarılmamalı.
pub(crate) fn start_scan(mut cmd: Command) -> io::Result<Child> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
}

pub(crate) fn finish_scan(
    mut child: Child,
    label: &str,
    timeout: Duration,
) -> Result<ScanOutput, String> {
    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        let _ = child.kill();
        reap(&mut child);
        return Err(local_format!(
            "{label} çıktısı okunamadı",
            "Could not read output from {label}"
        ));
    };

    // Okuyucular hiç `join` edilmez, sonuçları kanaldan gelir: torunlarından
    // biri boruyu açık tutsa bile sonsuz bekleme olmaz.
    let (tx, rx) = mpsc::channel();
    spawn_reader(tx.clone(), Stream::Stdout, stdout);
    spawn_reader(tx, Stream::Stderr, stderr);

    // Sürecin bitmesi de çıktının okunması da aynı son tarihe bağlıdır.
    let deadline = Instant::now() + timeout;
    // Okunan çıktılar; indeks `Stream` sırası (0: stdout, 1: stderr).
    let mut captured: [Option<String>; 2] = [None, None];
    let status = loop {
        // 1) Hazır olan okuyucu sonuçları toplanır.
        loop {
            match rx.try_recv() {
                Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
                Ok((_, Err(e))) => return Err(fail_after_read_error(&mut child, label, e)),
                Err(TryRecvError::Empty) | Err(TryRecvError::Disconnected) => break,
            }
        }

        // 2) Süreç bitti mi?
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Err(e) => {
                let _ = child.kill();
                reap(&mut child);
                return Err(format!("{label} beklenirken hata: {e}"));
            }
            Ok(None) => {}
        }

        // 3) Son tarih geçti mi?
        if Instant::now() >= deadline {
            let _ = child.kill();
            reap(&mut child);
            // Kısmi çıktı verilmez: borular hâlâ açık olabilir, tamamlanmış satır yok.
            return Err(local_format!(
                "{label} yanıt vermedi: komut {} saniye içinde bitmedi. Tekrar deneyin.",
                "{label} timed out after {} seconds. Try again.",
                timeout.as_secs()
            ));
        }

        // 4) Kısa bir bekleme; okuyucu sonucu bekleniyorsa mesaj gelince erken uyanır.
        if captured.iter().any(Option::is_none) {
            match rx.recv_timeout(POLL_INTERVAL) {
                Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
                Ok((_, Err(e))) => return Err(fail_after_read_error(&mut child, label, e)),
                Err(RecvTimeoutError::Timeout) => {}
                // Kanal kapandı ama bir sonuç hâlâ eksik: sıkı döngüye düşmemek için uyku.
                Err(RecvTimeoutError::Disconnected) => std::thread::sleep(POLL_INTERVAL),
            }
        } else {
            std::thread::sleep(POLL_INTERVAL);
        }
    };

    // Süreç bitti; kalan okuyucu sonuçları da aynı son tarihe kadar beklenir.
    while captured.iter().any(Option::is_none) {
        match rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
            Ok((_, Err(e))) => {
                return Err(local_format!(
                    "{label} çıktısı okunamadı: {e}",
                    "Could not read output from {label}: {e}"
                ))
            }
            Err(RecvTimeoutError::Timeout) => {
                return Err(local_format!("{label} yanıt vermedi: süreç bitti ama çıktısı {} saniye içinde okunamadı (arka planda kalan bir süreç boruyu açık tutuyor olabilir).", "{label} exited but its output could not be read within {} seconds. A background process may still hold the pipe open.",
                    timeout.as_secs()
                ));
            }
            // Bir sonuç hâlâ eksik ama okuyuculardan artık veri gelmeyecek.
            Err(RecvTimeoutError::Disconnected) => {
                return Err(local_format!(
                    "{label} çıktısı okunamadı",
                    "Could not read output from {label}"
                ));
            }
        }
    }

    let (Some(stdout_text), Some(stderr_text)) = (captured[0].take(), captured[1].take()) else {
        return Err(local_format!(
            "{label} çıktısı okunamadı",
            "Could not read output from {label}"
        ));
    };
    Ok(ScanOutput {
        stdout: stdout_text,
        stderr: stderr_text,
        code: status.code(),
    })
}

// Windows'ta yalnız testlerde kullanılır (Linux taramaları her derlemede kullanır).
#[cfg_attr(windows, allow(dead_code))]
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
        None => crate::local("sinyal", "signal").to_string(),
    };
    match last_line(&out.stderr).or_else(|| last_line(&out.stdout)) {
        Some(detail) => local_format!(
            "{label} başarısız oldu (çıkış kodu {code}): {detail}",
            "{label} failed (exit code {code}): {detail}"
        ),
        None => local_format!(
            "{label} başarısız oldu (çıkış kodu {code}).",
            "{label} failed (exit code {code})."
        ),
    }
}

/// Metnin boş olmayan son satırı, en fazla 300 karakter. Satırlar `\n` ve `\r`
/// ile ayrılır (ilerleme çerçeveleri tek satırda birleşmez).
fn last_line(text: &str) -> Option<String> {
    let line = text
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .last()?;
    Some(line.chars().take(300).collect())
}

/// Bir okuyucunun hangi boruyu okuduğu. Sırası (`Stdout` = 0) `run_scan`'deki
/// sonuç dizisinin indeksidir.
#[derive(Clone, Copy)]
enum Stream {
    Stdout,
    Stderr,
}

/// Boruyu arka planda okuyan iş parçacığını başlatır; sonucu tek bir mesajla kanala gelir.
fn spawn_reader(
    tx: mpsc::Sender<(Stream, io::Result<String>)>,
    stream: Stream,
    reader: impl Read + Send + 'static,
) {
    std::thread::spawn(move || {
        let _ = tx.send((stream, read_capped(reader)));
    });
}

/// Bir boruyu sonuna kadar 8 KiB'lik parçalarla okur; en fazla `MAX_CAPTURE_BYTES`
/// bayt tutar.
///
/// Akış sınırı aşarsa okuma bırakılır ve "çok büyük" içeren bir hata döner. Okuma
/// hatası da hata olarak döner: yarım çıktı tamamlanmış sayılmaz.
fn read_capped(mut reader: impl Read) -> io::Result<String> {
    const CHUNK: usize = 8 * 1024;
    let mut bytes = Vec::new();
    let mut buf = [0u8; CHUNK];
    loop {
        let read = match reader.read(&mut buf) {
            Ok(read) => read,
            // Sinyalle bölünen okuma yeniden denenir; diğer hatalar döner.
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if read == 0 {
            return Ok(String::from_utf8_lossy(&bytes).into_owned());
        }
        if bytes.len() + read > MAX_CAPTURE_BYTES {
            return Err(io::Error::other(local_format!(
                "çıktı çok büyük (akış başına en fazla {MAX_CAPTURE_BYTES} bayt)",
                "output too large (maximum {MAX_CAPTURE_BYTES} bytes per stream)"
            )));
        }
        bytes.extend_from_slice(&buf[..read]);
    }
}

/// Sürecin okunan akışında hata çıkınca çağrılır: süreç sonlandırılır (bitmesi
/// beklenir) ve kullanıcıya gösterilecek hata döner. Yarım çıktı tamamlanmış
/// sayılmaz.
fn fail_after_read_error(child: &mut Child, label: &str, e: io::Error) -> String {
    let _ = child.kill();
    reap(child);
    local_format!(
        "{label} çıktısı okunamadı: {e}",
        "Could not read output from {label}: {e}"
    )
}

/// `kill()`'dan sonra sürecin çekilmesini (`try_wait()`) en fazla `REAP_GRACE` bekler.
///
/// Kesilemeyen uykuda kalmış bir süreç bu süre içinde ölmezse vazgeçilir; böyle bir
/// süreç uygulama çıkana kadar zombi olarak kalabilir (kabul edilmiş, ender görülür).
pub(crate) fn reap(child: &mut Child) {
    let give_up = Instant::now() + REAP_GRACE;
    loop {
        match child.try_wait() {
            Ok(Some(_)) | Err(_) => return,
            Ok(None) if Instant::now() >= give_up => return,
            Ok(None) => std::thread::sleep(REAP_STEP),
        }
    }
}

/// stderr'e yazılan bir satırın günlük türü. Satır geldiğinde komutun başarılı
/// olup olmayacağı bilinmez: hata gibi görünenler "error", uyarı ve bildirimler
/// "info" sayılır. Kesin kararı süreç bitince çağıran verir.
pub fn stderr_kind(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    let looks_like_error = lower.starts_with("e:")
        || lower.starts_with("err")
        || lower.contains("error")
        || lower.contains("err!")
        || lower.contains("fatal")
        || lower.contains("killed")
        || lower.contains("segmentation fault")
        || lower.contains("core dumped")
        || lower.contains("dependency problems")
        || line.starts_with('✖');
    if looks_like_error {
        "error"
    } else {
        "info"
    }
}

// Sayaç süreç genelinde olduğundan yalnız sayacı ölçen testleri sırala.
#[cfg(test)]
pub(crate) static GUARD_TEST: std::sync::Mutex<()> = std::sync::Mutex::new(());

static ACTIVE_OPS: AtomicUsize = AtomicUsize::new(0);

/// Sürmekte olan güncelleme sayısı.
pub fn active_ops() -> usize {
    ACTIVE_OPS.load(Ordering::SeqCst)
}

/// Oluşturulduğunda [`active_ops`]'i 1 artıran, düşürülünce azaltan koruma.
/// Güncelleme süresince canlı tutulur. Alanı gizlidir: örnek yalnız
/// [`OpGuard::enter`] ile kurulabilir, yani sayaç artmadan örnek oluşmaz.
#[derive(Debug)]
pub struct OpGuard {
    _lock: std::sync::RwLockReadGuard<'static, ()>,
}

static OPERATIONS: std::sync::RwLock<()> = std::sync::RwLock::new(());

pub fn installing_update() -> bool {
    OPERATIONS.try_read().is_err()
}

pub fn exclusive_install() -> Result<std::sync::RwLockWriteGuard<'static, ()>, String> {
    OPERATIONS.try_write().map_err(|_| "busy".to_string())
}

impl OpGuard {
    pub fn enter() -> Result<Self, String> {
        let lock = OPERATIONS.try_read().map_err(|_| {
            crate::local("UpdateFlow güncelleniyor.", "UpdateFlow is updating.").to_string()
        })?;
        ACTIVE_OPS.fetch_add(1, Ordering::SeqCst);
        Ok(Self { _lock: lock })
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
        let _lock = GUARD_TEST.lock().unwrap();
        let before = active_ops();
        {
            let _g1 = OpGuard::enter().unwrap();
            assert!(exclusive_install().is_err());
            assert_eq!(active_ops(), before + 1);
            let _g2 = OpGuard::enter().unwrap();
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
        let err = run_scan(
            hidden_command("bu-program-yok-updateflow"),
            "yok",
            SCAN_TIMEOUT,
        )
        .unwrap_err();
        assert!(err.contains("başlatılamadı"), "{err}");
    }

    #[cfg(unix)]
    #[test]
    fn scan_times_out_and_kills_slow_command() {
        // Betik kendi PID'ini dosyaya yazar; Err'den sonra `kill -0` ile sürecin
        // gerçekten öldüğü denetlenir.
        let pid_file = std::env::temp_dir().join(format!(
            "updateflow-scan-timeout-{}.pid",
            std::process::id()
        ));
        let script = format!("echo $$ > '{}'; exec sleep 30", pid_file.display());
        let started = Instant::now();
        let err = scan(&script, Duration::from_secs(2)).unwrap_err();
        assert!(err.contains("yanıt vermedi"), "{err}");
        assert!(
            started.elapsed() < Duration::from_secs(6),
            "zaman aşımı gecikti"
        );

        let pid: u32 = std::fs::read_to_string(&pid_file)
            .expect("PID dosyası yazılmalıydı")
            .trim()
            .parse()
            .expect("PID dosyasında bir sayı olmalı");
        let probe = format!("kill -0 {pid} 2>/dev/null");
        let status = hidden_command("sh")
            .args(["-c", probe.as_str()])
            .status()
            .expect("kill -0 süreci başlatılamadı");
        assert!(!status.success(), "süreç {pid} hâlâ çalışıyor");
        let _ = std::fs::remove_file(&pid_file);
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

    #[cfg(unix)]
    #[test]
    fn scan_times_out_when_grandchild_holds_pipe() {
        // `sh` hemen biter ama torunu (`sleep 5`) stderr'i açık tutar: okuma da
        // aynı son tarihe bağlı olmalı, yoksa `run_scan` boru kapanana kadar bekler.
        let started = Instant::now();
        let err = scan("sleep 5 >&2 & echo tamam", Duration::from_millis(300)).unwrap_err();
        assert!(err.contains("yanıt vermedi"), "{err}");
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "son tarih aşıldı"
        );
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_nonzero_exit_code() {
        let out = scan("exit 3", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.code, Some(3));
        assert!(!out.success());
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_signal_death() {
        let out = scan("kill -9 $$", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.code, None);
        assert!(failure_message("x", &out).contains("çıkış kodu sinyal"));
    }

    #[cfg(unix)]
    #[test]
    fn scan_rejects_output_over_capture_limit() {
        // Sınırın bir bayt fazlası: okuma durur, çıktı "tamamlandı" sayılmaz.
        let over = MAX_CAPTURE_BYTES + 1;
        let started = Instant::now();
        let err = scan(
            &format!("head -c {over} /dev/zero | tr '\\0' 'x'"),
            SCAN_TIMEOUT,
        )
        .err()
        .expect("sınır aşılınca Err dönmeli");
        assert!(err.contains("çok büyük"), "{err}");
        assert!(
            started.elapsed() < Duration::from_secs(20),
            "sınır denetimi gecikti"
        );
    }

    #[cfg(unix)]
    #[test]
    fn scan_does_not_deadlock_on_large_stdout() {
        // 200 KB stdout, küçük stderr: boru tamponu (64 KB) aşılır ama kilitlenme olmaz.
        let out = scan(
            "head -c 200000 /dev/zero | tr '\\0' 'x'; echo tamam >&2",
            Duration::from_secs(20),
        )
        .unwrap();
        assert_eq!(out.stderr.trim(), "tamam");
        assert_eq!(out.stdout.len(), 200000);
    }

    #[test]
    fn failure_message_splits_carriage_return_progress_frames() {
        // İlerleme çerçeveleri satır besleme ile ayrılır; ayrıntı yalnız son çerçevedir.
        let out = ScanOutput {
            stdout: String::new(),
            stderr: "0%\r50%\rE: paket bozuk\n".into(),
            code: Some(100),
        };
        assert_eq!(
            failure_message("apt", &out),
            "apt başarısız oldu (çıkış kodu 100): E: paket bozuk"
        );
    }

    #[test]
    fn stderr_kind_marks_error_looking_lines() {
        assert_eq!(stderr_kind("E: Unable to fetch some archives"), "error");
        assert_eq!(
            stderr_kind("dpkg: error processing package foo (--install):"),
            "error"
        );
        assert_eq!(stderr_kind("tool error code EACCES"), "error");
        assert_eq!(stderr_kind("tool ERR! command failed"), "error");
        assert_eq!(
            stderr_kind("Error executing command as another user: Not authorized"),
            "error"
        );
        assert_eq!(stderr_kind("error: no snaps refreshed"), "error");
        assert_eq!(stderr_kind("✖ snap kurulu değil."), "error");
        assert_eq!(stderr_kind("Killed"), "error");
        assert_eq!(stderr_kind("Segmentation fault (core dumped)"), "error");
        assert_eq!(
            stderr_kind("dpkg: dependency problems prevent configuration of foo:"),
            "error"
        );
    }

    #[test]
    fn stderr_kind_keeps_warnings_and_notices_info() {
        assert_eq!(
            stderr_kind("debconf: unable to initialize frontend: Dialog"),
            "info"
        );
        assert_eq!(
            stderr_kind("tool warn deprecated Package: subname@1.0.0"),
            "info"
        );
        assert_eq!(stderr_kind("tool notice"), "info");
        assert_eq!(
            stderr_kind("tool notice new major version available! 10 -> 11"),
            "info"
        );
        assert_eq!(
            stderr_kind("update-alternatives: warning: skip creation"),
            "info"
        );
        assert_eq!(stderr_kind(""), "info");
    }

    #[test]
    fn failure_message_truncates_long_line_to_300_chars() {
        let out = ScanOutput {
            stdout: String::new(),
            stderr: "x".repeat(1000),
            code: Some(100),
        };
        let message = failure_message("apt", &out);
        let detail = message.split_once("): ").expect("ayraç olmalı").1;
        assert_eq!(detail.chars().count(), 300);
    }
}
