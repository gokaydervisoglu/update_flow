import React, { useEffect, useRef, useState } from 'react';
import { compute, STATIC, TICKS, type Lang, type StoryState, type SurfacePalette } from '../lib/story';

// Turns an inline style string ("a: b; c-d: e") into a React style object.
function css(s: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const decl of s.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const k = decl.slice(0, i).trim();
    const key = k.startsWith('--') ? k : k.startsWith('-webkit-') ? 'Webkit' + k.slice(8).replace(/-(\w)/g, (_, c) => c.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase()) : k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    out[key] = decl.slice(i + 1).trim();
  }
  return out as React.CSSProperties;
}

const STATIC_EN: Record<string, string> = { ...STATIC, 'Tek izin': 'One approval', 'Günlük': 'Log', 'Kaynaklar': 'Sources' };

function DotsIcon({ color }: { color: string }) {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  );
}

function PermDialog({ title, sub, P, t }: { title: string; sub: string; P: SurfacePalette; t: (s: string) => string }) {
  return (
    <div className="uf-in" style={{ width: '340px', maxWidth: '100%', border: `1px solid ${P.borderStrong}`, background: P.surface, borderRadius: P.radiusCard, padding: '18px', boxShadow: '0 24px 48px -16px rgba(0,0,0,.75)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ width: '34px', height: '34px', borderRadius: P.radiusControl, background: P.warnBg, border: `1px solid ${P.warnBorder}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={P.warn} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
        </span>
        <div style={{ fontSize: '14px', color: P.ink, fontWeight: '600' }}>{title}</div>
      </div>
      <div style={{ fontSize: '12.5px', color: P.inkSecondary, marginTop: '10px', lineHeight: '1.5' }}>{sub}</div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
        <span style={{ flex: '1', textAlign: 'center', border: `1px solid ${P.borderStrong}`, background: P.surface2, borderRadius: P.radiusControl, padding: '8px', fontSize: '12.5px', fontWeight: '500', color: P.ink }}>{t('Vazgeç')}</span>
        <span style={{ flex: '1', textAlign: 'center', background: P.accent, border: `1px solid ${P.accent}`, borderRadius: P.radiusControl, padding: '8px', fontSize: '12.5px', color: P.accentFg, fontWeight: '500' }}>{t('İzin ver')}</span>
      </div>
    </div>
  );
}

export default function StoryStage({ lang, intro }: { lang: Lang; intro: string }) {
  const [st, setSt] = useState<StoryState>({ os: 'win', view: 'queue', surface: 'midnight', t: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);
  const set = (p: Partial<StoryState>) => setSt((s) => ({ ...s, ...p }));
  const root = useRef<HTMLDivElement>(null);
  const t = (s: string) => (lang === 'en' ? STATIC_EN[s] ?? s : s);

  useEffect(() => {
    // Show the Linux story to Linux visitors
    const ua = navigator.userAgent;
    if (/Linux|X11|CrOS/i.test(ua) && !/Android|Windows/i.test(ua)) set({ os: 'linux' });
    // Reduced motion: show the finished state and don't animate
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setReducedMotion(true);
      set({ t: TICKS - 10 });
      return;
    }
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.1 });
    if (root.current) io.observe(root.current);
    const id = window.setInterval(() => {
      if (visible && !document.hidden) setSt((s) => ({ ...s, t: (s.t + 1) % TICKS }));
    }, 250);
    return () => { window.clearInterval(id); io.disconnect(); };
  }, []);

  const v: any = compute(st, set, lang, reducedMotion);
  const P: SurfacePalette = v.P;

  const renderNavItem = (n: any, i: number) => (
    <div key={i} style={css(n.style)}>
      {n.active && (
        <span aria-hidden="true" style={{ position: 'absolute', left: '0', top: '6px', bottom: '6px', width: '2px', borderRadius: '2px', background: P.accentBar }} />
      )}
      <span style={{ flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.label}</span>
      {n.beta && (
        <span style={{ borderRadius: P.radiusBadge, border: `1px solid ${P.warnBorder}`, background: P.warnBg, color: P.warn, padding: '1px 5px', fontSize: '9.5px', fontWeight: '600', lineHeight: '1.2' }}>Beta</span>
      )}
      {n.hasCount && (
        <span style={{
          borderRadius: P.radiusBadge,
          border: `1px solid ${n.active ? P.accentBorder : P.border}`,
          background: n.active ? P.accentSoft : P.surface2,
          color: n.active ? P.accentText : P.inkSecondary,
          padding: '1px 6px',
          fontFamily: 'var(--font-mono)',
          fontSize: '10px',
          fontWeight: '600',
          fontVariantNumeric: 'tabular-nums',
        }}>{n.count}</span>
      )}
    </div>
  );

  const surfaceSwitcher = (
    <span role="group" aria-label={t('Zemin teması')} style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '100%', alignItems: 'center', gap: '4px', border: '1px solid rgba(255,255,255,.1)', background: 'rgba(10,10,12,.8)', borderRadius: '9px', padding: '3px' }}>
      {v.surfaceList.map((s: any) => (
        <button
          key={s.id}
          type="button"
          onClick={s.onClick}
          aria-pressed={s.active}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            borderRadius: '6px',
            padding: '0 10px',
            minHeight: '32px',
            border: 0,
            fontSize: '12px',
            fontWeight: '500',
            background: s.active ? 'rgba(255,255,255,.11)' : 'transparent',
            color: s.active ? '#fff' : '#a1a1aa',
            transition: 'background-color .15s ease, color .15s ease',
          }}
        >
          <span aria-hidden="true" style={{ width: '10px', height: '10px', borderRadius: '3px', background: s.swatch, border: s.id === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,.28)', flex: 'none' }} />
          <span>{s.label}</span>
        </button>
      ))}
    </span>
  );

  return (
    <div ref={root}>
      <h2 className="uf-h2 uf-h2-xl" aria-label={[v.st0, v.st1, v.st2, v.st3].join('. ') + '.'}>
        <span aria-hidden="true">
          <span style={css(v.w0)}>{v.st0}.</span> <span style={css(v.w1)}>{v.st1}.</span> <span style={css(v.w2)}>{v.st2}.</span> <span style={css(v.w3)}>{v.st3}.</span>
        </span>
      </h2>
      <p className="uf-lead">{intro}</p>
      <div className="hidden lg:block">
        <div style={{ position: 'relative', margin: '36px 0 0', border: '1px solid #21222d', borderRadius: '18px', padding: '28px 36px 40px', overflow: 'hidden', background: '#08080b' }}>
          <div aria-hidden="true" style={{ position: 'absolute', inset: '0', background: 'radial-gradient(65% 50% at 50% 108%, rgba(88,91,230,.30), transparent 72%)' }}></div>
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10%', right: '-10%', top: '48%', height: '90px', transform: 'rotate(-16deg)', background: 'linear-gradient(90deg, transparent 8%, rgba(88,91,230,.22) 38%, rgba(99,102,241,.24) 60%, transparent 90%)' }}></div>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
            <span style={{ display: 'inline-flex', border: '1px solid rgba(255,255,255,.1)', background: 'rgba(10,10,12,.8)', borderRadius: '9px', padding: '3px' }}>
              <button type="button" onClick={v.toWin} style={css(v.winTab)}>Windows</button>
              <button type="button" onClick={v.toLinux} style={css(v.linuxTab)}>Ubuntu / Debian</button>
            </span>
            {surfaceSwitcher}
          </div>
          <div style={{ position: 'relative', fontFamily: 'var(--font-sans)', border: `1px solid ${P.borderStrong}`, borderRadius: '12px', background: P.canvas, overflow: 'hidden', boxShadow: '0 45px 90px -28px rgba(0,0,0,.92)', transition: 'background-color .2s ease, border-color .2s ease' }}>
            <div style={{ height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px', borderBottom: `1px solid ${P.border}`, background: P.sidebar, fontSize: '11.5px', color: P.inkSecondary }}>
              <span style={{ fontWeight: '500' }}>UpdateFlow</span>
              <span style={{ display: 'flex', gap: '16px', color: P.inkMuted }} aria-hidden="true"><span>—</span><span>▢</span><span>✕</span></span>
            </div>
            <div style={{ display: 'flex', minHeight: '530px' }}>
              <aside style={{ flex: '0 0 218px', borderRight: `1px solid ${P.border}`, padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: '14px', background: P.sidebar }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '2px 6px 4px' }}>
                  <span style={{ width: '30px', height: '30px', borderRadius: P.radiusControl, background: P.surface2, border: `1px solid ${P.borderStrong}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={P.accentText} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>
                  </span>
                  <span>
                    <span style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: P.ink, letterSpacing: '-0.01em' }}>UpdateFlow</span>
                    <span style={{ display: 'block', fontSize: '10.5px', color: P.inkMuted }}>{t('Güncelleme Merkezi')}</span>
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ padding: '0 10px 4px', fontSize: '10px', fontWeight: '600', letterSpacing: '0.07em', textTransform: 'uppercase', color: P.inkMuted }}>{v.groups.updates}</div>
                  {v.navUpdates.map(renderNavItem)}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ padding: '0 10px 4px', fontSize: '10px', fontWeight: '600', letterSpacing: '0.07em', textTransform: 'uppercase', color: P.inkMuted }}>{v.groups.system}</div>
                  {v.navSystem.map(renderNavItem)}
                </div>
                <div style={{ marginTop: 'auto', border: `1px solid ${P.border}`, background: P.surface, borderRadius: P.radiusCard, padding: '9px 11px', fontSize: '10.5px', lineHeight: '1.65', color: P.inkSecondary }}>
                  <div style={{ color: P.ink, fontWeight: '600' }}>{v.host}</div>
                  <div>{v.osName}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', color: P.inkMuted }}>{v.build}</div>
                </div>
              </aside>
              <div style={{ flex: '1', minWidth: '0', padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
                <div style={{ borderBottom: `1px solid ${P.border}`, paddingBottom: '14px', display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ minWidth: '0' }}>
                    <div style={{ fontSize: '18px', fontWeight: '600', color: P.ink, letterSpacing: '-0.02em' }}>{t('Uygulamalar')}</div>
                    <div style={{ fontSize: '12.5px', color: P.inkSecondary, marginTop: '3px', whiteSpace: 'nowrap' }}>{v.sub}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 'none' }}>
                    <span style={css(`display: inline-flex; align-items: center; justify-content: center; ${v.btnStyle}`)}>{v.btnText}</span>
                    <span aria-hidden="true" style={{ width: '34px', height: '34px', borderRadius: P.radiusControl, border: `1px solid ${P.border}`, background: P.surface, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <DotsIcon color={P.inkSecondary} />
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '14px', flex: '1' }}>
                  <div style={{ flex: '3 1 0', minWidth: '0', border: `1px solid ${P.border}`, background: P.surface, borderRadius: P.radiusCard, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', fontSize: '11px', fontWeight: '600', letterSpacing: '0.05em', textTransform: 'uppercase', color: P.inkMuted, background: P.surface2, borderBottom: `1px solid ${P.border}` }}>
                      <span>{t('Kuyruk')}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', textTransform: 'none', letterSpacing: '0' }}>{v.progressLabel}</span>
                    </div>
                    {v.rows.map((r: any, r_i: number) => (
                      <div key={r_i} style={css(`display: flex; align-items: center; gap: 11px; padding: 11px 14px; border-top: ${r_i === 0 ? '0' : `1px solid ${P.border}`}; ${r.rowStyle}`)}>
                        <span style={css(r.box)}>
                          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={P.accentFg} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" style={css(`${r.tick}; transition: opacity .2s ease`)}><polyline points="20 6 9 17 4 12"></polyline></svg>
                        </span>
                        <span style={{ width: '28px', height: '28px', borderRadius: P.radiusControl, background: P.surface2, border: `1px solid ${P.border}`, color: P.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: '600', flex: 'none' }}>{r.mono}</span>
                        <div style={{ flex: '1', minWidth: '0' }}>
                          <div style={{ fontSize: '13px', color: P.ink, fontWeight: '500' }}>{r.name}</div>
                          <div style={{ fontSize: '11px', color: P.inkSecondary, fontFamily: 'var(--font-mono)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.ver}</div>
                          <div style={{ height: '3px', background: P.surface2, borderRadius: '2px', marginTop: '6px', overflow: 'hidden' }}><div style={css(r.bar)}></div></div>
                        </div>
                        <span style={css(r.badge)}>{r.status}</span>
                        <span aria-hidden="true" style={{ width: '26px', height: '26px', borderRadius: P.radiusControl, border: `1px solid ${P.border}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                          <DotsIcon color={P.inkMuted} />
                        </span>
                      </div>
                    ))}
                  </div>
                  <div style={{ flex: '2 1 0', minWidth: '0', border: `1px solid ${P.border}`, background: P.sidebar, borderRadius: P.radiusCard, padding: '12px 14px', fontFamily: 'var(--font-mono)', fontSize: '11px', lineHeight: '1.85', color: P.inkSecondary }}>
                    <div style={{ fontFamily: 'var(--font-sans)', fontSize: '11px', fontWeight: '600', letterSpacing: '0.05em', textTransform: 'uppercase', color: P.inkMuted, marginBottom: '8px' }}>{t('İşlem Günlüğü')}</div>
                    {v.log.map((l: any, l_i: number) => (<div key={l_i} style={css(l.style)}>{l.text}</div>))}
                  </div>
                </div>
                {v.showPerm && (
                  <div className="uf-in" style={{ position: 'absolute', inset: '0', background: P.modalBackdrop, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <PermDialog title={v.permTitle} sub={v.permSub} P={P} t={t} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="lg:hidden">
        <div style={{ position: 'relative', margin: '24px 0 0', border: '1px solid #21222d', borderRadius: '16px', padding: '20px 10px 22px', overflow: 'hidden', background: '#08080b' }}>
          <div aria-hidden="true" style={{ position: 'absolute', inset: '0', background: 'radial-gradient(70% 55% at 50% 110%, rgba(88,91,230,.30), transparent 72%)' }}></div>
          <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginBottom: '14px' }}>
            <span style={{ display: 'inline-flex', border: '1px solid rgba(255,255,255,.1)', background: 'rgba(10,10,12,.8)', borderRadius: '9px', padding: '3px' }}>
              <button type="button" onClick={v.toWin} style={css(v.winTab)}>Windows</button>
              <button type="button" onClick={v.toLinux} style={css(v.linuxTab)}>Ubuntu</button>
            </span>
            {surfaceSwitcher}
          </div>
          <div style={{ position: 'relative', fontFamily: 'var(--font-sans)', border: `1px solid ${P.borderStrong}`, borderRadius: '12px', background: P.canvas, boxShadow: '0 28px 56px -20px rgba(0,0,0,.9)', overflow: 'hidden', height: '392px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '11px 14px', borderBottom: `1px solid ${P.border}`, background: P.sidebar }}>
              <span style={{ width: '24px', height: '24px', borderRadius: P.radiusControl, background: P.surface2, border: `1px solid ${P.borderStrong}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={P.accentText} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>
              </span>
              <span style={{ flex: '1', fontSize: '13px', fontWeight: '600', color: P.ink }}>{v.panelTitle}</span>
              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: P.inkSecondary, fontVariantNumeric: 'tabular-nums' }}>{v.panelMeta}</span>
            </div>
            {v.isQueue && (
              <div style={{ position: 'relative', padding: '4px 8px 8px', height: '344px', boxSizing: 'border-box' }}>
                <div style={{ padding: '8px 6px 6px', fontSize: '12px', color: P.inkSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.sub}</div>
                {v.rows.map((r: any, r_i: number) => (
                  <div key={r_i} style={css(`display: flex; align-items: center; gap: 10px; padding: 10px 6px; border-top: 1px solid ${P.border}; ${r.rowStyle}`)}>
                    <span style={css(r.box)}>
                      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={P.accentFg} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" style={css(`${r.tick}; transition: opacity .2s ease`)}><polyline points="20 6 9 17 4 12"></polyline></svg>
                    </span>
                    <span style={{ width: '26px', height: '26px', borderRadius: P.radiusControl, background: P.surface2, border: `1px solid ${P.border}`, color: P.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: '600', flex: 'none' }}>{r.mono}</span>
                    <div style={{ flex: '1', minWidth: '0' }}>
                      <div style={{ fontSize: '13px', color: P.ink, fontWeight: '500', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div>
                      <div style={{ height: '3px', background: P.surface2, borderRadius: '2px', marginTop: '6px', overflow: 'hidden' }}><div style={css(r.bar)}></div></div>
                    </div>
                    <span style={css(`${r.badge}; width: 92px`)}>{r.status}</span>
                  </div>
                ))}
                {v.showPerm && (
                  <div className="uf-in" style={{ position: 'absolute', inset: '0', background: P.modalBackdrop, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px' }}>
                    <PermDialog title={v.permTitle} sub={v.permSub} P={P} t={t} />
                  </div>
                )}
              </div>
            )}
            {v.isPerm && (
              <div style={{ padding: '20px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <PermDialog title={v.permTitle} sub={v.permSub} P={P} t={t} />
                <div style={{ display: 'flex', gap: '10px' }}>
                  <div style={{ flex: '1', border: `1px solid ${P.border}`, background: P.surface, borderRadius: P.radiusCard, padding: '12px' }}><div style={{ fontSize: '20px', fontWeight: '600', color: P.ink }}>1</div><div style={{ fontSize: '12px', color: P.inkSecondary }}>{t('izin isteği')}</div></div>
                  <div style={{ flex: '1', border: `1px solid ${P.border}`, background: P.surface, borderRadius: P.radiusCard, padding: '12px' }}><div style={{ fontSize: '20px', fontWeight: '600', color: P.ink }}>4</div><div style={{ fontSize: '12px', color: P.inkSecondary }}>{t('paket kuyrukta')}</div></div>
                </div>
              </div>
            )}
            {v.isLog && (
              <div style={{ padding: '14px 16px', fontFamily: 'var(--font-mono)', fontSize: '11px', lineHeight: '1.85', background: P.sidebar, height: '344px', boxSizing: 'border-box' }}>
                {v.log.map((l: any, l_i: number) => (<div key={l_i} style={css(l.style)}>{l.text}</div>))}
              </div>
            )}
            {v.isSrc && (
              <div style={{ padding: '10px 16px' }}>
                {v.srcRows.map((s: any, s_i: number) => (
                  <div key={s_i} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '14px 2px', borderBottom: `1px solid ${P.border}`, fontSize: '13px' }}><span style={{ color: P.inkSecondary }}>{s.k}</span><span style={{ color: P.ink, fontWeight: '500' }}>{s.v}</span></div>
                ))}
              </div>
            )}
          </div>
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '18px' }}>
            <span style={{ fontSize: '12px', color: '#fff', background: 'rgba(24,24,27,.95)', border: '1px solid rgba(255,255,255,.12)', borderRadius: '6px', padding: '3px 10px', marginBottom: '9px' }}>{v.dockLabel}</span>
            <div style={{ display: 'flex', gap: '9px', padding: '7px', borderRadius: '16px', background: 'rgba(10,10,12,.8)', border: '1px solid rgba(255,255,255,.08)' }}>
              <button type="button" aria-label={t('Kuyruk')} onClick={v.toQueue} style={css(v.dQueue)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><circle cx="3.5" cy="6" r="1"></circle><circle cx="3.5" cy="12" r="1"></circle><circle cx="3.5" cy="18" r="1"></circle></svg></button>
              <button type="button" aria-label={t('Tek izin')} onClick={v.toPerm} style={css(v.dPerm)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></button>
              <button type="button" aria-label={t('Günlük')} onClick={v.toLog} style={css(v.dLog)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg></button>
              <button type="button" aria-label={t('Kaynaklar')} onClick={v.toSrc} style={css(v.dSrc)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg></button>
            </div>
          </div>
        </div>
        <p style={{ margin: '18px 0 0', fontSize: '15px', lineHeight: '1.55', color: '#71717a' }}><span style={{ color: '#fff', fontWeight: '500' }}>{v.capTitle}</span> {v.capText}</p>
      </div>
    </div>
  );
}
