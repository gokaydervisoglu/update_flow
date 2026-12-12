//! Windows: güncelleme kuyruğu başlamadan önce yönetici iznini bir kez almak.
//!
//! winget, makine kapsamlı her kurulum programı için ayrı bir UAC onayı
//! açar; kuyrukta beş paket varsa kullanıcı beş kez "Evet" der. UpdateFlow
//! yönetici olarak çalışıyorsa winget ve başlattığı kurulumlar bu yetkiyi
//! devralır ve kuyruk boyunca yeni bir onay çıkmaz.
//!
//! Akış:
//! 1. Arayüz kuyruğu başlatmadan önce [`relaunch_elevated`] çağrılır.
//! 2. Uygulama zaten yönetici olarak çalışıyorsa `elevated` döner, kuyruk
//!    hemen başlar.
//! 3. Değilse UpdateFlow tek bir UAC onayıyla yönetici olarak yeniden açılır
//!    (`--elevated-upgrade --parent <pid> -- <id>…`). Eski örnek kapanır, yeni
//!    örnek eskisinin kapanmasını bekler (tek örnek eklentisiyle çakışmasın
//!    diye) ve açılınca aynı kuyruğu kendisi başlatır.
//! 4. Kullanıcı UAC'yi reddederse `declined` döner; kuyruk eskisi gibi
//!    yönetici olmadan çalışır ve gerekirse paketler ayrı ayrı izin ister.
//!
//! Komut satırı kurma/çözme işlevleri saftır ve iki platformda da test edilir.

use std::sync::Mutex;

use crate::winget::is_valid_winget_id;

/// Yükseltilmiş yeniden açılışı belirten bayrak. Komut satırının ilk argümanı
/// olmalıdır.
pub const FLAG: &str = "--elevated-upgrade";
const PARENT: &str = "--parent";
const SEPARATOR: &str = "--";
/// Komut satırı uzunluğunu makul tutar (CreateProcess sınırı 32 767 karakter).
const MAX_IDS: usize = 300;

/// Yeniden açılışta taşınan paket kimliği güvenli mi? winget kimlik kuralına
/// ek olarak tırnak da reddedilir: kimlikler komut satırına tırnaksız yazılır
/// ve `CommandLineToArgvW` tırnağı özel işler.
fn is_safe_id(id: &str) -> bool {
    is_valid_winget_id(id) && !id.contains('"')
}

/// Yönetici olarak yeniden açılış için komut satırı parametrelerini kurar.
pub fn build_args(parent_pid: u32, ids: &[String]) -> Result<String, String> {
    if ids.is_empty() || ids.len() > MAX_IDS {
        return Err(crate::local(
            "Yönetici olarak yeniden açılış için geçerli bir paket listesi gerekli.",
            "A valid package list is required to relaunch as administrator.",
        )
        .into());
    }
    if let Some(bad) = ids.iter().find(|id| !is_safe_id(id)) {
        return Err(local_format!(
            "Geçersiz paket kimliği reddedildi: {bad}",
            "Rejected invalid package ID: {bad}"
        ));
    }
    let mut parts = vec![
        FLAG.to_string(),
        PARENT.to_string(),
        parent_pid.to_string(),
        SEPARATOR.to_string(),
    ];
    parts.extend(ids.iter().cloned());
    Ok(parts.join(" "))
}

/// Yükseltilmiş örneğin devraldığı iş: kapanması beklenecek eski süreç ve
/// başlatılacak kuyruk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    pub parent: u32,
    pub ids: Vec<String>,
}

/// Süreç argümanlarını (ilk öğe program yolu) çözer. Biçim tam olarak
/// [`build_args`]'ın ürettiği gibi değilse `None` döner; yarım ya da bozuk
/// bir komut satırı hiçbir güncellemeyi başlatmaz.
pub fn parse_args<I: IntoIterator<Item = String>>(args: I) -> Option<Request> {
    let args: Vec<String> = args.into_iter().skip(1).collect();
    if args.first().map(String::as_str) != Some(FLAG)
        || args.get(1).map(String::as_str) != Some(PARENT)
        || args.get(3).map(String::as_str) != Some(SEPARATOR)
    {
        return None;
    }
    let parent = args.get(2)?.parse().ok()?;
    let ids = args[4..].to_vec();
    if ids.is_empty() || ids.len() > MAX_IDS || !ids.iter().all(|id| is_safe_id(id)) {
        return None;
    }
    Some(Request { parent, ids })
}

/// Açılışta komut satırından gelen ve henüz başlatılmamış kuyruk. Arayüz
/// [`take_elevated_upgrade`] ile bir kez alır.
#[derive(Default)]
pub struct PendingUpgrade(pub Mutex<Option<Vec<String>>>);

#[cfg(windows)]
pub use self::windows::*;

#[cfg(windows)]
mod windows {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;

    use serde::Serialize;
    use tauri::{AppHandle, Manager, State};
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize};
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, OpenProcessToken, WaitForSingleObject, PROCESS_SYNCHRONIZE,
    };
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SHELLEXECUTEINFOW};

    use super::{build_args, PendingUpgrade, Request};

    // Sabitler elle tanımlı: windows-sys sürümleri arasında yer değiştirmesinler.
    const SEE_MASK_NOASYNC: u32 = 0x0000_0100;
    const SEE_MASK_FLAG_NO_UI: u32 = 0x0000_0400;
    const SW_SHOWNORMAL: i32 = 1;
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    /// Eski örneğin kapanması için en fazla bu kadar beklenir.
    const PARENT_WAIT_MS: u32 = 15_000;
    /// Eski örnek kapandıktan sonra WebView2 süreçlerinin çıkması için pay.
    const WEBVIEW_SETTLE_MS: u64 = 1_500;

    fn wide(text: &OsStr) -> Vec<u16> {
        text.encode_wide().chain(std::iter::once(0)).collect()
    }

    /// Bu süreç yükseltilmiş (yönetici) belirteçle mi çalışıyor?
    pub fn is_elevated() -> bool {
        // SAFETY: Belirteç yalnız bu işlev içinde kullanılır ve kapatılır;
        // TOKEN_ELEVATION için doğru boyut verilir.
        unsafe {
            let mut token: HANDLE = std::mem::zeroed();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return false;
            }
            let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
            let mut returned = 0u32;
            let ok = GetTokenInformation(
                token,
                TokenElevation,
                &mut elevation as *mut TOKEN_ELEVATION as *mut c_void,
                std::mem::size_of::<TOKEN_ELEVATION>() as u32,
                &mut returned,
            );
            CloseHandle(token);
            ok != 0 && elevation.TokenIsElevated != 0
        }
    }

    /// Yeniden açılan yönetici örneği, eski örnek kapanana kadar bekler.
    /// Böylece tek örnek eklentisi yeni örneği "ikinci kopya" sanıp kapatmaz.
    fn wait_for_parent(pid: u32) {
        // SAFETY: Tanıtıcı yalnız beklemek için açılır ve kapatılır.
        unsafe {
            let handle = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
            if handle as usize == 0 {
                // Süreç zaten kapanmış (ya da hiç yok): beklemeye gerek yok.
                return;
            }
            WaitForSingleObject(handle, PARENT_WAIT_MS);
            CloseHandle(handle);
        }
    }

    /// Uygulama açılırken çağrılır. Komut satırı yükseltilmiş bir yeniden
    /// açılışı belirtiyorsa eski örneğin kapanmasını bekler ve kuyruğu döner.
    pub fn startup_request() -> Option<Vec<String>> {
        let Request { parent, ids } = super::parse_args(std::env::args())?;
        wait_for_parent(parent);
        // Eski örneğin WebView2 süreçleri sahipleri kapandıktan kısa süre sonra
        // çıkar; aynı kullanıcı veri klasörünü farklı yetki düzeyinde aynı anda
        // açmamak için onlara biraz zaman tanı.
        std::thread::sleep(std::time::Duration::from_millis(WEBVIEW_SETTLE_MS));
        Some(ids)
    }

    /// `runas` fiiliyle bu programı yönetici olarak başlatır.
    /// `Ok(true)` = başlatıldı, `Ok(false)` = kullanıcı UAC'yi reddetti.
    fn shell_runas(params: String, hwnd: usize) -> Result<bool, String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        // ShellExecuteEx tek iş parçacıklı COM ister; havuzdaki iş parçacıklarının
        // COM durumunu bozmamak için ayrı bir iş parçacığında çalışır.
        std::thread::spawn(move || {
            let verb = wide(OsStr::new("runas"));
            let file = wide(exe.as_os_str());
            let params = wide(OsStr::new(&params));
            // SAFETY: Tüm dizeler bu kapsam boyunca yaşar; yapı sıfırla
            // başlatılıp gerekli alanları doldurulur.
            unsafe {
                let com = CoInitializeEx(
                    std::ptr::null(),
                    (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as _,
                );
                let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
                info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
                info.fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
                info.hwnd = hwnd as _;
                info.lpVerb = verb.as_ptr();
                info.lpFile = file.as_ptr();
                info.lpParameters = params.as_ptr();
                info.nShow = SW_SHOWNORMAL;
                let ok = ShellExecuteExW(&mut info);
                let error = GetLastError();
                if com >= 0 {
                    CoUninitialize();
                }
                if ok != 0 {
                    Ok(true)
                } else if error == ERROR_CANCELLED {
                    Ok(false)
                } else {
                    Err(local_format!(
                        "Yönetici izni istenemedi (Windows hata kodu {error}).",
                        "Could not request administrator rights (Windows error {error})."
                    ))
                }
            }
        })
        .join()
        .map_err(|_| {
            crate::local(
                "Yönetici izni istenirken beklenmeyen bir hata oluştu.",
                "Unexpected error while requesting administrator rights.",
            )
            .to_string()
        })?
    }

    /// Yönetici izni isteğinin sonucu (arayüze dönen değer).
    #[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
    #[serde(rename_all = "lowercase")]
    pub enum ElevationOutcome {
        /// Uygulama zaten yönetici: kuyruk bu örnekte başlayabilir.
        Elevated,
        /// Onay verildi: yönetici örneği açıldı, bu örnek kapanıyor.
        Relaunched,
        /// Kullanıcı UAC'yi reddetti.
        Declined,
    }

    /// UpdateFlow yönetici olarak mı çalışıyor?
    #[tauri::command]
    pub fn elevation_status() -> bool {
        is_elevated()
    }

    /// Kuyruk başlamadan önce yönetici iznini bir kez ister. Onay verilirse
    /// UpdateFlow aynı kuyrukla yönetici olarak yeniden açılır ve bu örnek
    /// kapanır.
    #[tauri::command]
    pub async fn relaunch_elevated(
        app: AppHandle,
        ids: Vec<String>,
    ) -> Result<ElevationOutcome, String> {
        if is_elevated() {
            return Ok(ElevationOutcome::Elevated);
        }
        if crate::process::active_ops() > 0 {
            return Err(crate::local(
                "Bir güncelleme sürerken yönetici olarak yeniden açılamaz.",
                "Cannot relaunch as administrator while an update is running.",
            )
            .into());
        }
        let params = build_args(std::process::id(), &ids)?;
        // UAC penceresi UpdateFlow penceresinin önünde açılsın.
        let hwnd = app
            .get_webview_window("main")
            .and_then(|w| w.hwnd().ok())
            .map(|h| h.0 as usize)
            .unwrap_or(0);
        let launched = tauri::async_runtime::spawn_blocking(move || shell_runas(params, hwnd))
            .await
            .map_err(|e| e.to_string())??;
        if !launched {
            return Ok(ElevationOutcome::Declined);
        }
        // Yanıt arayüze ulaştıktan sonra kapan; yeni örnek bunu bekliyor.
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            handle.exit(0);
        });
        Ok(ElevationOutcome::Relaunched)
    }

    /// Yükseltilmiş açılışta devralınan kuyruğu bir kez verir. Uygulama
    /// yönetici değilse (komut satırı elle verilmişse) hiçbir şey dönmez.
    #[tauri::command]
    pub fn take_elevated_upgrade(state: State<'_, PendingUpgrade>) -> Option<Vec<String>> {
        let ids = state.0.lock().ok()?.take()?;
        is_elevated().then_some(ids)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn argv(params: &str) -> Vec<String> {
        std::iter::once("updateflow.exe".to_string())
            .chain(params.split(' ').map(str::to_string))
            .collect()
    }

    #[test]
    fn args_round_trip() {
        let ids = vec![
            "Git.Git".to_string(),
            "Microsoft.VisualStudioCode".to_string(),
        ];
        let params = build_args(4242, &ids).unwrap();
        assert_eq!(
            params,
            "--elevated-upgrade --parent 4242 -- Git.Git Microsoft.VisualStudioCode"
        );
        assert_eq!(
            parse_args(argv(&params)),
            Some(Request { parent: 4242, ids })
        );
    }

    #[test]
    fn build_rejects_unsafe_or_empty_lists() {
        assert!(build_args(1, &[]).is_err());
        for bad in ["--all", "a b", "a\"b", ""] {
            assert!(build_args(1, &[bad.to_string()]).is_err(), "{bad}");
        }
        let many: Vec<String> = (0..=MAX_IDS).map(|n| format!("Pkg.{n}")).collect();
        assert!(build_args(1, &many).is_err());
    }

    #[test]
    fn parse_ignores_normal_and_malformed_launches() {
        assert_eq!(parse_args(vec!["updateflow.exe".to_string()]), None);
        for bad in [
            "--elevated-upgrade",
            "--elevated-upgrade --parent 12 --",
            "--elevated-upgrade --parent x -- Git.Git",
            "--elevated-upgrade 12 -- Git.Git",
            "--elevated-upgrade --parent 12 Git.Git",
            "--elevated-upgrade --parent 12 -- -rf",
            "--elevated-upgrade --parent 12 -- a\"b",
            "--other --elevated-upgrade --parent 12 -- Git.Git",
        ] {
            assert_eq!(parse_args(argv(bad)), None, "{bad}");
        }
    }
}
