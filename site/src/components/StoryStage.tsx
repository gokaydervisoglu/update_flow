import React, { useEffect, useRef, useState } from 'react';
import { compute, STATIC, TICKS, type Lang, type StoryState } from '../lib/story';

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

export default function StoryStage({ lang, intro }: { lang: Lang; intro: string }) {
  const [st, setSt] = useState<StoryState>({ os: 'win', view: 'queue', t: 0 });
  const set = (p: Partial<StoryState>) => setSt((s) => ({ ...s, ...p }));
  const root = useRef<HTMLDivElement>(null);
  const t = (s: string) => (lang === 'en' ? STATIC_EN[s] ?? s : s);

  useEffect(() => {
    // Show the Linux story to Linux visitors
    const ua = navigator.userAgent;
    if (/Linux|X11|CrOS/i.test(ua) && !/Android|Windows/i.test(ua)) set({ os: 'linux' });
    // Reduced motion: show the finished state and don't animate
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { set({ t: TICKS - 10 }); return; }
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.1 });
    if (root.current) io.observe(root.current);
    const id = window.setInterval(() => {
      if (visible && !document.hidden) setSt((s) => ({ ...s, t: (s.t + 1) % TICKS }));
    }, 250);
    return () => { window.clearInterval(id); io.disconnect(); };
  }, []);

  const v: any = compute(st, set, lang);
  return (
    <div ref={root}>
      <h2 className="uf-h2 uf-h2-xl" aria-label={[v.st0, v.st1, v.st2, v.st3].join('. ') + '.'}>
        <span aria-hidden="true">
          <span style={css(v.w0)}>{v.st0}.</span> <span style={css(v.w1)}>{v.st1}.</span> <span style={css(v.w2)}>{v.st2}.</span> <span style={css(v.w3)}>{v.st3}.</span>
        </span>
      </h2>
      <p className="uf-lead">{intro}</p>
      <div className="hidden lg:block">
        <div style={{"position": "relative", "margin": "36px 0 0", "border": "1px solid #1f2024", "borderRadius": "24px", "padding": "34px 40px 48px", "overflow": "hidden", "background": "#0b0c0f"}}>
              <div aria-hidden="true" style={{"position": "absolute", "inset": "0", "background": "radial-gradient(70% 55% at 50% 110%, rgba(79,70,229,.45), transparent 70%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "46%", "height": "120px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 5%, rgba(99,102,241,.35) 35%, rgba(139,92,246,.45) 55%, transparent 90%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "62%", "height": "80px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 15%, rgba(129,140,248,.28) 50%, transparent 85%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "30%", "height": "50px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 30%, rgba(167,139,250,.18) 60%, transparent 90%)"}}></div>
              <div style={{"position": "relative", "display": "flex", "justifyContent": "center", "marginBottom": "18px"}}>
                <span style={{"display": "inline-flex", "border": "1px solid rgba(255,255,255,.1)", "background": "rgba(10,10,12,.75)", "borderRadius": "12px", "padding": "3px"}}>
                  <button onClick={v.toWin} style={css(`${v.winTab}`)}>Windows</button>
                  <button onClick={v.toLinux} style={css(`${v.linuxTab}`)}>Ubuntu / Debian</button>
                </span>
              </div>
              <div style={{"position": "relative", "fontFamily": "Geist, system-ui, sans-serif", "border": "1px solid rgba(255,255,255,.1)", "borderRadius": "16px", "background": "#020617", "overflow": "hidden", "boxShadow": "0 50px 100px -30px rgba(0,0,0,.95), inset 0 1px 0 rgba(255,255,255,.05)"}}>
                <div style={{"height": "36px", "display": "flex", "alignItems": "center", "justifyContent": "space-between", "padding": "0 14px", "borderBottom": "1px solid #0f172a", "background": "#030a1c", "fontSize": "12px", "color": "#94a3b8"}}>
                  <span>UpdateFlow</span><span style={{"display": "flex", "gap": "18px", "color": "#64748b"}} aria-hidden="true"><span>—</span><span>▢</span><span>✕</span></span>
                </div>
                <div style={{"display": "flex", "minHeight": "540px"}}>
                  <aside style={{"flex": "0 0 220px", "borderRight": "1px solid #0f172a", "padding": "16px", "display": "flex", "flexDirection": "column", "gap": "4px", "background": "rgba(2,6,23,.8)"}}>
                    <div style={{"display": "flex", "alignItems": "center", "gap": "10px", "padding": "0 6px 22px"}}><span style={{"width": "34px", "height": "34px", "borderRadius": "11px", "background": "linear-gradient(135deg, #6366f1, #7c3aed)", "display": "inline-flex", "alignItems": "center", "justifyContent": "center", "flex": "none"}}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg></span><span><span style={{"display": "block", "fontSize": "13px", "fontWeight": "600", "color": "#fff"}}>UpdateFlow</span><span style={{"display": "block", "fontSize": "11px", "color": "#94a3b8"}}>{t("Güncelleme merkezi")}</span></span></div>
                    {v.nav.map((n: any, n_i: number) => (<React.Fragment key={n_i}>
                      <div style={css(`${n.style}`)}><span style={{"flex": "1"}}>{n.label}</span>{n.hasCount && (<><span style={{"background": "rgba(99,102,241,.9)", "color": "#fff", "borderRadius": "999px", "padding": "1px 7px", "fontSize": "10px", "fontWeight": "600", "fontVariantNumeric": "tabular-nums"}}>{n.count}</span></>)}</div>
                    </React.Fragment>))}
                    <div style={{"marginTop": "auto", "border": "1px solid #1e293b", "background": "rgba(15,23,42,.4)", "borderRadius": "12px", "padding": "10px 12px", "fontSize": "11px", "lineHeight": "1.7", "color": "#94a3b8"}}>
                      <div style={{"color": "#cbd5e1", "fontWeight": "500"}}>{v.host}</div><div>{v.osName}</div><div>{v.build}</div>
                    </div>
                  </aside>
                  <div style={{"flex": "1", "minWidth": "0", "padding": "22px", "display": "flex", "flexDirection": "column", "gap": "16px", "position": "relative"}}>
                    <div style={{"position": "relative", "overflow": "hidden", "border": "1px solid #1e293b", "background": "rgba(15,23,42,.5)", "borderRadius": "16px", "padding": "18px 20px", "display": "flex", "gap": "16px", "alignItems": "center", "justifyContent": "space-between"}}>
                      <div aria-hidden="true" style={{"position": "absolute", "right": "-90px", "top": "-90px", "width": "260px", "height": "260px", "borderRadius": "50%", "background": "radial-gradient(closest-side, rgba(79,70,229,.25), transparent)"}}></div>
                      <div style={{"position": "relative", "minWidth": "0"}}>
                        <div style={{"fontSize": "19px", "fontWeight": "600", "color": "#fff"}}>{t("Uygulamalar")}</div>
                        <div style={{"fontSize": "13px", "color": "#94a3b8", "marginTop": "4px", "whiteSpace": "nowrap"}}>{v.sub}</div>
                      </div>
                      <button style={css(`${v.btnStyle}; position: relative`)}>{v.btnText}</button>
                    </div>
                    <div style={{"display": "flex", "gap": "16px"}}>
                      <div style={{"flex": "3 1 0", "minWidth": "0", "border": "1px solid #1e293b", "background": "rgba(15,23,42,.5)", "borderRadius": "16px", "padding": "8px"}}>
                        <div style={{"display": "flex", "justifyContent": "space-between", "padding": "10px 12px 12px", "fontSize": "12px", "color": "#94a3b8"}}><span>{t("Kuyruk")}</span><span style={{"fontVariantNumeric": "tabular-nums"}}>{v.progressLabel}</span></div>
                        {v.rows.map((r: any, r_i: number) => (<React.Fragment key={r_i}>
                          <div style={css(`display: flex; align-items: center; gap: 12px; padding: 11px 12px; border-top: 1px solid rgba(30,41,59,.6); ${r.rowStyle}`)}>
                            <span style={css(`${r.box}`)}><svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" style={css(`${r.tick}; transition: opacity .2s ease`)}><polyline points="20 6 9 17 4 12"></polyline></svg></span>
                            <span style={{"width": "30px", "height": "30px", "borderRadius": "9px", "background": "#1e293b", "color": "#cbd5e1", "display": "flex", "alignItems": "center", "justifyContent": "center", "fontSize": "12px", "fontWeight": "600", "flex": "none"}}>{r.mono}</span>
                            <div style={{"flex": "1", "minWidth": "0"}}>
                              <div style={{"fontSize": "13px", "color": "#e2e8f0", "fontWeight": "500"}}>{r.name}</div>
                              <div style={{"fontSize": "11px", "color": "#94a3b8", "fontFamily": "'Geist Mono', monospace", "marginTop": "2px", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis"}}>{r.ver}</div>
                              <div style={{"height": "3px", "background": "#1e293b", "borderRadius": "3px", "marginTop": "7px", "overflow": "hidden"}}><div style={css(`${r.bar}`)}></div></div>
                            </div>
                            <span style={css(`${r.badge}`)}>{r.status}</span>
                          </div>
                        </React.Fragment>))}
                      </div>
                      <div style={{"flex": "2 1 0", "minWidth": "0", "border": "1px solid #1e293b", "background": "#030a1c", "borderRadius": "16px", "padding": "14px 16px", "fontFamily": "'Geist Mono', monospace", "fontSize": "11.5px", "lineHeight": "1.8", "color": "#94a3b8"}}>
                        <div style={{"fontFamily": "Geist, sans-serif", "fontSize": "12px", "color": "#94a3b8", "marginBottom": "8px"}}>{t("Etkinlik günlüğü")}</div>
                        {v.log.map((l: any, l_i: number) => (<React.Fragment key={l_i}><div style={css(`${l.style}`)}>{l.text}</div></React.Fragment>))}
                      </div>
                    </div>
                    {v.showPerm && (<>
                      <div className="uf-in" style={{"position": "absolute", "inset": "0", "background": "rgba(2,6,23,.6)", "display": "flex", "alignItems": "center", "justifyContent": "center", "borderRadius": "0 0 16px 0"}}>
                        <div className="uf-in" style={{"width": "340px", "maxWidth": "100%", "border": "1px solid #334155", "background": "#0f172a", "borderRadius": "14px", "padding": "18px", "boxShadow": "0 30px 60px -20px rgba(0,0,0,.9)"}}>
                      <div style={{"display": "flex", "alignItems": "center", "gap": "12px"}}>
                        <span style={{"width": "36px", "height": "36px", "borderRadius": "10px", "background": "rgba(245,158,11,.15)", "border": "1px solid rgba(245,158,11,.3)", "display": "flex", "alignItems": "center", "justifyContent": "center", "flex": "none"}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></span>
                        <div style={{"fontSize": "14px", "color": "#fff", "fontWeight": "600"}}>{v.permTitle}</div>
                      </div>
                      <div style={{"fontSize": "12.5px", "color": "#94a3b8", "marginTop": "10px", "lineHeight": "1.5"}}>{v.permSub}</div>
                      <div style={{"display": "flex", "gap": "8px", "marginTop": "16px"}}>
                        <span style={{"flex": "1", "textAlign": "center", "border": "1px solid #334155", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#cbd5e1"}}>{t("Vazgeç")}</span>
                        <span style={{"flex": "1", "textAlign": "center", "background": "linear-gradient(90deg, #6366f1, #8b5cf6)", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#fff", "fontWeight": "500"}}>{t("İzin ver")}</span>
                      </div>
                    </div>
                      </div>
                    </>)}
                  </div>
                </div>
              </div>
            </div>
      </div>
      <div className="lg:hidden">
        <div style={{"position": "relative", "margin": "24px 0 0", "border": "1px solid #1f2024", "borderRadius": "18px", "padding": "22px 10px 22px", "overflow": "hidden", "background": "#0b0c0f"}}>
              <div aria-hidden="true" style={{"position": "absolute", "inset": "0", "background": "radial-gradient(70% 55% at 50% 110%, rgba(79,70,229,.45), transparent 70%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "46%", "height": "96px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 5%, rgba(99,102,241,.35) 35%, rgba(139,92,246,.45) 55%, transparent 90%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "62%", "height": "64px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 15%, rgba(129,140,248,.28) 50%, transparent 85%)"}}></div>
              <div aria-hidden="true" style={{"position": "absolute", "left": "-10%", "right": "-10%", "top": "30%", "height": "40px", "transform": "rotate(-18deg)", "background": "linear-gradient(90deg, transparent 30%, rgba(167,139,250,.18) 60%, transparent 90%)"}}></div>
              <div style={{"position": "relative", "display": "flex", "justifyContent": "center", "marginBottom": "14px"}}>
                <span style={{"display": "inline-flex", "border": "1px solid rgba(255,255,255,.1)", "background": "rgba(10,10,12,.75)", "borderRadius": "12px", "padding": "3px"}}>
                  <button onClick={v.toWin} style={css(`${v.winTab}`)}>Windows</button>
                  <button onClick={v.toLinux} style={css(`${v.linuxTab}`)}>Ubuntu</button>
                </span>
              </div>
              <div style={{"position": "relative", "fontFamily": "Geist, system-ui, sans-serif", "border": "1px solid rgba(255,255,255,.1)", "borderRadius": "16px", "background": "rgba(2,6,23,.95)", "boxShadow": "0 30px 60px -20px rgba(0,0,0,.9)", "overflow": "hidden", "height": "392px"}}>
                <div style={{"display": "flex", "alignItems": "center", "gap": "10px", "padding": "12px 14px", "borderBottom": "1px solid #0f172a"}}>
                  <span style={{"width": "24px", "height": "24px", "borderRadius": "7px", "background": "linear-gradient(135deg, #6366f1, #7c3aed)", "display": "inline-flex", "alignItems": "center", "justifyContent": "center", "flex": "none"}}><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg></span>
                  <span style={{"flex": "1", "fontSize": "13px", "fontWeight": "500", "color": "#fff"}}>{v.panelTitle}</span>
                  <span style={{"fontSize": "11px", "color": "#94a3b8", "fontVariantNumeric": "tabular-nums"}}>{v.panelMeta}</span>
                </div>
                {v.isQueue && (<>
                  <div style={{"position": "relative", "padding": "4px 6px 8px", "height": "340px", "boxSizing": "border-box"}}>
                    <div style={{"padding": "8px 8px 6px", "fontSize": "12px", "color": "#94a3b8", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis"}}>{v.sub}</div>
                    {v.rows.map((r: any, r_i: number) => (<React.Fragment key={r_i}>
                      <div style={css(`display: flex; align-items: center; gap: 10px; padding: 10px 8px; border-top: 1px solid rgba(30,41,59,.5); ${r.rowStyle}`)}>
                        <span style={css(`${r.box}`)}><svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" style={css(`${r.tick}; transition: opacity .2s ease`)}><polyline points="20 6 9 17 4 12"></polyline></svg></span>
                        <span style={{"width": "28px", "height": "28px", "borderRadius": "8px", "background": "#1e293b", "color": "#cbd5e1", "display": "flex", "alignItems": "center", "justifyContent": "center", "fontSize": "11px", "fontWeight": "600", "flex": "none"}}>{r.mono}</span>
                        <div style={{"flex": "1", "minWidth": "0"}}>
                          <div style={{"fontSize": "13px", "color": "#e2e8f0", "fontWeight": "500", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis"}}>{r.name}</div>
                          <div style={{"height": "3px", "background": "#1e293b", "borderRadius": "3px", "marginTop": "6px", "overflow": "hidden"}}><div style={css(`${r.bar}`)}></div></div>
                        </div>
                        <span style={css(`${r.badge}; width: 94px`)}>{r.status}</span>
                      </div>
                    </React.Fragment>))}
                    {v.showPerm && (<>
                      <div className="uf-in" style={{"position": "absolute", "inset": "0", "background": "rgba(2,6,23,.65)", "display": "flex", "alignItems": "center", "justifyContent": "center", "padding": "14px"}}><div className="uf-in" style={{"width": "340px", "maxWidth": "100%", "border": "1px solid #334155", "background": "#0f172a", "borderRadius": "14px", "padding": "18px", "boxShadow": "0 30px 60px -20px rgba(0,0,0,.9)"}}>
                      <div style={{"display": "flex", "alignItems": "center", "gap": "12px"}}>
                        <span style={{"width": "36px", "height": "36px", "borderRadius": "10px", "background": "rgba(245,158,11,.15)", "border": "1px solid rgba(245,158,11,.3)", "display": "flex", "alignItems": "center", "justifyContent": "center", "flex": "none"}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></span>
                        <div style={{"fontSize": "14px", "color": "#fff", "fontWeight": "600"}}>{v.permTitle}</div>
                      </div>
                      <div style={{"fontSize": "12.5px", "color": "#94a3b8", "marginTop": "10px", "lineHeight": "1.5"}}>{v.permSub}</div>
                      <div style={{"display": "flex", "gap": "8px", "marginTop": "16px"}}>
                        <span style={{"flex": "1", "textAlign": "center", "border": "1px solid #334155", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#cbd5e1"}}>{t("Vazgeç")}</span>
                        <span style={{"flex": "1", "textAlign": "center", "background": "linear-gradient(90deg, #6366f1, #8b5cf6)", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#fff", "fontWeight": "500"}}>{t("İzin ver")}</span>
                      </div>
                    </div></div>
                    </>)}
                  </div>
                </>)}
                {v.isPerm && (<>
                  <div style={{"padding": "22px 16px", "display": "flex", "flexDirection": "column", "gap": "14px"}}>
                    <div style={{"width": "100%", "border": "1px solid #334155", "background": "#0f172a", "borderRadius": "14px", "padding": "18px", "boxShadow": "0 30px 60px -20px rgba(0,0,0,.9)"}}>
                      <div style={{"display": "flex", "alignItems": "center", "gap": "12px"}}>
                        <span style={{"width": "36px", "height": "36px", "borderRadius": "10px", "background": "rgba(245,158,11,.15)", "border": "1px solid rgba(245,158,11,.3)", "display": "flex", "alignItems": "center", "justifyContent": "center", "flex": "none"}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></span>
                        <div style={{"fontSize": "14px", "color": "#fff", "fontWeight": "600"}}>{v.permTitle}</div>
                      </div>
                      <div style={{"fontSize": "12.5px", "color": "#94a3b8", "marginTop": "10px", "lineHeight": "1.5"}}>{v.permSub}</div>
                      <div style={{"display": "flex", "gap": "8px", "marginTop": "16px"}}>
                        <span style={{"flex": "1", "textAlign": "center", "border": "1px solid #334155", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#cbd5e1"}}>{t("Vazgeç")}</span>
                        <span style={{"flex": "1", "textAlign": "center", "background": "linear-gradient(90deg, #6366f1, #8b5cf6)", "borderRadius": "10px", "padding": "9px", "fontSize": "13px", "color": "#fff", "fontWeight": "500"}}>{t("İzin ver")}</span>
                      </div>
                    </div>
                    <div style={{"display": "flex", "gap": "10px"}}>
                      <div style={{"flex": "1", "border": "1px solid #1e293b", "borderRadius": "12px", "padding": "12px"}}><div style={{"fontSize": "22px", "fontWeight": "600", "color": "#fff"}}>1</div><div style={{"fontSize": "12px", "color": "#94a3b8"}}>{t("izin isteği")}</div></div>
                      <div style={{"flex": "1", "border": "1px solid #1e293b", "borderRadius": "12px", "padding": "12px"}}><div style={{"fontSize": "22px", "fontWeight": "600", "color": "#fff"}}>4</div><div style={{"fontSize": "12px", "color": "#94a3b8"}}>{t("paket kuyrukta")}</div></div>
                    </div>
                  </div>
                </>)}
                {v.isLog && (<>
                  <div style={{"padding": "14px 16px", "fontFamily": "'Geist Mono', monospace", "fontSize": "11.5px", "lineHeight": "1.85", "background": "#030a1c", "height": "340px", "boxSizing": "border-box"}}>
                    {v.log.map((l: any, l_i: number) => (<React.Fragment key={l_i}><div style={css(`${l.style}`)}>{l.text}</div></React.Fragment>))}
                  </div>
                </>)}
                {v.isSrc && (<>
                  <div style={{"padding": "10px 16px"}}>
                    {v.srcRows.map((s: any, s_i: number) => (<React.Fragment key={s_i}>
                      <div style={{"display": "flex", "justifyContent": "space-between", "gap": "12px", "padding": "14px 2px", "borderBottom": "1px solid rgba(30,41,59,.6)", "fontSize": "13px"}}><span style={{"color": "#94a3b8"}}>{s.k}</span><span style={{"color": "#e2e8f0"}}>{s.v}</span></div>
                    </React.Fragment>))}
                  </div>
                </>)}
              </div>
              <div style={{"position": "relative", "display": "flex", "flexDirection": "column", "alignItems": "center", "marginTop": "18px"}}>
                <span style={{"fontSize": "12.5px", "color": "#fff", "background": "rgba(24,24,27,.95)", "border": "1px solid rgba(255,255,255,.12)", "borderRadius": "7px", "padding": "3px 10px", "marginBottom": "9px"}}>{v.dockLabel}</span>
                <div style={{"display": "flex", "gap": "9px", "padding": "7px", "borderRadius": "20px", "background": "rgba(10,10,12,.75)", "border": "1px solid rgba(255,255,255,.08)"}}><button aria-label={t("Kuyruk")} onClick={v.toQueue} style={css(`${v.dQueue}`)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><circle cx="3.5" cy="6" r="1"></circle><circle cx="3.5" cy="12" r="1"></circle><circle cx="3.5" cy="18" r="1"></circle></svg></button><button aria-label={t("Tek izin")} onClick={v.toPerm} style={css(`${v.dPerm}`)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></button><button aria-label={t("Günlük")} onClick={v.toLog} style={css(`${v.dLog}`)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg></button><button aria-label={t("Kaynaklar")} onClick={v.toSrc} style={css(`${v.dSrc}`)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg></button></div>
              </div>
            </div>
            <p style={{"margin": "18px 0 0", "fontSize": "15px", "lineHeight": "1.55", "color": "#71717a"}}><span style={{"color": "#fff", "fontWeight": "500"}}>{v.capTitle}</span> {v.capText}</p>
      </div>
    </div>
  );
}
