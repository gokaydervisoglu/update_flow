//! Komut çıktısını satır satır `"update-log"` olayıyla arayüze akıtır.
//!
//! `commands.rs`'teki winget akışının Linux karşılığıdır: pkexec ile çalışan
//! helper çıktısını akıtır. stdout ve stderr ayrı iş parçacıklarında eşzamanlı okunur;
//! boru tamponu dolsa da süreç kilitlenmez ve stderr başarılı çıkışta da
//! günlüğe düşer.
//!
//! [`run_and_stream`] engelleyicidir: `spawn_blocking` içinde çağrılmalıdır.

use std::io::{ErrorKind, Read};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::process::{self, stderr_kind};

/// Sürecin sonucu: başarı bayrağı ve çıkış kodu (sinyalle bittiyse `None`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StreamOutcome {
    pub success: bool,
    pub code: Option<i32>,
}

/// Tek bir okuma çağrısının en çok baytı (bayt başına sistem çağrısı olmasın).
const READ_CHUNK_BYTES: usize = 8 * 1024;
/// Bir günlük satırı için saklanan en çok bayt; fazlası atılır.
const MAX_LINE_BYTES: usize = 16 * 1024;
/// Süreç yaşarken çıkışının yoklanma aralığı.
const POLL_INTERVAL: Duration = Duration::from_millis(50);
/// Süreç bittikten sonra çıktının tamamlanması için tanınan süre.
const DRAIN_GRACE: Duration = Duration::from_secs(2);
/// Okuyucudan akışı yönetene aynı anda bekleyebilecek satır sayısı.
const LINE_QUEUE: usize = 256;

/// Ham çıktı baytlarını günlük satırlarına çevirir. `\n` ve `\r` satır sonu
/// sayılır (apt/winget ilerlemeyi `\r` ile aynı satıra yazar); kontrol
/// karakterleri ayıklanır, boşlar ve ardışık tekrarlar atılır. Parçalar
/// arasında yarım kalan satır saklanır ve sonraki parçayla birleşir.
#[derive(Default)]
pub struct LineSplitter {
    /// Henüz satır sonuna kavuşmamış baytlar.
    pending: Vec<u8>,
    /// Satır sınırı aşıldı: satır sonuna kadar gelen baytlar atılır.
    overflow: bool,
    last_emitted: Option<String>,
}

impl LineSplitter {
    pub fn new() -> Self {
        Self::default()
    }

    /// Bir okuma parçasını işler; yayımlanacak (satır, tür) çiftlerini döner.
    /// Tür: "progress" (yüzde ya da ilerleme çubuğu satırı) ya da "info".
    pub fn push(&mut self, chunk: &[u8]) -> Vec<(String, &'static str)> {
        let mut out = Vec::new();
        for &b in chunk {
            if b == b'\n' || b == b'\r' {
                out.extend(self.take_line());
            } else if !self.overflow {
                self.pending.push(b);
                if self.pending.len() >= MAX_LINE_BYTES {
                    // Satır çok uzadı: şimdiye kadar olanı "…" ile yolla, kalanını at.
                    let bytes = std::mem::take(&mut self.pending);
                    self.overflow = true;
                    if let Some((line, kind)) = self.publish(&bytes) {
                        out.push((format!("{line}…"), kind));
                    }
                }
            }
        }
        out
    }

    /// Akış bittiğinde satır sonuna kavuşmamış son satırı döner.
    pub fn finish(&mut self) -> Option<(String, &'static str)> {
        self.take_line()
    }

    /// Biriken baytları bir satır olarak yayar.
    fn take_line(&mut self) -> Option<(String, &'static str)> {
        let bytes = std::mem::take(&mut self.pending);
        self.overflow = false;
        self.publish(&bytes)
    }

    /// Baytları temizleyip yayımlanmaya değer ise döner.
    fn publish(&mut self, bytes: &[u8]) -> Option<(String, &'static str)> {
        let raw = String::from_utf8_lossy(bytes);
        let clean: String = raw.chars().filter(|c| !c.is_control()).collect();
        let clean = clean.trim();
        if clean.is_empty() || self.last_emitted.as_deref() == Some(clean) {
            return None;
        }
        self.last_emitted = Some(clean.to_string());
        let kind = if clean.contains('%') || clean.contains('█') || clean.contains('▒') {
            "progress"
        } else {
            "info"
        };
        Some((clean.to_string(), kind))
    }
}

/// stdout okuyucusundan akışı yönetene gelen olay.
enum StdoutEvent {
    Line(String, &'static str),
    /// stdout okunamadı (hata metni).
    Failed(String),
}

/// Bir komutu çalıştırır, stdout'unu satır satır `"update-log"` olayıyla akıtır
/// ve sürecin bitmesini bekler. stderr eşzamanlı okunur ve her durumda günlüğe
/// düşer: hata gibi görünen satırlar "error", uyarı ve bildirimler "info"
/// (bkz. [`stderr_kind`]). Okuma hatasında süreç yetim bırakılmaz.
///
/// Güncelleme komutları zaman aşımına tabi değildir: süreç yaşadığı sürece
/// beklenir. Süreç bittikten sonra çıktı borularını açık tutan bir torun süreç
/// varsa çıktı en fazla `DRAIN_GRACE` beklenir; ondan sonra gelen satırlar
/// günlüğe düşmez.
pub fn run_and_stream(
    app: &AppHandle,
    program: &str,
    args: &[&str],
) -> Result<StreamOutcome, String> {
    // Süreç bitene kadar bir güncelleme sürüyor sayılır (kapatma onayı için).
    let _guard = process::OpGuard::enter()?;

    let stderr_app = app.clone();
    stream_with(
        DRAIN_GRACE,
        program,
        args,
        |line, kind| process::emit(app, line, kind),
        move |line| {
            let kind = stderr_kind(&line);
            process::emit(&stderr_app, line, kind)
        },
    )
}

/// [`run_and_stream`]'in arayüzden bağımsız çekirdeği: tamamlanan stdout
/// satırlarını çağıran iş parçacığında `on_stdout`'a, stderr satırlarını ayrı bir
/// iş parçacığında `on_stderr`'a verir. `drain_grace`: sürecin bitmesinden sonra
/// çıktı için tanınan süre (üretimde `DRAIN_GRACE`).
fn stream_with(
    drain_grace: Duration,
    program: &str,
    args: &[&str],
    on_stdout: impl FnMut(String, &'static str),
    mut on_stderr: impl FnMut(String) + Send + 'static,
) -> Result<StreamOutcome, String> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            local_format!(
                "{program} başlatılamadı: {e}",
                "Could not start {program}: {e}"
            )
        })?;

    let (stdout, stderr) = match (child.stdout.take(), child.stderr.take()) {
        (Some(stdout), Some(stderr)) => (stdout, stderr),
        _ => {
            stop(&mut child);
            return Err(local_format!(
                "{program} çıktısı okunamadı",
                "Could not read output from {program}"
            ));
        }
    };

    // stdout okuyucusu satırları kanala bırakır. Alan taraf bittiğinde kanal
    // kapanır; okuyucu bir sonraki satırda bunu görür ve çıkar.
    let (tx, rx) = mpsc::sync_channel::<StdoutEvent>(LINE_QUEUE);
    let stdout_name = program.to_string();
    std::thread::spawn(move || {
        let result = read_lines(stdout, |line, kind| {
            let _ = tx.send(StdoutEvent::Line(line, kind));
        });
        if let Err(e) = result {
            let _ = tx.send(StdoutEvent::Failed(local_format!(
                "{stdout_name} çıktısı okunamadı: {e}",
                "Could not read output from {stdout_name}: {e}"
            )));
        }
    });

    // stderr eşzamanlı okunur ve her durumda günlüğe düşer. Bitişini bildirir:
    // boruyu açık tutan bir süreç varsa akış onu beklemeden biter ve o andan
    // sonra okuduğu satırları yayımlamaz (`live`).
    let live = Arc::new(AtomicBool::new(true));
    let stderr_live = Arc::clone(&live);
    let (stderr_done_tx, stderr_done_rx) = mpsc::channel::<()>();
    std::thread::spawn(move || {
        let _ = read_lines(stderr, |line, _| {
            if stderr_live.load(Ordering::SeqCst) {
                on_stderr(line);
            }
        });
        let _ = stderr_done_tx.send(());
    });

    let drained = drain_stdout(&mut child, program, &rx, on_stdout, drain_grace);
    // stderr'in kalanı günlüğe düşsün; boruyu açık tutan bir süreç varsa
    // tanınan süre kadarı.
    let wait = match &drained {
        Ok((_, exit_at)) => drain_grace.saturating_sub(exit_at.elapsed()),
        Err(_) => drain_grace,
    };
    let _ = stderr_done_rx.recv_timeout(wait);
    // Akış kapandı: boruyu hâlâ açık tutan bir süreçten sonradan gelen stderr
    // satırları günlüğe düşmez.
    live.store(false, Ordering::SeqCst);
    let (status, _) = drained?;
    Ok(StreamOutcome {
        success: status.success(),
        code: status.code(),
    })
}

/// Süreci sonlandırır (yalnız doğrudan alt süreci) ve bitmesini bekler.
fn stop(child: &mut Child) {
    let _ = child.kill();
    process::reap(child);
}

/// Süreç bitene ve stdout tükenene kadar `rx`'ten gelen satırları `on_stdout`'a
/// verir; sürecin durumunu ve bitişin görüldüğü anı döner.
///
/// Süreç bittiği hâlde stdout'u açık tutan bir süreç varsa `grace` beklenir
/// ve vazgeçer. stdout okunamazsa ya da süreç beklenirken hata çıkarsa süreç
/// sonlandırılır (yalnız doğrudan alt süreç) ve hata döner.
fn drain_stdout(
    child: &mut Child,
    program: &str,
    rx: &Receiver<StdoutEvent>,
    mut on_stdout: impl FnMut(String, &'static str),
    grace: Duration,
) -> Result<(ExitStatus, Instant), String> {
    // Süreç bittiğinde (durum, bitişin görüldüğü an).
    let mut exit: Option<(ExitStatus, Instant)> = None;
    loop {
        // Süreç bitti, boruyu tutan bir süreç yüzünden stdout hâlâ açık.
        if let Some((status, at)) = exit {
            if at.elapsed() >= grace {
                return Ok((status, at));
            }
        }
        let wait = match exit {
            Some((_, at)) => grace.saturating_sub(at.elapsed()),
            None => POLL_INTERVAL,
        };
        match rx.recv_timeout(wait) {
            Ok(StdoutEvent::Line(line, kind)) => on_stdout(line, kind),
            // Okuyamıyoruz: süreci arkada bırakma — sonlandır ve bitmesini bekle.
            Ok(StdoutEvent::Failed(e)) => {
                stop(child);
                return Err(e);
            }
            Err(RecvTimeoutError::Timeout) => {}
            // stdout kapandı: beklenen tek şey sürecin bitmesi.
            Err(RecvTimeoutError::Disconnected) => {
                let status = match exit {
                    Some((status, _)) => status,
                    None => child
                        .wait()
                        .map_err(|e| format!("{program} beklenirken hata: {e}"))?,
                };
                return Ok((status, Instant::now()));
            }
        }
        if exit.is_none() {
            match child.try_wait() {
                Ok(Some(status)) => exit = Some((status, Instant::now())),
                Ok(None) => {}
                Err(e) => {
                    stop(child);
                    return Err(format!("{program} beklenirken hata: {e}"));
                }
            }
        }
    }
}

/// `reader`'ı tamponlu okur; tamamlanan her satırı `on_line`'a verir. Dosya
/// sonunda satır sonuna kavuşmamış son satır da verilir.
fn read_lines(
    mut reader: impl Read,
    mut on_line: impl FnMut(String, &'static str),
) -> std::io::Result<()> {
    let mut splitter = LineSplitter::new();
    let mut buf = [0u8; READ_CHUNK_BYTES];
    loop {
        let n = match reader.read(&mut buf) {
            Ok(n) => n,
            // Bir sinyal okumayı böldüyse kaldığı yerden sürer.
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if n == 0 {
            break;
        }
        for (line, kind) in splitter.push(&buf[..n]) {
            on_line(line, kind);
        }
    }
    if let Some((line, kind)) = splitter.finish() {
        on_line(line, kind);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn lines(splitter: &mut LineSplitter, chunk: &str) -> Vec<(String, &'static str)> {
        splitter.push(chunk.as_bytes())
    }

    #[test]
    fn splits_on_newline_and_carriage_return() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, "bir\ndef\r\n"),
            vec![("bir".to_string(), "info"), ("def".to_string(), "info")]
        );
    }

    #[test]
    fn marks_progress_lines() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, " 42%\n"),
            vec![("42%".to_string(), "progress")]
        );
        assert_eq!(
            lines(&mut s, "[███░░] kuruluyor\n"),
            vec![("[███░░] kuruluyor".to_string(), "progress")]
        );
        assert_eq!(
            lines(&mut s, "✔ bitti\n"),
            vec![("✔ bitti".to_string(), "info")]
        );
    }

    #[test]
    fn drops_empty_and_consecutive_duplicate_lines() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "   \n").is_empty());
        assert_eq!(lines(&mut s, "ayni\n").len(), 1);
        assert!(lines(&mut s, "ayni\n").is_empty());
        // Farklı bir satır araya girince aynı satır yeniden yayımlanır.
        assert_eq!(lines(&mut s, "baska\nayni\n").len(), 2);
    }

    #[test]
    fn strips_control_characters_and_is_lossy_on_invalid_utf8() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, "a\tb\x07c\n"),
            vec![("abc".to_string(), "info")]
        );
        assert_eq!(
            s.push(b"bayt \xff ok\n"),
            vec![("bayt \u{fffd} ok".to_string(), "info")]
        );
    }

    #[test]
    fn joins_line_split_across_chunks() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "ab").is_empty());
        assert_eq!(lines(&mut s, "cd\n"), vec![("abcd".to_string(), "info")]);
        // `\r\n` tek satır sonudur: ikinci bayt boş satır üretmez.
        assert!(lines(&mut s, "ef\r").len() == 1);
        assert!(lines(&mut s, "\n").is_empty());
    }

    #[test]
    fn joins_utf8_sequence_split_across_chunks() {
        let mut s = LineSplitter::new();
        // "é" iki bayta bölünmüş geldi.
        assert!(s.push(b"\xc3").is_empty());
        assert_eq!(s.push(b"\xa9\n"), vec![("é".to_string(), "info")]);
    }

    #[test]
    fn finish_flushes_line_without_terminator() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "kuyruk").is_empty());
        assert_eq!(s.finish(), Some(("kuyruk".to_string(), "info")));
        assert_eq!(s.finish(), None);
    }

    #[test]
    fn truncates_overlong_lines() {
        let mut s = LineSplitter::new();
        let long = "x".repeat(MAX_LINE_BYTES + 500);
        let out = lines(&mut s, &format!("{long}\nsonra\n"));
        assert_eq!(out.len(), 2);
        assert!(out[0].0.ends_with('…'));
        assert_eq!(out[0].0.chars().count(), MAX_LINE_BYTES + 1);
        assert_eq!(out[1].0, "sonra");
    }

    /// Betiği `sh -c` ile çalıştırır: (sonuç, stdout satırları, stderr satırları).
    #[cfg(unix)]
    fn stream(script: &str) -> (Result<StreamOutcome, String>, Vec<String>, Vec<String>) {
        let (result, out, stderr) = stream_with_grace(script, Duration::from_secs(5));
        let stderr = stderr.lock().unwrap().clone();
        (result, out, stderr)
    }

    /// [`stream`] ile aynı; bekleme süresi (`grace`) üretimdeki 2 saniyeden bağımsız seçilir.
    /// stderr listesi paylaşımlıdır: okuyucusu ayrı iş parçacığıdır.
    #[cfg(unix)]
    fn stream_with_grace(
        script: &str,
        grace: Duration,
    ) -> (
        Result<StreamOutcome, String>,
        Vec<String>,
        Arc<Mutex<Vec<String>>>,
    ) {
        let stdout = Mutex::new(Vec::new());
        let stderr = Arc::new(Mutex::new(Vec::new()));
        let stderr_sink = Arc::clone(&stderr);
        let result = stream_with(
            grace,
            "sh",
            &["-c", script],
            |line, _| stdout.lock().unwrap().push(line),
            move |line| stderr_sink.lock().unwrap().push(line),
        );
        (result, stdout.into_inner().unwrap(), stderr)
    }

    #[cfg(unix)]
    #[test]
    fn stream_returns_lines_and_exit_status() {
        // Son satır satır sonusuz: o da günlüğe düşer.
        let (result, out, err) = stream("printf 'bir\\niki'; echo uyari >&2");
        assert_eq!(
            result.unwrap(),
            StreamOutcome {
                success: true,
                code: Some(0)
            }
        );
        assert_eq!(out, ["bir", "iki"]);
        assert_eq!(err, ["uyari"]);
    }

    #[cfg(unix)]
    #[test]
    fn stream_reports_failure() {
        let (result, _, err) = stream("echo bozuk >&2; exit 3");
        assert_eq!(
            result.unwrap(),
            StreamOutcome {
                success: false,
                code: Some(3)
            }
        );
        assert_eq!(err, ["bozuk"]);
        // Sinyalle ölen sürecin çıkış kodu olmaz.
        let (killed, _, _) = stream("kill -9 $$");
        assert_eq!(
            killed.unwrap(),
            StreamOutcome {
                success: false,
                code: None
            }
        );
    }

    #[cfg(unix)]
    #[test]
    fn stream_reports_spawn_error() {
        let err = stream_with(
            Duration::from_secs(1),
            "bu-program-yok-updateflow",
            &[],
            |_, _| {},
            |_| {},
        )
        .unwrap_err();
        assert!(err.contains("başlatılamadı"), "{err}");
    }

    #[cfg(unix)]
    #[test]
    fn stream_does_not_deadlock_on_large_output() {
        // 200 KB stderr ve 20.000 satır stdout (108 KB): boru tamponları (64 KB)
        // ve satır kuyruğu aşılır; süreç yine kilitlenmeden biter. Kilitlenirse
        // test takılıp susmaz: akış başka iş parçacığında koşar, 20 saniyede
        // bitmezse düşer.
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(stream(
                "head -c 200000 /dev/zero | tr '\\0' 'x' >&2; seq 1 20000",
            ));
        });
        let (result, out, err) = rx
            .recv_timeout(Duration::from_secs(20))
            .expect("akış 20 saniyede bitmedi: kilitlenme olabilir");
        assert!(result.unwrap().success);
        assert_eq!(out.len(), 20000);
        assert_eq!(out[0], "1");
        assert_eq!(out[19999], "20000");
        assert_eq!(err.len(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn stream_does_not_wait_for_grandchild_holding_pipes() {
        // Arka plana alınan süreç boruları açık tutar; sh hemen biter. stdout
        // ve stderr için tek bir süre tanınır: toplam bekleme onun iki katını aşmaz.
        let grace = Duration::from_secs(1);
        let started = Instant::now();
        let (result, out, _) = stream_with_grace("echo basladi; sleep 10 &", grace);
        assert!(result.unwrap().success);
        assert_eq!(*out, ["basladi"]);
        let elapsed = started.elapsed();
        assert!(
            grace <= elapsed && elapsed < grace * 2,
            "bekleme: {elapsed:?}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn stream_drops_stderr_written_after_it_returned() {
        // Boruyu tutan torun süreç, akış bittikten sonra stderr'e yazar.
        let dir = std::env::temp_dir();
        let flag = dir.join(format!(
            "updateflow-stream-late-{}.flag",
            std::process::id()
        ));
        let done = dir.join(format!(
            "updateflow-stream-late-{}.done",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&flag);
        let _ = std::fs::remove_file(&done);
        let script = format!(
            "echo erken >&2; (while [ ! -f '{}' ]; do sleep 0.05; done; echo gec >&2; touch '{}') &",
            flag.display(),
            done.display()
        );
        let (result, _, stderr) = stream_with_grace(&script, Duration::from_millis(300));
        assert!(result.unwrap().success);
        // Akış bitti; torun şimdi yazıyor. Yazdığı satır günlüğe düşmemeli.
        std::fs::write(&flag, "").unwrap();
        // Denetim: torun gerçekten yazmadıysa (yük, yavaş makine) test boş geçer.
        let deadline = Instant::now() + Duration::from_secs(10);
        while !done.exists() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(done.exists(), "torun süreç geç satırı yazmadı");
        std::thread::sleep(Duration::from_millis(500));
        let _ = std::fs::remove_file(&flag);
        let _ = std::fs::remove_file(&done);
        assert_eq!(*stderr.lock().unwrap(), ["erken"]);
    }

    #[cfg(unix)]
    #[test]
    fn read_error_stops_the_child() {
        // stdout okunamadı (burada okuma hatasının yerine kanala konan olay):
        // süreç sonlandırılır ve hata döner.
        let mut child = Command::new("sh")
            .args(["-c", "exec sleep 30"])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let (tx, rx) = mpsc::sync_channel(1);
        tx.send(StdoutEvent::Failed(
            "sh çıktısı okunamadı: deneme".to_string(),
        ))
        .unwrap();
        let err =
            drain_stdout(&mut child, "sh", &rx, |_, _| {}, Duration::from_secs(1)).unwrap_err();
        assert_eq!(err, "sh çıktısı okunamadı: deneme");
        assert!(
            child.try_wait().unwrap().is_some(),
            "süreç sonlandırılmalıydı"
        );
    }
}
