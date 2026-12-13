// Logic for the animated "scan, select, approve once" stage.
// One tick is 250 ms; the loop is 80 ticks (20 s):
// scan 0-5, select 6-10, one approval 11-16, update 17-64 (12 ticks per package), done 65-79.
export type Lang = 'tr' | 'en';
export type Os = 'win' | 'linux';
export type View = 'queue' | 'perm' | 'log' | 'src';
export interface StoryState { os: Os; view: View; t: number }

export const TICKS = 80;
const SCAN = 6, SEL = 11, PERM = 17, STEP = 12, N = 4;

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
    nav: { overview: 'Genel Bakış', apps: 'Uygulamalar', wu: 'Windows Update', drivers: 'Sürücüler / GPU', activity: 'İşlem Günlüğü', diag: 'Tanı', settings: 'Ayarlar', sys: 'Sistem Paketleri', snap: 'Snap', dev: 'Geliştirici Araçları' },
    caps: {
      queue: ['Bir kez seç, gerisini bırak.', 'Tarar, seçtiklerini sıraya koyar, tek izinle hepsini kurar.'],
      permWin: ['Kuyruk başına tek soru.', 'Kuyruk başlamadan bir UAC sorusu; paketler tek tek sormaz.'],
      permLin: ['Kuyruk başına tek soru.', 'APT ve Snap için masaüstünün kendi parola penceresi, bir kez.'],
      log: ['Her komut ortada.', 'Arka planda çalışan komutun çıktısı canlı akar, gizli bir şey kalmaz.'],
      srcWin: ['Dört kaynak, tek liste.', 'WinGet, Windows Update ve sürücüler aynı ekranda.'],
      srcLin: ['Dört kaynak, tek liste.', 'APT, Snap ve geliştirici araçları aynı ekranda.'],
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
    nav: { overview: 'Overview', apps: 'Applications', wu: 'Windows Update', drivers: 'Drivers / GPU', activity: 'Activity Log', diag: 'Diagnostics', settings: 'Settings', sys: 'System Packages', snap: 'Snap', dev: 'Developer Tools' },
    caps: {
      queue: ['Pick once, let it run.', 'It scans, queues what you picked and installs it all with one approval.'],
      permWin: ['One prompt per queue.', 'A single UAC prompt before the queue starts; packages don’t ask one by one.'],
      permLin: ['One prompt per queue.', 'Your desktop’s own password dialog for APT and Snap, once.'],
      log: ['Every command in the open.', 'Output from the command running in the background streams live, nothing hidden.'],
      srcWin: ['Four sources, one list.', 'WinGet, Windows Update and drivers on the same screen.'],
      srcLin: ['Four sources, one list.', 'APT, Snap and developer tools on the same screen.'],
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
};

export function steps(lang: Lang) { return T[lang].steps; }

export function compute(st: StoryState, set: (p: Partial<StoryState>) => void, lang: Lang) {
  const L = T[lang];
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
  const pillBase = 'display: inline-block; box-sizing: border-box; width: 112px; text-align: center; border-radius: 999px; padding: 3px 0; font-size: 11.5px; font-weight: 500; white-space: nowrap; flex: none; font-variant-numeric: tabular-nums; border: 1px solid transparent; ';
  const tone: Record<string, string> = {
    wait: 'background: #1e293b; color: #94a3b8',
    run: 'background: rgba(139,92,246,.15); color: #c4b5fd; border-color: rgba(139,92,246,.3)',
    ok: 'background: rgba(16,185,129,.15); color: #6ee7b7; border-color: rgba(16,185,129,.3)',
    pin: 'background: rgba(245,158,11,.15); color: #fcd34d; border-color: rgba(245,158,11,.3)',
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
    return { ...p, status, badge: pillBase + tone[k],
      rowStyle: 'transition: opacity .3s ease; opacity: ' + (t > i || phase !== 'scan' ? 1 : .35),
      bar: 'height: 3px; width: 100%; background: ' + (pct === 100 ? '#10b981' : '#8b5cf6') + '; transform-origin: left center; transform: scaleX(' + (pct / 100) + '); transition: ' + (pct === 0 ? 'none' : 'transform .25s linear, background-color .3s ease'),
      box: 'width: 16px; height: 16px; border-radius: 5px; flex: none; display: flex; align-items: center; justify-content: center; transition: background-color .2s ease, border-color .2s ease; ' + (checked ? 'background: #6366f1; border: 1px solid #6366f1' : 'background: transparent; border: 1px solid #334155'),
      tick: checked ? 'opacity: 1' : 'opacity: 0' };
  });
  const idle = { bar: 'height: 3px; width: 100%; transform: scaleX(0)', box: 'width: 16px; height: 16px; border-radius: 5px; flex: none; border: 1px solid #334155', tick: 'opacity: 0', badge: pillBase + tone.pin, rowStyle: 'opacity: ' + (t > 4 || phase !== 'scan' ? 1 : .35) };
  rows.push(win ? { mono: 'NV', name: 'NVIDIA App', ver: L.pinnedVer, status: L.pinned, ...idle } : { mono: 'li', name: 'linux-firmware', ver: L.skippedVer, status: L.skipped, ...idle });
  const done = phase === 'done';
  const sub = { scan: win ? L.sub.scanWin : L.sub.scanLin, select: win ? L.sub.selectWin : L.sub.selectLin, perm: win ? L.sub.permWin : L.sub.permLin,
    update: running ? L.sub.updating + (running as { name: string }).name : L.sub.next, done: L.sub.done }[phase];
  const btn = ({
    scan: [L.btn.scan, 'background: #1e293b; color: #94a3b8'],
    select: [L.btn.select, 'background: linear-gradient(90deg, #6366f1, #8b5cf6); color: #fff'],
    perm: [L.btn.perm, 'background: #1e293b; color: #c4b5fd'],
    update: [doneCount + L.btn.installed, 'background: #1e293b; color: #e2e8f0'],
    done: [L.btn.done, 'background: rgba(16,185,129,.15); color: #6ee7b7'],
  } as Record<string, string[]>)[phase];
  const line = (text: string, c?: string) => ({ text: text || ' ', style: 'white-space: pre; overflow: hidden; text-overflow: ellipsis; color: ' + (c || '#94a3b8') });
  const after = (i: number) => t >= PERM + i * STEP;
  const fin = (i: number) => t >= PERM + (i + 1) * STEP;
  const log = win ? [
    line('› winget upgrade --include-unknown', '#cbd5e1'),
    line(t >= SCAN ? L.log.foundWin : L.log.scanning),
    line(phase === 'perm' ? L.log.askWin : (t >= PERM ? L.log.okWin : ''), t >= PERM ? '#6ee7b7' : '#fcd34d'),
    line(after(0) ? '› winget upgrade --id Google.Chrome -e' : '', '#cbd5e1'),
    line(fin(0) ? L.log.installed : '', '#6ee7b7'),
    line(after(1) ? '› winget upgrade --id Microsoft.VisualStudioCode -e' : '', '#cbd5e1'),
    line(after(2) ? '› winget upgrade --id Discord.Discord -e' : '', '#cbd5e1'),
    line(after(3) ? '› winget upgrade --id 7zip.7zip -e' : '', '#cbd5e1'),
    line(done ? L.log.doneWin : '', '#6ee7b7'),
  ] : [
    line('› apt list --upgradable', '#cbd5e1'),
    line(t >= SCAN ? L.log.foundLin : L.log.scanning),
    line(phase === 'perm' ? L.log.askLin : (t >= PERM ? L.log.okLin : ''), t >= PERM ? '#6ee7b7' : '#fcd34d'),
    line(after(0) ? '› pkexec updateflow-helper apt-upgrade' : '', '#cbd5e1'),
    line(fin(0) ? L.log.setting + 'firefox (133.0.3)' : '', '#6ee7b7'),
    line(fin(1) ? L.log.setting + 'code (1.96.0)' : '', '#6ee7b7'),
    line(fin(2) ? L.log.setting + 'libssl3 (' + L.log.security + ')' : '', '#6ee7b7'),
    line(after(3) ? '› snap refresh spotify' : '', '#cbd5e1'),
    line(done ? L.log.doneLin : '', '#6ee7b7'),
  ];
  const order = ['scan', 'select', 'perm', 'update'];
  const pi = phase === 'done' ? 4 : order.indexOf(phase);
  const si = Math.min(pi, 3);
  const word = (i: number) => 'transition: color .35s ease; color: ' + (done ? (i === 3 ? '#fff' : '#a1a1aa') : i === si ? '#fff' : i < si ? '#71717a' : '#3a3c43');
  const navItem = (label: string, active?: boolean, count?: number | null) => ({ label, hasCount: !!count, count, style: 'display: flex; align-items: center; gap: 10px; border-radius: 12px; padding: 9px 12px; font-size: 13px; ' + (active ? 'background: rgba(99,102,241,.15); color: #a5b4fc; font-weight: 500' : 'color: #94a3b8') });
  const left = 4 - doneCount;
  const nav = win
    ? [navItem(L.nav.overview), navItem(L.nav.apps, true, left || null), navItem(L.nav.wu, false, 2), navItem(L.nav.drivers), navItem(L.nav.activity), navItem(L.nav.diag), navItem(L.nav.settings)]
    : [navItem(L.nav.overview), navItem(L.nav.apps, true, left || null), navItem(L.nav.sys, false, 12), navItem(L.nav.snap, false, 1), navItem(L.nav.dev), navItem(L.nav.activity), navItem(L.nav.diag), navItem(L.nav.settings)];
  const caps = { queue: L.caps.queue, perm: win ? L.caps.permWin : L.caps.permLin, log: L.caps.log, src: win ? L.caps.srcWin : L.caps.srcLin }[view];
  const srcRows = (win ? L.src.win : L.src.lin).map(([k, v]) => ({ k, v }));
  const dock = (on: boolean) => 'width: 52px; height: 52px; border-radius: 15px; display: flex; align-items: center; justify-content: center; transition: background-color .2s ease; ' + (on ? 'background: linear-gradient(180deg, #3a3b42, #1d1e22); color: #fff; border: 1px solid rgba(255,255,255,.22); box-shadow: inset 0 1px 0 rgba(255,255,255,.15), 0 10px 24px -8px rgba(0,0,0,.9)' : 'background: linear-gradient(180deg, #1c1d21, #131417); color: #a1a1aa; border: 1px solid rgba(255,255,255,.08)');
  const tab = (on: boolean) => 'border-radius: 9px; padding: 0 14px; font-size: 13px; min-height: 34px; border: 0; cursor: pointer; ' + (on ? 'background: rgba(255,255,255,.1); color: #fff' : 'background: transparent; color: #a1a1aa');
  const go = (v: View) => () => set({ view: v });
  const S = L.steps;
  return {
    rows, log, nav, srcRows,
    showPerm: phase === 'perm', done, sub, btnText: btn[0],
    btnStyle: 'border: 0; border-radius: 12px; padding: 0 16px; min-height: 38px; min-width: 168px; font-size: 13px; font-weight: 500; transition: background-color .3s ease, color .3s ease; ' + btn[1],
    progressLabel: doneCount + L.progress,
    host: win ? 'EV-PC' : 'ubuntu-masaustu', osName: win ? 'Windows 11 Pro' : 'Ubuntu 24.04.1 LTS', build: win ? L.buildWin : L.buildLin,
    permTitle: win ? L.permTitleWin : L.permTitleLin, permSub: win ? L.permSubWin : L.permSubLin,
    isQueue: view === 'queue', isPerm: view === 'perm', isLog: view === 'log', isSrc: view === 'src',
    panelTitle: L.panel[view], panelMeta: { queue: doneCount + ' / 4', perm: win ? 'UAC' : 'polkit', log: win ? 'winget' : 'apt · snap', src: win ? 'Windows' : 'Linux' }[view],
    dockLabel: L.labels[view], capTitle: caps[0], capText: caps[1],
    dQueue: dock(view === 'queue'), dPerm: dock(view === 'perm'), dLog: dock(view === 'log'), dSrc: dock(view === 'src'),
    toQueue: go('queue'), toPerm: go('perm'), toLog: go('log'), toSrc: go('src'),
    winTab: tab(win), linuxTab: tab(!win),
    toWin: () => set({ os: 'win', t: 0 }), toLinux: () => set({ os: 'linux', t: 0 }),
    st0: S[0], st1: S[1], st2: S[2], st3: S[3], w0: word(0), w1: word(1), w2: word(2), w3: word(3),
  };
}
