use super::*;
use crate::process::run_scan;
use std::{
    collections::HashMap, fs, io::Read, os::unix::fs::DirBuilderExt, path::PathBuf,
    process::Command, sync::LazyLock,
};

pub fn read(path: &Path, limit: u64) -> Option<String> {
    let m = path.symlink_metadata().ok()?;
    if !m.is_file() || m.len() > limit {
        return None;
    }
    let mut s = String::new();
    fs::File::open(path)
        .ok()?
        .take(limit + 1)
        .read_to_string(&mut s)
        .ok()?;
    (s.len() <= limit as usize).then_some(s)
}
pub fn exact(path: &Path) -> bool {
    path.canonicalize().is_ok_and(|p| p == path)
}
pub fn clean(bin: &Path, home: &Path) -> Command {
    let mut c = Command::new(bin);
    c.env_clear()
        .env("HOME", home)
        .env("PATH", "/usr/bin:/bin")
        .env("LC_ALL", "C")
        .current_dir("/");
    c
}
pub fn run(c: Command, seconds: u64) -> Result<String> {
    let out = run_scan(
        c,
        crate::local("Araç", "Tool"),
        Duration::from_secs(seconds),
    )
    .map_err(|_| {
        crate::local(
            "Komut başlatılamadı veya zaman aşımı.",
            "Command failed to start or timed out.",
        )
    })?;
    if !out.success() {
        return Err(crate::local("Komut başarısız oldu.", "Command failed.").into());
    }
    Ok(out.stdout)
}
type Cache = HashMap<String, CacheEntry>;
struct CacheEntry {
    at: Instant,
    result: std::result::Result<String, String>,
    etag: Option<String>,
    body: Option<String>,
}
static CACHE: LazyLock<Mutex<Cache>> = LazyLock::new(Default::default);
pub fn invalidate(url: &str) -> Result<()> {
    CACHE
        .lock()
        .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache."))?
        .remove(url);
    Ok(())
}
pub fn get(url: &str) -> Result<String> {
    let mut cache = CACHE
        .lock()
        .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache."))?;
    if let Some(entry) = cache.get(url) {
        if entry.at.elapsed() < Duration::from_secs(if entry.result.is_ok() { 60 } else { 10 }) {
            return entry.result.clone();
        }
    }
    if cfg!(test) {
        return Err(
            crate::local("Testlerde gerçek ağ kapalı.", "Network disabled in tests.").into(),
        );
    }
    let mut cmd = clean(Path::new("/usr/bin/curl"), Path::new("/"));
    cmd.args([
        "-q",
        "--proto",
        "=https",
        "--fail",
        "--silent",
        "--max-time",
        "10",
        "--max-filesize",
        "12582912",
        "--",
        url,
    ]);
    let result = run(cmd, 12).map_err(|_| {
        crate::local(
            "Uzak sürüm alınamadı. Ağ veya curl erişimini kontrol edin.",
            "Could not fetch remote version. Check network or curl access.",
        )
        .to_string()
    });
    if cache.len() >= 64 {
        cache.clear()
    }
    cache.insert(
        url.to_owned(),
        CacheEntry {
            at: Instant::now(),
            result: result.clone(),
            etag: None,
            body: None,
        },
    );
    result
}

fn parse_etag(headers: &str) -> Option<String> {
    for line in headers.lines() {
        let Some((name, val)) = line.split_once(':') else {
            continue;
        };
        if name.trim().eq_ignore_ascii_case("etag") {
            let trimmed = val.trim();
            if !trimmed.is_empty()
                && trimmed.len() <= 128
                && trimmed.bytes().all(|b| b.is_ascii_graphic())
            {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

pub fn get_github(url: &str) -> Result<String> {
    let prev_etag;
    let prev_body;
    {
        let cache = CACHE
            .lock()
            .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache."))?;
        if let Some(entry) = cache.get(url) {
            let ttl = if entry.result.is_ok() { 900 } else { 15 };
            if entry.at.elapsed() < Duration::from_secs(ttl) {
                return entry.result.clone();
            }
            prev_etag = entry.etag.clone();
            prev_body = entry.body.clone();
        } else {
            prev_etag = None;
            prev_body = None;
        }
    }
    if cfg!(test) {
        return Err(
            crate::local("Testlerde gerçek ağ kapalı.", "Network disabled in tests.").into(),
        );
    }
    let tmp = Scratch::new(Path::new("/tmp"))?;
    let header_path = tmp.0.join("headers.txt");
    let mut cmd = clean(Path::new("/usr/bin/curl"), Path::new("/"));
    cmd.args([
        "-q",
        "--proto",
        "=https",
        "--silent",
        "--max-time",
        "10",
        "--max-filesize",
        "2097152",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "User-Agent: UpdateFlow",
        "-D",
    ])
    .arg(&header_path)
    .args(["-w", "\n%{http_code}"]);
    if let Some(ref etag) = prev_etag {
        cmd.arg("-H").arg(format!("If-None-Match: {etag}"));
    }
    cmd.args(["--", url]);

    let raw = run(cmd, 12);
    let mut cache = CACHE
        .lock()
        .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache."))?;
    let net_err = || {
        crate::local(
            "Uzak sürüm alınamadı. Ağ veya curl erişimini kontrol edin.",
            "Could not fetch remote version. Check network or curl access.",
        )
        .to_string()
    };
    let output = match raw {
        Ok(o) => o,
        Err(_) => {
            let err = Err(net_err());
            if cache.len() >= 64 {
                cache.clear();
            }
            cache.insert(
                url.to_owned(),
                CacheEntry {
                    at: Instant::now(),
                    result: err.clone(),
                    etag: prev_etag,
                    body: prev_body,
                },
            );
            return err;
        }
    };
    let Some((body_part, code_part)) = output.rsplit_once('\n') else {
        return Err(net_err());
    };
    let status: u16 = code_part.trim().parse().unwrap_or(0);
    if status == 304 {
        if let Some(saved_body) = prev_body {
            let headers = read(&header_path, 65536).unwrap_or_default();
            let etag = parse_etag(&headers).or(prev_etag);
            cache.insert(
                url.to_owned(),
                CacheEntry {
                    at: Instant::now(),
                    result: Ok(saved_body.clone()),
                    etag,
                    body: Some(saved_body.clone()),
                },
            );
            return Ok(saved_body);
        }
    }
    if status != 200 {
        let err = Err(net_err());
        if cache.len() >= 64 {
            cache.clear();
        }
        cache.insert(
            url.to_owned(),
            CacheEntry {
                at: Instant::now(),
                result: err.clone(),
                etag: prev_etag,
                body: prev_body,
            },
        );
        return err;
    }
    let headers = read(&header_path, 65536).unwrap_or_default();
    let etag = parse_etag(&headers);
    let body = body_part.to_string();
    if cache.len() >= 64 {
        cache.clear();
    }
    cache.insert(
        url.to_owned(),
        CacheEntry {
            at: Instant::now(),
            result: Ok(body.clone()),
            etag,
            body: Some(body.clone()),
        },
    );
    Ok(body)
}

pub fn parse_semver_text(text: &str) -> Option<Version> {
    for line in text.lines().take(3) {
        for token in line.split(|c: char| c.is_whitespace() || matches!(c, ',' | '(' | ')' | ';')) {
            let trimmed = token.trim_end_matches(':');
            let trimmed = trimmed
                .strip_prefix("rust-v")
                .or_else(|| trimmed.strip_prefix('v'))
                .or_else(|| trimmed.strip_prefix('V'))
                .unwrap_or(trimmed);
            if let Some(v) = stable(trimmed) {
                return Some(v);
            }
        }
    }
    None
}

pub fn sha256_file(path: &Path) -> Result<String> {
    let mut cmd = clean(Path::new("/usr/bin/sha256sum"), Path::new("/"));
    cmd.arg("--").arg(path);
    let out = run(cmd, 30)?;
    let hash = out.split_whitespace().next().unwrap_or("");
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(crate::local(
            "Dosya özeti doğrulanamadı.",
            "Could not verify file checksum.",
        )
        .into());
    }
    Ok(hash.to_ascii_lowercase())
}

pub fn get_following_redirects(url: &str, max_bytes: u64) -> Result<String> {
    if !url.starts_with("https://") {
        return Err(crate::local("Geçersiz bağlantı.", "Invalid URL.").into());
    }
    let mut cache = CACHE
        .lock()
        .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache."))?;
    if let Some(entry) = cache.get(url) {
        if entry.at.elapsed() < Duration::from_secs(if entry.result.is_ok() { 60 } else { 10 }) {
            return entry.result.clone();
        }
    }
    if cfg!(test) {
        return Err(
            crate::local("Testlerde gerçek ağ kapalı.", "Network disabled in tests.").into(),
        );
    }
    let mut cmd = clean(Path::new("/usr/bin/curl"), Path::new("/"));
    cmd.args([
        "-q",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--location",
        "--max-redirs",
        "5",
        "--fail",
        "--silent",
        "--max-time",
        "10",
        "--max-filesize",
    ])
    .arg(max_bytes.to_string())
    .args(["--", url]);
    let result = run(cmd, 12).map_err(|_| {
        crate::local(
            "Uzak sürüm alınamadı. Ağ veya curl erişimini kontrol edin.",
            "Could not fetch remote version. Check network or curl access.",
        )
        .to_string()
    });
    if cache.len() >= 64 {
        cache.clear();
    }
    cache.insert(
        url.to_owned(),
        CacheEntry {
            at: Instant::now(),
            result: result.clone(),
            etag: None,
            body: None,
        },
    );
    result
}

pub fn download_file(url: &str, dest: &Path, max_bytes: u64, timeout_secs: u64) -> Result<()> {
    if !url.starts_with("https://") {
        return Err(crate::local("Geçersiz indirme bağlantısı.", "Invalid download URL.").into());
    }
    if cfg!(test) {
        return Err(
            crate::local("Testlerde gerçek ağ kapalı.", "Network disabled in tests.").into(),
        );
    }
    let mut cmd = clean(Path::new("/usr/bin/curl"), Path::new("/"));
    cmd.args([
        "-q",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--fail",
        "--silent",
        "--location",
        "--max-redirs",
        "5",
        "--max-filesize",
    ])
    .arg(max_bytes.to_string())
    .arg("--max-time")
    .arg(timeout_secs.to_string())
    .arg("-o")
    .arg(dest)
    .args(["--", url]);
    run(cmd, timeout_secs.saturating_add(10)).map(|_| ()).map_err(|_| {
        crate::local(
            "İndirme başarısız oldu. Ağ erişimini kontrol edin.",
            "Download failed. Check network access.",
        )
        .into()
    })
}

pub fn process_uses_path(proc_dir: &Path, needle: &Path) -> Result<bool> {
    use std::os::unix::fs::MetadataExt;
    let unknown = || {
        crate::local(
            "Çalışan süreçler doğrulanamadı.",
            "Could not verify running processes.",
        )
        .to_string()
    };
    let uid = fs::metadata("/proc/self").map_err(|_| unknown())?.uid();
    let canon_needle = needle.canonicalize().ok();
    let matches_bytes = |bytes: &[u8], target: &Path| {
        let nb = target.as_os_str().as_encoded_bytes();
        bytes == nb || (bytes.starts_with(nb) && bytes.get(nb.len()) == Some(&b'/'))
    };
    let matches_path = |candidate: &Path| {
        candidate == needle
            || candidate.starts_with(needle)
            || canon_needle
                .as_deref()
                .is_some_and(|cn| candidate == cn || candidate.starts_with(cn))
    };
    let mut incomplete = false;
    for entry in fs::read_dir(proc_dir).map_err(|_| unknown())? {
        let e = entry.map_err(|_| unknown())?;
        if !e
            .file_name()
            .as_encoded_bytes()
            .iter()
            .all(u8::is_ascii_digit)
        {
            continue;
        }
        let dir = e.path();
        let meta = match dir.metadata() {
            Ok(m) => m,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => {
                incomplete = true;
                continue;
            }
        };
        if meta.uid() != uid {
            continue;
        }
        match fs::read_link(dir.join("exe")) {
            Ok(exe) if matches_path(&exe) => return Ok(true),
            Err(err) if err.kind() != std::io::ErrorKind::NotFound => incomplete = true,
            _ => {}
        }
        match fs::read(dir.join("cmdline")) {
            Ok(args) => {
                if args.split(|b| *b == 0).any(|arg| {
                    matches_bytes(arg, needle)
                        || canon_needle
                            .as_deref()
                            .is_some_and(|cn| matches_bytes(arg, cn))
                }) {
                    return Ok(true);
                }
            }
            Err(err) if err.kind() != std::io::ErrorKind::NotFound => incomplete = true,
            Err(_) => {}
        }
        match fs::read(dir.join("environ")) {
            Ok(env_bytes) => {
                for var in env_bytes.split(|b| *b == 0) {
                    if let Some(val) = var.strip_prefix(b"APPIMAGE=") {
                        if matches_bytes(val, needle)
                            || canon_needle
                                .as_deref()
                                .is_some_and(|cn| matches_bytes(val, cn))
                        {
                            return Ok(true);
                        }
                    }
                }
            }
            Err(err) if err.kind() != std::io::ErrorKind::NotFound => incomplete = true,
            Err(_) => {}
        }
    }
    if incomplete {
        return Err(unknown());
    }
    Ok(false)
}
pub struct Scratch(pub PathBuf);
impl Scratch {
    pub fn new(parent: &Path) -> Result<Self> {
        static SCRATCH_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let seq = SCRATCH_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = parent.join(format!(
            ".updateflow-{}-{}-{seq}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        fs::DirBuilder::new()
            .mode(0o700)
            .create(&path)
            .map_err(|_| {
                crate::local(
                    "Geçici dizin açılamadı.",
                    "Could not open temporary directory.",
                )
            })?;
        Ok(Self(path))
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
pub fn fixture(url: &str, body: &str) {
    CACHE.lock().unwrap().insert(
        url.to_string(),
        CacheEntry {
            at: Instant::now(),
            result: Ok(body.to_string()),
            etag: None,
            body: Some(body.to_string()),
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_semver_text_handles_prefixes_and_noise() {
        assert_eq!(parse_semver_text("opencode v2.6.7\n"), stable("2.6.7"));
        assert_eq!(parse_semver_text("rust-v0.180.0"), stable("0.180.0"));
        assert_eq!(parse_semver_text("1.6.4 (build)\n"), stable("1.6.4"));
        assert!(parse_semver_text("2.0.0-beta.1").is_none());
        assert!(parse_semver_text("no version here").is_none());
    }

    #[test]
    fn sha256_file_and_process_uses_path_work_in_temp_dir() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let file = tmp.0.join("sample.bin");
        fs::write(&file, b"hello").unwrap();
        assert_eq!(
            sha256_file(&file).unwrap(),
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
        assert_eq!(parse_etag("ETag: \"abc123\"\r\n"), Some("\"abc123\"".into()));
        assert!(parse_etag("ETag: bad value with spaces").is_none());

        let proc_dir = tmp.0.join("proc");
        let pid = proc_dir.join("123");
        fs::create_dir_all(&pid).unwrap();
        let target = tmp.0.join("T3-Code.AppImage");
        fs::write(&target, b"app").unwrap();
        assert!(!process_uses_path(&proc_dir, &target).unwrap());
        std::os::unix::fs::symlink(&target, pid.join("exe")).unwrap();
        assert!(process_uses_path(&proc_dir, &target).unwrap());
        fs::remove_file(pid.join("exe")).unwrap();
        let mut cmdline = target.as_os_str().as_encoded_bytes().to_vec();
        cmdline.extend_from_slice(b"\0--flag\0");
        fs::write(pid.join("cmdline"), cmdline).unwrap();
        assert!(process_uses_path(&proc_dir, &target).unwrap());
        fs::remove_file(pid.join("cmdline")).unwrap();
        let mut env_data = b"PATH=/usr/bin\0APPIMAGE=".to_vec();
        env_data.extend_from_slice(target.as_os_str().as_encoded_bytes());
        env_data.push(0);
        fs::write(pid.join("environ"), env_data).unwrap();
        assert!(process_uses_path(&proc_dir, &target).unwrap());
        assert!(process_uses_path(&tmp.0.join("missing-proc"), &target).is_err());
    }
}
