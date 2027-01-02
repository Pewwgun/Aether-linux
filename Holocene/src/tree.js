'use strict';
// The world family tree: every recorded person on one chart. Time runs downward, one card per person at their
// year of birth. Births are gathered into rows, and within a row everyone sits as near to their parents and partner as the
// others allow, so families stay together and the lines between them stay short.

const WT = { nodes: [], at: new Map(), w: 1, h: 1, x: 0, y: 0, s: 1, yp: 20, sel: 0, kin: null, house: 0, cv: null, raf: 0, pts: new Map(), y0: 0, y1: 0 };
const WT_W = 168, WT_H = 84, WT_P = 210;

function buildWorldTree(aspect = 1.6) {
  const P_ = [...W.P.values()].sort((a, b) => a.bd - b.bd || a.id - b.id), n = P_.length, at = new Map(), nodes = []; WT.nodes = nodes; WT.at = at; if (!n) return;
  // Rows of births. A row never spans more years than separate a parent from a child, so parents are always placed first.
  const first_ = P_[0].bd / YEAR, last_ = Math.max(W.t / YEAR, first_ + 1), span = last_ - first_, R = clamp(Math.round(Math.sqrt(n * 1.3 * WT_W / (WT_P * aspect))), Math.ceil(span / 13), Math.max(Math.ceil(span / 13), Math.ceil(span))), yrs = span / R, rows = Array.from({ length: R }, () => []);
  for (const p of P_) rows[Math.min(R - 1, Math.floor((p.bd / YEAR - first_) / yrs))].push(p);
  const cols = Math.max(4, Math.ceil(Math.max(n / R * 1.3, ...rows.map(r => r.length * 1.04)))), F = P_.filter(p => p.founder).sort((a, b) => a.h - b.h || a.id - b.id), seat = new Map(F.map((p, i) => [p.id, (i + .5) / F.length * cols]));
  WT.yp = WT_P / yrs; WT.y0 = first_; WT.y1 = last_;
  rows.forEach((row, r) => {
    const Q = row.map(p => { const par = [p.fa, p.mo].map(id => at.get(id)).filter(Boolean), anc = !par.length && p.anc ? at.get(p.anc[0]) || null : null; return { p, par, anc, gap: anc ? p.anc[1] : 0, c: par.length ? par.reduce((a, q) => a + q.c, 0) / par.length : anc ? anc.c : seat.has(p.id) ? seat.get(p.id) : hash(p.id, 9) * cols }; }), by = new Map(Q.map(o => [o.p.id, o]));
    // Couples lean towards each other, which keeps the lines to their children short.
    for (const o of Q) { const m = by.get(o.p.sp), q = at.get(o.p.sp); if (m && m.p.id > o.p.id) { const v = (m.c + o.c) / 2; m.c = o.c = v; } else if (q) o.c = (o.c + q.c) / 2; }
    Q.sort((a, b) => a.c - b.c || a.p.id - b.p.id);
    // The mean of a pass from each side keeps one column between neighbours and nobody far from where they belong.
    const A = [], B = []; for (let i = 0; i < Q.length; i++) A[i] = Math.min(Math.max(Q[i].c, i ? A[i - 1] + 1 : 0), cols - Q.length + i); for (let i = Q.length - 1; i >= 0; i--) B[i] = Math.max(Math.min(Q[i].c, i < Q.length - 1 ? B[i + 1] - 1 : cols - 1), i);
    Q.forEach((o, i) => { o.c = (A[i] + B[i]) / 2; o.x = o.c * WT_W; o.y = (r + clamp((o.p.bd / YEAR - first_) / yrs - r, 0, 1) * (1 - WT_H / WT_P)) * WT_P; at.set(o.p.id, o); nodes.push(o); });
  });
  WT.w = cols * WT_W; WT.h = R * WT_P;
}
// Everyone above and below one person.
function worldKin(id) { const k = new Set([id]), up = [id], dn = [id]; while (up.length) { const o = WT.at.get(up.pop()); if (!o) continue; for (const q of o.par.concat(o.anc || [])) if (!k.has(q.p.id)) { k.add(q.p.id); up.push(q.p.id); } } const seen = new Set([id]); while (dn.length) { const i = dn.pop(); for (const c of WT.kids.get(i) || []) if (!seen.has(c)) { seen.add(c); k.add(c); dn.push(c); } } return k; }

function worldTreeScreen() {
  buildWorldTree(innerWidth / Math.max(200, innerHeight - 300)); WT.kids = new Map(); for (const o of WT.nodes) for (const q of o.par.concat(o.anc || [])) { let a = WT.kids.get(q.p.id); if (!a) WT.kids.set(q.p.id, a = []); a.push(o.p.id); } WT.sel = 0; WT.kin = null; WT.house = 0;
  const live = WT.nodes.reduce((a, o) => a + (o.p.dd === undefined), 0), lin = Object.entries(W.lin || {}).sort((a, b) => b[1] - a[1]).slice(0, 10), tot = Object.values(W.lin || {}).reduce((a, b) => a + b, 0) || 1, rest = Math.max(0, W.pop - live);
  return `<div class="wt"><div class="wtb"><input type="search" id="wq" data-in="wq" placeholder="Find a person" aria-label="Find a person" autocomplete="off">${btn('wz:.7', iconHtml('minus', 16))}${btn('wz:1.45', iconHtml('plus', 16))}${btn('wfit', 'Whole tree')}</div><div class="wtm"><canvas id="wtree" aria-label="Family tree of the whole world"></canvas><div id="wtp" hidden></div></div><div class="wth">${lin.map(([k, v]) => `<button data-act="whouse:${k}" data-h="${k}"><i style="background:${W.houses[k].col}"></i>${esc(W.houses[k].n)} ${pct(v / tot, v / tot < .1 ? 1 : 0)}</button>`).join('')}</div><p class="hint">${fmt(WT.nodes.length)} recorded people, ${fmt(live)} of them alive.${rest >= 1 ? ` The other ${fmt(rest)} living citizens are counted by ancestry: the shares above are of everyone alive.` : ''} Tap a person to light up their whole line.</p></div>`;
}
function bindWorldTree() {
  const c = WT.cv = $('wtree'); if (!c) return; new ResizeObserver(() => { if (!c.isConnected) return; const r = c.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), was = WT.vw; c.width = Math.max(1, r.width * d); c.height = Math.max(1, r.height * d); WT.d = d; WT.vw = c.width; WT.vh = c.height; if (!was || WT.fresh) { WT.fresh = 0; fitWorldTree(); } drawWT(); }).observe(c); WT.fresh = 1; WT.pts.clear(); let mv = 0, pin = 0;
  const loc = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * WT.d, (e.clientY - r.top) * WT.d]; };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); WT.pts.set(e.pointerId, loc(e)); mv = WT.pts.size > 1 ? 1 : 0; pin = 0; });
  c.addEventListener('pointermove', e => { const a = WT.pts.get(e.pointerId); if (!a) return; const b = loc(e); if (WT.pts.size === 1) { if (!mv && Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 * WT.d) return; mv = 1; WT.x -= (b[0] - a[0]) / WT.s; WT.y -= (b[1] - a[1]) / WT.s; WT.pts.set(e.pointerId, b); } else { WT.pts.set(e.pointerId, b); const [p, q] = [...WT.pts.values()], D = Math.hypot(p[0] - q[0], p[1] - q[1]), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (pin) { WT.x -= (mx - pin[1]) / WT.s; WT.y -= (my - pin[2]) / WT.s; zoomWT(D / Math.max(1, pin[0]), mx, my); } pin = [D, mx, my]; } drawWT(); });
  const up = e => { const a = WT.pts.get(e.pointerId); if (!a) return; WT.pts.delete(e.pointerId); pin = 0; if (!mv && e.type === 'pointerup') { const b = loc(e), X = b[0] / WT.s + WT.x, Y = b[1] / WT.s + WT.y; let best = null, bd = Math.max(14 * WT.d / WT.s, 1); for (const o of WT.nodes) { const dx = Math.max(0, o.x - X, X - o.x - WT_W + 16), dy = Math.max(0, o.y - Y, Y - o.y - WT_H + 22), d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = o; } } pickWT(best ? best.p.id : 0); } drawWT(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); zoomWT(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)), ...loc(e)); drawWT(); }, { passive: false });
}
const fitScale = () => Math.min(WT.vw / (WT.w + 80), WT.vh / (WT.h + 120));
function fitWorldTree() { WT.s = Math.min(fitScale(), 1.2 * WT.d); WT.x = WT.w / 2 - WT.vw / WT.s / 2; WT.y = WT.h / 2 - WT.vh / WT.s / 2; }
function zoomWT(f, mx = WT.vw / 2, my = WT.vh / 2) { const x = mx / WT.s + WT.x, y = my / WT.s + WT.y; WT.s = clamp(WT.s * f, fitScale() * .8, 1.6 * WT.d); WT.x = x - mx / WT.s; WT.y = y - my / WT.s; }
function pickWT(id, go) {
  WT.sel = id; WT.house = 0; markHouse(); WT.kin = id ? worldKin(id) : null; const o = WT.at.get(id), b = $('wtp'); b.hidden = !o; if (!o) return; const p = o.p; if (go) { WT.s = Math.max(WT.s, .62 * WT.d); WT.x = o.x + WT_W / 2 - WT.vw / WT.s / 2; WT.y = o.y + WT_H / 2 - WT.vh / WT.s / 2; }
  b.innerHTML = `<p><b>${esc(fullName(p))}</b><br>${yS(yearOf(p.bd))} – ${p.dd !== undefined ? yS(yearOf(p.dd)) : 'now'}, generation ${p.gen}, ${fmt(WT.kin.size - 1)} relatives in this line</p>${btn('tree:' + id, 'Family tree')}${btn('go:p:' + id, 'Open person', 'pri')}`;
}
function markHouse() { document.querySelectorAll('.wth button').forEach(b => b.classList.toggle('on', +b.dataset.h === WT.house)); }
function drawWT() { if (WT.raf) return; WT.raf = requestAnimationFrame(() => { WT.raf = 0; if (WT.cv && WT.cv.isConnected) paintWT(); }); }
function paintWT() {
  const g = WT.cv.getContext('2d'), { s, x: ox, y: oy, vw, vh, d, kin, house } = WT, X = v => (v - ox) * s, Y = v => (v - oy) * s, cw_ = WT_W - 16, ch_ = WT_H - 22, big = s / d > .4, mid = s / d > .13, dim = kin || house, on = o => kin ? kin.has(o.p.id) : !house || o.p.h === house; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#2a2131'; g.fillRect(0, 0, vw, vh); g.imageSmoothingEnabled = false;
  // Year lines, at a round spacing that leaves room for the labels.
  const st = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500].find(v => v * WT.yp * s > 56 * d) || 5000; g.font = `${13 * d}px "Atkinson Hyperlegible", sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left'; const yr0 = Math.ceil(Math.max(WT.y0, WT.y0 + oy / WT.yp) / st) * st; for (let y = yr0; ; y += st) { const q = Y((y - WT.y0) * WT.yp); if (q > vh || y > WT.y1) break; g.fillStyle = '#3e3148'; g.fillRect(0, Math.round(q), vw, d); }
  // Lines are gathered by colour so that tens of thousands stay quick to draw.
  const L = new Map(), L2 = new Map(), hot = [], put = (M, k, v) => { let a = M.get(k); if (!a) M.set(k, a = []); a.push(...v); }, seen = (a, b) => { const x0 = Math.min(a.x, b.x) + cw_ / 2, x1 = Math.max(a.x, b.x) + cw_ / 2; return X(x1) > 0 && X(x0) < vw && Y(b.y) > 0 && Y(a.y) < vh; };
  for (const o of WT.nodes) { for (let i = 0; i < o.par.length; i++) { const q = o.par[i]; if (!seen(q, o)) continue; const v = [X(q.x + cw_ / 2), Y(q.y + ch_), X(o.x + cw_ / 2), Y(o.y)]; if (kin && on(o) && on(q)) hot.push(...v); else put(L, W.houses[q.p.h] ? W.houses[q.p.h].col : '#8a7f92', v); if (house && on(o) && on(q)) hot.push(...v); } if (o.anc && seen(o.anc, o)) { const v = [X(o.anc.x + cw_ / 2), Y(o.anc.y + ch_), X(o.x + cw_ / 2), Y(o.y)]; if (dim && on(o) && on(o.anc)) hot.push(...v); else put(L2, W.houses[o.anc.p.h] ? W.houses[o.anc.p.h].col : '#8a7f92', v); } }
  const trace = a => { g.beginPath(); for (let i = 0; i < a.length; i += 4) { const m = (a[i + 1] + a[i + 3]) / 2; g.moveTo(a[i], a[i + 1]); if (mid) g.bezierCurveTo(a[i], m, a[i + 2], m, a[i + 2], a[i + 3]); else g.lineTo(a[i + 2], a[i + 3]); } g.stroke(); };
  g.lineWidth = Math.max(d * .8, Math.min(3 * d, 3.4 * s)); g.globalAlpha = dim ? .13 : mid ? .9 : .75; for (const [c, a] of L) { g.strokeStyle = c; trace(a); } if (mid) g.setLineDash([7 * s + 2, 6 * s + 2]); for (const [c, a] of L2) { g.strokeStyle = c; trace(a); } g.setLineDash([]); g.globalAlpha = 1;
  if (hot.length) { g.strokeStyle = house ? W.houses[house].col : '#5fd0b5'; g.lineWidth = Math.max(1.4 * d, 4 * s); trace(hot); }
  const M = Math.max(2 * d, cw_ * s), N_ = Math.max(2 * d, ch_ * s);
  for (const pass of dim ? [0, 1] : [1]) for (const o of WT.nodes) {
    const hit = on(o); if (dim && (pass === 1) !== hit) continue; const a = X(o.x), b = Y(o.y); if (a > vw || b > vh || a + M < 0 || b + N_ < 0) continue; const p = o.p, me = p.id === WT.sel, dead = p.dd !== undefined, col = W.houses[p.h] ? W.houses[p.h].col : '#8a7f92'; g.globalAlpha = hit ? 1 : .2;
    if (!big) { g.fillStyle = me ? '#ffffff' : col; g.fillRect(a, b, M, N_); if (mid && !me) { g.fillStyle = dead ? '#2a2131' : '#4b3c55'; g.fillRect(a + 2 * d, b + 2 * d, M - 4 * d, N_ - 4 * d); g.drawImage(portraitCv(p), a + 6 * s, b + 6 * s, 33 * s, 50 * s); } continue; }
    g.fillStyle = me ? '#f3ead9' : p.founder ? '#edb93a' : col; g.fillRect(a, b, M, N_); g.fillStyle = me ? '#5fd0b5' : dead ? '#2a2131' : '#4b3c55'; const e = 3 * s; g.fillRect(a + e, b + e, M - 2 * e, N_ - 2 * e); g.fillStyle = '#8fb0b8'; g.fillRect(a + 6 * s, b + 6 * s, 38 * s, 50 * s); g.drawImage(portraitCv(p), a + 9 * s, b + 8 * s, 32 * s, 48 * s);
    g.fillStyle = me ? '#14231f' : '#f3ead9'; g.font = `700 ${16 * s}px "Atkinson Hyperlegible", sans-serif`; g.fillText(p.n.slice(0, 11), a + 50 * s, b + 17 * s); g.font = `${14 * s}px "Atkinson Hyperlegible", sans-serif`; g.fillText(p.sn.slice(0, 12), a + 50 * s, b + 33 * s); g.fillStyle = me ? '#14231f' : '#c2b3c4'; g.fillText(`${yS(yearOf(p.bd))} – ${dead ? yS(yearOf(p.dd)) : 'now'}`, a + 50 * s, b + 49 * s);
  }
  g.globalAlpha = 1; g.font = `${13 * d}px "Atkinson Hyperlegible", sans-serif`; for (let y = yr0; ; y += st) { const q = Y((y - WT.y0) * WT.yp); if (q > vh || y > WT.y1) break; const t = y < 0 ? '−' + -y : 'Year ' + (y + 1), w = g.measureText(t).width; g.fillStyle = '#2a2131'; g.fillRect(0, q - 9 * d, w + 12 * d, 18 * d); g.fillStyle = '#c2b3c4'; g.fillText(t, 6 * d, q); }
}
