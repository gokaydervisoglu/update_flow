# Faz M — Linux Paket ve Sistem Kaynakları (#27)

## Kapsam ve Araştırma Özeti

Bu faz, Linux üzerinde APT ve Snap dışındaki kurulu ve doğrulanmış güncelleme kaynaklarını **salt okunur** olarak tespit etmeyi ve bildirmeyi hedefler. Çalışan sistem, firmware, çekirdek, GPU sürücüsü veya Docker container'ları hiçbir şekilde değiştirilmez.

### 1. Paket ve Uygulama Kaynakları

- **Flatpak:** `flatpak` kuruluysa `flatpak list --app`, `flatpak remotes` ve `flatpak remote-ls --updates --app` ile kurulu uygulamalar, doğrulanmış uzak depo URL'leri ve bekleyen güncellemeler okunur. `flatpak` kurulu değilse veya kurulu uygulama yoksa listeye eklenmez. `remote-ls` hata verirse uygulamalar güncel gibi gösterilmez; açıkça `failed` olarak bildirilir.
- **AppImage:** `~/Applications` ve `~/.local/bin` dizinleri (kanonik yol tekilleştirmesiyle) taranır. Dosyalar yalnızca geçerli ELF (`\x7fELF`) ve AppImage Type 1/2 (`AI\x01` / `AI\x02`) sihirli baytlarına sahipse doğrulanmış kabul edilir. Gömülü `gh-releases-zsync|<owner>|<repo>|...` bilgisi ve parse edilebilir sürüm varsa kararlı GitHub Releases üzerinden yeni sürüm kontrol edilir; aksi halde doğrulanmış yerel takip (`tracked`) olarak listelenir.
- **Doğrulanmış GitHub Releases:** Yalnızca kullanıcı/yerel dizinlerde (`~/.local/bin`, `~/.bun/bin`, `~/.deno/bin`, `/usr/local/bin`) kurulu olan ve sabit doğrulanmış depo eşlemesi bulunan araçlar (`gh`, `lazygit`, `rg`, `fd`, `bat`, `fzf`, `starship`, `zoxide`, `eza`, `delta`, `supabase`, `cloudflared`, `uv`, `bun`, `deno`) denetlenir. `draft` veya `prerelease` sürümler reddedilir; ağ veya sürüm okuma hataları açıkça raporlanır.

### 2. Sistem ve Altyapı Kaynakları (Yalnızca Sürüm ve Güncelleme Bildirimi)

- **Firmware (`fwupd`):** `fwupdmgr` kuruluysa `fwupdmgr get-updates --json` salt okunur çağrılır. Çıkış kodu `2` (bekleyen güncelleme yok) güncel olarak yorumlanır; diğer sıfır dışı çıkış kodları veya bozuk JSON açıkça hata olarak raporlanır.
- **Kernel:** `uname -r` ile çalışan çekirdek, `dpkg-query` ile kurulu `linux-image-generic*` paketi, `apt list --upgradable` ile bekleyen çekirdek güncellemesi ve `/run/reboot-required` durumu okunur.
- **NVIDIA:** Yalnızca `nvidia-smi` veya kurulu `nvidia-driver-*` paketi varsa gösterilir. `nvidia-smi` ile aktif sürücü ve GPU adı, APT listesiyle olası sürücü güncellemesi bildirilir.
- **Docker:** Yalnızca `docker` veya `docker-ce` / `docker.io` kuruluysa gösterilir. `docker version` ile istemci/sunucu sürümü ve APT listesiyle olası motor güncellemesi bildirilir. Daemon kapalıysa veya erişilemiyorsa kontrol hatası açıkça gösterilir; çalışan container'lara dokunulmaz.

## Test ve Doğrulama

- Rust testleri (`src-tauri/src/linux/sources.rs`) tamamen izole `ProbeEnv` sahte ortamı ve geçici dizinlerle çalışır; gerçek ağa veya kullanıcı dosyalarına dokunmaz.
- Arayüz testleri (`src/components/LinuxSourcesView.test.tsx`) Türkçe ve İngilizce dil desteği, filtreleme, salt okunur uyarısı ve başarısız kontrol görünümünü doğrular.
