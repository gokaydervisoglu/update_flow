//! Uygulama icon'larını publisher bazlı Lucide ikon adıyla döndürür.
//!
//! İlk sürümde Windows API (SHGetFileInfo) ile `.exe`'den gerçek icon çekme
//! karmaşıklığı nedeniyle atlanır; her paket publisher ID'sine göre bir Lucide
//! ikon adı döner ("lucide:globe" vb.). Frontend bu adı Lucide bileşenine eşler.
//! İleride ayrı bir task'ta gerçek Windows API icon çekme eklenebilir.

/// Publisher ID'ye göre Lucide ikon adı döndürür.
///
/// `pkg_id` "Publisher.App" biçimindedir; publisher kısmı (noktadan önce) alınır.
/// `publisher` parametresi zaten ayrıştırılmış publisher ise direkt kullanılır.
pub fn resolve_icon(pkg_id: &str, publisher: &str) -> String {
    // publisher boşsa pkg_id'den çıkar
    let key = if publisher.is_empty() {
        pkg_id.split('.').next().unwrap_or("")
    } else {
        publisher
    };
    let p = key.to_lowercase();
    let icon = if p.contains("microsoft") {
        "lucide:shield"
    } else if p.contains("google") || p.contains("mozilla") || p.contains("firefox") {
        "lucide:globe"
    } else if p.contains("git") {
        "lucide:git-branch"
    } else if p.contains("video") || p.contains("vlc") {
        "lucide:play"
    } else if p.contains("discord") {
        "lucide:message-circle"
    } else if p.contains("spotify") {
        "lucide:music"
    } else if p.contains("nvidia") || p.contains("amd") {
        "lucide:monitor"
    } else if p.contains("adobe") {
        "lucide:image"
    } else if p.contains("zoom") {
        "lucide:video"
    } else if p.contains("steam") || p.contains("valve") {
        "lucide:gamepad-2"
    } else if p.contains("oracle") || p.contains("java") {
        "lucide:coffee"
    } else if p.contains("python") {
        "lucide:terminal"
    } else {
        "lucide:package"
    };
    icon.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_publisher_icons() {
        assert_eq!(resolve_icon("Microsoft.Edge", "Microsoft"), "lucide:shield");
        assert_eq!(resolve_icon("Google.Chrome", "Google"), "lucide:globe");
        assert_eq!(resolve_icon("Git.Git", "Git"), "lucide:git-branch");
        assert_eq!(resolve_icon("Nvidia.App", "Nvidia"), "lucide:monitor");
        assert_eq!(resolve_icon("Discord.Discord", "Discord"), "lucide:message-circle");
    }

    #[test]
    fn resolves_unknown_to_package() {
        assert_eq!(resolve_icon("SomeUnknown.Vendor", "SomeUnknown"), "lucide:package");
        assert_eq!(resolve_icon("Foo", ""), "lucide:package");
    }

    #[test]
    fn extracts_publisher_from_pkg_id() {
        // publisher boşsa pkg_id'den çıkarır
        assert_eq!(resolve_icon("Microsoft.Edge", ""), "lucide:shield");
        assert_eq!(resolve_icon("Google.Chrome", ""), "lucide:globe");
    }
}
