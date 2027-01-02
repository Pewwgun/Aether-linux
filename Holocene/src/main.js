'use strict';
// Input, the frame loop, saving and start-up.

const SPEEDS = [['Quarter real time', .25 / 86400], ['Real time', 1 / 86400], ['1 minute a second', 60 / 86400], ['10 minutes a second', 600 / 86400], ['1 hour a second', 1 / 24], ['6 hours a second', .25], ['1 day a second', 1], ['1 week a second', 7], ['1 month a second', 30.4], ['1 year a second', 365], ['5 years a second', 1825], ['20 years a second', 7300], ['As fast as possible', 1e7]];
const SHORT = ['¼ real time', 'Real time', '1 min/s', '10 min/s', '1 hour/s', '6 hours/s', '1 day/s', '1 week/s', '1 month/s', '1 year/s', '5 years/s', '20 years/s', 'Maximum'];
function setSpeed(i) { Speed.i = clamp(i, 0, SPEEDS.length - 1); Speed.days = SPEEDS[Speed.i][1]; Speed.paused = false; hud(); }
const isPhone = () => matchMedia('(max-width: 860px)').matches;

// ---------- heads-up display ----------
function hud() {
  if (!W) return; const p = dateParts(W.t), fast = Speed.days > 3, mon = isPhone() ? MONTHS[p.m].slice(0, 3) : MONTHS[p.m]; $('date').textContent = fast && Speed.days > 100 ? `${mon} ${yStr(p.y)}` : `${p.d} ${mon} ${yStr(p.y)}`; const south = View.y > W.h / 2; $('when').textContent = `${C.seasons ? seasonOf(W.t, south) : ERAS[W.era].n}${fast ? '' : ', ' + String(Math.floor(p.h)).padStart(2, '0') + ':' + String(Math.floor(p.h % 1 * 60)).padStart(2, '0')}`; if (isPhone()) $('when').textContent = fmt(W.pop) + ' people';
  $('pop').innerHTML = `<b>${fmt(W.pop)} people</b>${ERAS[W.era].n}, ${W.nNations} ${W.nNations === 1 ? 'country' : 'countries'}`; const P_ = $('pause'); P_.className = Speed.paused ? 'on' : ''; P_.innerHTML = iconHtml(Speed.paused ? 'play' : 'pause', 18); P_.setAttribute('aria-label', Speed.paused ? 'Resume' : 'Pause'); const lag = !Speed.paused && Speed.i < 12 && Speed.days > 60 && Speed.eff < Speed.days * .7; $('speed').textContent = Speed.paused ? 'Paused' : Speed.i === 12 || lag ? `${(Speed.eff / 365).toFixed(1)} years/s` : SHORT[Speed.i];
}
function news(e) { if (!C.toasts || e.i < (Speed.days > 1000 ? 4 : Speed.days > 200 ? 3 : Speed.days > 20 ? 2 : 1)) return; const now = performance.now(); if (UI.news.length && now - UI.news[UI.news.length - 1].at < 350 && e.i < 3) return; const el = document.createElement('button'); el.className = 'note' + (e.i >= 4 ? ' big_' : ''); el.dataset.act = 'ev:' + e.id; el.innerHTML = iconHtml(evIcon[e.k] || 'book', 20); const t = document.createElement('span'); t.textContent = e.x; el.append(t); $('news').append(el); UI.news.push({ el, at: now }); while (UI.news.length > (isPhone() ? 2 : 5)) UI.news.shift().el.remove(); }
onLog = news;

// ---------- selecting and going places ----------
function select(k, id, go) { View.sel = { k, id }; UI.gov = null; if (go) { const q = k === 'n' ? { k: 's', id: nation(id).cap } : { k, id }, f = locate(q); if (f) { View.x = f[0]; View.y = f[1]; const want = { p: 130, h: 60, m: 40, s: 48 }[k]; if (want && View.s / View.dpr < want * .8) View.s = want * View.dpr; } } if (isPhone()) { UI.cat = null; UI.tool = null; renderDock(); renderTray(); } renderPanel(); }
function goEvent(id) { const e = W.log.find(q => q.id === id); if (!e) return; closeScreen(); const x = e.px, y = e.py; if (x !== undefined) { View.x = x + .5; View.y = y + .5; View.s = Math.max(View.s, 32 * View.dpr); } if (e.w && warById(e.w)) select('w', e.w); else if (e.p && person(e.p)) select('p', e.p); else if (e.s !== undefined && town(e.s)) select('s', e.s); else if (e.n !== undefined) select('n', e.n, x === undefined); }
function closeScreen() { UI.screen = null; UI.cfg = null; $('screen').hidden = true; $('sbody').innerHTML = ''; $('screen').classList.remove('wide'); $('tip').hidden = true; }

// ---------- actions ----------
const ACT = {
  pause() { Speed.paused = !Speed.paused; hud(); }, faster() { setSpeed(Speed.i + 1); }, slower() { setSpeed(Speed.i - 1); },
  speeds() { const l = $('speedlist'); l.hidden = !l.hidden; l.innerHTML = SPEEDS.map((s, i) => `<button data-act="spd:${i}" class="${i === Speed.i ? 'on' : ''}">${s[0]}</button>`).join(''); }, spd(i) { setSpeed(+i); $('speedlist').hidden = true; },
  cat(k) { if (k === 'look' || UI.cat === k) { UI.cat = null; UI.tool = null; } else { UI.cat = k; UI.tool = null; if (isPhone()) { View.sel = null; renderPanel(); } } UI.a = null; View.cursor = null; renderDock(); renderTray(); },
  tool(i) { const t = CATS.find(c => c.k === UI.cat).tools[+i]; UI.tool = UI.tool === t ? null : t; UI.a = null; if (UI.tool && t.cnt) UI.count = t.cnt[2]; if (!UI.tool) View.cursor = null; renderTray(); },
  undo() { if (undoEdit()) say('Undone'); else say('Nothing to undo'); }, unsel() { View.sel = null; View.follow = null; renderPanel(); }, close: closeScreen,
  screen(k) { UI.q = ''; if (k === 'file') listSaves().then(() => openScreen('file')); else openScreen(k); }, layers() { $('layers').hidden = !$('layers').hidden; renderLayers(); }, mode(m) { setMode(m); renderLayers(); if (isPhone()) $('layers').hidden = true; },
  go(k, id) { closeScreen(); select(k, +id, true); }, ev(id) { goEvent(+id); }, follow(k, id) { id = +id; View.follow = View.follow && View.follow.k === k && View.follow.id === id ? null : { k, id }; if (View.follow && View.s / View.dpr < (k === 'p' ? 100 : 40)) View.s = (k === 'p' ? 130 : 56) * View.dpr; renderPanel(); }, tree(id) { UI.tree = +id; openScreen('tree'); }, wz(f) { zoomWT(+f); drawWT(); }, wfit() { fitWorldTree(); drawWT(); }, whouse(h) { WT.sel = 0; WT.kin = null; $('wtp').hidden = true; WT.house = WT.house === +h ? 0 : +h; markHouse(); drawWT(); }, tzoom(f) { UI.tz = clamp((UI.tz || 1) * +f, .4, 2); openScreen('tree', 1); },
  act(k, id, i) { const o = k === 'p' ? person(+id) : k === 's' ? town(+id) : nation(+id), A = (k === 'p' ? PERSON_ACTS : k === 's' ? TOWN_ACTS : NATION_ACTS)[+i]; if (!o || o.dead || o.dd !== undefined) return; A[1](o); recount(); say(A[0]); renderPanel(); },
  flag(id) { newFlag(nation(+id)); renderPanel(); }, gov(id) { UI.gov = UI.gov === +id ? null : +id; renderPanel(); }, setgov(id, g) { const n = nation(+id); changeGov(n, g, 'is turned by your will'); UI.gov = null; renderPanel(); },
  rename(k, id) { const o = k === 's' ? town(+id) : nation(+id); ask(`A new name for ${k === 's' ? o.name : o.n}`, k === 's' ? o.name : o.n, v => { if (k === 's') o.name = v; else o.n = v; renderPanel(); }); },
  herd(a, id) { const h = W.herds.find(q => q.id === +id); if (!h) return; if (a === 'more') h.n *= 2; else if (a === 'feed') h.en = 1; else { h.n = 0; W.herds = W.herds.filter(q => q !== h); View.sel = null; } renderPanel(); }, army(id) { const m = W.movers.find(q => q.id === +id); if (m) { m.loss += m.tr; m.tr = 0; fxAt('boom', m.x, m.y, 1); disband(m); } View.sel = null; renderPanel(); }, endwar(id) { const w = warById(+id); if (w) endWar(w, null); renderPanel(); },
  sort(k) { UI.sort = [k, UI.sort[0] === k ? -UI.sort[1] : k === 'n' ? 1 : -1]; openScreen('nations', 1); }, tab(a, b) { UI.tab[a] = b; openScreen(UI.screen); }, filt(k) { UI.filt = k; openScreen('chron'); },
  defaults() { const d = defaults(); for (const g of SCHEMA) if (!g.gen) for (const i of g.items) C[i.k] = d[i.k]; openScreen('settings', 1); say('Rules restored'); },
  reroll() { UI.cfg.seed = String(Math.floor(Math.random() * 1e6)); openScreen('newg', 1); }, preset(k) { const s = UI.cfg.size; UI.preset = k; UI.cfg = { ...defaults(), size: s, seed: UI.cfg.seed, ...PRESETS[k][1] }; applyLimits(UI.cfg); openScreen('newg', 1); }, begin() { const c = UI.cfg; closeScreen(); startWorld(() => generateWorld(c), 'Shaping the land'); },
  save() { saveSlot(false).then(() => { say('World saved'); ACT.screen('file'); }, e => say('Could not save: ' + e.message)); }, load(id) { dbGet(id).then(r => { closeScreen(); startWorld(() => loadWorld(r.data), 'Opening the world'); }); }, del(id) { if (UI.del !== id) { UI.del = id; openScreen('file', 1); return; } UI.del = null; dbDel(id).then(() => ACT.screen('file')); },
  export() { const name = `${W.name}-${yearOf(W.t)}.holocene`, d = saveWorld(); if (window.Android) { window.Android.exportFile(name, d); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  askok() { const v = $('askv').value.trim().slice(0, 24), f = UI.askf; closeScreen(); if (v && f) f(v); },
};
// These change the world, which must be here and not on its thread.
for (const k of ['undo', 'act', 'flag', 'setgov', 'rename', 'herd', 'army', 'endwar', 'defaults', 'askok', 'begin', 'load']) { const f = ACT[k]; ACT[k] = (...a) => { bringHome(); return f(...a); }; }
const canExport = () => true;
function ask(t, v, f) { UI.askf = f; UI.screen = 'ask'; $('screen').hidden = false; $('stitle').textContent = t; $('sbody').innerHTML = `<input type="text" id="askv" maxlength="24" value="${esc(v)}"><div class="btns">${btn('askok', 'Save name', 'pri')}${btn('close', 'Cancel')}</div>`; $('askv').focus(); $('askv').select(); }
function say(t) { news({ id: 0, i: 3.5, k: 'god', x: t }); }
function applyLimits(c) { const l = SIZE_LIMITS[c.size]; c.maxTowns = l[0]; c.maxHerds = l[1]; c.tracked = isPhone() ? Math.round(l[2] * .7 / 50) * 50 : l[2]; }
document.addEventListener('click', e => { if (UI.dragged) { UI.dragged = 0; return; } const b = e.target.closest('[data-act]'); if (!b) return; const [k, ...a] = b.dataset.act.split(':'); if (ACT[k]) ACT[k](...a); if (b.matches('button') && e.detail) b.blur(); });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset.in; if (!d) return; const [k, a, b] = d.split(':'), v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value, o = t.parentElement.querySelector('output');
  if (k === 'ui') { UI[a] = v; if (o) o.textContent = v; } else if (k === 'pol') { bringHome(); const n = nation(+a); setPol(n, b, v); if (o) o.textContent = pct(v); }
  else if (k === 'cfg') { bringHome(); const it = CFG_ITEMS.find(i => i.k === a), c = UI.cfg || C; c[a] = v; if (o) o.textContent = v + (it.unit || ''); if (UI.cfg) { if (a === 'size') applyLimits(c); clearTimeout(UI.pt); UI.pt = setTimeout(drawPreview, 260); } else { store('rules', C); if (a === 'borders' || a === 'labels') ovDirty.fill(1); } }
  else if (k === 'seed') { UI.cfg.seed = v; clearTimeout(UI.pt); UI.pt = setTimeout(drawPreview, 400); } else if (k === 'wq') { const q = v.trim().toLowerCase(); clearTimeout(UI.qt); UI.qt = setTimeout(() => { let b = null; if (q.length > 1) for (const o of WT.nodes) { const m = (o.p.n + ' ' + o.p.sn).toLowerCase(), r = (m.startsWith(q) ? 1000 : m.includes(q) ? 500 : 0) + (m.startsWith(q) || m.includes(q) ? o.p.f : 0); if (r && (!b || r > b[0])) b = [r, o.p.id]; } pickWT(b ? b[1] : 0, 1); drawWT(); }, 250); } else if (k === 'q') { UI.q = v; clearTimeout(UI.qt); UI.qt = setTimeout(() => { openScreen(UI.screen, 1); const q = $('q'); if (q) { q.focus(); q.setSelectionRange(99, 99); } }, 220); }
});
document.addEventListener('toggle', e => { const g = e.target.dataset && e.target.dataset.g; if (g) { UI.open = UI.open || { pop: 1 }; UI.open[g] = e.target.open; } }, true);
document.addEventListener('change', e => { if (e.target.id === 'imp' && e.target.files[0]) e.target.files[0].text().then(t => { closeScreen(); startWorld(() => loadWorld(t), 'Opening the world'); }); });
document.addEventListener('pointermove', e => { const s = e.target.closest && e.target.closest('[data-chart]'); if (s) chartTip(s, e); else if (!$('tip').hidden) { $('tip').hidden = true; document.querySelectorAll('.cx').forEach(l => l.setAttribute('visibility', 'hidden')); } });
// The inspector must not rebuild under a finger that is dragging one of its sliders.
$('panel').addEventListener('pointerdown', () => { UI.hold = true; }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { UI.hold = false; });

// A family tree can be dragged with the mouse; touch scrolls it natively.
let td = null; document.addEventListener('pointerdown', e => { UI.dragged = 0; const t = e.pointerType === 'mouse' && e.target.closest('.tree'); td = t ? { t, x: e.clientX, y: e.clientY, l: t.scrollLeft, p: t.scrollTop } : null; }); document.addEventListener('pointermove', e => { if (!td) return; if (!e.buttons) { td = null; return; } const dx = e.clientX - td.x, dy = e.clientY - td.y; if (Math.hypot(dx, dy) > 5) UI.dragged = 1; td.t.scrollLeft = td.l - dx; td.t.scrollTop = td.p - dy; });

// ---------- using tools on the map ----------
function useTool(x, y, first_) {
  const t = UI.tool, [k, a] = t.k.split(':'); let msg; if (t.kind === 'paint') { if (k === 'erase') { if (first_) power_('erase', x, y, UI.size); return; } brush(k, k === 'river' ? x : Math.floor(x), k === 'river' ? y : Math.floor(y), UI.size, UI.str, t.arg); return; }
  if (!first_) return; const fx = Math.floor(x), fy = Math.floor(y); if (!inMap(fx, fy)) return;
  if (k === 'tribe') msg = spawnPeople(fx, fy, UI.count); else if (k === 'folk') msg = spawnPeople(fx, fy, 2); else if (k === 'an') msg = spawnAnimals(a, x, y, UI.count); else if (k === 'wx') { if (a === 'clear') { W.wx = W.wx.filter(e => dist(e.x, e.y, x, y) > Math.max(e.r, UI.size)); } else addWx(a, x, y, UI.str, { dis: 1, r: Math.max(a === 'tornado' ? 1 : 3, UI.size) }); }
  else if (k === 'dis') { if (a === 'bolt') smite(fx, fy); else if (a === 'plague') msg = power_('plague', fx, fy, 2); else if (a === 'giant') disaster('meteor', fx, fy, 2.4 * Math.max(1, UI.str)); else disaster(a, fx, fy, UI.str); } else if (k === 'pw') msg = power_(a, fx, fy, UI.size);
  else if (k === 'st') { const h = pickAt(...toCss(x, y)), s = h && h.k === 's' ? town(h.id) : holderOf(tidx(x, y)); if (!s) { say('Tap the land of a country'); return; } const n = nation(s.n);
    if (t.two) { if (UI.a === null) { UI.a = a === 'give' ? s.id : n.id; renderTray(); return; } const A = a === 'give' ? null : nation(UI.a), F = UI.a; UI.a = null; renderTray(); if (A && (A === n || A.dead)) { say('Choose two different countries'); return; } if (a === 'war') { const r = relOf(A.id, n.id, true); r.truce = 0; declareWar(A.id, n.id, 'a quarrel sown by heaven'); } else if (a === 'peace') { const r = relOf(A.id, n.id); if (r && r.war) endWar(warById(r.war), null); else say('They are not at war'); } else if (a === 'ally') { const r = relOf(A.id, n.id, true); if (r.war) endWar(warById(r.war), null); r.tr = 2; r.op = 70; r.ten = 0; r.gr = 0; logEv('dip', `${A.n} and ${n.n} form an alliance`, { n: A.id }, 2); } else if (a === 'unite') { for (const q of townsOf(n)) transferTown(q, A.id, 'joins ' + A.n); } else if (a === 'give') { const q = town(F); if (q && !q.dead && q.n !== n.id) { transferTown(q, n.id, 'passes to ' + n.n); logEv('nation', `${q.name} passes to ${n.n}`, { s: q.id, n: n.id }, 2); } } }
    else if (a === 'revolt') NATION_ACTS.find(q => q[0] === 'Trigger a revolution')[1](n); else if (a === 'split') { const ts = townsOf(n); if (ts.length > 1) civilWar(n, null, ts); else msg = 'One town cannot split'; } else if (a === 'tech') NATION_ACTS[0][1](n); else if (a === 'gold') { n.gold += Math.max(100, n.gdp); fxAt('glow', s.x, s.y, 1); } recount(); }
  if (msg) say(msg);
}
const toCss = (x, y) => toScreen(x, y).map(v => v / View.dpr);
function inspectAt(sx, sy) {
  const h = pickAt(sx, sy), [x, y] = toTile(sx, sy); if (h && h.k === 'x') { bringHome(); const s = town(h.id), p = s && promote(s, chance(.5) ? 1 : 0, 16, 60); if (p) { select('p', p.id); return; } } if (h && h.k !== 'x') { select(h.k, h.id); return; } if (!inMap(Math.floor(x), Math.floor(y))) { View.sel = null; renderPanel(); return; } const i = tidx(x, y), o = holderOf(i);
  if (o && !isWater(i) && (View.s / View.dpr < 9 || View.mode === 'nation')) select('n', o.n); else select('t', i);
}

// ---------- pointer, wheel, keys ----------
const pts = new Map(); let drag = null;
function bindMap() {
  const c = View.cv; c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { e.preventDefault(); View.follow = View.follow && null; zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016))); }, { passive: false });
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); $('layers').hidden = true; $('speedlist').hidden = true; if (pts.size === 2) { if (drag && drag.tool) endStroke(); const [a, b] = [...pts.values()]; drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, moved: 1 }; return; } const tool = UI.tool && e.button === 0; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, tool, moved: 0, at: performance.now(), wait: tool && e.pointerType === 'touch' }; if (tool && !drag.wait) startStroke(e.clientX, e.clientY); });
  c.addEventListener('pointermove', e => {
    if (UI.tool) { const [x, y] = toTile(e.clientX, e.clientY); View.cursor = { x: Math.floor(x) + .5, y: Math.floor(y) + .5, r: UI.tool.kind === 'paint' || /^(wx|pw)/.test(UI.tool.k) ? UI.size : 0 }; } else View.cursor = null; if (!pts.has(e.pointerId) || !drag) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && drag.pinch) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; View.x -= (mx - drag.mx) * View.dpr / View.s; View.y -= (my - drag.my) * View.dpr / View.s; zoomAt(mx, my, d / Math.max(1, drag.pinch)); drag.pinch = d; drag.mx = mx; drag.my = my; View.follow = null; return; } if (drag.pinch) return;
    // A touch stroke starts only once it is clear that no second finger follows.
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = 1; if (drag.tool) { if (drag.wait && (drag.moved || performance.now() - drag.at > 90)) { drag.wait = false; startStroke(drag.sx, drag.sy); } if (!drag.wait) stroke(e.clientX, e.clientY); } else if (drag.moved) { View.x -= (e.clientX - drag.x) * View.dpr / View.s; View.y -= (e.clientY - drag.y) * View.dpr / View.s; clampView(); View.follow = null; } drag.x = e.clientX; drag.y = e.clientY;
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; if (!drag) return; if (drag.pinch) { if (!pts.size) drag = null; return; } if (drag.tool) { if (drag.wait && e.type === 'pointerup') startStroke(drag.sx, drag.sy); endStroke(); } else if (!drag.moved && e.type === 'pointerup' && e.button === 0) inspectAt(e.clientX, e.clientY); if (e.pointerType === 'touch') View.cursor = null; drag = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', () => { if (!drag) View.cursor = null; });
  const mm = $('minimap'), mv = e => { const r = mm.getBoundingClientRect(); View.x = (e.clientX - r.left) / r.width * W.w; View.y = (e.clientY - r.top) / r.height * W.h; View.follow = null; clampView(); }; mm.addEventListener('pointerdown', e => { mm.setPointerCapture(e.pointerId); mv(e); }); mm.addEventListener('pointermove', e => { if (e.buttons) mv(e); });
}
function startStroke(sx, sy) { bringHome(); drag.on = 1; if (UI.tool.kind === 'paint' && UI.tool.k !== 'erase') beginEdit(); const [x, y] = toTile(sx, sy); drag.tx = x; drag.ty = y; useTool(x, y, true); }
function stroke(sx, sy) { const [x, y] = toTile(sx, sy), d = dist(x, y, drag.tx, drag.ty), st = Math.max(.7, UI.size * .5); if (d < st) return; const n = Math.ceil(d / st); for (let i = 1; i <= Math.min(n, 30); i++) useTool(lerp(drag.tx, x, i / Math.min(n, 30)), lerp(drag.ty, y, i / Math.min(n, 30)), false); drag.tx = x; drag.ty = y; }
function endStroke() { if (drag.on && Undo.cur) endEdit(); drag.on = 0; }
const held = new Set();
addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') { if (e.key === 'Enter' && e.target.id === 'askv') ACT.askok(); return; } const k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); ACT.undo(); } return; } if (e.key === ' ') { e.preventDefault(); ACT.pause(); } else if (k === '.' || k === '>') ACT.faster(); else if (k === ',' || k === '<') ACT.slower(); else if (k === '+' || k === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.25); else if (k === '-') zoomAt(innerWidth / 2, innerHeight / 2, .8); else if (k >= '1' && k <= '7') ACT.cat(CATS[+k - 1].k); else if (k === '[' || k === ']') { UI.size = clamp(UI.size + (k === ']' ? 1 : -1), 0, 24); renderTray(); } else if (k === 'l') ACT.layers(); else if (k === 'f' && View.sel && 'pshm'.includes(View.sel.k)) ACT.follow(View.sel.k, View.sel.id); else if (k === 'escape') back(); else held.add(k); });
addEventListener('keyup', e => held.delete(e.key.toLowerCase())); addEventListener('blur', () => held.clear());
// Closes the topmost thing; the Android back button uses it too. Returns false when nothing was open.
function back() { if (UI.screen) closeScreen(); else if (!$('layers').hidden || !$('speedlist').hidden) { $('layers').hidden = $('speedlist').hidden = true; } else if (UI.cat) ACT.cat('look'); else if (View.sel) ACT.unsel(); else return false; return true; }
window.holoceneBack = back;

// ---------- frame loop ----------
let last = 0, tUi = 0, tMini = 0, tSave = 0, simAcc = 0, effT = 0;
function frame(now) {
  requestAnimationFrame(frame); if (!W) return; const dt = Math.min(.1, (now - last) / 1000 || .016); last = now; View.fps = lerp(View.fps, 1 / Math.max(.001, dt), .05);
  if (held.size) { const v = 620 * View.dpr / View.s * dt; if (held.has('w') || held.has('arrowup')) View.y -= v; if (held.has('s') || held.has('arrowdown')) View.y += v; if (held.has('a') || held.has('arrowleft')) View.x -= v; if (held.has('d') || held.has('arrowright')) View.x += v; View.follow = null; clampView(); }
  const busy = drag && drag.tool && drag.on, go = !Speed.paused && !busy && UI.screen !== 'newg'; if (lendWorld(go && Speed.days >= 1825 && UI.screen !== 'ask', Speed.days, C.budget === 'low' ? 24 : C.budget === 'high' || !isPhone() ? 0 : 4)) { simAcc += TH.moved; TH.moved = 0; } else if (go) { const t0 = performance.now(), cores = navigator.hardwareConcurrency || 4, ms = C.budget === 'low' ? 6 : C.budget === 'high' ? 34 : isPhone() ? 11 : cores >= 8 ? 20 : 15; const did = advance(Math.min(Speed.days * dt, 7300), t0 + ms, () => performance.now()); simAcc += did; } effT += dt; if (effT > .5) { Speed.eff = lerp(Speed.eff, simAcc / effT, .5); simAcc = effT = 0; }
  draw(dt);
  if (now - tUi > 400) { tUi = now; hud(); renderPanel(); refreshTints(); UI.news = UI.news.filter(n => now - n.at < 6500 || (n.el.remove(), false)); } if (now - tMini > 900) { tMini = now; if (!isPhone()) miniMap(); } if (C.autosave && now - tSave > 240000) { tSave = now; saveSlot(true).catch(() => { }); }
}
function miniMap() { const c = $('minimap'); if (c.width !== W.w * 2) { c.width = W.w * 2; c.height = W.h * 2; } const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(over, 0, 0); g.drawImage(ovl, 0, 0, W.w * 2, W.h * 2); g.strokeStyle = '#f3ead9'; g.lineWidth = 2; const w = View.w / View.s, h = View.h / View.s; g.strokeRect((View.x - w / 2) * 2, (View.y - h / 2) * 2, w * 2, h * 2); }

// ---------- storage ----------
let _db = null; function db() { return _db || (_db = new Promise((ok, no) => { const r = indexedDB.open('holocene', 1); r.onupgradeneeded = () => { r.result.createObjectStore('data', { keyPath: 'id' }); r.result.createObjectStore('meta', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => { _db = null; no(r.error); }; })); }
const tx = (m, f) => db().then(d => new Promise((ok, no) => { const t = d.transaction(['data', 'meta'], m), r = f(t); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage is full')); }));
const dbGet = id => tx('readonly', t => t.objectStore('data').get(id)), dbDel = id => tx('readwrite', t => { t.objectStore('data').delete(id); t.objectStore('meta').delete(id); });
function listSaves() { return tx('readonly', t => t.objectStore('meta').getAll()).then(l => { UI.saves = l.sort((a, b) => b.at - a.at); }, () => { UI.saves = []; }); }
function saveSlot(auto) { if (!W) return Promise.resolve(); const id = auto ? 'auto' : 'w' + Date.now(), m = { id, name: W.name, year: yearOf(W.t), pop: W.pop, at: Date.now(), auto }, data = saveWorld(); return tx('readwrite', t => { t.objectStore('data').put({ id, data }); t.objectStore('meta').put(m); }); }
function store(k, v) { try { localStorage.setItem('holocene.' + k, JSON.stringify(v)); } catch { /* storage may be blocked; the session still works */ } }
addEventListener('visibilitychange', () => { if (document.hidden) bringHome(0); if (document.hidden && W && C.autosave) saveSlot(true).catch(() => { }); });

// ---------- start ----------
function startWorld(make, text) {
  bringHome(); $('busytext').textContent = text; $('busy').hidden = false; setTimeout(() => { bringHome(); const old = W; try { onTile = onOwner = null; make(); initView(); fitView(); const s = liveTowns()[0]; if (s) { View.x = s.x + .5; View.y = s.y + 1; View.s = (isPhone() ? 44 : 56) * View.dpr; } $('news').innerHTML = ''; UI.news = []; renderPanel(); hud(); tSave = performance.now(); } catch (e) { W = old; say(e.message || 'That world could not be opened'); if (W) initView(); } $('busy').hidden = true; }, 40);
}
function boot() { startThreads();
  View.cv = $('view'); View.g = View.cv.getContext('2d', { alpha: false }); resize(); new ResizeObserver(resize).observe(View.cv); buildSprites(); document.querySelectorAll('[data-ic]').forEach(b => { b.innerHTML = iconHtml(b.dataset.ic, 18); }); bindMap(); renderDock(); renderNav(); requestAnimationFrame(frame);
  listSaves().then(() => { const a = (UI.saves || []).find(s => s.id === 'auto'); if (a) dbGet('auto').then(r => startWorld(() => loadWorld(r.data), 'Returning to ' + a.name), fresh); else fresh(); });
}
function fresh() { const c = defaults(); c.size = isPhone() ? 'small' : 'medium'; applyLimits(c); startWorld(() => generateWorld(c), 'Shaping the land'); setTimeout(() => say('Your world has begun. Tap anyone to read their life, or change the speed to let history run.'), 1200); }
boot();
