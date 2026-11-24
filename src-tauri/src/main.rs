// Windows'ta release derlemede konsol penceresi açılmasını engeller
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// NVIDIA + WebKitGTK ortamında blur içeren öğeler siyah dikdörtgen
/// çiziyor (#17). Linux'ta WebKit'in DMA-BUF çizim yolu kapatılır; daha yavaş
/// ama doğru çizen yol kullanılır. Kullanıcı `WEBKIT_DISABLE_DMABUF_RENDERER`'ı
/// kendisi ayarladıysa o ayar her zaman kazanır; uygulamaya dokunulmaz.
fn apply_webkit_workarounds() {
    let is_linux = cfg!(target_os = "linux");
    let user_set = std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_some();
    if should_disable_dmabuf(is_linux, user_set) {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

/// DMABUF yolu yalnız Linux'ta ve kullanıcı değişkeni ayarlamadıysa kapatılır.
fn should_disable_dmabuf(is_linux: bool, user_set: bool) -> bool {
    is_linux && !user_set
}

fn main() {
    // Tauri (ve WebKit süreci) başlamadan önce uygulanmalı.
    apply_webkit_workarounds();
    updateflow_lib::run()
}

#[cfg(test)]
mod tests {
    use super::should_disable_dmabuf;

    #[test]
    fn linux_without_user_setting_disables_dmabuf() {
        assert!(should_disable_dmabuf(true, false));
    }

    #[test]
    fn user_setting_always_wins() {
        assert!(!should_disable_dmabuf(true, true));
    }

    #[test]
    fn other_platforms_are_untouched() {
        assert!(!should_disable_dmabuf(false, false));
    }
}
