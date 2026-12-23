# Yeni geliştirme

[Ortak kurallar](../../AGENTS.md) geçerlidir.

1. **İnceleyin.** İlgili issue'yu, mevcut kodu (`src/`, `src-tauri/src/`), belgeleri (`ROADMAP.md`, `docs/`) ve iki platform (Windows/Linux) üzerindeki etkileri araştırın, kısa bir plan çıkarın. Ürün veya tasarım kararı gerektiren belirsizlik varsa kod yazmadan sorun.
2. **Dal açın.** `git fetch origin`, ardından güncel `origin/main` üzerinden `feat/<konu>` veya `fix/<konu>` dalı açın (gerekirse ayrı worktree). Başlangıç commit'ini not edin. `main`'e doğrudan commit atmayın.
3. **Geliştirin.** Büyük işi yönetilebilir dilimlere ayırın. Önce mevcut ortak bileşenleri (`src/components/ui.tsx`, `SettingsView`, `StoreContext`, `LogContext`) ve mevcut Rust veri/depo desenlerini (`skip_list.rs`, `diagnostics.rs`, `local()` / `local_format!`) kullanın. Türkçe ve İngilizce çevirileri aynı anda ekleyin.
4. **Regresyona bakın.** Ortak bileşen, store, Tauri komutu (`lib.rs`, `api.ts`), yetki/kapatma akışı veya tepsi davranışı değiştiyse tüm kullananları kontrol edin. Windows ve Linux `#[cfg(...)]` ayrımlarının bozulmadığını doğrulayın. Bulunan regresyon giderilmeden iş bitmiş sayılmaz.
5. **Sınayın.** Yeni davranışın izole testlerini yazın; ilgili testleri ve derlemeyi çalıştırın:
   - Frontend: `npm run build` ve `npm test`
   - Rust: `cd src-tauri && cargo test --locked`
   - APT/paket stratejisi değiştiyse: `python3 tests/apt-simulation.py`
   - Testlerin gerçek kullanıcı dosyalarına (`~/.local/share/UpdateFlow/` vb.) dokunmadığını doğrulayın.
6. **Belgeleri güncelleyin** (`ROADMAP.md`, ilgili `docs/` dosyaları, gerekirse `README.md` / `README.tr.md`) ve değişikliği issue'ya bağlı olarak ASCII Türkçe önekli mesajla yerelde commit edin.
7. **Durun ve raporlayın.** Push ve PR için elle kontrolü ve kullanıcı onayını bekleyin.

## Rapor

- Yapılan değişiklik, yaklaşım ve dosyalar
- Belge ve çeviri (`tr`/`en`) güncellemeleri
- Çalıştırılan testler ve gerçek sonuçları, çalıştırılmayanlar (ör. gerçek Windows oturumu / polkit kabulü)
- Bilerek değiştirilmeyen davranışlar, kalan sorunlar, riskler ve kararlar
- Dal, worktree, commit ve kullanılan geçici ortamlar; varsa subagent görevleri
- Elle bakılacak yerler
