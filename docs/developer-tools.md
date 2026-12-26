# Geliştirici Araçları · Linux

Faz E, v0.6.1 tabanındaki Linux akışına ayrı bir kategori ekler. #54 ile geliştirici ve AI araçları açılışta (APT/Snap'i bloklamadan asenkron) salt okunur taranır; Ayarlar › Otomatik Takip altından kapatılabilir. Genel Bakış'taki **Tümünü Güncelle** yalnız APT ve Snap içindir. Geliştirici Araçları içindeki **Seçilenleri Güncelle** onay bekler. Boş seçim işlem başlatmaz. Yeni yönetici kurulmaz ve root helper kullanılmaz.

| Kaynak | Kontrol | Yazma sınırı |
|---|---|---|
| NVM | Standart ~/.nvm dizini, sabit default, [Node dizini](https://nodejs.org/dist/index.json) | Aynı ana sürümde, x64/arm64 kararlı binary, ayrı onay. Yönetici güncellenmez. |
| npm | Her NVM ve ek prefix (fnm, mise, ~/.npm-global, bun, pnpm, yazılabilir /usr/local) altında manifestler | Yalnız desteklenen kamu paketleri, sabit sürüm, betikler kapalı. Major tekil onaylı; `Minor (0.x)` açık onayla seçilebilir. |
| Claude Code Native | Standart Linux bağlantısı, resmî SHA-256, yalıtılmış doctor ve kanal | Yalnız elle istek, resmî claude update, sürüm ve özet tekrar doğrulanır. |
| Flutter ve Dart | ~/flutter, resmî kararlı Linux kataloğu | [Flutter upgrade](https://docs.flutter.dev/install/upgrade) yalnız temiz stable dalında, resmî origin ve eşleşen SDK revizyonuyla çalışır. SDK deposu değişir. Dart ayrı kurulmaz. |
| Rust | ~/.rustup altında ana makinenin kararlı GNU araç zinciri | [rustup update](https://rust-lang.github.io/rustup/basics.html) ile yalnız o zincir güncellenir. rustup kendi kendini güncellemez. |
| uv Python, Cargo | Standart kurulum dizinleri ve yerel kayıtlar | Yalnız envanter. |
| uv araçları ve pipx | Standart `~/.local/share/uv/tools`, `~/.local/share/pipx/venvs` kayıtları ve PyPI JSON API | Onaylı `uv tool upgrade` / `pipx upgrade` ve sürüm doğrulaması. AI araçları (`serena-agent`, `aider-chat`, `kimi-cli` vb.) AI sekmesinde öne çıkar. |
| AI ve kodlama ortamları (#54) | Codex CLI (`@openai/codex` NVM / `~/.npm-global` / `fnm` / `mise` / `bun` / `pnpm` / bağımsız ELF), Claude Code (Native + npm), Gemini CLI, OpenCode, Antigravity CLI (`agy`), T3 Code (`AppImage` / `t3`), Copilot CLI (npm veya VS Code APT shim) | `AI & Kodlama Ortamları` öncelikli sekmesi; `~/.local/bin` / `~/bin` / `.desktop` başlatıcı/wrapper eşlemesi (`codex-t3` gibi; `.env` / `source` satırları okunmaz); `Minor (0.x)` seçmeli onaylı güncelleme; T3 Code AppImage yalnızca kapalıyken SHA-256 doğrulamalı atomik değişim. |
| Supabase CLI, cloudflared, uv, Bun, Deno ve NVM | İlk üçü ~/.local/bin, diğerleri ~/.bun, ~/.deno ve ~/.nvm. GitHub kararlı yayınlarıyla karşılaştırılır (ETag önbellekli). | Yalnız takip. Sabit CLI yollarında sürüm sorgusu çalışır. NVM sürümü betikten okunur. Özel yollar izlenmez. |

## AI ve kodlama ortamları (#54)

- **Görünürlük ve takip:** Linux'ta açılışta (APT/Snap'i bloklamadan asenkron) ve Faz N zamanlanmış taramalarında salt okunur taranır; **Ayarlar › Otomatik Takip** altındaki *"AI ve geliştirici araçlarını takip et"* anahtarıyla (varsayılan açık) kapatılabilir. Genel Bakış özet satırında bekleyen AI/geliştirici güncellemeleri gösterilir; sol menüde sayısal rozet görünür.
- **Başlatıcı / wrapper eşlemesi:** `~/.local/bin`, `~/bin` ve `~/.local/share/applications` altındaki sembolik bağlantılar, shell `exec` satırları ve `.desktop` `Exec=` girdileri salt okunur çözümlenir. Betikler çalıştırılmaz; `source` / `.` satırları ve `.env` gibi gizli dosyalar kesinlikle okunmaz. Çoklu Node/npm kurulumlarında başlatıcı veya varsayılan Node kullanan kurulum **aktif**, diğerleri **Pasif kurulum** olarak ayrılır.
- **Seçmeli güncelleme ve `0.x` politikası:** `0.177.4 → 0.180.0` gibi `0.x` minor güncellemeler açık onay diyaloğu korunarak **Minor (0.x)** etiketiyle tekil ya da toplu seçilebilir. Gerçek **Major** yükseltmeler ayrı tekil onay gerektirir. Genel Bakış'taki **Tümünü Güncelle** yalnızca APT ve Snap içindir.
- **GitHub ETag önbelleği:** GitHub Releases istekleri `If-None-Match` / `ETag` ve 15 dakikalık önbellekle anonim hız sınırını korur (`304 Not Modified` durumunda kayıtlı yanıt yenilenir).
- **T3 Code AppImage:** Yalnızca `/proc` denetiminde T3 Code çalışmıyorken, GitHub `pingdotgg/t3code` sürümündeki `digest` veya `SHA256SUMS` üzerinden 64 karakterlik SHA-256 özeti ve ELF/AppImage sihirli baytları doğrulanıp atomik olarak değiştirilir.
- **Geçmiş ve atlama/erteleme:** Tamamlanan ve başarısız geliştirici işlemleri `history.json` geçmişine yazılır. Güncellemesi olan satırların `⋯` menüsünden sürüm atlama, 7 gün erteleme ve kalıcı atlama (`skipped.json`) yapılabilir.

## Seçim, bildirim ve doğrulama

Linux arka ucu her taramada yeni plan kimlikleri üretir. İstemci seçimi önceki taramaya aitse, yineleniyorsa veya beş dakikayı geçtiyse yeniden tarama gerekir. Tarama ve yazma aynı oturumda sıralıdır. Başarısız adım kalanları durdurur. Önceki başarılı adımlar geri alınmaz. Sonuç günlüğe yazılır ve tarama yenilenir. Kilit yalnız UpdateFlow içindeki işlemleri sıralar.

Uzak sorgular sistem curl ile HTTPS üzerinden sırayla yapılır. Her isteğin süresi 10 saniye, gövde sınırı 12 MiB. Başarılı yanıtlar 60 saniye, hatalar 10 saniye bellekte tutulur. Yerel yönergeler, proje dosyaları ve kullanıcı token'ları ağa gönderilmez. Hata, güncel sonucu olarak yorumlanmaz. Yerel araçlar ve kullanıcının NVM betiği güvenilir olmalıdır. Süreçlerin kullanıcı yetkileri vardır.

Node güvenlik rozeti kurulu sürüm ile hedef arasındaki resmî security işaretlerini dikkate alır. [9 Aralık 2026 duyurusu](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) için CVE-2026-143941 örneği ayrıca eşleştirilmiştir. Genel CVE tarayıcısı yoktur. Bir sürümün diskte olması aktif olduğu anlamına gelmez.

## NVM ve global paketler

[Yönetici](https://github.com/nvm-sh/nvm) kurulum veya varsayılan değişikliği onayından sonra temiz Bash alt sürecinde --no-use ile yüklenir. Hedef geçici NVM_DIR içinde hazırlanır. Paketler ve Node sürümü doğrulanmadan yayımlanmaz. Kurulu hedefe otomatik birleştirme yapılmaz. Varsayılan hareketliyse işlem engellenir. Eski sürüm, shell başlangıç dosyaları ve proje tercihleri korunur.

Başlatıcı denetimi ~/.local/bin, ~/bin ve ~/.local/share/applications içindeki ilk 1024 girişte sembolik bağlantıları ve en fazla 64 KiB metinleri inceler. Sabit /versions/node/vX.Y.Z/ başvuruları bildirilir. Dinamik yollar ve tüm proje dosyaları taranmaz.

[npm](https://docs.npmjs.com/cli/v11/commands/npm-install/) için Node binary'si ve npm-cli.js aynı kökten seçilir. Uzak latest sorgusu @openai/codex, vercel, ui-ux-pro-max-cli, typescript, prettier, eslint, pnpm, foreman ve @google/gemini-cli ile sınırlıdır. Diğer paketler yerelde kalır. npm ve Corepack runtime bileşenleridir. Bağlantılı veya bozuk paketler ilgili kökte işlemi engeller. Bilinmeyen paket varsa runtime taşınmaz. Sürüm, paket seti ve tanımlı CLI bağlantıları kontrol edilir. Bu doğrulama her aracın çalışacağı garantisi vermez. Yerinde npm değişikliklerinde otomatik geri alma yoktur.

## Native araçlar

[Claude Code](https://code.claude.com/docs/en/setup) 2.1.346 üzerinde doctor komutu etkileşimsiz metin döndürdü ancak geçici profilde dosya oluşturdu. Bu nedenle kullanıcı profilinde tanılama çalıştırılmaz. Yalnız kanal ve ilgili ortam anahtarları geçici profile yansıtılır. Yerel sonuç kuruluş politikalarını veya başka terminallerin ayarlarını temsil etmez. Beklenmeyen çıktı ve özel profil durumunda sonuç belirsizdir. DISABLE_AUTOUPDATER elle isteği kapatmaz. DISABLE_UPDATES tüm güncellemeleri engeller.

Resmî [kurulum betiğinde](https://claude.ai/install.sh) kullanılan indirme alanından kanal ve sürüm manifesti okunur. Betik indirilip çalıştırılmaz. Mevcut .claude/.update.lock ikinci işlemi engeller. Kilit oluşturulmaz veya silinmez. Bu yol sürümler arası resmî sözleşme değildir. [Harici işlem çakışması bildirimi](https://github.com/anthropics/claude-code/issues/79942) nedeniyle yalnız dosya yokluğuna güvenilmez. Son eşgüdüm resmî güncelleyiciye aittir. Çakışma mesajı, hata veya hedef uyuşmazlığı başarı sayılmaz. Kanal hareketlidir, komut sabit sürüme kilitlenemez.

## Doğrulama

Rust testleri geçici dizinler ve sahte Node, npm, NVM süreçleri kullanır. Geliştirici sağlayıcılarının gerçek ağ erişimi test derlemesinde kapalıdır. Vitest seçim, onay, filtre, kısmi hata, APT ve Snap regresyonlarını sınar. Kontroller depo kökünde npm test ve npm run build, src-tauri altında cargo test --locked ile çalışır. Gerçek paket güncellemesi ve yayın ayrı onay gerektirir.

## Node.js sürüm yönetimi

Açılışta ve **Geliştirici Araçları** açıldığında salt okunur tarama yapılır (Ayarlar › Otomatik Takip altından kapatılabilir). Yeniden Tara, başarılı uzak sorguların sonuçlarını önbellekten kullanabilir (standart sorgular 60 sn, GitHub Releases ETag ile 15 dk). #54 ile Faz N zamanlanmış tarama ve bildirimlerine dahil edilmiştir.

Kurulu ailelerin güncellemeleri tabloda kalır. En yüksek kurulu ana sürümden sonraki her aile için Linux mimarisine uygun en yeni kararlı sürüm ayrı kurulum olarak sunulur. Bu işlem global paket kopyalamaz ve varsayılanı değiştirmez. Kurulu sürüme geçmek için ayrı onay gerekir. Sabit bir NVM varsayılanı ve doğrulanabilir paket listeleri gerekir. Geçişten önce global paket farkları ve tespit edilen sabit başlatıcılar gösterilir. NVM kullanan yeni terminaller değişikliği görür. Eski sürüme dönmek için onu tekrar varsayılan seçin.

Elle güncelle tekil onay gerektirir. Bilgi satırlarında işlem yoktur. UpdateFlow güncellemeleri otomatik başlatmaz. Claude Code’un kendi otomatik güncelleyicisi bağımsızdır.

### Eski Node.js sürümünü kaldırma

Aynı ailede doğrulanan son kararlı sürüm zaten kuruluysa eski satır güncelleme sayılmaz. Güvenlik etiketi yeni sürümün ilgili düzeltmeyi içerdiğini belirtir. Eski sürümle çalışan süreçler değişmez.

Eski satırın ayrıntılarında kaldırma incelemesi açılır. Varsayılan ve diğer alias’lar, kullanıcı süreçleri, global npm farkları ve sabit başlatıcılar kontrol edilir. Proje denetimi ev dizini ile Desktop, Projects, projects, Documents, Code, code, Developer, workspace ve repos altında üç seviyeye kadar .nvmrc, .node-version, .tool-versions ve package.json dosyalarını kapsar. Eşleşmeler yaklaşık olup başka dizinler, dinamik yollar, diğer kullanıcılar ve terminal tercihleri gözden kaçabilir. Erişilemeyen süreçler veya çelişkili paketler işlemi engeller.

Engel bulunmazsa tam sürüm numarası ve ayrı onay istenir. İşlem öncesinde denetimler tekrarlanır. NVM kaldırma komutundan sonra eski dizin, yeni kurulum ve varsayılan tekrar denetlenir. Toplu kaldırma ve otomatik geri alma yoktur.
