'use strict';
// Drawing. Ground is painted per pixel into 32-tile chunks that are cached and repainted only when
// their tiles change; zoomed far out a two-pixel-per-tile overview replaces them. Creatures and
// vehicles are derived from the clock and a hash, so crowds cost nothing while off screen.

// Sizes relative to a land pixel: buildings (BS, in settle.js), people and animals, vehicles, ships.
let BV = BS, HS = .11, VS = .13, SS = .22;
function setSizes() { const k = C.objSize; BV = BS * k; HS = .11 * k; VS = .13 * k; SS = .22 * k; }
const TS = 8, CH = 32, CP = TS * CH;
const View = { cv: null, g: null, w: 0, h: 0, dpr: 1, x: 0, y: 0, s: 24, min: 2, mode: 'none', sel: null, follow: null, shake: 0, flash: 0, anim: 0, visH: 8, dark: 0, hits: [], parts: [], fps: 60 };
const chunks = new Map(); let chunkClock = 0;
let cw = 0, chh = 0, dirty = null, ovDirty = null, over = null, overPx = null, ovl = null, ovlPx = null, overRow = 0, ovlRow = 0;

// Smooth displacement makes coasts and biome edges organic instead of square.
const WSZ = 256, warpX = new Int8Array(WSZ * WSZ), warpY = new Int8Array(WSZ * WSZ), grain = new Uint8Array(WSZ * WSZ);
(function () { const per = (x, y, s, k) => { const n = WSZ / s, x0 = Math.floor(x / s), y0 = Math.floor(y / s), fx = smooth(x / s - x0), fy = smooth(y / s - y0), v = (a, b) => hash(((a % n) + n) % n, ((b % n) + n) % n, k); return lerp(lerp(v(x0, y0), v(x0 + 1, y0), fx), lerp(v(x0, y0 + 1), v(x0 + 1, y0 + 1), fx), fy) - .5; }; for (let y = 0; y < WSZ; y++) for (let x = 0; x < WSZ; x++) { const i = y * WSZ + x; warpX[i] = Math.round(per(x, y, 16, 1) * 9 + per(x, y, 4, 2) * 5 + (hash(x, y, 3) - .5) * 1.4); warpY[i] = Math.round(per(x, y, 16, 4) * 9 + per(x, y, 4, 5) * 5 + (hash(x, y, 6) - .5) * 1.4); grain[i] = Math.floor(clamp(.5 + per(x, y, 8, 7) * .8 + (hash(x, y, 8) - .5) * .75, 0, .999) * 16); } })();

function initView() {
  chunks.clear(); cw = Math.ceil(W.w / CH); chh = Math.ceil(W.h / CH); dirty = new Uint8Array(cw * chh).fill(1); ovDirty = new Uint8Array(cw * chh).fill(1); overRow = ovlRow = 0;
  over = mkCv(W.w * 2, W.h * 2); overPx = over.getContext('2d').createImageData(W.w * 2, 8); ovl = mkCv(W.w, W.h); ovlPx = ovl.getContext('2d').createImageData(W.w, 8); tcv.clear(); View.parts = []; View.sel = null; View.follow = null;
  claimLand(); refreshClaims(performance.now(), 1); for (let r = 0; r < W.h; r += 4) paintOver(r); for (let r = 0; r < W.h; r += 8) paintOvl(r);
  onTile = i => { dirty[((i / W.w | 0) / CH | 0) * cw + ((i % W.w) / CH | 0)] = 1; }; onOwner = i => { const x = i % W.w, y = i / W.w | 0, a = x / CH | 0, b = y / CH | 0; ovDirty[b * cw + a] = 1; if (x % CH === 0 && a) ovDirty[b * cw + a - 1] = 1; if (y % CH === 0 && b) ovDirty[(b - 1) * cw + a] = 1; }; onFx = addFx;
}
function resize() { const c = View.cv, r = c.getBoundingClientRect(); View.dpr = Math.min(3, window.devicePixelRatio || 1); View.w = c.width = Math.max(1, Math.round(r.width * View.dpr)); View.h = c.height = Math.max(1, Math.round(r.height * View.dpr)); if (!W) return; View.min = Math.min(View.w / W.w, View.h / W.h) * .9; if (View.s < View.min) View.s = View.min; }
function fitView() { View.s = Math.max(View.w / W.w, View.h / W.h) * (View.w < View.h ? .8 : 1.02); View.x = W.w / 2; View.y = W.h / 2; }
const toScreen = (x, y) => [(x - View.x) * View.s + View.w / 2, (y - View.y) * View.s + View.h / 2];
const toTile = (sx, sy) => [(sx * View.dpr - View.w / 2) / View.s + View.x, (sy * View.dpr - View.h / 2) / View.s + View.y];
function zoomAt(sx, sy, f) { const [a, b] = toTile(sx, sy); View.s = clamp(View.s * f, View.min, 320 * View.dpr); const [c, d] = toTile(sx, sy); View.x += a - c; View.y += b - d; clampView(); }
function clampView() { View.x = clamp(View.x, 0, W.w); View.y = clamp(View.y, 0, W.h); }

// ---------- ground colour ----------
const rgb = h => { const n = parseInt(h, 16); return [n >> 16, n >> 8 & 255, n & 255]; }, BC = BCOL.map(a => a.map(rgb));
const FXC = { 1: [120, 62, 48], 2: [74, 60, 62], 3: [232, 96, 42], 4: [112, 104, 112], 5: [96, 80, 78], 6: [88, 132, 138], 7: [126, 138, 70], 8: [132, 120, 112] };
let tc = new Uint32Array(0), tsn = new Uint8Array(0);
const pack = (r, g, b) => 0xff000000 | clamp(b, 0, 255) << 16 | clamp(g, 0, 255) << 8 | clamp(r, 0, 255);
// At high speed the year blurs past, so the ground shows its annual mean instead of flickering.
const visDay = () => Speed.days > 40 ? undefined : W.t;
function tileColors(i, o, off, d) {
  const b = W.biome[i], bc = BC[b], x = i % W.w, y = i / W.w | 0, e = W.elev, wa = b <= 3; let sh = 0;
  if (!wa) { const l = x ? e[i - 1] : e[i], r = x < W.w - 1 ? e[i + 1] : e[i], u = y ? e[i - W.w] : e[i], n = y < W.h - 1 ? e[i + W.w] : e[i]; sh = clamp(((e[i] * 2 - l - u) + (r + n - e[i] * 2) * -.5) * 2.1, -.2, .17); }
  const veg = W.veg[i], dry = wa || b === BIO.DESERT || b === BIO.ICE || b === BIO.BEACH ? 0 : clamp((.55 - veg) * 1.1, 0, .6), fx = W.fx[i], t = tileTemp(i, d), fc = fx && FXC[fx], dk = b === 7 || b === 8 || b === 13 ? clamp(1 - W.tree[i] / 200, 0, 1) * .25 : 0;
  tsn[off] = wa ? (t < -3 && b >= 2 ? clamp((-3 - t) * 1.6, 0, 15) : 0) : b === BIO.ICE || b === BIO.PEAK ? 0 : clamp((-.5 - t) * 2.2, 0, 15);
  for (let k = 0; k < 3; k++) {
    let [r, g, q] = bc[k]; if (dry) { r = lerp(r, 186, dry); g = lerp(g, 162, dry); q = lerp(q, 104, dry); } if (dk) { r = lerp(r, 150, dk); g = lerp(g, 172, dk); q = lerp(q, 92, dk); }
    if (fc) { const a = fx === FX.RAD || fx === FX.RUBBLE ? .55 : .85; r = lerp(r, fc[0] + k * 8, a); g = lerp(g, fc[1] + k * 8, a); q = lerp(q, fc[2] + k * 6, a); }
    if (sh > 0) { r += (255 - r) * sh; g += (250 - g) * sh; q += (225 - q) * sh * .8; } else if (sh < 0) { r *= 1 + sh * 1.35; g *= 1 + sh * 1.3; q *= 1 + sh * .85; } o[off * 3 + k] = pack(r, g, q);
  }
}
const SNOW = [pack(240, 245, 248), pack(226, 234, 242)], FOAM = pack(196, 226, 224), SHELF = pack(104, 170, 168), BANK = pack(120, 98, 86);
const _img = {};
function chunkTiles(cx, cy) { // colours for the chunk and one tile of margin
  const n = CH + 4, d = visDay(); if (tc.length < n * n * 3) { tc = new Uint32Array(n * n * 3); tsn = new Uint8Array(n * n); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) tileColors(tidx(cx * CH + x - 2, cy * CH + y - 2), tc, y * n + x, d); return n;
}
function getChunk(cx, cy) {
  const k = cy * cw + cx; let c = chunks.get(k); if (!c) { c = { cv: mkCv(CP, CP), ov: null, t: -1e9, d: -1e9 }; chunks.set(k, c); dirty[k] = 1; ovDirty[k] = 1; } c.use = ++chunkClock;
  return c;
}
function trimChunks() { const lim = View.w * View.h > 3e6 ? 90 : 60; if (chunks.size > lim) { const a = [...chunks].sort((p, q) => p[1].use - q[1].use); for (let i = 0; i < a.length - lim; i++) { a[i][1].cv.width = 0; chunks.delete(a[i][0]); } } }
// Woods are drawn a tile at a time from prepared groves: small ones baked into the ground, and crisp ones
// with the original sprites once the view is close enough to tell single trees apart.
function treesOn(i) { const tr = W.tree[i], u = W.use[i]; return tr < 20 || W.biome[i] <= 3 || W.biome[i] === BIO.ICE || u === USE.FARM || u === USE.URBAN ? 0 : tr > 190 ? 9 : tr > 150 ? 7 : tr > 110 ? 5 : tr > 70 ? 3 : tr > 40 ? 2 : hash(i, 8) < tr / 40 ? 1 : 0; }
function treeSeason(i, y, d, ss) { const t = tileTemp(i, d), se = ss < 0 ? 0 : (ss + (y > W.h / 2 ? 182 : 0)) % 365; return t < -1 ? 3 : ss < 0 ? 0 : se > 262 && se < 335 ? 2 : se > 180 && se <= 262 ? 1 : 0; }
const _gr = new Map();
function grove(kind, sea, n, v, small) {
  const key = kind + sea + n + '|' + v + small; let c = _gr.get(key); if (c) return c; const k = small ? 1 : 3; c = mkCv(10 * k, 11 * k); const g = c.getContext('2d'), P_ = []; for (let q = 0; q < n; q++) P_.push([(q % 3 + .15 + hash(q, v, 1) * .7) * 8 / 3 + 1, ((q / 3 | 0) * 1.0 + hash(q, v, 2) * .8 + (n < 4 ? hash(v, 3) * 1.6 : 0)) * 8 / 3 + 3, hash(q, v, 4) < .2]); P_.sort((a, b) => a[1] - b[1]);
  for (const [x, y, bu] of P_) { const sp = (bu && kind === 'oak' ? SPR.tree.bush : SPR.tree[kind])[sea]; if (!small) { g.fillStyle = 'rgba(38,24,56,.22)'; g.fillRect(Math.round(x * k) - 2, Math.round(y * k) - 1, 6, 2); g.drawImage(sp, Math.round(x * k - sp.width / 2), Math.round(y * k - sp.height)); continue; } const q = sp.getContext('2d').getImageData(0, 0, sp.width, sp.height).data, at = (a, b) => { const o = (b * sp.width + a) * 4; return q[o + 3] ? `rgb(${q[o]},${q[o + 1]},${q[o + 2]})` : null; }, X = Math.round(x), Y = Math.round(y), w = sp.width, h = sp.height, tall = kind === 'pine' ? 3 : 2; for (let a = 0; a < 2; a++) for (let b = 0; b < tall; b++) { const f = at(Math.min(w - 1, Math.round(w * (.3 + a * .4))), Math.min(h - 1, Math.round(h * (.18 + b * .5 / tall)))) || at(w >> 1, h * .4 | 0); if (f) { g.fillStyle = f; g.fillRect(X + a, Y - tall + b, 1, 1); } } }
  _gr.set(key, c); return c;
}
function paintChunk(cx, cy, c) {
  const n = chunkTiles(cx, cy), g = c.cv.getContext('2d'), img = _img.c || (_img.c = g.createImageData(CP, CP)), buf = _img.b || (_img.b = new Uint32Array(img.data.buffer)), ox = cx * CP, oy = cy * CP, W_ = W.w, H_ = W.h, B_ = W.biome, d = visDay();
  for (let y = 0; y < CP; y++) for (let x = 0; x < CP; x++) {
    const w = ((y + oy) & 255) * WSZ + ((x + ox) & 255), px = x + warpX[w], py = y + warpY[w], tx = clamp((px >> 3) + 2, 0, n - 1), ty = clamp((py >> 3) + 2, 0, n - 1), o = ty * n + tx, gr = grain[w]; let gx = cx * CH + tx - 2, gy = cy * CH + ty - 2;
    gx = gx < 0 ? 0 : gx >= W_ ? W_ - 1 : gx; gy = gy < 0 ? 0 : gy >= H_ ? H_ - 1 : gy; const i = gy * W_ + gx, b = B_[i]; let v = tc[o * 3 + (gr < 6 ? 0 : gr < 11 ? 1 : 2)];
    if (b <= 3) {
      if (b >= 2) { // shore: foam where land is a step away, a pale shelf beyond it
        const near = (q, r) => { const a = cx * CH + ((px + q) >> 3), e = cy * CH + ((py + r) >> 3); return a >= 0 && e >= 0 && a < W_ && e < H_ && B_[e * W_ + a] > 3; };
        if (near(0, -2) || near(2, 0) || near(-2, 0) || near(0, 2)) v = FOAM; else if (near(0, -5) || near(4, 0) || near(-4, 0) || near(0, 4)) v = gr > 6 ? SHELF : v; }
      if (tsn[o] && gr < tsn[o]) v = SNOW[gr & 1];
    } else {
      const u = W.use[i], X = x + ox, Y = y + oy;
      if (u && !W.fx[i]) {
        if (u === USE.FARM) { const ph = visDay() === undefined ? .5 : ((doyOf(W.t) + (gy > H_ / 2 ? 182 : 0)) % 365) / 365, f = hash(gx, gy, 2), st = (f < .5 ? X + (Y >> 2) : Y) & 3, rip = ph < .2 || ph > .82 ? 0 : ph < .42 ? 1 : ph < .66 ? 2 : 3; const A = [[134, 100, 72], [122, 158, 74], [214, 182, 88], [184, 150, 96]][rip], k = st === 0 ? -22 : st === 2 ? 8 : 0; v = pack(A[0] + k, A[1] + k + f * 14, A[2] + k); if (((X & 7) === 0 || (Y & 7) === 0) && f < .7) v = pack(112, 122, 68); }
        else if (u === USE.PASTURE) { if ((X & 7) === 0 && (gx === 0 || W.use[i - 1] !== USE.PASTURE) && (Y & 1) || (Y & 7) === 0 && (gy === 0 || W.use[i - W_] !== USE.PASTURE) && (X & 1)) v = pack(112, 84, 62); }
        else if (u === USE.URBAN) { const s = W.S[W.owner[i]], e = s ? nation(s.n).era : 3, A = e < 4 ? [188, 160, 118] : e < 6 ? [164, 150, 138] : e < 9 ? [140, 138, 146] : [188, 200, 204], k = gr < 5 ? -8 : gr > 11 ? 8 : 0; v = pack(A[0] + k, A[1] + k, A[2] + k); if (e > 5 && ((X % 12) === 0 || (Y % 12) === 0)) v = pack(A[0] - 42, A[1] - 42, A[2] - 34); }
        else if (u === USE.MINE) v = pack(118 + gr * 2, 104 + gr * 2, 98 + gr); else if (u === USE.SOLAR) v = (X & 3) === 3 || (Y & 3) === 3 ? pack(160, 168, 172) : pack(44, 72, 118);
      }
      if (tsn[o] && gr < tsn[o] && W.fx[i] !== FX.LAVA) v = SNOW[gr & 1]; else if (W.fx[i] === FX.LAVA && gr < 6) v = pack(74, 46, 50);
      const ba = cy * CH + ((py + 2) >> 3), aa = cx * CH + (px >> 3); if (ba < H_ && ba >= 0 && aa >= 0 && aa < W_ && B_[ba * W_ + aa] <= 3) v = BANK;
    }
    buf[y * CP + x] = v;
  }
  // Rivers and roads are polylines through jittered tile centres.
  const jx = i => (i % W_ - cx * CH) * 8 + 3 + Math.round(hash(i, 1) * 3), jy = i => ((i / W_ | 0) - cy * CH) * 8 + 3 + Math.round(hash(i, 2) * 3);
  const line = (a, b, e, f, th, col, col2) => { const k = Math.max(Math.abs(e - a), Math.abs(f - b), 1); for (let s = 0; s <= k; s++) { const X = Math.round(lerp(a, e, s / k)), Y = Math.round(lerp(b, f, s / k)); for (let q = 0; q < th; q++) for (let r = 0; r < th; r++) { const u = X + q, z = Y + r; if (u >= 0 && z >= 0 && u < CP && z < CP) buf[z * CP + u] = q === 0 && r === 0 && col2 && s & 1 ? col2 : col; } } };
  const each = f => { for (let y = -2; y < CH + 2; y++) for (let x = -2; x < CH + 2; x++) { const a = cx * CH + x, b = cy * CH + y; if (a >= 0 && b >= 0 && a < W_ && b < H_) f(b * W_ + a, a, b, x, y); } };
  each(i => { const r = W.river[i], f = W.flow[i]; if (!r) return; const fz = tileTemp(i, d) < -5, col = fz ? pack(206, 222, 232) : pack(78, 148, 172), c2 = fz ? pack(226, 236, 242) : pack(104, 172, 190); if (!f || f === 9) { line(jx(i), jy(i), jx(i), jy(i), r + 1, col); return; } const j = i + DX[f - 1] + DY[f - 1] * W_; line(jx(i), jy(i), jx(j), jy(j), r === 3 ? 4 : r === 2 ? 3 : 2, col, c2); });
  const RC = [0, pack(170, 136, 96), pack(178, 164, 146), pack(92, 78, 84), pack(84, 82, 94), pack(206, 222, 226)];
  each((i, a, b) => { const r = W.road[i]; if (!r) return; for (let k = 0; k < 8; k++) { const x = a + DX[k], y = b + DY[k]; if (x < 0 || y < 0 || x >= W_ || y >= H_) continue; const j = y * W_ + x; if (W.road[j] && j > i && !(k > 3 && (W.road[i + DX[k]] || W.road[i + DY[k] * W_]))) line(jx(i), jy(i), jx(j), jy(j), r > 2 ? 2 : r > 1 ? 2 : 1, RC[Math.min(r, W.road[j])], r === 3 ? pack(150, 138, 130) : r === 4 ? pack(216, 196, 120) : r === 5 ? pack(95, 208, 181) : 0); } });
  g.putImageData(img, 0, 0);
  const ss = d === undefined ? -1 : doyOf(W.t);
  each((i, a, b, x, y) => {
    const bi = B_[i], X = x * 8, Y = y * 8; if (bi === BIO.MOUNTAIN || bi === BIO.PEAK) { const t = tileTemp(i, d), s = SPR.misc.mtn[bi === BIO.PEAK ? 2 : t < 1 ? 1 : 0]; if (hash(i, 4) < .72) g.drawImage(s, X - 3 + (hash(i, 5) * 4 | 0), Y - 3 + (hash(i, 6) * 3 | 0)); return; }
    if (bi === BIO.HILLS && hash(i, 4) < .38) g.drawImage(SPR.misc.hill, X - 1, Y + 2);
    if (W.res[i] && !W.use[i] && hash(i, 7) < .9) { g.fillStyle = ['', '#c4bcb8', '#d08a52', '#a8584a', '#f0cc58', '#37323e', '#2a2530', '#9fd05a', '#b58ad0'][W.res[i]]; g.fillRect(X + 2, Y + 3, 2, 1); g.fillRect(X + 5, Y + 5, 1, 1); g.fillRect(X + 1, Y + 6, 1, 1); }
    if (W.use[i] === USE.MINE) g.drawImage(SPR.misc.pick, X + 2, Y + 1);
    if (c.fine) return; const tr = W.tree[i]; if (tr < 20 || bi <= 3 || bi === BIO.ICE) return; const kind = TREE_OF[bi] || 'oak', N = treesOn(i); if (N) g.drawImage(grove(kind, treeSeason(i, b, d, ss), N, i % 5, 1), X - 1, Y - 3);
  });
  c.t = performance.now(); c.d = W.t;
}

// ---------- overview for distant zoom ----------
function paintOver(r) {
  const w2 = W.w * 2, buf = new Uint32Array(overPx.data.buffer), d = visDay(); if (tc.length < 3072 * 3) { tc = new Uint32Array(4000 * 3); tsn = new Uint8Array(4000); } const ROAD = pack(150, 130, 110), RIV = pack(84, 152, 176), FARM = pack(178, 166, 84), URB = pack(176, 160, 150), FO = [0, 0, 0, 0, 0, 0, 0, pack(66, 98, 76), pack(74, 122, 62), 0, 0, 0, 0, pack(48, 108, 62)];
  for (let y = 0; y < 4; y++) for (let x = 0; x < W.w; x++) { if (r + y >= W.h) continue; const i = (r + y) * W.w + x; tileColors(i, tc, x % 3000, d); const o = x % 3000, b = W.biome[i]; for (let k = 0; k < 4; k++) { const q = (y * 2 + (k >> 1)) * w2 + x * 2 + (k & 1); let v = tc[o * 3 + k % 3]; if (FO[b] && W.tree[i] > 110 && !W.use[i] && (k === 0 || k === 3)) v = FO[b]; if (W.use[i] === 1) v = k & 1 ? FARM : pack(152, 158, 82); else if (W.use[i] === 3) v = URB; if (tsn[o] > k * 4 + 1) v = SNOW[k & 1]; if (W.river[i] > 1 && k < 2) v = RIV; if (W.road[i] > 1 && k === 2) v = ROAD; buf[q] = v; } }
  over.getContext('2d').putImageData(overPx, 0, r * 2, 0, 0, w2, Math.min(8, (W.h - r) * 2));
}
// ---------- map layers ----------
const RAMP = { heat: [[59, 79, 168], [95, 208, 181], [239, 199, 94], [226, 87, 74]], good: [[110, 62, 64], [200, 150, 84], [143, 178, 84], [64, 140, 92]], bad: [[84, 150, 120], [239, 199, 94], [226, 87, 74], [130, 32, 52]], pop: [[70, 52, 84], [156, 53, 104], [239, 138, 66], [255, 240, 170]] };
const ramp = (r, t) => { t = clamp(t, 0, .999) * 3; const i = t | 0, f = t - i, a = r[i], b = r[i + 1]; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]; };
const MODES = { none: 'Landscape', nation: 'Countries', culture: 'Cultures', faith: 'Faiths', pop: 'Population', era: 'Technology', unrest: 'Unrest', wealth: 'Wealth', food: 'Food supply', lineage: 'Founding houses', temp: 'Temperature', rain: 'Rainfall', fert: 'Soil', veg: 'Vegetation', ores: 'Resources', fault: 'Fault lines' };
const TILE_MODE = { temp: i => isWater(i) ? null : ramp(RAMP.heat, (tileTemp(i) + 20) / 52), rain: i => isWater(i) ? null : ramp([[214, 180, 110], [140, 190, 130], [70, 150, 180], [51, 84, 150]], W.rain[i]), fert: i => isWater(i) ? null : ramp(RAMP.good, W.fert[i] / 1.3), veg: i => isWater(i) ? null : ramp(RAMP.good, W.veg[i]), ores: i => W.res[i] ? [[0, 0, 0], [196, 188, 184], [208, 138, 82], [190, 80, 70], [240, 204, 88], [55, 50, 62], [20, 16, 28], [159, 208, 90], [181, 138, 208]][W.res[i]] : [60, 50, 66], fault: i => ramp(RAMP.bad, W.fault[i] / 255) };
function townTint(s) { const m = View.mode, n = nation(s.n); if (!n) return null; switch (m) { case 'none': case 'nation': return hexRgb(n.col); case 'culture': return hexRgb(cult(s.cult).col); case 'faith': { const f = mainFaith(s); return f ? hexRgb(W.faiths[f].col) : [120, 112, 124]; } case 'pop': return ramp(RAMP.pop, Math.log10(1 + s.pop / Math.max(1, s.tiles.length)) / 5); case 'era': return ramp(RAMP.heat, n.era / 9); case 'unrest': return ramp(RAMP.bad, s.un / 75); case 'wealth': return ramp(RAMP.pop, Math.log10(Math.max(1, s.wealth)) / 2.5); case 'food': return ramp(RAMP.good, (s.fr - .5) / .7); case 'lineage': { const k = Object.keys(s.lin).sort((a, b) => s.lin[b] - s.lin[a])[0], h = W.houses[k]; return h ? hexRgb(h.col) : [120, 112, 124]; } } return null; }
let tints = []; function refreshTints() { tints = []; for (const s of W.S) if (!s.dead) tints[s.id] = townTint(s); }
const WILDLAND = pack(96, 90, 100) & 0xffffff | 170 << 24;
function paintOvl(r) { const buf = new Uint32Array(ovlPx.data.buffer), f = TILE_MODE[View.mode]; if (r === 0) refreshTints(); for (let y = 0; y < 8; y++) for (let x = 0; x < W.w; x++) { const q = y * W.w + x; buf[q] = 0; if (r + y >= W.h) continue; const i = (r + y) * W.w + x, o = CLAIM[i], land = !isWater(i), nat = View.mode === 'nation'; let c = f ? f(i) : o >= 0 && land ? tints[o] : null, a = View.mode === 'none' ? 46 : nat ? 225 : 190; if (!c) { if (nat && land) buf[q] = WILDLAND; continue; } if (!f && (View.mode === 'none' || nat)) { const n = W.S[o].n, e = j => !isWater(j) && (CLAIM[j] < 0 || W.S[CLAIM[j]].n !== n); if (x < W.w - 1 && e(i + 1) || r + y < W.h - 1 && e(i + W.w) || x && e(i - 1) || r + y && e(i - W.w)) { a = 185; if (nat) { a = 255; c = c.map(v => v * .55); } } } buf[q] = pack(c[0], c[1], c[2]) & 0xffffff | a << 24; } ovl.getContext('2d').putImageData(ovlPx, 0, r, 0, 0, W.w, Math.min(8, W.h - r)); }
function paintOv(cx, cy, c) {
  const N = CP / 2; if (!c.ov) c.ov = mkCv(N, N); const g = c.ov.getContext('2d'), img = _img.o || (_img.o = g.createImageData(N, N)), buf = _img.ob || (_img.ob = new Uint32Array(img.data.buffer)), f = TILE_MODE[View.mode], ow = new Int32Array((N + 1) * (N + 1)), flat = View.mode === 'none', nat = flat || View.mode === 'nation';
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const X = x * 2 + cx * CP, Y = y * 2 + cy * CP, w = (Y & 255) * WSZ + (X & 255), tx = (X + warpX[w]) >> 3, ty = (Y + warpY[w]) >> 3; ow[y * (N + 1) + x] = tx < 0 || ty < 0 || tx >= W.w || ty >= W.h ? -1 : ty * W.w + tx; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ow[y * (N + 1) + x]; let v = 0; if (i >= 0) { const o = CLAIM[i], map = View.mode === 'nation', col = f ? f(i) : o >= 0 && !isWater(i) ? tints[o] || (tints[o] = townTint(W.S[o])) : null, a = flat ? 44 : map ? 225 : 170;
      if (map && !col && !isWater(i)) v = WILDLAND; if (col) v = pack(col[0], col[1], col[2]) & 0xffffff | a << 24;
      if (o >= 0 && !isWater(i)) { const n = W.S[o].n, t = j => j >= 0 && !isWater(j) ? (CLAIM[j] < 0 ? -1 : W.S[CLAIM[j]].n) : -2, r = t(ow[y * (N + 1) + x + 1]), b = t(ow[(y + 1) * (N + 1) + x]); let c2 = hexRgb(nation(n).col); if (map) c2 = c2.map(v => v * .55); if (r !== n && r !== -2 || b !== n && b !== -2) v = pack(c2[0], c2[1], c2[2]) & 0xffffff | (nat ? 235 : 200) << 24; else if (nat && x && y) { const l = t(ow[y * (N + 1) + x - 1]), u = t(ow[(y - 1) * (N + 1) + x]); if (l !== n && l !== -2 || u !== n && u !== -2) v = pack(c2[0], c2[1], c2[2]) & 0xffffff | 235 << 24; } } }
    buf[y * N + x] = v;
  } g.putImageData(img, 0, 0);
}
// Claims follow the map with a short delay; only chunks whose holder changed are painted again.
let claimT = 0, claimB = new Int32Array(0), CENTRE = new Map();
function refreshClaims(now, force) {
  if (!force && now - claimT < (W.w > 400 ? 4500 : 1800)) return; claimT = now; if (claimB.length !== CLAIM.length || force) claimB = new Int32Array(W.w * W.h).fill(-2); else claimB.set(CLAIM); claimLand(); const s = new Map(), data = View.mode !== 'none' && View.mode !== 'nation';
  for (let i = 0; i < CLAIM.length; i++) { const o = CLAIM[i], x = i % W.w, y = i / W.w | 0; if (o !== claimB[i]) ovDirty[(y / CH | 0) * cw + (x / CH | 0)] = 1; if (o < 0) continue; const n = W.S[o].n; let c = s.get(n); if (!c) s.set(n, c = [0, 0, 0]); c[0] += x; c[1] += y; c[2]++; }
  // A name sits at the middle of its land, or at the capital when the middle lies in the sea or abroad.
  CENTRE = new Map(); for (const [n, c] of s) { const x = Math.round(c[0] / c[2]), y = Math.round(c[1] / c[2]), o = CLAIM[y * W.w + x], cap_ = town(nation(n).cap); CENTRE.set(n, o >= 0 && W.S[o].n === n || !cap_ ? [x, y, c[2]] : [cap_.x, cap_.y, c[2]]); } if (data) ovDirty.fill(1);
}
function setMode(m) { View.mode = m; refreshTints(); refreshClaims(performance.now(), 1); ovDirty.fill(1); for (let r = 0; r < W.h; r += 8) paintOvl(r); }

// ---------- settlements ----------
const tcv = new Map();
function townCanvas(s) {
  let t = tcv.get(s.id); if (t && t.rev === s.rev) return t; if (!s.b.length) return null; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const b of s.b) { const [w, h] = B_DIM[b[2]]; x0 = Math.min(x0, b[0] - (w >> 1)); x1 = Math.max(x1, b[0] + (w >> 1) + 2); y0 = Math.min(y0, b[1] - h); y1 = Math.max(y1, b[1] + 3); }
  const cv = mkCv(x1 - x0 + 2, y1 - y0 + 2), g = cv.getContext('2d'), li = mkCv(cv.width, cv.height), lg = li.getContext('2d'), fl = [], sm = [];
  for (const b of s.b) { const [w, h] = B_DIM[b[2]], X = b[0] - (w >> 1) - x0, Y = b[1] - h - y0 + 1; g.fillStyle = 'rgba(38,24,56,.3)'; g.fillRect(X + 1, Y + h - 2, w + 1, 2); g.fillRect(X + w, Y + h - 5, 2, 4); const ru = b[5] < .45, im = building(b[2], b[3], b[4], ru); g.drawImage(im, X, Y); if (!ru) { const L = im._l === undefined ? (im._l = litWindows(im)) : im._l; lg.globalCompositeOperation = 'destination-out'; lg.drawImage(im, X, Y); lg.globalCompositeOperation = 'source-over'; if (L) lg.drawImage(L, X, Y); } else sm.push([b[0], b[1] - h * .5, 1]); if (b[2] === 3 && b[3] >= 6 && b[3] < 8 && !ru) sm.push([b[0] + 6, b[1] - 16, 0]); if (b[2] === 2) fl.push([b[0], b[1] - h]); }
  t = { cv, li, x: x0, y: y0, rev: s.rev, fl, sm }; tcv.set(s.id, t); return t;
}

// ---------- characters ----------
// Everyone's place follows from the hour and their identity: home at night, work by day, company at dusk.
function routine(s, seed, h, kid, out) {
  const n = s.b.length; if (!n) return null; const hb = s.b[Math.floor(hash(seed, 1) * n)], off = hash(seed, 2) * 1.6 - .8; h = (h + off + 24) % 24; if (h < 6 || h > 21.6) return null;
  const hx = hb[0], hy = hb[1] + 2; let wx, wy; if (kid) { wx = hx + (hash(seed, 3) - .5) * 16; wy = hy + hash(seed, 4) * 8; } else { const T_ = s.tiles.length ? s.tiles[Math.floor(hash(seed, 5) * Math.min(s.tiles.length, 26))] : 0; wx = (((T_ % W.w) - s.x) * 8 + hash(seed, 6) * 6) / BV; wy = ((((T_ / W.w) | 0) - s.y) * 8 + hash(seed, 7) * 6) / BV; if (hash(seed, 8) < .35 && n > 6) { const b = s.b[Math.floor(hash(seed, 9) * n)]; wx = b[0] + 3; wy = b[1] + 2; } }
  const sx = (hash(seed, 10) - .5) * 26, sy = 4 + hash(seed, 11) * 14, mv = (a, b, c, d, t) => { out.x = lerp(a, c, t); out.y = lerp(b, d, t); out.m = 1; out.f = c < a ? 1 : 0; };
  out.m = 0; out.f = hash(seed, 12) < .5 ? 1 : 0; const amb = View.anim * .5 + seed, roam = (x, y, r) => { const k = Math.floor(amb / 4), f = smooth(clamp((amb / 4 - k) * 2, 0, 1)); const ax = (hash(seed, k) - .5) * r, ay = (hash(seed, k, 1) - .5) * r, bx = (hash(seed, k + 1) - .5) * r, by = (hash(seed, k + 1, 1) - .5) * r; out.x = x + lerp(ax, bx, f); out.y = y + lerp(ay, by, f); out.m = f < 1 ? 1 : 0; out.f = bx < ax ? 1 : 0; };
  if (h < 7.5) mv(hx, hy, wx, wy, (h - 6) / 1.5); else if (h < 16.5) roam(wx, wy, 11); else if (h < 18) mv(wx, wy, sx, sy, (h - 16.5) / 1.5); else if (h < 20.5) roam(sx, sy, 9); else mv(sx, sy, hx, hy, (h - 20.5) / 1.1); return out;
}
const _o = {};
function drawPeople(g, s, z, v) {
  const n = nation(s.n), era = n.era, t = View.anim * 5 | 0, act = [], bx = z / 8 * BV, px = z / 8 * HS, [X, Y] = toScreen(s.x + .5, s.y + .5), lim = Math.round((Speed.days > 30 ? 30 : 90) * C.crowd);
  for (let k = 0; k < s.ids.length && act.length < lim; k++) { const p = person(s.ids[k]), a = ageOf(p); if (a < 3) continue; const o = routine(s, p.id, View.visH, a < 13, _o); if (!o) continue; act.push([o.y, o.x, o.m ? t + p.id & 1 : 0, o.f, p, a < 13 ? 3 : p.rule !== undefined ? 2 : p.title === 'Prophet' ? 4 : FIGHT.test(p.job) ? 1 : 0]); }
  const extra = Math.min(lim - act.length, Math.round(Math.pow(Math.max(0, s.pop - s.ids.length), .33) * .9 * C.crowd)); for (let k = 0; k < extra; k++) { const id = s.id * 977 + k * 13 + 5e6, o = routine(s, id, View.visH, k % 6 === 5, _o); if (o) act.push([o.y, o.x, o.m ? t + k & 1 : 0, o.f, null, k % 6 === 5 ? 3 : n.atWar && k % 5 === 0 ? 1 : 0, id]); }
  act.sort((a, b) => a[0] - b[0]); let ho = null;
  for (const [y, x, f, fl, p, role, id] of act) { const sd = p ? p.id : id, im = human(era, Math.round(clamp(p ? p.sk : s.sk + (hash(sd, 30) - .5), 0, 5)), p ? p.hr : Math.floor(hash(sd, 31) * 5), sd % 6, f, role, n.col), a = Math.round(X + x * bx - 3 * px), b = Math.round(Y + y * bx - 9 * px), w = im.width * px, h = im.height * px; if (a < -w || b < -h || a > View.w || b > View.h) continue; g.fillStyle = 'rgba(38,24,56,.28)'; g.fillRect(a + px * 1.5, b + 8 * px, 4 * px, px); if (fl) { g.save(); g.translate(a + w, b); g.scale(-1, 1); g.drawImage(im, 0, 0, w, h); g.restore(); } else g.drawImage(im, a, b, w, h); v.hits.push([a + w / 2, b + h / 2, 5 * px, p ? 'p' : 'x', p ? p.id : s.id]); if (p && View.sel && View.sel.k === 'p' && View.sel.id === p.id) ho = [a, b, w, h]; }
  if (ho) marker(g, ho[0] + ho[2] / 2, ho[1] - 2 * px, px);
}
function marker(g, x, y, px) { const b = Math.abs(Math.sin(View.anim * 4)) * 2 * px; g.fillStyle = '#2a2131'; g.fillRect(x - 2.5 * px, y - 4 * px - b, 5 * px, 2 * px); g.fillRect(x - 1.5 * px, y - 2 * px - b, 3 * px, px); g.fillStyle = '#5fd0b5'; g.fillRect(x - 1.5 * px, y - 3 * px - b, 3 * px, px); g.fillRect(x - .5 * px, y - 2 * px - b, px, px); }
function drawHerds(g, z, vis) {
  const px = z / 8 * HS * 1.15, t = View.anim; for (const h of W.herds) { if (!vis(h.x, h.y, 4)) continue; const sp = SPR.an[h.k], [X, Y] = toScreen(h.x, h.y), cnt = Math.min(28, Math.ceil(Math.sqrt(h.n) * 1.7)), R_ = 1.5 * z * (.4 + cnt / 28); let big = 0;
    for (let k = 0; k < cnt; k++) { const q = t * .22 + hash(h.id, k) * 9, i = Math.floor(q), f = smooth(clamp((q - i) * 2.2, 0, 1)), a = hash(h.id, k, i) - .5, b = hash(h.id, k, i + 1) - .5, c = hash(h.id, k + 50, i) - .5, d = hash(h.id, k + 50, i + 1) - .5, x = X + lerp(a, b, f) * R_, y = Y + lerp(c, d, f) * R_ * .8, im = sp[b < a ? 1 : 0], hop = f < 1 && (t * 7 + k | 0) & 1 ? px : 0; const gi = tidx((x - View.w / 2) / z + View.x, (y - View.h / 2) / z + View.y); if (isWater(gi) !== !!SP[h.k].sea) continue; if (h.k !== 'fish' && h.k !== 'whale') { g.fillStyle = 'rgba(38,24,56,.25)'; g.fillRect(x - im.width * px * .4, y + im.height * px * .5 - px * .5, im.width * px * .85, px); } else g.globalAlpha = .75; g.drawImage(im, Math.round(x - im.width * px / 2), Math.round(y - im.height * px / 2 - hop), im.width * px, im.height * px); g.globalAlpha = 1; big = 1; }
    View.hits.push([X, Y, Math.max(R_ * .5, 10 * View.dpr), 'h', h.id]); if (View.sel && View.sel.k === 'h' && View.sel.id === h.id && big) marker(g, X, Y - R_ * .5, px); }
}
function drawMovers(g, z, vis) {
  const t = View.anim * 5 | 0; for (const m of W.movers) { if (!vis(m.x, m.y, 3)) continue; const n = nation(m.n), [X, Y] = toScreen(m.x + .5, m.y + .5), sea = isWater(tidx(m.x, m.y)), er = n.era, arm = m.k === 'army', fl = m.tx < m.x ? 1 : 0, px = Math.max(z / 8 * (sea ? SS : HS), View.dpr * .5);
    if (sea) { const im = SPR.veh[er < 2 ? 'canoe' : er < 4 ? 'galley' : er < 6 ? 'ship' : er < 7 ? 'steam' : er < 9 ? 'cargo' : 'hydro'][fl]; for (let k = 0; k < (arm ? 3 : 1); k++) g.drawImage(im, X + (k - 1) * 9 * px - im.width * px / 2, Y + (k % 2) * 5 * px - im.height * px / 2, im.width * px, im.height * px); }
    else { const c = clamp(Math.round(arm ? 4 + Math.log10(m.tr + 1) * 9 : 2 + Math.log10(m.g.pop + 1) * 5), 2, 48); for (let k = 0; k < c; k++) { const col = k % 8, row = k / 8 | 0, x = X + ((fl ? col : 7 - col) - 3.5) * 6 * px + (arm ? 0 : hash(k, m.id) * 4 * px), y = Y + row * 4 * px - 6 * px; if (arm && er > 6 && k % 3 === 0 || arm && er === 5 && k === 3) { const im = SPR.veh[er === 5 ? 'cannon' : er === 9 ? 'mech' : 'tank'][fl]; g.drawImage(im, x - px * 2, y + px * 2, im.width * px, im.height * px); continue; } const im = human(er, Math.round(arm ? (town(n.cap) || {}).sk || 2 : m.g.sk), k % 5, k % 6, t + k & 1, arm ? 1 : k % 5 === 4 ? 3 : 0, n.col); if (fl) { g.save(); g.translate(x + im.width * px, y); g.scale(-1, 1); g.drawImage(im, 0, 0, im.width * px, im.height * px); g.restore(); } else g.drawImage(im, x, y, im.width * px, im.height * px); } if (!arm && er > 0) { const im = SPR.veh[er < 7 ? 'cart' : 'truck'][fl]; g.drawImage(im, X + (fl ? 26 : -34) * px, Y, im.width * px, im.height * px); } }
    // The banner keeps a readable size so that a marching army can be found from afar.
    const fp = Math.max(z / 8 * .22, View.dpr), by = Y - 10 * px - 8 * fp; g.fillStyle = '#3a2c36'; g.fillRect(X, by, fp, 8 * fp); if (arm || er > 1) g.drawImage(flagCanvas(n.flag), X + fp, by, 10 * fp, 6.7 * fp); else { g.fillStyle = '#f3ead9'; g.fillRect(X + fp, by, 6 * fp, 4 * fp); } View.hits.push([X, Y - 4 * px, 24 * px, 'm', m.id]); if (View.sel && View.sel.k === 'm' && View.sel.id === m.id) marker(g, X + px, by - px, px); }
}
function drawTraffic(g, z, vis) {
  const px = z / 8 * VS, V = SPR.veh, t = View.anim * clamp(Math.sqrt(Speed.days * 24) * .35, .25, 1.6); for (const l of W.links) { const a = town(l.a), b = town(l.b), m = l.p[l.p.length >> 1]; if (!vis(m % W.w, m / W.w | 0, l.p.length * .6 + 2)) continue; const e = Math.min(nation(a.n).era, nation(b.n).era), v = Math.min(a.pop, b.pop), c = clamp(Math.round((Math.log10(v + 1) - 1) * (e > 5 ? 1.3 : .8) * C.crowd), v > 60 ? 1 : 0, 8), L = l.p.length; if (a.siege || b.siege) continue;
    for (let k = 0; k < c; k++) { const sp = (e < 2 ? .35 : e < 6 ? .6 : e < 7 ? 1.3 : 2) * (.8 + hash(l.id, k) * .4); let q = (t * sp / L + hash(k, l.id)) % 2, back = q > 1; if (back) q = 2 - q; const f = q * (L - 1), i = Math.floor(f), j = Math.min(L - 1, i + 1), r = f - i, A = l.p[i], B_ = l.p[j], x = lerp(A % W.w, B_ % W.w, r), y = lerp(A / W.w | 0, B_ / W.w | 0, r), d = (B_ % W.w - A % W.w) * (back ? -1 : 1), R_ = l.sea ? V[e < 2 ? 'canoe' : e < 4 ? 'galley' : e < 6 ? 'ship' : e < 7 ? 'steam' : e < 9 ? 'cargo' : 'hydro'] : e < 2 ? V.porter : e < 5 ? V.cart : e === 5 ? V.coach : e === 6 ? (k ? V.cart : V.train) : e < 9 ? (k === 0 ? V.fast : k % 4 === 3 ? V.truck : V.car[(l.id + k) % 5]) : V.pod[(l.id + k) % 3], im = R_[d < 0 ? 1 : 0], [X, Y] = toScreen(x + .6, y + .55), q_ = l.sea ? z / 8 * SS : px; g.drawImage(im, Math.round(X - im.width * q_ / 2), Math.round(Y - im.height * q_ + 2 * q_), im.width * q_, im.height * q_); } }
  if (W.era >= 7) { const L = liveNations().filter(n => n.era >= 7 && town(n.cap)); for (let i = 0; i < Math.min(L.length * 2, 16 * C.crowd); i++) { const a = town(L[i % L.length].cap), b = town(L[(i * 7 + 1 + (i / L.length | 0)) % L.length].cap); if (!a || !b || a === b || atWar(a.n, b.n)) continue; const D = dist(a.x, a.y, b.x, b.y), q = (View.anim * 2.4 / D + hash(i, 44)) % 1.4; if (q > 1) continue; const x = lerp(a.x, b.x, q), y = lerp(a.y, b.y, q); if (!vis(x, y, 4)) continue; const e = L[i % L.length].era, im = V[e < 8 && has(L[i % L.length], 'flight') ? (i % 2 ? 'biplane' : 'plane') : e < 8 ? 'biplane' : e < 9 ? 'plane' : 'shuttle'][b.x < a.x ? 1 : 0], [X, Y] = toScreen(x, y), h = Math.sin(q * 3.1416) * 90 * px; g.fillStyle = 'rgba(38,24,56,.2)'; g.fillRect(X - 4 * px, Y, 8 * px, 2 * px); g.drawImage(im, X - im.width * px / 2, Y - h - im.height * px, im.width * px, im.height * px); } }
}

// ---------- effects ----------
function part(o) { if (View.parts.length < 700) View.parts.push({ vx: 0, vy: 0, g: 0, t: 0, life: 1, s: 1, c: '#fff', ...o }); }
function addFx(k, x, y, p) {
  const near = Math.abs(x - View.x) * View.s < View.w && Math.abs(y - View.y) * View.s < View.h; x += .5; y += .5; if (!near && k !== 'nuke' && k !== 'meteor' || Speed.days > 800 && k !== 'nuke' && k !== 'meteor') return; const P_ = View.parts, burst = (n, v, cs, o = {}) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = Math.random() * v; part({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * .7, c: cs[i % cs.length], life: .5 + Math.random() * .8, s: 1 + (i % 2), ...o }); } };
  if (k === 'fight') { if (Math.random() < .5) burst(3, 2.5, p > 4 ? ['#ffd66b', '#fff', '#8a8590'] : ['#f3ead9', '#e2574a'], { life: .35 }); } else if (k === 'boom') { burst(26 * p + 8, 6 * p + 2, ['#ffd66b', '#ef7b35', '#c23e33', '#4a4250']); shakeIt(3 * p); P_.push({ k: 'ring', x, y, t: 0, life: .5, r: 2.5 * p + 1, c: '#ffe9a0' }); } else if (k === 'quake') { shakeIt(9 * p); burst(34, 9, ['#a89078', '#7a6858'], { life: 1 }); for (let i = 0; i < 3; i++) P_.push({ k: 'ring', x, y, t: -i * .25, life: 1, r: 9 * p, c: '#d8c0a0' }); } else if (k === 'erupt') { shakeIt(7 * p); for (let i = 0; i < 70; i++) part({ x, y, vx: (Math.random() - .5) * 6, vy: -4 - Math.random() * 8 * p, g: 9, life: 1.5 + Math.random(), c: ['#ffd66b', '#ef7b35', '#c23e33'][i % 3], s: 1 + i % 3 }); for (let i = 0; i < 40; i++) part({ x, y: y - 1, vx: (Math.random() - .2) * 2, vy: -1 - Math.random() * 2, life: 3 + Math.random() * 3, c: ['#5a5262', '#756b80', '#453d4e'][i % 3], s: 4 + i % 4, smoke: 1 }); } else if (k === 'wave') { for (let i = 0; i < 4; i++) P_.push({ k: 'ring', x, y, t: -i * .22, life: 1.6, r: p, c: i % 2 ? '#e8f4f4' : '#7fc0cc' }); shakeIt(3); } else if (k === 'bolt') { P_.push({ k: 'bolt', x, y, t: 0, life: .35, sd: Math.random() * 1e6 | 0 }); if (p > 1) { View.flash = .5; shakeIt(4); burst(16, 4, ['#fff', '#ffe98a']); } } else if (k === 'meteor') { P_.push({ k: 'meteor', x, y, t: 0, life: .7, p }); } else if (k === 'nuke') { View.flash = 1; shakeIt(18); P_.push({ k: 'nuke', x, y, t: 0, life: 4.5, p }); P_.push({ k: 'ring', x, y, t: 0, life: 1.4, r: 8 * p, c: '#fff1c8' }); } else if (k === 'riot') burst(18 * p, 2.5, ['#e2574a', '#ef7b35', '#4a4250']); else if (k === 'glow') burst(22, 3, ['#ffe98a', '#fff', '#5fd0b5'], { g: -2, life: 1.2 }); else if (k === 'hex') burst(22, 3, ['#b58ad0', '#5a3a6a', '#2a2131'], { g: -1, life: 1.2 });
}
const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const shakeIt = v => { if (C.shake && !calm) View.shake = Math.min(16, Math.max(View.shake, v)); };
function drawParts(g, z, dt) {
  const px = z / 8; View.parts = View.parts.filter(p => (p.t += dt) < p.life); for (const p of View.parts) { if (p.t < 0) continue; const f = p.t / p.life;
    if (p.k === 'ring') { const [X, Y] = toScreen(p.x, p.y), r = p.r * z * Math.sqrt(f), n = Math.min(160, Math.max(12, r / px * .8 | 0)); g.fillStyle = p.c; g.globalAlpha = 1 - f; for (let i = 0; i < n; i++) { const a = i / n * 6.283; g.fillRect(Math.round(X + Math.cos(a) * r), Math.round(Y + Math.sin(a) * r * .8), px * 1.5, px * 1.5); } g.globalAlpha = 1; }
    else if (p.k === 'bolt') { const [X, Y] = toScreen(p.x, p.y); g.fillStyle = f < .5 ? '#fff' : '#ffe98a'; let x = X, s = Math.max(px, View.dpr); for (let i = 0; i < 46; i++) { g.fillRect(x, Y - i * s * 2, s * (i < 8 ? 1 : 1.6), s * 2.2); x += (hash(p.sd, i) - .5) * 5 * s; } }
    else if (p.k === 'meteor') { const q = 1 - f, x = p.x + q * 16, y = p.y - q * 22, [X, Y] = toScreen(x, y), s = Math.max(px * .4, View.dpr) * (1 + p.p * 1.3); for (let i = 0; i < 14; i++) { g.fillStyle = ['#fff1b8', '#ffd66b', '#ef7b35', '#c23e33', '#5a5262'][Math.min(4, i / 3 | 0)]; g.globalAlpha = 1 - i / 15; g.fillRect(X + i * s * .9 - s, Y - i * s * 1.25 - s, s * (2 - i * .09), s * (2 - i * .09)); } g.globalAlpha = 1; if (p.t + dt >= p.life) { addFx('boom', p.x - .5, p.y - .5, 1 + p.p); if (p.p > 1.5) View.flash = .8; shakeIt(8 * p.p); } }
    else if (p.k === 'nuke') { const [X, Y] = toScreen(p.x, p.y), u = Math.max(px * .5, View.dpr), gr = Math.min(1, f * 3), H_ = 34 * u * gr * (.7 + p.p * .5); g.globalAlpha = f > .6 ? (1 - f) / .4 : 1; for (let i = 0; i < 26; i++) { const c = f < .25 ? ['#fff1b8', '#ffd66b', '#ef7b35'][i % 3] : ['#8a6a62', '#6b5660', '#ef7b35', '#54485a'][(i + (f * 8 | 0)) % 4]; g.fillStyle = c; const a = i / 26 * 6.283, r = 11 * u * gr; g.fillRect(X + Math.cos(a) * r - 3 * u, Y - H_ + Math.sin(a) * r * .5 - 3 * u, 7 * u, 6 * u); g.fillRect(X + (hash(i, 1) - .5) * 5 * u, Y - H_ * (i / 26), 4 * u, 4 * u); } g.globalAlpha = 1; }
    else { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; const [X, Y] = toScreen(p.x, p.y), s = p.s * Math.max(px * .42, View.dpr * .7) * (p.smoke ? 1 + f : 1); g.globalAlpha = p.smoke ? .7 * (1 - f) : f > .7 ? (1 - f) / .3 : 1; g.fillStyle = p.c; g.fillRect(Math.round(X - s / 2), Math.round(Y - s / 2), s, s); g.globalAlpha = 1; } }
}
function drawWeather(g, z, vis, dt) {
  const px = Math.max(z / 8, View.dpr * .8), fast = Speed.days > 4; for (const e of W.wx) { if (!vis(e.x, e.y, e.r + 4) || fast && e.life < 15 && !e.dis) continue; const [X, Y] = toScreen(e.x, e.y), R_ = e.r * z, t = View.anim;
    if (e.k === 'tornado') { const px = Math.max(z / 8 * .45, View.dpr * .7); for (let i = 0; i < 18; i++) { const w = (2 + i * .75) * px, sx = Math.sin(t * 5 + i * .5) * 2 * px; g.fillStyle = i % 3 ? '#8a8494' : '#b3abb5'; g.globalAlpha = .9; g.fillRect(Math.round(X + sx - w / 2), Math.round(Y - i * 2 * px), w, 2 * px); } g.globalAlpha = 1; if (Math.random() < .5) part({ x: e.x + .5, y: e.y + .5, vx: (Math.random() - .5) * 5, vy: -Math.random() * 3, c: '#a89078', life: .6 }); continue; }
    if (e.k === 'hurricane') { for (let a = 0; a < 3; a++) for (let i = 2; i < 15; i++) { const an = a * 2.094 + i * .34 - t * .9, r = R_ * i / 14, im = SPR.misc.cloud[i % 4 ? 0 : 2], s = px * (.6 + i * .07); g.globalAlpha = .82; g.drawImage(im, X + Math.cos(an) * r - im.width * s / 2, Y + Math.sin(an) * r * .8 - im.height * s / 2, im.width * s, im.height * s); } g.globalAlpha = 1; continue; }
    if (e.k === 'drought' || e.k === 'heat' || e.k === 'cold') { const c = e.k === 'cold' ? '190,220,245' : e.k === 'heat' ? '239,120,60' : '224,180,90', gr = g.createRadialGradient(X, Y, R_ * .2, X, Y, R_); gr.addColorStop(0, `rgba(${c},.24)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(X - R_, Y - R_, R_ * 2, R_ * 2); if (e.k === 'cold') for (let i = 0; i < 30; i++) { const q = hash(i, e.id) * 6.28, r = Math.sqrt(hash(i, 2)) * R_; g.fillStyle = '#eef4f8'; g.fillRect(X + Math.cos(q) * r + t * 20 % 30, Y + Math.sin(q) * r * .85 + (t * 12 + i * 7) % 30, px, px); } continue; }
    if (e.k === 'locust') { g.fillStyle = '#4f5a34'; for (let i = 0; i < 90; i++) { const q = hash(i, e.id) * 6.28 + t * (.4 + hash(i, 3)), r = R_ * hash(i, 4); g.fillRect(X + Math.cos(q) * r, Y + Math.sin(q * 1.3) * r * .7, px, px); } continue; }
    if (e.k === 'clear') continue; const wet = e.k === 'rain' || e.k === 'storm' || e.k === 'snow', N = Math.round(6 + e.r), al = clamp(Math.min(e.life, (W.t - e.t0) * 2 + .2), 0, 1) * (z > 60 ? .45 : .85), up = 14 * px;
    if (wet) { const n = Math.min(160, R_ * R_ / (900 * px) + 20); g.fillStyle = e.k === 'snow' ? '#f6f8fa' : 'rgba(150,196,220,.75)'; for (let i = 0; i < n; i++) { const q = hash(i, e.id, 7) * 6.283, r = Math.sqrt(hash(i, e.id, 8)) * R_ * .95, sp = e.k === 'snow' ? 18 : 90, f = (t * sp / 30 + hash(i, 9)) % 1; g.fillRect(Math.round(X + Math.cos(q) * r + (e.k === 'snow' ? Math.sin(t + i) * 4 * px : -f * 4 * px)), Math.round(Y + Math.sin(q) * r * .8 - 18 * px + f * 18 * px), px, e.k === 'snow' ? px : px * 3); } }
    for (let i = 0; i < N; i++) { const q = hash(i, e.id, 1) * 6.283, r = Math.sqrt(hash(i, e.id, 2)) * R_ * .85, im = SPR.misc.cloud[e.k === 'storm' ? 1 : e.k === 'snow' || e.k === 'fog' ? 2 : 0], s = px * (1.1 + hash(i, e.id, 3) * .9), x = X + Math.cos(q) * r + Math.sin(t * .1 + i) * 3 * px, y = Y + Math.sin(q) * r * .75; g.globalAlpha = .13 * al; g.fillStyle = '#261838'; g.fillRect(x - im.width * s * .4, y + 6 * px, im.width * s * .8, im.height * s * .6); g.globalAlpha = al * (e.k === 'fog' ? .5 : 1); g.drawImage(im, Math.round(x - im.width * s / 2), Math.round(y - im.height * s / 2 - up), im.width * s, im.height * s); } g.globalAlpha = 1; }
}

// ---------- labels ----------
function drawLabels(g, z, towns) {
  const d = View.dpr, far = z / d < clamp(View.min / d * 1.3, 7, 12), used = [], free = (x, y, w, h) => { for (const u of used) if (x < u[0] + u[2] && u[0] < x + w && y < u[1] + u[3] && u[1] < y + h) return false; used.push([x, y, w, h]); return true; }; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const put = (txt, x, y, sz, col, bg, sub) => { g.font = `600 ${Math.round(sz * d)}px "Pixelify Sans", "Trebuchet MS", sans-serif`; const w = g.measureText(txt).width + 8 * d, h = sz * d * 1.3; if (x + w / 2 < 0 || x - w / 2 > View.w || !free(x - w / 2, y - h / 2, w, h)) return false; g.lineWidth = 3.5 * d; g.strokeStyle = bg; g.strokeText(txt, x, y); g.fillStyle = col; g.fillText(txt, x, y); if (sub) { g.fillStyle = sub; g.fillRect(x - w / 2 + 2 * d, y + h * .48, w - 4 * d, 2 * d); } return true; };
  const map = View.mode === 'nation'; if (far || map) { for (const n of liveNations().sort((a, b) => b.pop - a.pop)) { const c = CENTRE.get(n.id); if (!c) continue; const [X, Y] = toScreen(c[0] + .5, c[1] + .5); if (put(n.n, X, Y - 12 * d, clamp(11 + Math.sqrt(c[2]) * .22 * (map ? 1.3 : 1), 13, 26), '#fdf6e8', 'rgba(42,33,49,.85)', n.col) && n.era > 0) g.drawImage(flagCanvas(n.flag), Math.round(X - 10.5 * d), Math.round(Y - 40 * d), 21 * d, 14 * d); } }
  if (!far) for (const s of towns.slice().sort((a, b) => b.pop - a.pop)) { if (z / d < (map ? 30 : 14) && s.pop < 500 && s.id !== nation(s.n).cap && !(View.sel && View.sel.k === 's' && View.sel.id === s.id)) continue; const [X, Y] = toScreen(s.x + .5, s.y + .5), t = tcv.get(s.id); put((s.id === nation(s.n).cap ? '★ ' : '') + s.name, X, Y + (t && z * BV > 4 ? (t.y + t.cv.height) * z / 8 * BV : 5 * d) + 9 * d, clamp(11 + Math.log10(s.pop + 1) * 1.1, 12, 18), '#fdf6e8', 'rgba(42,33,49,.85)', nation(s.n).col); }
}

// ---------- frame ----------
// Above an hour a second the nights would flicker, so the map stays in daylight.
function darkness() { if (!C.dayNight || Speed.days > .1) return 0; const h = (W.t % 1) * 24; return h < 5 || h > 20.5 ? 1 : h < 7.5 ? 1 - smooth((h - 5) / 2.5) : h > 18 ? smooth((h - 18) / 2.5) : 0; }
function draw(dt) {
  const g = View.g, V = View; if (!W) return; if (!Speed.paused) V.anim += dt * Math.min(1, Math.max(.25, Speed.days * 86400)); const hs = Speed.days * 24; if (hs <= 1.5) V.visH = (W.t % 1) * 24; else if (!Speed.paused) V.visH = (V.visH + dt * 1.1) % 24;
  V.dark = lerp(V.dark, darkness(), Math.min(1, dt * 3));
  if (V.follow) { const f = locate(V.follow); if (f) { V.x = lerp(V.x, f[0], Math.min(1, dt * 4)); V.y = lerp(V.y, f[1], Math.min(1, dt * 4)); } else V.follow = null; }
  let sx = 0, sy = 0; if (V.shake > .2) { sx = (Math.random() - .5) * V.shake * V.dpr; sy = (Math.random() - .5) * V.shake * V.dpr; V.shake *= Math.pow(.02, dt); } const z = V.s; g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.fillStyle = '#183858'; g.fillRect(0, 0, V.w, V.h); g.translate(Math.round(sx), Math.round(sy)); V.hits = [];
  const hw = V.w / z / 2, hh = V.h / z / 2, vis = (x, y, r) => x + r > V.x - hw && x - r < V.x + hw && y + r > V.y - hh && y - r < V.y + hh, [ox, oy] = toScreen(0, 0), now = performance.now();
  for (let k = 0; k < (W.w > 300 ? 2 : 1); k++) { paintOver(overRow); overRow += 4; if (overRow >= W.h) overRow = 0; } if (C.borders || V.mode !== 'none') { paintOvl(ovlRow); ovlRow += 8; if (ovlRow >= W.h) ovlRow = 0; }
  refreshClaims(now); setSizes(); const near = z > 3.6 * Math.min(V.dpr, 2), showOv = V.mode !== 'none' || C.borders;
  if (!near) { g.imageSmoothingEnabled = z < 2; g.drawImage(over, ox, oy, W.w * z, W.h * z); if (showOv) g.drawImage(ovl, ox, oy, W.w * z, W.h * z); g.imageSmoothingEnabled = false; }
  else {
    const cs = CH * z, x0 = Math.max(0, Math.floor((V.x - hw) / CH)), x1 = Math.min(cw - 1, Math.floor((V.x + hw) / CH)), y0 = Math.max(0, Math.floor((V.y - hh) / CH)), y1 = Math.min(chh - 1, Math.floor((V.y + hh) / CH)); g.imageSmoothingEnabled = z < 7; const T0 = now; let old = null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * cw + x, c = getChunk(x, y), fine = z / V.dpr > 40; if (!!c.fine !== fine) { c.fine = fine; if (c.t > 0) c.t = -1; dirty[k] = 1; } const X = Math.round(ox + x * cs), Y = Math.round(oy + y * cs), X2 = Math.round(ox + (x + 1) * cs), Y2 = Math.round(oy + (y + 1) * cs);
      if (dirty[k] && (performance.now() - T0 < 9 && now - c.t > 220 || c.t < 0 && performance.now() - T0 < 40)) { dirty[k] = 0; paintChunk(x, y, c); } else if (visDay() !== undefined && Math.abs(W.t - c.d) > 6 && now - c.t > 900 && (!old || c.t < old.c.t)) old = { c, x, y };
      if (c.t < -1) g.drawImage(over, x * CH * 2, y * CH * 2, CH * 2, CH * 2, X, Y, X2 - X, Y2 - Y); else g.drawImage(c.cv, X, Y, X2 - X, Y2 - Y);
      if (showOv) { if (!c.ov || ovDirty[k] && performance.now() - T0 < 12 && now - (c.ot || 0) > 300) { ovDirty[k] = 0; c.ot = now; paintOv(x, y, c); } g.drawImage(c.ov, X, Y, X2 - X, Y2 - Y); } }
    if (old && performance.now() - T0 < 7) paintChunk(old.x, old.y, old.c); trimChunks(); g.imageSmoothingEnabled = false;
    g.fillStyle = '#183858'; const ex = ox + W.w * z, ey = oy + W.h * z; if (ex < V.w) g.fillRect(ex, 0, V.w - ex, V.h); if (ey < V.h) g.fillRect(0, ey, V.w, V.h - ey);
  }
  const px = z / 8, det = z / V.dpr > 20, flatMap = V.mode === 'nation', bp = px * BV, towns = W.S.filter(s => !s.dead && vis(s.x, s.y, 9)).sort((a, b) => a.y - b.y);
  if (C.cityMarks && V.sel && V.sel.k === 's') { const s = town(V.sel.id); if (s && !s.dead) { g.strokeStyle = '#f3ead9'; g.lineWidth = Math.max(1, V.dpr); g.globalAlpha = .55; g.beginPath(); const mine = new Set(s.tiles); for (const i of s.tiles) { const x = i % W.w, y = i / W.w | 0, [X, Y] = toScreen(x, y); if (!mine.has(i - 1)) { g.moveTo(X, Y); g.lineTo(X, Y + z); } if (!mine.has(i + 1)) { g.moveTo(X + z, Y); g.lineTo(X + z, Y + z); } if (!mine.has(i - W.w)) { g.moveTo(X, Y); g.lineTo(X + z, Y); } if (!mine.has(i + W.w)) { g.moveTo(X, Y + z); g.lineTo(X + z, Y + z); } } g.stroke(); g.globalAlpha = 1; } }
  if (near && z / V.dpr > 40 && !flatMap) { const d = visDay(), ss = d === undefined ? -1 : doyOf(W.t), x0 = Math.max(0, Math.floor(V.x - hw) - 1), x1 = Math.min(W.w - 1, Math.ceil(V.x + hw) + 1), y0 = Math.max(0, Math.floor(V.y - hh) - 1), y1 = Math.min(W.h - 1, Math.ceil(V.y + hh) + 1); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W.w + x, n = treesOn(i); if (!n) continue; const [X, Y] = toScreen(x, y); g.drawImage(grove(TREE_OF[W.biome[i]] || 'oak', treeSeason(i, y, d, ss), n, i % 5, 0), Math.round(X - px), Math.round(Y - 3 * px), 10 * px, 11 * px); } }
  if (det && !flatMap) drawTraffic(g, z, vis);
  for (const s of towns) {
    const [X, Y] = toScreen(s.x + .5, s.y + .5); if (!near || flatMap || C.cityMarks && bp < .3) { if (C.cityMarks) { const r = Math.max(1.5, 1.2 + Math.log10(s.pop + 1) * .55) * V.dpr; g.fillStyle = '#2a2131'; g.fillRect(X - r - V.dpr, Y - r - V.dpr, 2 * r + 2 * V.dpr, 2 * r + 2 * V.dpr); g.fillStyle = s.id === nation(s.n).cap ? '#ffe9a0' : '#f3ead9'; g.fillRect(X - r, Y - r, 2 * r, 2 * r); } V.hits.push([X, Y, 9 * V.dpr, 's', s.id]); continue; }
    const t = townCanvas(s); if (!t) continue; g.imageSmoothingEnabled = bp < 1; g.drawImage(t.cv, Math.round(X + t.x * bp), Math.round(Y + t.y * bp), t.cv.width * bp, t.cv.height * bp); g.imageSmoothingEnabled = false; V.hits.push([X, Y - 4 * bp, Math.max(12 * V.dpr, Math.min(t.cv.width, t.cv.height) * .5 * bp), 's', s.id]);
    const n = nation(s.n); if (det) { const px = bp; for (const [fx, fy] of t.fl.slice(0, 2)) { const w = Math.round(Math.sin(V.anim * 4 + s.id)); g.fillStyle = '#3a2c36'; g.fillRect(X + fx * px, Y + (fy - 3) * px, px, 5 * px); const fc = flagCanvas(n.flag); g.drawImage(fc, 0, 0, 11, 14, X + (fx + 1) * px, Y + (fy - 4) * px, 4 * px, 5 * px); g.drawImage(fc, 11, 0, 10, 14, X + (fx + 5) * px, Y + (fy - 4 + w * .5) * px, 4 * px, 5 * px); } for (const [a, b, r] of t.sm) if (Math.random() < .12 && !Speed.paused) part({ x: s.x + .5 + a / 8 * BV, y: s.y + .5 + b / 8 * BV, vx: .5 + Math.random() * .4, vy: -.7 - Math.random() * .4, life: 1.8, c: r ? '#5a5060' : '#8f8796', s: 2, smoke: 1 }); if (n.era < 2) { const im = SPR.misc.fire[(V.anim * 6 + s.id | 0) & 1]; g.drawImage(im, X + 4 * px, Y + 2 * px, im.width * px, im.height * px); } }
  }
  if (z / V.dpr > 17 && !flatMap) drawHerds(g, z, vis); if (det && !flatMap) for (const s of towns) drawPeople(g, s, z, V);
  drawMovers(g, z, vis);
  if (W.fires && near) { let c = 0; for (const i of W.fires) { const x = i % W.w, y = i / W.w | 0; if (W.fx[i] !== FX.FIRE || !vis(x, y, 1) || c++ > 500) continue; const [X, Y] = toScreen(x, y), im = SPR.misc.fire[(V.anim * 7 + i | 0) & 1]; g.drawImage(im, X + px, Y - px, im.width * px * .8, im.height * px * .8); if (Math.random() < .03) part({ x: x + .5, y, vx: .4, vy: -1, life: 2, c: '#4a4250', s: 3, smoke: 1 }); } }
  if (C.wxFx && !flatMap) drawWeather(g, z, vis, dt);
  if (V.dark > .02) { g.globalCompositeOperation = 'multiply'; const k = V.dark; g.fillStyle = `rgb(${lerp(255, 74, k) | 0},${lerp(255, 72, k) | 0},${lerp(255, 138, k) | 0})`; g.fillRect(-20, -20, V.w + 40, V.h + 40); g.globalCompositeOperation = 'lighter'; if (C.lights) for (const s of towns) { const [X, Y] = toScreen(s.x + .5, s.y + .5), e = nation(s.n).era, R_ = (near ? 24 + Math.sqrt(s.b.length) * 9 : 16) * Math.max(bp, .3 * V.dpr) * (e > 6 ? 1.5 : 1); g.globalAlpha = k * (.35 + Math.min(.65, e * .09)); g.drawImage(SPR.misc.glow, X - R_, Y - R_ * .8, R_ * 2, R_ * 1.6); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = k; if (near && C.lights) for (const s of towns) { const t = tcv.get(s.id), [X, Y] = toScreen(s.x + .5, s.y + .5); if (t && bp >= .3 && !flatMap) g.drawImage(t.li, Math.round(X + t.x * bp), Math.round(Y + t.y * bp), t.cv.width * bp, t.cv.height * bp); } g.globalAlpha = 1; }
  drawParts(g, z, dt); if (C.labels) drawLabels(g, z, towns);
  if (V.flash > .02) { g.fillStyle = `rgba(255,248,230,${Math.min(.85, V.flash)})`; g.fillRect(0, 0, V.w, V.h); V.flash *= Math.pow(.03, dt); }
  if (V.cursor) { const [X, Y] = toScreen(V.cursor.x, V.cursor.y), r = (V.cursor.r + .5) * z, n = Math.max(16, Math.min(90, r / V.dpr / 2 | 0)); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + V.anim * .3; g.fillStyle = i % 2 ? '#2a2131' : V.cursor.bad ? '#ff6b52' : '#f3ead9'; g.fillRect(X + Math.cos(a) * r - V.dpr, Y + Math.sin(a) * r - V.dpr, 2 * V.dpr, 2 * V.dpr); } }
}
function locate(q) { if (q.k === 'p') { const p = person(q.id); if (!p || p.dd !== undefined) return null; const s = town(p.s); if (!s) { const m = W.movers.find(m => m.g && m.g.ids.includes(p.id)); return m ? [m.x, m.y] : null; } const o = View.s / View.dpr > 20 ? routine(s, p.id, View.visH, ageOf(p) < 13, {}) : null; return o ? [s.x + .5 + o.x / 8 * BV, s.y + .5 + o.y / 8 * BV] : [s.x + .5, s.y + .5]; } if (q.k === 's') { const s = town(q.id); return s ? [s.x + .5, s.y + .5] : null; } if (q.k === 'h') { const h = W.herds.find(h => h.id === q.id); return h ? [h.x, h.y] : null; } if (q.k === 'm') { const m = W.movers.find(h => h.id === q.id); return m ? [m.x, m.y] : null; } return null; }
function pickAt(sx, sy) { const x = sx * View.dpr, y = sy * View.dpr, pr = { p: 0, x: .5, m: 0, h: 1, s: 2 }; let b = null, bv = 1e9; for (const h of View.hits) { const d = Math.hypot(h[0] - x, h[1] - y), r = Math.max(h[2], 9 * View.dpr); if (d < r) { const v = pr[h[3]] * 3 + d / r; if (v < bv) { bv = v; b = h; } } } return b ? { k: b[3], id: b[4] } : null; }
