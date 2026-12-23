# PR, CI ve sürüm yayını

Bu talimatı çağıran kullanıcı elle kontrolü bitirmiştir; push, `main` hedefli PR ve yeşil CI kontrolü onaylıdır. Kullanıcı aynı mesajda "önce onayımı bekle" derse o noktada durun. **Sürüm yükseltmesi (`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, sürüm notları) ve `main`'e birleştirme GitHub Actions üzerinden otomatik Windows/Linux paketleme ve release yayınını tetikler; bu aşamada sürüm numarası ve yayın kapsamı açıkça doğrulanır.** [Ortak kurallar](../../AGENTS.md) geçerlidir. Hâlâ geçerli olan adımları tekrarlamayın.

1. **Ön kontrol.** `git status`, worktree ve son commit'lere bakın. PR'a girecek commit'lerde başka işin değişikliği, sır, gerçek kullanıcı dosyası ya da geçici dosya olmadığını doğrulayın.
2. **Bağımsız inceleme.** Yalnızca kullanıcı model, effort ve amaç verdiyse subagent ile. Bulguları doğrulayın, engelleyicileri giderin.
3. **Test yeterliliği.** Değişen dosyaları, iki platform (`windows` / `linux`) uyumluluğunu, `tr`/`en` çevirilerini, güvenlik sınırlarını ve regresyon riskini değerlendirin:
   - Değişen her davranışın güncel commit'te geçen izole bir testi olmalı; eksikse önce yazın.
   - Frontend (`npm run build`, `npm test`) ve Rust (`cd src-tauri && cargo test --locked`) sonuçlarını doğrulayın.
   - Gerçek Windows / Linux masaüstü kabulü yapılmadıysa bunu açıkça raporlayın; gizlemeyin.
4. **Kayıtlar ve sürüm hazırlığı.**
   - İlgili GitHub issue, etiket ve belgeler (`ROADMAP.md`, `docs/`, `README.md`, `README.tr.md`) güncel olmalı.
   - Sürüm yayını yapılacaksa `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` sürümleri ve `src/lib/changelog.ts` / `src/i18n/releases.en.json` sürüm notlarının tutarlı olduğunu doğrulayın.
5. **PR.** Dal `origin/main`'in gerisindeyse güncelleyin. Push edin ve ilgili issue'ya bağlı `main` hedefli PR açın.
6. **CI.** `.github/workflows/build.yml` altındaki `Frontend (typecheck + build)` ve `Rust tests (windows-latest, ubuntu-22.04)` kontrolleri yeşil olmalı. Düşerse nedenini bulup düzeltin; nedenini bilmeden yeniden çalıştırmayın.
7. **Merge ve release doğrulaması.**
   - Yeşil CI sonrası kullanıcı onayıyla PR'ı `main`'e birleştirin (`main`'e doğrudan push yapmayın).
   - Yeni sürüm numarası içeriyorsa `main` üzerindeki `Build` iş akışının (`windows`, `linux`, `publish`) başarıyla tamamlandığını, NSIS `.exe`, `.deb`, `.AppImage` ve imzalı `latest.json` artefaktlarının yayınlandığını doğrulayın.
8. **Temizlik.** Yalnızca bu işin geçici worktree/kaynaklarını temizleyin.

## Rapor

Test yeterliliği, yerel ve CI sonuçları, varsa subagent bulguları, platform/çeviri kapsamı, belge ve sürüm notu güncellemeleri, PR/commit/release durumu, açık kalan adımlar. Düşen ya da atlanan kontrolü gizlemeyin.
