//! Linux için sistem bilgisi toplama. Windows'taki `system_info` komutunun
//! muadili. `/etc/os-release`, `/etc/hostname` okur; `uname -r` ve `uptime` çıktılarını ayrıştırır.

use serde::Serialize;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LinuxSystemInfo {
    pub os_name: String,
    pub os_version: String,
    pub build: String, // çekirdek sürümü (uname -r)
    pub computer_name: String,
    pub last_boot: String,
}

/// `/etc/os-release` içeriğinden bir alan okur.
/// Örn: `PRETTY_NAME="Ubuntu 22.04.4 LTS"` → `Ubuntu 22.04.4 LTS`
fn os_release_field(content: &str, key: &str) -> String {
    for line in content.lines() {
        if let Some(rest) = line.strip_prefix(key) {
            if let Some(val) = rest.strip_prefix('=') {
                return val.trim_matches('"').to_string();
            }
        }
    }
    String::new()
}

fn read_file_lossy(path: &str) -> Option<String> {
    std::fs::read_to_string(path).ok()
}

fn capture_stdout(program: &str, args: &[&str]) -> Option<String> {
    std::process::Command::new(program)
        .args(args)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
}

/// `/etc/hostname` içeriğinden bilgisayar adını çıkarır: boş olmayan ilk satır.
fn computer_name(hostname_file: &str) -> String {
    hostname_file
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("")
        .to_string()
}

/// Linux sistem bilgisini toplar ve döndürür.
pub fn gather() -> Result<LinuxSystemInfo, String> {
    // /etc/os-release standart (systemd tabanlı tüm dağıtımlarda var).
    let os_release = read_file_lossy("/etc/os-release").unwrap_or_default();
    let os_name = os_release_field(&os_release, "PRETTY_NAME");
    let os_name = if os_name.is_empty() {
        os_release_field(&os_release, "NAME")
    } else {
        os_name
    };
    let os_version = os_release_field(&os_release, "VERSION_ID");

    // Çekirdek sürümü: uname -r
    let build = capture_stdout("uname", &["-r"]).unwrap_or_default();

    // Bilgisayar adı: /etc/hostname. (`hostnamectl` alt komutları sürümden
    // sürüme değişiyor; geçersiz çağrı boş çıktı verip geri dönüşü devre dışı bırakıyordu.)
    let computer_name = read_file_lossy("/etc/hostname")
        .map(|s| computer_name(&s))
        .unwrap_or_default();

    // Son açılış: uptime -s ("YYYY-MM-DD HH:MM:SS")
    let last_boot = capture_stdout("uptime", &["-s"]).unwrap_or_default();

    Ok(LinuxSystemInfo {
        os_name,
        os_version,
        build,
        computer_name,
        last_boot,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_os_release_pretty_name() {
        let content = r#"NAME="Ubuntu"
VERSION="22.04.4 LTS (Jammy Jellyfish)"
ID=ubuntu
PRETTY_NAME="Ubuntu 22.04.4 LTS"
VERSION_ID="22.04"
"#;
        assert_eq!(os_release_field(content, "PRETTY_NAME"), "Ubuntu 22.04.4 LTS");
        assert_eq!(os_release_field(content, "VERSION_ID"), "22.04");
    }

    #[test]
    fn falls_back_to_name_when_no_pretty() {
        let content = "NAME=Debian\nVERSION_ID=12\n";
        assert_eq!(os_release_field(content, "PRETTY_NAME"), "");
        assert_eq!(os_release_field(content, "NAME"), "Debian");
    }

    #[test]
    fn handles_missing_field() {
        assert_eq!(os_release_field("FOO=bar\n", "PRETTY_NAME"), "");
    }

    #[test]
    fn computer_name_reads_first_nonempty_line() {
        assert_eq!(computer_name("gokay-laptop\n"), "gokay-laptop");
        assert_eq!(computer_name("\n  gokay-laptop  \nalias\n"), "gokay-laptop");
        assert_eq!(computer_name(""), "");
    }
}
