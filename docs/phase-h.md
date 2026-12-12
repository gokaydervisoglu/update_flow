# Faz H · Linux paket tercihleri ve tarama

## Atlanan paketler

Tercihler kullanıcı veri dizinindeki `UpdateFlow/skipped.json` dosyasına yazılır. `apt:firefox` Uygulamalar ve Sistem Paketleri ekranlarında geçerlidir. `snap:firefox` bağımsızdır. Atlananlar penceresi tercihleri tek tek veya birlikte geri getirir. Geri getirme son taramayı kullanır.

Atlama UpdateFlow’un doğrudan hedeflerini sınırlar. Sistem çapında APT hold veya Snap yenileme engeli oluşturmaz. Bağımlılıklar ve harici güncellemeler paket sürümünü değiştirebilir. APT güvenlik sayacı gizlenen paketleri de içerir.

Yetkilendirmeden önce arka uç tercihleri tekrar okur. Okuma sorunu, atlanan bir hedef veya istisna bulunan bir kaynağa yönelik sınırsız istek işlemi durdurur. İki kaynakta da görünür hedef varken bir istisna varsa `session-selected` kaynakları ayrı listeler halinde tek hizmete taşır. Eksik veya geçersiz liste reddedilir. Atlamasız toplu güncellemede Faz F davranışı korunur.

## Tarama

İki Linux görünümü aynı APT sorgusunu paylaşır. Liste boşsa masaüstü taraması başlamaz. [Debian dpkg-query kılavuzu](https://manpages.debian.org/trixie/dpkg/dpkg-query.1.en.html) doğrultusunda sahiplik sorguları gruplandırılır. Eşleşmeyen kullanıcı kısayolları diğer eşleşmeleri geçersiz kılmaz. Sorgu hatası Uygulamalar ekranında görünür, APT listesi korunur. Simge eşleşmeleri bellekte tek tarama boyunca tutulur.

## Doğrulama

- Vitest ile kaynak ayrımı, filtrelenmiş toplu istek, geri getirme, boş tarama, eşzamanlı tarama ve hata yalıtımı sınanır.
- Rust testleri geçici dosyalar ve sahte paket yöneticileriyle yetki kapsamını, kaynakların ayrılmasını, bozuk tercih dosyasını ve simge aramasını kontrol eder. 129 geçerli masaüstü yolu iki sorgu oluşturur. Bu bir çağrı sayısı testidir, süre ölçümü değildir.
- Yayın öncesinde yalıtılmış Linux sanal makinesinde v0.10.0 helper ve işçisiyle polkit, systemd oturumu ve paket sonrası doğrulama sınanmalıdır. Windows karşılaştırması için Faz G kontrol listesi de açıktır.
