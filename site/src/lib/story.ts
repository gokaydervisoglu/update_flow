// Logic for the animated "scan, select, approve once" stage.
// One tick is 250 ms; the loop is 80 ticks (20 s):
// scan 0-5, select 6-10, one approval 11-16, update 17-64 (12 ticks per package), done 65-79.
export type Lang = 'tr' | 'en';
export type Os = 'win' | 'linux';
export type View = 'queue' | 'perm' | 'log' | 'src';
export type Surface = 'midnight' | 'carbon' | 'oled' | 'light';
export interface StoryState { os: Os; view: View; surface: Surface; t: number }

export const TICKS = 80;
const SCAN = 6, SEL = 11, PERM = 17, STEP = 12, N = 4;

export interface SurfacePalette {
  id: Surface;
  swatch: string;
  canvas: string;
  sidebar: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  accentFg: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  accentBar: string;
  ok: string;
  okBg: string;
  okBorder: string;
  warn: string;
  warnBg: string;
  warnBorder: string;
  radiusCard: string;
  radiusControl: string;
  radiusBadge: string;
  modalBackdrop: string;
}

export const SURFACES: Record<Surface, SurfacePalette> = {
  midnight: {
    id: 'midnight',
    swatch: '#060914',
    canvas: '#060914',
    sidebar: '#04060e',
    surface: '#0d1324',
    surface2: '#131c33',
    border: '#1e2942',
    borderStrong: '#2e3d5e',
    ink: '#f1f5f9',
    inkSecondary: '#a6b5cc',
    inkMuted: '#8495ae',
    accent: '#585be6',
    accentFg: '#ffffff',
    accentSoft: 'rgba(99, 102, 241, 0.14)',
    accentBorder: 'rgba(129, 140, 248, 0.48)',
    accentText: '#a5b4fc',
    accentBar: '#6366f1',
    ok: '#34d399',
    okBg: 'rgba(16, 185, 129, 0.12)',
    okBorder: 'rgba(16, 185, 129, 0.30)',
    warn: '#fbbf24',
    warnBg: 'rgba(245, 158, 11, 0.12)',
    warnBorder: 'rgba(245, 158, 11, 0.32)',
    radiusCard: '8px',
    radiusControl: '6px',
    radiusBadge: '4px',
    modalBackdrop: 'rgba(4, 6, 14, 0.72)',
  },
  carbon: {
    id: 'carbon',
    swatch: '#08080b',
    canvas: '#08080b',
    sidebar: '#050507',
    surface: '#101015',
    surface2: '#16171f',
    border: '#21222d',
    borderStrong: '#303242',
    ink: '#f4f4f6',
    inkSecondary: '#adb0c0',
    inkMuted: '#878a9e',
    accent: '#585be6',
    accentFg: '#ffffff',
    accentSoft: 'rgba(99, 102, 241, 0.14)',
    accentBorder: 'rgba(129, 140, 248, 0.48)',
    accentText: '#a5b4fc',
    accentBar: '#6366f1',
    ok: '#34d399',
    okBg: 'rgba(16, 185, 129, 0.12)',
    okBorder: 'rgba(16, 185, 129, 0.30)',
    warn: '#fbbf24',
    warnBg: 'rgba(245, 158, 11, 0.12)',
    warnBorder: 'rgba(245, 158, 11, 0.32)',
    radiusCard: '8px',
    radiusControl: '6px',
    radiusBadge: '4px',
    modalBackdrop: 'rgba(5, 5, 7, 0.74)',
  },
  oled: {
    id: 'oled',
    swatch: '#000000',
    canvas: '#000000',
    sidebar: '#000000',
    surface: '#0a0a0b',
    surface2: '#121215',
    border: '#27272a',
    borderStrong: '#3f3f46',
    ink: '#ffffff',
    inkSecondary: '#b4b4be',
    inkMuted: '#8b8b96',
    accent: '#585be6',
    accentFg: '#ffffff',
    accentSoft: 'rgba(99, 102, 241, 0.14)',
    accentBorder: 'rgba(129, 140, 248, 0.48)',
    accentText: '#a5b4fc',
    accentBar: '#6366f1',
    ok: '#34d399',
    okBg: 'rgba(16, 185, 129, 0.12)',
    okBorder: 'rgba(16, 185, 129, 0.30)',
    warn: '#fbbf24',
    warnBg: 'rgba(245, 158, 11, 0.12)',
    warnBorder: 'rgba(245, 158, 11, 0.32)',
    radiusCard: '4px',
    radiusControl: '4px',
    radiusBadge: '3px',
    modalBackdrop: 'rgba(0, 0, 0, 0.78)',
  },
  light: {
    id: 'light',
    swatch: '#f5f6f9',
    canvas: '#f5f6f9',
    sidebar: '#eceef3',
    surface: '#ffffff',
    surface2: '#f1f3f8',
    border: '#d8dee9',
    borderStrong: '#bec8d8',
    ink: '#0f172a',
    inkSecondary: '#334155',
    inkMuted: '#4b5563',
    accent: '#4f46e5',
    accentFg: '#ffffff',
    accentSoft: 'rgba(79, 70, 229, 0.10)',
    accentBorder: 'rgba(79, 70, 229, 0.36)',
    accentText: '#4338ca',
    accentBar: '#4f46e5',
    ok: '#047857',
    okBg: '#ecfdf5',
    okBorder: '#6ee7b7',
    warn: '#b45309',
    warnBg: '#fffbeb',
    warnBorder: '#f59e0b',
    radiusCard: '8px',
    radiusControl: '6px',
    radiusBadge: '4px',
    modalBackdrop: 'rgba(15, 23, 42, 0.32)',
  },
};

const T = {
  tr: {
    steps: ['Tara', 'Seç', 'Bir kez izin ver', 'Gerisini bırak'],
    scanning: 'Taranıyor', found: 'Bulundu', queued: 'Sırada', updated: 'Güncellendi', pinned: 'Askıda', skipped: 'Atlandı',
    pinnedVer: 'Askıya alındı · winget pin', skippedVer: 'Atlandı · kalıcı olarak',
    sub: {
      scanWin: 'Taranıyor: WinGet ve Windows Update', scanLin: 'Taranıyor: APT ve Snap',
      selectWin: '4 güncelleme seçildi, 1 paket askıda', selectLin: '4 güncelleme seçildi, 1 paket atlanıyor',
      permWin: 'Tek yönetici izni bekleniyor', permLin: 'Tek parola sorusu bekleniyor',
      updating: 'Güncelleniyor: ', next: 'Sıradaki pakete geçiliyor', done: 'Tüm güncellemeler kuruldu',
    },
    btn: { scan: 'Taranıyor', select: 'Seçilenleri güncelle', perm: 'İzin bekleniyor', installed: ' / 4 kuruldu', done: 'Güncel' },
    log: {
      scanning: '  Taranıyor…', foundWin: '  4 yükseltme bulundu, 1 askıda', foundLin: '  3 paket · 1 snap yenilemesi',
      askWin: '  Yönetici izni isteniyor (UAC)', okWin: '  Yönetici izni alındı · 1 kez',
      askLin: '  Kimlik doğrulaması isteniyor (polkit)', okLin: '  Yetkilendirme alındı · 1 kez',
      installed: '  Başarıyla yüklendi', setting: '  Ayarlanıyor: ', security: 'güvenlik',
      doneWin: '✓ 4 güncellendi · 1 askıda', doneLin: '✓ 4 güncellendi · 1 atlandı',
    },
    groups: { updates: 'Güncellemeler', system: 'Sistem' },
    nav: {
      overview: 'Genel Bakış', apps: 'Uygulamalar', wu: 'Windows Update', drivers: 'Sürücüler / GPU',
      history: 'Geçmiş', activity: 'İşlem Günlüğü', diag: 'Tanı', settings: 'Ayarlar',
      sys: 'Sistem Paketleri', snap: 'Snap', sources: 'Paket Kaynakları', dev: 'Geliştirici Araçları',
    },
    surfaces: { midnight: 'Gece', carbon: 'Karbon', oled: 'OLED', light: 'Beyaz' },
    caps: {
      queue: ['Bir kez seç, gerisini bırak.', 'Tarar, seçtiklerini sıraya koyar, tek izinle hepsini kurar.'],
      permWin: ['Kuyruk başına tek soru.', 'Kuyruk başlamadan bir UAC sorusu; paketler tek tek sormaz.'],
      permLin: ['Kuyruk başına tek soru.', 'APT ve Snap için masaüstünün kendi parola penceresi, bir kez.'],
      log: ['Her komut ortada.', 'Arka planda çalışan komutun çıktısı canlı akar, gizli bir şey kalmaz.'],
      srcWin: ['Tüm kaynaklar, tek liste.', 'WinGet, Windows Update ve sürücüler aynı ekranda.'],
      srcLin: ['Tüm kaynaklar, tek liste.', 'APT, Snap, kaynaklar ve geliştirici araçları aynı ekranda.'],
    },
    labels: { queue: 'Kuyruk', perm: 'Tek izin', log: 'Günlük', src: 'Kaynaklar' },
    panel: { queue: 'Uygulamalar', perm: 'Tek izin', log: 'İşlem Günlüğü', src: 'Kaynaklar' },
    src: {
      win: [['WinGet', '4 güncelleme'], ['Windows Update', '2 bekliyor'], ['Sürücüler / GPU', 'Güncel'], ['Askıdaki', 'NVIDIA App']],
      lin: [['APT', '3 paket'], ['Snap', '1 yenileme'], ['Geliştirici araçları', 'Node.js 22 LTS'], ['Atlanan', 'linux-firmware']],
    },
    progress: ' / 4 tamamlandı', buildWin: 'Derleme 26100', buildLin: 'Çekirdek 6.8.0-49',
    permTitleWin: 'Kullanıcı Hesabı Denetimi', permTitleLin: 'Kimlik doğrulaması gerekli',
    permSubWin: 'UpdateFlow 4 paketi kurmak istiyor. Bu kuyruk için bir kez sorulur.',
    permSubLin: 'Sistem paketlerini güncellemek için parolanız gerekiyor. Bir kez sorulur.',
  },
  en: {
    steps: ['Scan', 'Select', 'Approve once', 'Let it run'],
    scanning: 'Scanning', found: 'Found', queued: 'Queued', updated: 'Updated', pinned: 'Pinned', skipped: 'Skipped',
    pinnedVer: 'Pinned · winget pin', skippedVer: 'Skipped · permanently',
    sub: {
      scanWin: 'Scanning: WinGet and Windows Update', scanLin: 'Scanning: APT and Snap',
      selectWin: '4 updates selected, 1 package pinned', selectLin: '4 updates selected, 1 package skipped',
      permWin: 'Waiting for one admin approval', permLin: 'Waiting for one password prompt',
      updating: 'Updating: ', next: 'Moving to the next package', done: 'All updates installed',
    },
    btn: { scan: 'Scanning', select: 'Update selected', perm: 'Waiting for approval', installed: ' / 4 installed', done: 'Up to date' },
    log: {
      scanning: '  Scanning…', foundWin: '  4 upgrades found, 1 pinned', foundLin: '  3 packages · 1 snap refresh',
      askWin: '  Requesting admin approval (UAC)', okWin: '  Admin approval granted · once',
      askLin: '  Requesting authentication (polkit)', okLin: '  Authorized · once',
      installed: '  Successfully installed', setting: '  Setting up: ', security: 'security',
      doneWin: '✓ 4 updated · 1 pinned', doneLin: '✓ 4 updated · 1 skipped',
    },
    groups: { updates: 'Updates', system: 'System' },
    nav: {
      overview: 'Overview', apps: 'Applications', wu: 'Windows Update', drivers: 'Drivers / GPU',
      history: 'History', activity: 'Activity Log', diag: 'Diagnostics', settings: 'Settings',
      sys: 'System Packages', snap: 'Snap', sources: 'Package Sources', dev: 'Developer Tools',
    },
    surfaces: { midnight: 'Midnight', carbon: 'Carbon', oled: 'OLED', light: 'Light' },
    caps: {
      queue: ['Pick once, let it run.', 'It scans, queues what you picked and installs it all with one approval.'],
      permWin: ['One prompt per queue.', 'A single UAC prompt before the queue starts; packages don’t ask one by one.'],
      permLin: ['One prompt per queue.', 'Your desktop’s own password dialog for APT and Snap, once.'],
      log: ['Every command in the open.', 'Output from the command running in the background streams live, nothing hidden.'],
      srcWin: ['All sources, one list.', 'WinGet, Windows Update and drivers on the same screen.'],
      srcLin: ['All sources, one list.', 'APT, Snap, package sources and developer tools on the same screen.'],
    },
    labels: { queue: 'Queue', perm: 'One approval', log: 'Log', src: 'Sources' },
    panel: { queue: 'Applications', perm: 'One approval', log: 'Activity Log', src: 'Sources' },
    src: {
      win: [['WinGet', '4 updates'], ['Windows Update', '2 pending'], ['Drivers / GPU', 'Up to date'], ['Pinned', 'NVIDIA App']],
      lin: [['APT', '3 packages'], ['Snap', '1 refresh'], ['Developer tools', 'Node.js 22 LTS'], ['Skipped', 'linux-firmware']],
    },
    progress: ' / 4 done', buildWin: 'Build 26100', buildLin: 'Kernel 6.8.0-49',
    permTitleWin: 'User Account Control', permTitleLin: 'Authentication required',
    permSubWin: 'UpdateFlow wants to install 4 packages. You’re asked once for this queue.',
    permSubLin: 'Your password is needed to update system packages. You’re asked once.',
  },
};

export const STATIC: Record<string, string> = {
  'İşlem Günlüğü': 'Activity Log', 'Güncelleme Merkezi': 'Update Center', 'Kuyruk': 'Queue', 'Uygulamalar': 'Applications',
  'Vazgeç': 'Cancel', 'izin isteği': 'approval request', 'paket kuyrukta': 'packages queued', 'İzin ver': 'Allow',
  'Diğer işlemler': 'More actions', 'Zemin teması': 'Surface theme',
};

export function steps(lang: Lang) { return T[lang].steps; }

export function compute(
  st: StoryState,
  set: (p: Partial<StoryState>) => void,
  lang: Lang,
  reducedMotion = false,
) {
  const L = T[lang];
  const P = SURFACES[st.surface];
  const win = st.os === 'win', t = st.t, view = st.view;
  const phase = t < SCAN ? 'scan' : t < SEL ? 'select' : t < PERM ? 'perm' : t < PERM + N * STEP ? 'update' : 'done';
  const pkgs = win ? [
    { mono: 'Ch', name: 'Google Chrome', ver: '131.0.6778 → 131.0.6779' },
    { mono: 'VS', name: 'Visual Studio Code', ver: '1.95.3 → 1.96.0' },
    { mono: 'Di', name: 'Discord', ver: '1.0.9171 → 1.0.9173' },
    { mono: '7z', name: '7-Zip', ver: '24.08 → 24.09' },
  ] : [
    { mono: 'Ff', name: 'Firefox', ver: '133.0 → 133.0.3' },
    { mono: 'VS', name: 'Visual Studio Code', ver: '1.95.3 → 1.96.0' },
    { mono: 'ss', name: 'libssl3', ver: '3.0.13-0ubuntu3.4 → 3.0.13-0ubuntu3.5' },
    { mono: 'Sp', name: 'spotify (snap)', ver: '1.2.48 → 1.2.50' },
  ];
  const pillBase = `display: inline-block; box-sizing: border-box; width: 100px; text-align: center; border-radius: ${P.radiusBadge}; padding: 3px 0; font-size: 11px; font-weight: 500; white-space: nowrap; flex: none; font-variant-numeric: tabular-nums; border: 1px solid transparent; `;
  const tone: Record<string, string> = {
    wait: `background: ${P.surface2}; color: ${P.inkSecondary}; border-color: ${P.border}`,
    run: `background: ${P.accentSoft}; color: ${P.accentText}; border-color: ${P.accentBorder}`,
    ok: `background: ${P.okBg}; color: ${P.ok}; border-color: ${P.okBorder}`,
    pin: `background: ${P.warnBg}; color: ${P.warn}; border-color: ${P.warnBorder}`,
  };
  let running: { name: string } | null = null, doneCount = 0;
  const rows: any[] = pkgs.map((p, i) => {
    const s = t - PERM - i * STEP;
    const pct = s < 0 ? 0 : Math.min(100, Math.round((s + 1) / STEP * 100));
    let status: string, k: string;
    if (phase === 'scan') { status = t > i ? L.found : L.scanning; k = 'wait'; }
    else if (pct === 0) { status = L.queued; k = 'wait'; }
    else if (pct < 100) { status = '%' + pct; k = 'run'; running = { name: p.name }; }
    else { status = L.updated; k = 'ok'; doneCount++; }
    if (lang === 'en' && k === 'run') status = pct + '%';
    const checked = t >= SCAN + i;
    return {
      ...p, status, badge: pillBase + tone[k],
      rowStyle: 'transition: opacity .3s ease; opacity: ' + (t > i || phase !== 'scan' ? 1 : .35),
      bar: `height: 3px; width: 100%; background: ${pct === 100 ? P.ok : P.accentBar}; transform-origin: left center; transform: scaleX(${pct / 100}); transition: ${pct === 0 ? 'none' : 'transform .25s linear, background-color .3s ease'}`,
      box: `width: 15px; height: 15px; border-radius: ${P.radiusBadge}; flex: none; display: flex; align-items: center; justify-content: center; transition: background-color .2s ease, border-color .2s ease; ${checked ? `background: ${P.accent}; border: 1px solid ${P.accent}` : `background: transparent; border: 1px solid ${P.borderStrong}`}`,
      tick: checked ? 'opacity: 1' : 'opacity: 0',
    };
  });
  const idle = {
    bar: 'height: 3px; width: 100%; transform: scaleX(0)',
    box: `width: 15px; height: 15px; border-radius: ${P.radiusBadge}; flex: none; border: 1px solid ${P.borderStrong}`,
    tick: 'opacity: 0',
    badge: pillBase + tone.pin,
    rowStyle: 'opacity: ' + (t > 4 || phase !== 'scan' ? 1 : .35),
  };
  rows.push(win ? { mono: 'NV', name: 'NVIDIA App', ver: L.pinnedVer, status: L.pinned, ...idle } : { mono: 'li', name: 'linux-firmware', ver: L.skippedVer, status: L.skipped, ...idle });
  const done = phase === 'done';
  const sub = {
    scan: win ? L.sub.scanWin : L.sub.scanLin,
    select: win ? L.sub.selectWin : L.sub.selectLin,
    perm: win ? L.sub.permWin : L.sub.permLin,
    update: running ? L.sub.updating + (running as { name: string }).name : L.sub.next,
    done: L.sub.done,
  }[phase];
  const btn = ({
    scan: [L.btn.scan, `background: ${P.surface2}; color: ${P.inkSecondary}; border: 1px solid ${P.border}`],
    select: [L.btn.select, `background: ${P.accent}; color: ${P.accentFg}; border: 1px solid ${P.accent}`],
    perm: [L.btn.perm, `background: ${P.accentSoft}; color: ${P.accentText}; border: 1px solid ${P.accentBorder}`],
    update: [doneCount + L.btn.installed, `background: ${P.surface2}; color: ${P.ink}; border: 1px solid ${P.borderStrong}`],
    done: [L.btn.done, `background: ${P.okBg}; color: ${P.ok}; border: 1px solid ${P.okBorder}`],
  } as Record<string, string[]>)[phase];
  const line = (text: string, c?: string) => ({ text: text || ' ', style: `white-space: pre; overflow: hidden; text-overflow: ellipsis; color: ${c || P.inkSecondary}` });
  const after = (i: number) => t >= PERM + i * STEP;
  const fin = (i: number) => t >= PERM + (i + 1) * STEP;
  const log = win ? [
    line('› winget upgrade --include-unknown', P.ink),
    line(t >= SCAN ? L.log.foundWin : L.log.scanning),
    line(phase === 'perm' ? L.log.askWin : (t >= PERM ? L.log.okWin : ''), t >= PERM ? P.ok : P.warn),
    line(after(0) ? '› winget upgrade --id Google.Chrome -e' : '', P.ink),
    line(fin(0) ? L.log.installed : '', P.ok),
    line(after(1) ? '› winget upgrade --id Microsoft.VisualStudioCode -e' : '', P.ink),
    line(after(2) ? '› winget upgrade --id Discord.Discord -e' : '', P.ink),
    line(after(3) ? '› winget upgrade --id 7zip.7zip -e' : '', P.ink),
    line(done ? L.log.doneWin : '', P.ok),
  ] : [
    line('› apt list --upgradable', P.ink),
    line(t >= SCAN ? L.log.foundLin : L.log.scanning),
    line(phase === 'perm' ? L.log.askLin : (t >= PERM ? L.log.okLin : ''), t >= PERM ? P.ok : P.warn),
    line(after(0) ? '› pkexec updateflow-helper apt-upgrade' : '', P.ink),
    line(fin(0) ? L.log.setting + 'firefox (133.0.3)' : '', P.ok),
    line(fin(1) ? L.log.setting + 'code (1.96.0)' : '', P.ok),
    line(fin(2) ? L.log.setting + 'libssl3 (' + L.log.security + ')' : '', P.ok),
    line(after(3) ? '› snap refresh spotify' : '', P.ink),
    line(done ? L.log.doneLin : '', P.ok),
  ];
  const order = ['scan', 'select', 'perm', 'update'];
  const pi = phase === 'done' ? 4 : order.indexOf(phase);
  const si = Math.min(pi, 3);
  const word = (i: number) => 'transition: color .35s ease; color: ' + (done ? (i === 3 ? '#fff' : '#a1a1aa') : i === si ? '#fff' : i < si ? '#71717a' : '#3a3c43');
  const navItem = (label: string, active?: boolean, count?: number | null, beta?: boolean) => ({
    label,
    active: !!active,
    hasCount: !!count,
    count,
    beta: !!beta,
    style: `position: relative; display: flex; align-items: center; gap: 8px; border-radius: ${P.radiusControl}; padding: 7px 10px; font-size: 12.5px; ${active ? `background: ${P.accentSoft}; color: ${P.ink}; font-weight: 500` : `color: ${P.inkSecondary}`}`,
  });
  const left = 4 - doneCount;
  const navUpdates = win
    ? [navItem(L.nav.overview), navItem(L.nav.apps, true, left || null), navItem(L.nav.wu, false, 2), navItem(L.nav.drivers)]
    : [navItem(L.nav.overview), navItem(L.nav.apps, true, left || null), navItem(L.nav.sys, false, 12), navItem(L.nav.snap, false, 1), navItem(L.nav.sources), navItem(L.nav.dev, false, null, true)];
  const navSystem = [navItem(L.nav.history), navItem(L.nav.activity), navItem(L.nav.diag), navItem(L.nav.settings)];
  const caps = { queue: L.caps.queue, perm: win ? L.caps.permWin : L.caps.permLin, log: L.caps.log, src: win ? L.caps.srcWin : L.caps.srcLin }[view];
  const srcRows = (win ? L.src.win : L.src.lin).map(([k, v]) => ({ k, v }));
  const dock = (on: boolean) => 'width: 52px; height: 52px; border-radius: 12px; display: flex; align-items: center; justify-content: center; transition: background-color .2s ease; ' + (on ? 'background: linear-gradient(180deg, #3a3b42, #1d1e22); color: #fff; border: 1px solid rgba(255,255,255,.22); box-shadow: inset 0 1px 0 rgba(255,255,255,.15), 0 10px 24px -8px rgba(0,0,0,.9)' : 'background: linear-gradient(180deg, #1c1d21, #131417); color: #a1a1aa; border: 1px solid rgba(255,255,255,.08)');
  const tab = (on: boolean) => 'border-radius: 7px; padding: 0 13px; font-size: 12.5px; min-height: 32px; border: 0; cursor: pointer; font-weight: 500; transition: background-color .15s ease, color .15s ease; ' + (on ? 'background: rgba(255,255,255,.11); color: #fff' : 'background: transparent; color: #a1a1aa');
  const go = (v: View) => () => set({ view: v });
  const surfaceList: Array<{ id: Surface; label: string; swatch: string; active: boolean; onClick: () => void }> = (['midnight', 'carbon', 'oled', 'light'] as Surface[]).map((id) => ({
    id,
    label: L.surfaces[id],
    swatch: SURFACES[id].swatch,
    active: st.surface === id,
    onClick: () => set({ surface: id }),
  }));
  const S = L.steps;
  return {
    P, rows, log, navUpdates, navSystem, groups: L.groups, srcRows, surfaceList,
    showPerm: phase === 'perm', done, sub, btnText: btn[0],
    btnStyle: `border-radius: ${P.radiusControl}; padding: 0 14px; min-height: 34px; min-width: 152px; font-size: 12.5px; font-weight: 500; transition: background-color .25s ease, color .25s ease, border-color .25s ease; ${btn[1]}`,
    progressLabel: doneCount + L.progress,
    host: win ? 'EV-PC' : 'ubuntu-masaustu', osName: win ? 'Windows 11 Pro' : 'Ubuntu 24.04.1 LTS', build: win ? L.buildWin : L.buildLin,
    permTitle: win ? L.permTitleWin : L.permTitleLin, permSub: win ? L.permSubWin : L.permSubLin,
    isQueue: view === 'queue', isPerm: view === 'perm', isLog: view === 'log', isSrc: view === 'src',
    panelTitle: L.panel[view], panelMeta: { queue: doneCount + ' / 4', perm: win ? 'UAC' : 'polkit', log: win ? 'winget' : 'apt · snap', src: win ? 'Windows' : 'Linux' }[view],
    dockLabel: L.labels[view], capTitle: caps[0], capText: caps[1],
    dQueue: dock(view === 'queue'), dPerm: dock(view === 'perm'), dLog: dock(view === 'log'), dSrc: dock(view === 'src'),
    toQueue: go('queue'), toPerm: go('perm'), toLog: go('log'), toSrc: go('src'),
    winTab: tab(win), linuxTab: tab(!win),
    toWin: () => set({ os: 'win', t: reducedMotion ? TICKS - 10 : 0 }),
    toLinux: () => set({ os: 'linux', t: reducedMotion ? TICKS - 10 : 0 }),
    st0: S[0], st1: S[1], st2: S[2], st3: S[3], w0: word(0), w1: word(1), w2: word(2), w3: word(3),
  };
}
