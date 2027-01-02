'use strict';
// The clock. Fast systems advance in day steps of varying length, demography and politics in
// months, each settlement and state once a year on its own month, which spreads the load evenly.

let natureAway = false; // herds and plants are on other threads (nature.js) and must not be advanced here
let coarse = false; // set while months are taken in one stride, so herds may update in turns
function simDay(dt) { weatherDay(dt); if (C.wild && !natureAway) herdsDay(dt); moversDay(dt); firesDay(dt); }
function simMonth(m) {
  climateMonth(); if (!natureAway) { tilesMonth(m); herdsMonth(); } disastersMonth(); epidemicsMonth(); if (C.war) warsMonth(); else for (const w of W.wars) if (!w.end) endWar(w, null);
  for (const s of W.S) if (!s.dead) { const n = nation(s.n), due = []; for (let i = 0; i < s.ids.length; i++) if (s.ids[i] % 12 === m) due.push(s.ids[i]); for (const id of due) { const p = person(id); if (p && p.dd === undefined && p.s === s.id) personYear(p, s, n); } }
  for (const s of W.S.slice()) if (!s.dead && s.id % 12 === m) townYear(s);
  for (const n of W.N.slice()) if (!n.dead && n.id % 12 === m) nationYear(n);
  for (const s of W.S) if (!s.dead) { if (s.siege && s.siege < W.t) s.siege = 0; if (s.hold !== undefined && !s.siege) { s.hold = Math.min(1, s.hold + .06); if (s.hold >= 1) delete s.hold; } }
  recount();
  if (m === 0) { if (W.landDirty) labelLand(); simYear(); }
}
function simYear() {
  const t = liveTowns(); assignQuotas(t); contactYear(); diplomacyYear(); cultureYear(); linksYear(); W.pool = (W.pool || 0) * .5; if (W.N.length) W.era = liveNations().reduce((a, n) => Math.max(a, n.era), 0);
  const fol = {}, lin = {}; for (const s of t) { for (const f in s.rel) fol[f] = (fol[f] || 0) + s.rel[f] * s.pop; for (const k in s.lin) lin[k] = (lin[k] || 0) + s.lin[k] * s.pop; for (const e in s.epi) if (!W.epi.some(q => q.id == e && !q.end)) delete s.epi[e]; }
  for (const f of W.faiths) if (f) f.fol = fol[f.id] || 0; W.lin = lin; W.cl.emit = liveNations().reduce((a, n) => a + (n.emit || 0), 0) / 7 * (28672 / (W.w * W.h));
  W.st.ly = [W.st.by, W.st.dy]; W.st.lc = W.st.causeY; W.st.by = W.st.dy = 0; W.st.causeY = {}; sampleStats(); pruneArchive(26000 + C.tracked * 6);
  for (const k of [1e3, 1e4, 1e5, 1e6, 1e7, 1e8]) if (W.pop >= k) first('world' + k, `The world now holds ${fmt(k)} people`, {}, 3);
  if (!W.pop && W.hadPeople) { W.hadPeople = false; logEv('first', 'The last human dies. The world goes on without them', {}, 4); }
}
function recount() { let p = 0, t = 0; for (const s of W.S) if (!s.dead) { p += s.pop; t++; } for (const m of W.movers) if (m.g) p += m.g.pop; W.pop = p; W.nTowns = t; W.nNations = W.N.reduce((a, n) => a + (n.dead ? 0 : 1), 0); if (p > W.st.peak) W.st.peak = p; if (p) W.hadPeople = true; }
function sampleStats() { const s = W.st, L = liveNations(); let g = 0; for (const n of L) g += n.gdp || 0; pushSeries(s, [Math.round(W.pop), Math.round((s.ly || [0])[0]), Math.round((s.ly || [0, 0])[1]), W.nTowns, W.nNations, W.era, +W.cl.dT.toFixed(2), Math.round(Object.values(W.fauna || {}).reduce((a, b) => a + b, 0)), +(g / Math.max(1, W.pop)).toFixed(2)]); }

// Advances by dt days or until the deadline passes; returns the days actually simulated.
function advance(dt, deadline = Infinity, now = () => 0) {
  const t0 = W.t, end = W.t + dt, gran = dt > 25 ? 31 : dt > 4 ? 10 : 1;
  coarse = gran > 20;
  while (W.t < end - 1e-9) {
    const y = Math.floor((W.t + 1e-7) / YEAR), m = monthOf(W.t), edge = y * YEAR + MSTART[m + 1], to = Math.min(end, edge, W.t + gran); simDay(to - W.t); W.t = to;
    if (edge - W.t < 1e-6) { W.t = edge; simMonth(monthOf(W.t)); } if (now() > deadline) break;
  }
  return W.t - t0;
}

// ---------- saving ----------
function packArr(a) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
function unpackArr(s, T_) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T_(u.buffer); }
const ARR = { elev: Float32Array, temp: Float32Array, rain: Float32Array, biome: Uint8Array, river: Uint8Array, flow: Uint8Array, fert: Float32Array, veg: Float32Array, tree: Uint8Array, use: Uint8Array, road: Uint8Array, owner: Int32Array, res: Uint8Array, fx: Uint8Array, fxT: Uint8Array, fault: Uint8Array };
function saveWorld() { const o = {}; for (const k in W) if (k === 'P') o.P = [...W.P.values()]; else if (ARR[k]) o[k] = packArr(W[k]); else if (k !== 'land' && k !== 'lands') o[k] = W[k]; return JSON.stringify({ app: 'holocene', cfg: C, rs: _rs, w: o }); }
function loadWorld(text) { const d = JSON.parse(text); if (d.app !== 'holocene' || !d.w || !SIZES[d.cfg.size]) throw new Error('Not a Holocene world'); const o = d.w; for (const k in ARR) o[k] = unpackArr(o[k], ARR[k]); o.P = new Map(o.P.map(p => [p.id, p])); C = { ...defaults(), ...d.cfg }; W = o; _rs = d.rs; labelLand(); recount(); return W; }
