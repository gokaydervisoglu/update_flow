# Çalışma kuralları

UpdateFlow (Tauri 2, Rust, React, TypeScript, Tailwind CSS) — Windows ve Linux için güncelleme merkezi. Bu kurallar her görevde geçerlidir. Kullanıcının güncel mesajı önceliklidir. Yanıtlar Türkçedir.

## Aşama talimatları

Kullanıcı aşağıdaki adlardan birini yazarsa (`gelistirme-basla`, `gelistirme-devam`, `yayin`, `/yayin`, "yayın talimatını uygula" gibi) önce ilgili dosyanın tamamını okuyun ve uygulayın. Talimatı kullanıcı istemeden kendiliğinizden başlatmayın.

| Ad | Dosya | Ne zaman |
|---|---|---|
| `gelistirme-basla` | [gelistirme-basla.md](docs/talimatlar/gelistirme-basla.md) | Yeni `feat/` veya `fix/` dalında iş |
| `gelistirme-devam` | [gelistirme-devam.md](docs/talimatlar/gelistirme-devam.md) | Mevcut dalda iş |
| `yayin` | [yayin.md](docs/talimatlar/yayin.md) | Elle kontrol bitti: PR, CI, `main` ve sürüm yayını |

## Kaynaklar

| Konu | Belge |
|---|---|
| Yol haritası | [ROADMAP.md](ROADMAP.md) |
| CI ve yayın iş akışı | [.github/workflows/build.yml](.github/workflows/build.yml) |
| Faz ve teknik belgeler | [docs/](docs/) |

Açık işlerin güncel durumu GitHub Issues üzerindedir. Belge, issue ve kod çelişirse kodu ve tarihleri doğrulayın, çelişkiyi bildirin.

## Git ve onay

- Akış: güncel `origin/main` → `feat/<konu>` veya `fix/<konu>` → `main` hedefli PR → yeşil CI → merge.
- Commit mesajları ASCII Türkçe ve önekli olur (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`).
- Commit yerelde serbesttir. **`main`'e doğrudan commit atmayın; push, PR, merge ve sürüm etiketi kullanıcının açık isteğiyle yapılır.** `yayin` talimatını çağırmak PR ve CI aşamaları için onaydır; sürüm yükseltmesi ve `main`'e birleştirme (otomatik release tetiklediği için) açık kontrol gerektirir.
- Force push, hard reset ve başkasının dalında rebase yapmayın. Commit edilmemiş ya da size ait olmayan değişikliği silmeyin, commit'e katmayın.
- Commit ve PR ilgili issue'ya bağlanır. Etkilenen belgeler (`ROADMAP.md`, `docs/`, sürüm notları) aynı PR'da güncellenir.

## Mimari, platform ve güvenlik

- Frontend: Node 22, React 18, TypeScript, Vite, Tailwind CSS 4, Vitest.
- Backend: Rust (edition 2021), Tauri 2 (`src-tauri/Cargo.lock` içinde `tauri` sürümü `2.11.2`'de kilitlidir; ayrı yükseltme işi açılmadıkça değiştirmeyin).
- İki platformlu yapı: Windows (`winget`, Windows Update, GPU, tepsi) ve Linux (`apt`, `snap`, kaynaklar, geliştirici araçları, polkit/systemd). Platforma özgü kodlar uygun `#[cfg(...)]` koruması altında kalır; bir platformdaki değişiklik diğer platformun derlemesini bozmamalıdır.
- İki dil desteği: Tüm arayüz metinleri, sürüm notları, Rust bildirim/hata mesajları ve tepsi metinleri Türkçe ve İngilizce (`src/i18n/`, `local()` / `local_format!`) destekler.
- Güvenlik ve yetki sınırları:
  - Yeni `#[allow(...)]` eklemeyin.
  - `sudo`, `pkexec` veya `updateflow-helper`'ı elle çalıştırmayın.
  - Kurulum ve yükseltme işlemleri her zaman kullanıcının açık onayını gerektirir; sessiz/otomatik kurulum yapılmaz.
  - Gerçek kullanıcı yapılandırma/veri dosyalarına (özellikle `~/.local/share/UpdateFlow/skipped.json`, `%APPDATA%/UpdateFlow/`) test sırasında asla dokunulmaz.
- Kapsam dışı refactor yapılmaz.

## Testler

- Frontend: `npm run build` (TypeScript + Vite derleme) ve `npm test` (Vitest).
- Rust: `cd src-tauri && cargo test --locked`.
- Linux APT simülasyonu (ilgili değişikliklerde): `python3 tests/apt-simulation.py`.
- Geliştirirken ilgili testleri çalıştırın; yeni davranışın testi aynı işte yazılır ve izole geçici dizinler/sahte veriler kullanır.
- Çalıştırılmayan, atlanan ya da düşen testi açıkça söyleyin. Elle kontrol otomatik testin yerine geçmez.
- Yalnızca `.md`, `docs/**` veya `site/**` değişen PR'larda CI işleri çalışmaz (`paths-ignore`).

## Ortak bilgisayar ve izolasyon

Aynı anda başka dal, worktree veya projeler çalışıyor olabilir. Başlamadan önce `git status`, `git worktree list` ve çalışan süreçleri kontrol edin. Size ait olmayan değişiklik, süreç veya geçici dosyaya müdahale etmeyin. `1420` (Vite dev) portunun boş olduğunu varsaymayın. İş bitince yalnızca kendi geçici kaynaklarınızı temizleyin.

## Kararlar ve subagent

- Kodla çözülebilecek soruları sormayın. Ürün kararı, mimari tercih, UX/tasarım tercihi ve kapsam değişikliği için seçenekleri ve önerinizi sunup bekleyin. Verilmiş kararı yeniden sormayın.
- Doğrulanmış bulguyu, varsayımı ve belirsizliği ayırın.
- Subagent yalnızca kullanıcı o görev için **model, effort ve amaç** belirttiyse kullanılır. Biri eksikse kullanmayın, seçimi kendiniz yapmayın. Subagent inceler ve raporlar; açık onay olmadan kod değiştirmez, commit ve merge yapmaz. Sonucu ana agent doğrular.
