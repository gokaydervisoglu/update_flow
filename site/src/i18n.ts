export type Lang = 'tr' | 'en';

export const REPO = 'https://github.com/gokaydervisoglu/update_flow';
export const RELEASES = REPO + '/releases/latest';

export const dict = {
  tr: {
    htmlLang: 'tr',
    title: 'UpdateFlow · Windows ve Linux güncellemeleri tek pencerede',
    description: 'WinGet, Windows Update, APT ve Snap güncellemelerini tek pencerede toplar, seçtiğin paketleri tek izinle sırayla kurar. Ücretsiz ve açık kaynak.',
    nav: { how: 'Nasıl çalışır', sources: 'Kaynaklar', notes: 'Sürüm notları', github: 'GitHub', download: 'İndir', other: 'EN', otherHref: '/en/', otherLabel: 'Switch to English', menu: 'Menüyü aç' },
    hero: {
      badge: 'Açık kaynak, MIT lisanslı',
      h1: 'Windows ve Linux güncellemeleri, tek pencerede.',
      sub: 'WinGet, Windows Update, APT ve Snap güncellemelerini tek pencerede toplar, seçtiğin paketleri tek izinle sırayla kurar.',
    },
    dl: {
      win: 'Windows için indir', linux: 'Linux için indir', deb: '.deb indir', appimage: 'AppImage indir',
      winReq: 'Windows 10 1809+ ve 11', linReq: 'Ubuntu 22.04+, Debian 12+',
      linuxAlt: 'Linux:', winAlt: 'Windows:', github: 'GitHub’da incele',
    },
    story: { intro: 'Gerisini UpdateFlow sırayla yapar. Aşağıdaki pencere uygulamanın kendi ekranı.' },
    ba: {
      h2: 'Beş ayrı yer yerine tek pencere.',
      lead: 'Windows’ta güncel kalmak için bugün gezdiğin yerler.',
      items: [
        ['Microsoft Store', 'Uygulamaları tek tek güncelle', 'Microsoft Store’u aç, uygulamaları tek tek güncelle'],
        ['Komut istemi', 'winget upgrade yaz', 'Komut isteminde winget upgrade yaz'],
        ['Ayarlar', 'Windows Update sayfasına gir', 'Ayarlar › Windows Update’e gir'],
        ['NVIDIA App', 'Sürücü için ayrıca aç', 'Sürücü için NVIDIA App’i ayrıca aç'],
        ['Yönetici soruları', 'Kurulumların çoğunda ayrı bir UAC', 'Kurulumların çoğunda ayrı yönetici sorusu'],
      ],
      done: 'Hepsi güncel.',
      mono: 'tek pencere · tek izin · tek günlük',
      without: 'UpdateFlow olmadan', with: 'UpdateFlow ile',
      stats: ['pencere', 'yönetici izni', 'günlük'],
      queue: 'Seçtiğin her şey aynı kuyrukta, sırayla kurulur.',
    },
    keys: {
      h2: 'Güncellemek iş olmamalı.', lead: 'Bir tuşa basmak kadar sade olmalı.',
      f1: ['Tek pencere.', 'Dört paket kaynağı.'], f2: ['Tek izin.', 'Kuyruk başına bir soru.'],
      f3: ['Açık kaynak.', 'MIT lisanslı.'], f4: ['Çift platform.', 'Windows ve Linux.'], f5: ['Şeffaf.', 'Her komut günlükte.'],
    },
    sources: {
      h2: 'Her kaynak için bir görünüm.', lead: 'Beş ayrı uygulama açmadan neyin eskidiğini gör.',
      list: [
        ['WG', 'WinGet', 'Windows', 'Kurulu uygulamaların yeni sürümleri; istemediğini askıya al ya da atla.', '#1d4ed8'],
        ['WU', 'Windows Update', 'Windows', 'Bekleyen sistem güncelleştirmelerini gösterir, kurulum için Ayarlar’ı senin yerine açar.', '#0369a1'],
        ['GPU', 'Sürücüler ve GPU', 'Windows', 'Ekran kartı ve sürücü sürümü; NVIDIA paket güncellemeleri ve NVIDIA App aynı yerde.', '#15803d'],
        ['APT', 'APT', 'Linux', 'Sistem paketleri ve güvenlik güncellemeleri, tek parola sorusuyla.', '#c2410c'],
        ['SN', 'Snap', 'Linux', 'Snap uygulamalarının yenilemeleri aynı kuyrukta.', '#be185d'],
        ['DEV', 'Geliştirici araçları', 'Linux', 'Node.js (NVM), npm, Rust ve Flutter sürümleri; her adım ayrı onayla.', '#4f46e5'],
      ],
    },
    final: { h2: 'Güncel kalmak tek tık.', sub: 'Ücretsiz, açık kaynak, reklamsız.' },
    footer: { made: 'Gökay Dervişoğlu tarafından geliştirildi.', license: 'MIT lisansı', notes: 'Sürüm notları' },
  },
  en: {
    htmlLang: 'en',
    title: 'UpdateFlow · Windows and Linux updates in one window',
    description: 'Collects WinGet, Windows Update, APT and Snap updates in one window and installs the packages you pick in order, with one approval. Free and open source.',
    nav: { how: 'How it works', sources: 'Sources', notes: 'Release notes', github: 'GitHub', download: 'Download', other: 'TR', otherHref: '/tr/', otherLabel: 'Türkçeye geç', menu: 'Open menu' },
    hero: {
      badge: 'Open source, MIT licensed',
      h1: 'Windows and Linux updates, in one window.',
      sub: 'Collects WinGet, Windows Update, APT and Snap updates in one window and installs the packages you pick in order, with one approval.',
    },
    dl: {
      win: 'Download for Windows', linux: 'Download for Linux', deb: 'Download .deb', appimage: 'Download AppImage',
      winReq: 'Windows 10 1809+ and 11', linReq: 'Ubuntu 22.04+, Debian 12+',
      linuxAlt: 'Linux:', winAlt: 'Windows:', github: 'View on GitHub',
    },
    story: { intro: 'UpdateFlow does the rest in order. The window below is the app’s own screen.' },
    ba: {
      h2: 'One window instead of five places.',
      lead: 'Where you go today to keep Windows up to date.',
      items: [
        ['Microsoft Store', 'Update apps one by one', 'Open Microsoft Store and update apps one by one'],
        ['Command prompt', 'Type winget upgrade', 'Type winget upgrade in a command prompt'],
        ['Settings', 'Open the Windows Update page', 'Go to Settings › Windows Update'],
        ['NVIDIA App', 'Open it again for drivers', 'Open NVIDIA App separately for drivers'],
        ['Admin prompts', 'A separate UAC for most installs', 'A separate admin prompt for most installs'],
      ],
      done: 'All up to date.',
      mono: 'one window · one approval · one log',
      without: 'Without UpdateFlow', with: 'With UpdateFlow',
      stats: ['window', 'admin approval', 'log'],
      queue: 'Everything you pick goes into one queue and installs in order.',
    },
    keys: {
      h2: 'Updating shouldn’t be a chore.', lead: 'It should be as simple as pressing a key.',
      f1: ['One window.', 'Four package sources.'], f2: ['One approval.', 'One prompt per queue.'],
      f3: ['Open source.', 'MIT licensed.'], f4: ['Two platforms.', 'Windows and Linux.'], f5: ['Transparent.', 'Every command in the log.'],
    },
    sources: {
      h2: 'A view for every source.', lead: 'See what’s out of date without opening five apps.',
      list: [
        ['WG', 'WinGet', 'Windows', 'New versions of installed apps; pin or skip the ones you don’t want.', '#1d4ed8'],
        ['WU', 'Windows Update', 'Windows', 'Shows pending system updates and opens Settings for you to install them.', '#0369a1'],
        ['GPU', 'Drivers and GPU', 'Windows', 'Your graphics card and driver version; NVIDIA package updates and NVIDIA App in one place.', '#15803d'],
        ['APT', 'APT', 'Linux', 'System packages and security updates, with a single password prompt.', '#c2410c'],
        ['SN', 'Snap', 'Linux', 'Snap app refreshes in the same queue.', '#be185d'],
        ['DEV', 'Developer tools', 'Linux', 'Node.js (NVM), npm, Rust and Flutter versions; each step approved on its own.', '#4f46e5'],
      ],
    },
    final: { h2: 'Staying up to date is one click.', sub: 'Free, open source, no ads.' },
    footer: { made: 'Built by Gökay Dervişoğlu.', license: 'MIT license', notes: 'Release notes' },
  },
} as const;

export type Dict = (typeof dict)['tr'] | (typeof dict)['en'];
