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
type Cache = HashMap<String, (Instant, std::result::Result<String, String>)>;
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
    if let Some((at, result)) = cache.get(url) {
        if at.elapsed() < Duration::from_secs(if result.is_ok() { 60 } else { 10 }) {
            return result.clone();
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
    if cache.len() >= 48 {
        cache.clear()
    }
    cache.insert(url.to_owned(), (Instant::now(), result.clone()));
    result
}
pub struct Scratch(pub PathBuf);
impl Scratch {
    pub fn new(parent: &Path) -> Result<Self> {
        let path = parent.join(format!(
            ".updateflow-{}-{}",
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
    CACHE
        .lock()
        .unwrap()
        .insert(url.to_string(), (Instant::now(), Ok(body.to_string())));
}
