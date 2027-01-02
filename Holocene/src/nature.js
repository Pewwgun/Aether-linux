'use strict';
// Nature on other processor cores. The thread that runs the world (threads.js) hands herds, plants, soil and
// biomes to these workers and keeps people to itself. A job covers the whole months since the last one. Workers answer with changes rather
// than values, so whatever people or events did meanwhile still stands when the answer is added in.

const NAT = { ws: [], ready: 0, bad: false, busy: 0, t: 0, w: null, got: [], jobs: 0 };
// What each job reads. The second list seldom changes, so those arrays travel only when they have;
// the shape of the land is looked at every eighth job.
const NAT_LIVE = ['biome', 'veg', 'fert', 'tree', 'fx', 'fxT'], NAT_SLOW = ['use', 'owner', 'river', 'elev', 'temp', 'rain', 'flow'], NAT_HERDS = new Set(['biome', 'veg', 'fx', 'use', 'owner', 'temp']);

// ---------- worker side ----------
let natTurn = [], natHurt = [];
// A worker holds no people, so anything that concerns them is noted for the world's own thread to carry out.
function natureAlone() {
  setBiome = (i, nb) => { natTurn.push(i, W.biome[i], nb); W.biome[i] = nb; };
  mauled = (k, sid) => { natHurt.push([k, sid]); };
  census = cnt => { W.fauna = cnt; };
}
function natureJob(m) {
  if (!W || W.key !== m.key) W = { key: m.key, w: m.w, h: m.h, seed: m.seed, st: { extinct: [] } };
  Object.assign(W, m.tiles); W.cl = m.cl; W.t = m.t0; W.herds = m.herds || []; W.nid = { h: -1e9 }; C = m.cfg; coarse = true; seedRng(m.rs); natTurn = []; natHurt = [];
  const n0 = new Map(W.herds.map(h => [h.id, h.n])), veg = W.veg.slice(), fert = m.rows && W.fert.slice(), tree = m.rows && W.tree.slice(), fx = m.rows && W.fx.slice(), fxT = m.rows && W.fxT.slice();
  while (W.t < m.t1 - 1e-6) {
    const y = Math.floor((W.t + 1e-7) / YEAR), mo = monthOf(W.t), edge = Math.min(m.t1, y * YEAR + MSTART[mo + 1]); if (m.herds && C.wild) herdsDay(edge - W.t); W.t = edge; const now = monthOf(W.t);
    if (m.rows) tilesMonth(now, m.rows[0], m.rows[1]); if (m.herds) herdsMonth();
  }
  const r = { key: m.key, hurt: natHurt, turn: natTurn }, put = (a, b) => { const at = [], d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { at.push(i); d.push(a[i] - b[i]); } return [Int32Array.from(at), Float32Array.from(d)]; };
  if (m.rows) { const a = m.rows[0] * W.w, b = m.rows[1] * W.w, diff = (p, q) => { const o = new Float32Array(b - a); for (let i = a; i < b; i++) o[i - a] = p[i] - q[i]; return o; }; r.at = a; r.fert = diff(W.fert, fert); r.tree = diff(W.tree, tree); if (!m.herds) r.veg = diff(W.veg, veg); r.fx = []; for (let i = a; i < b; i++) if (fx[i] && (W.fx[i] !== fx[i] || W.fxT[i] !== fxT[i])) r.fx.push(i, fx[i], fxT[i], W.fx[i], W.fxT[i]); }
  if (m.herds) { r.eaten = put(W.veg, veg); r.herds = W.herds.map(h => ({ h, n0: n0.get(h.id) })); r.sent = [...n0]; }
  return r;
}

// ---------- world side ----------
function startNature() {
  if (typeof Worker === 'undefined') return; const cores = navigator.hardwareConcurrency || 2; if (cores < 3) return;
  const fail = e => { if (e && e.preventDefault) e.preventDefault(); NAT.bad = true; natureAway = false; NAT.busy = 0; for (const w of NAT.ws) w.terminate(); NAT.ws = []; };
  try { for (let k = clamp(cores - 2, 1, 3); k > 0; k--) { const w = new Worker('worker.js', { name: 'nature' }); w.onerror = fail; w.onmessageerror = fail; w.onmessage = e => { if (e.data === 'ready') NAT.ready++; else natureBack(e.data); }; NAT.ws.push(w); } } catch (e) { fail(); }
}
function natureSend(t1) {
  const big = W.w * W.h > 50000 && NAT.ws.length > 1, n = big ? NAT.ws.length : 1, each = Math.ceil(W.h / Math.max(1, n - 1)); NAT.busy = n; NAT.got = []; NAT.to = t1; NAT.key = ++NAT.jobs; NAT.own = W; const cl = { ...W.cl }, cfg = { ...C }, slow = []; for (const a of NAT_SLOW) { if (NAT.last[a] && a !== 'use' && a !== 'owner' && NAT.jobs % 8) continue; const q = NAT.last[a], v = W[a]; let same = !!q; for (let i = 0; same && i < v.length; i++) same = q[i] === v[i]; if (!same) { NAT.last[a] = v.slice(); slow.push(a); } }
  for (let k = 0; k < n; k++) {
    const tiles = {}; for (const a of NAT_LIVE.concat(slow)) if (!big || (k ? a !== 'owner' : NAT_HERDS.has(a))) tiles[a] = W[a].slice(); const m = { key: W.seed + ':' + NAT.map, job: NAT.key, w: W.w, h: W.h, seed: W.seed, cl, cfg, t0: NAT.t, t1, rs: Math.floor(rnd() * 4294967295), tiles };
    if (!k) m.herds = W.herds; if (!big) m.rows = [0, W.h]; else if (k) m.rows = [(k - 1) * each, Math.min(W.h, k * each)]; NAT.ws[k].postMessage(m, Object.values(tiles).map(a => a.buffer));
  }
}
function natureBack(r) { if (r.job !== NAT.key) return; NAT.got.push(r); if (--NAT.busy) return; if (NAT.own === W) { for (const q of NAT.got) natureMerge(q); NAT.t = NAT.to; } NAT.got = []; if (NAT.done) NAT.done(); }
function natureMerge(r) {
  for (let j = 0; j < r.turn.length; j += 3) if (W.biome[r.turn[j]] === r.turn[j + 1]) setBiome(r.turn[j], r.turn[j + 2]);
  if (r.fert) { const a = r.at, { fert, tree, veg } = W; for (let j = 0; j < r.fert.length; j++) { const i = a + j; if (r.fert[j]) fert[i] = clamp(fert[i] + r.fert[j], 0, 1.5); if (r.tree[j]) { tree[i] = clamp(tree[i] + r.tree[j], 0, 255); if (Math.abs(r.tree[j]) > 12) markTile(i); } if (r.veg && r.veg[j]) veg[i] = clamp(veg[i] + r.veg[j], .01, 1); }
    for (let j = 0; j < r.fx.length; j += 5) { const i = r.fx[j]; if (W.fx[i] === r.fx[j + 1] && W.fxT[i] === r.fx[j + 2]) { W.fx[i] = r.fx[j + 3]; W.fxT[i] = r.fx[j + 4]; markTile(i); } } }
  if (r.eaten) { const [at, d] = r.eaten; for (let j = 0; j < at.length; j++) W.veg[at[j]] = clamp(W.veg[at[j]] + d[j], .01, 1); }
  if (r.herds) {
    const mine = new Map(W.herds.map(h => [h.id, h])), back = new Map(r.herds.map(q => [q.h.id, q.h])), ids = new Map();
    for (const [id, n0] of r.sent) { const h = mine.get(id), q = back.get(id); if (!h) continue; h.n = Math.max(0, h.n + (q ? q.n : 0) - n0); if (q) { h.x = q.x; h.y = q.y; h.tx = q.tx; h.ty = q.ty; h.en = q.en; } }
    for (const q of back.values()) if (q.id < 0) { const id = W.nid.h++; ids.set(q.id, id); q.id = id; if (q.pa < 0) q.pa = ids.get(q.pa) || 0; W.herds.push(q); }
    for (const [k, sid] of r.hurt) mauled(k, sid); W.herds = W.herds.filter(h => h.n >= 1); const cnt = {}; for (const h of W.herds) cnt[h.k] = (cnt[h.k] || 0) + h.n; census(cnt);
  }
}
// Called before time moves. Returns how far the world may run before it has to wait for nature.
function natureStep(want) {
  if (NAT.w !== W) { NAT.w = W; NAT.last = {}; NAT.map = (NAT.map || 0) + 1; NAT.key = ++NAT.jobs; NAT.busy = 0; natureAway = false; }
  const can = want && C.threads && !NAT.bad && NAT.ws.length && NAT.ready === NAT.ws.length; if (!natureAway) { if (!can || NAT.busy) return Infinity; natureAway = true; NAT.t = W.t; }
  const t1 = Math.floor((W.t + 1e-7) / YEAR) * YEAR + MSTART[monthOf(W.t)];
  if (!NAT.busy) { if (t1 - NAT.t > (W.w * W.h > 50000 ? 330 : 27)) natureSend(t1); else if (!can) { natureAway = false; return Infinity; } }
  return Math.max(0, NAT.t + 4 * YEAR - W.t);
}
