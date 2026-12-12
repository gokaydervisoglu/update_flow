//! Yalnız bu kuyruk tarafından oluşturulan süreç tanıtıcısına erişilir.
//! PID veya uygulama adı ile arama yapılmaz. Alt yükleyiciler bağımsız kalabilir.
use std::{
    process::{Child, Command, ExitStatus},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

#[derive(Default)]
pub struct UpgradeState {
    pub queue: Mutex<()>,
    child: Mutex<Option<Child>>,
    pub cancel_requested: AtomicBool,
    pub force_kill: AtomicBool,
    pub skip_requested: AtomicBool,
}

impl UpgradeState {
    pub fn reset(&self) {
        self.cancel_requested.store(false, Ordering::SeqCst);
        self.force_kill.store(false, Ordering::SeqCst);
        self.skip_requested.store(false, Ordering::SeqCst);
    }

    pub fn start(
        &self,
        cmd: &mut Command,
    ) -> Result<Option<(std::process::ChildStdout, std::process::ChildStderr)>, String> {
        let mut guard = self.child.lock().map_err(|_| {
            crate::local("Süreç kilidi alınamadı.", "Could not acquire process lock.")
        })?;
        if guard.is_some() {
            return Err(crate::local(
                "Önceki süreç hâlâ çalışıyor.",
                "Previous process still running.",
            )
            .into());
        }
        if self.cancel_requested.load(Ordering::SeqCst) {
            self.force_kill.store(true, Ordering::SeqCst);
            return Ok(None);
        }
        let mut child = cmd
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| {
                local_format!("winget başlatılamadı: {e}", "Could not start WinGet: {e}")
            })?;
        let pipes = child.stdout.take().zip(child.stderr.take());
        *guard = Some(child);
        Ok(pipes)
    }

    pub fn poll(&self) -> Result<Option<ExitStatus>, String> {
        let mut guard = self.child.lock().map_err(|_| {
            crate::local("Süreç kilidi alınamadı.", "Could not acquire process lock.")
        })?;
        let status = guard
            .as_mut()
            .ok_or(crate::local("Süreç bulunamadı.", "Process not found."))?
            .try_wait()
            .map_err(|e| {
                local_format!(
                    "Süreç durumu okunamadı: {e}",
                    "Could not read process status: {e}"
                )
            })?;
        if status.is_some() {
            guard.take();
        }
        Ok(status)
    }

    pub fn stop(&self, skip: bool) -> Result<bool, String> {
        let mut guard = self.child.lock().map_err(|_| {
            crate::local("Süreç kilidi alınamadı.", "Could not acquire process lock.")
        })?;
        if !skip {
            self.cancel_requested.store(true, Ordering::SeqCst);
        }
        let Some(child) = guard.as_mut() else {
            return Ok(false);
        };
        if child.try_wait().map_err(|e| e.to_string())?.is_some() {
            return Ok(false);
        }
        child.kill().map_err(|e| {
            local_format!(
                "Etkin winget durdurulamadı: {e}",
                "Could not stop the active WinGet process: {e}"
            )
        })?;
        if skip {
            self.skip_requested.store(true, Ordering::SeqCst);
        } else {
            self.force_kill.store(true, Ordering::SeqCst);
        }
        Ok(true)
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    #[test]
    fn targets_only_our_handle() {
        let state = UpgradeState::default();
        let _queue = state.queue.try_lock().unwrap();
        assert!(state.queue.try_lock().is_err());
        assert!(!state.stop(true).unwrap());
        assert!(!state.skip_requested.load(Ordering::SeqCst));
        let mut other = Command::new("/bin/sleep").arg("5").spawn().unwrap();
        let mut cmd = Command::new("/bin/sleep");
        cmd.arg("5");
        state.start(&mut cmd).unwrap().unwrap();
        assert!(state.stop(false).unwrap());
        assert!(other.try_wait().unwrap().is_none());
        other.kill().unwrap();
        other.wait().unwrap();
        while state.poll().unwrap().is_none() {
            std::thread::yield_now();
        }
        assert!(state.start(&mut cmd).unwrap().is_none());
        state.reset();
        assert!(!state.force_kill.load(Ordering::SeqCst));
    }
}
