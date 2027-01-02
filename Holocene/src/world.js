'use strict';
// The physical world: terrain generation, biomes, climate and vegetation.
// Tile layers are typed arrays indexed by y * W.w + x.

let W = null; // the live world; everything in it is plain data so it can be saved as is

const BIO = { DEEP: 0, SEA: 1, SHALLOW: 2, LAKE: 3, ICE: 4, BEACH: 5, TUNDRA: 6, TAIGA: 7, FOREST: 8, GRASS: 9, SHRUB: 10, SAVANNA: 11, DESERT: 12, JUNGLE: 13, SWAMP: 14, HILLS: 15, MOUNTAIN: 16, PEAK: 17 };
// fert: crops, wild: food for foragers, tree: natural tree cover, move: travel cost
const BIOMES = [
  { n: 'Deep ocean', water: 1, fert: 0, wild: 0, tree: 0, move: 3 }, { n: 'Ocean', water: 1, fert: 0, wild: 0, tree: 0, move: 2 },
  { n: 'Coastal water', water: 1, fert: 0, wild: .3, tree: 0, move: 2 }, { n: 'Lake', water: 1, fert: 0, wild: .4, tree: 0, move: 2 },
  { n: 'Ice sheet', fert: 0, wild: .04, tree: 0, move: 4 }, { n: 'Beach', fert: .25, wild: .5, tree: .03, move: 1.2 },
  { n: 'Tundra', fert: .1, wild: .28, tree: .03, move: 1.6 }, { n: 'Boreal forest', fert: .3, wild: .5, tree: .8, move: 1.8 },
  { n: 'Temperate forest', fert: .75, wild: .9, tree: .85, move: 1.6 }, { n: 'Grassland', fert: 1, wild: .8, tree: .06, move: 1 },
  { n: 'Shrubland', fert: .55, wild: .55, tree: .15, move: 1.2 }, { n: 'Savanna', fert: .6, wild: .8, tree: .14, move: 1.1 },
  { n: 'Desert', fert: .08, wild: .1, tree: .01, move: 1.9 }, { n: 'Rainforest', fert: .55, wild: .9, tree: 1, move: 2.4 },
  { n: 'Wetland', fert: .5, wild: .8, tree: .35, move: 2.6 }, { n: 'Hills', fert: .4, wild: .5, tree: .25, move: 2.2 },
  { n: 'Mountains', fert: .06, wild: .15, tree: .05, move: 5 }, { n: 'Snow peaks', fert: 0, wild: .02, tree: 0, move: 8 },
];
const RES = ['', 'Stone', 'Copper', 'Iron', 'Gold', 'Coal', 'Oil', 'Uranium', 'Rare earths'];
const USE = { WILD: 0, FARM: 1, PASTURE: 2, URBAN: 3, MINE: 4, SOLAR: 5 };
const FX = { NONE: 0, FIRE: 1, BURNT: 2, LAVA: 3, ASH: 4, CRATER: 5, FLOOD: 6, RAD: 7, RUBBLE: 8 };
const FXN = ['', 'Burning', 'Burnt ground', 'Lava', 'Volcanic ash', 'Impact crater', 'Flooded', 'Radioactive', 'Rubble'];
const TILE_LAYERS = ['elev', 'temp', 'rain', 'biome', 'river', 'flow', 'fert', 'veg', 'tree', 'use', 'road', 'owner', 'res', 'fx', 'fxT', 'fault'];
const isWater = i => W.biome[i] <= 3;
const inMap = (x, y) => x >= 0 && y >= 0 && x < W.w && y < W.h;
const tidx = (x, y) => clamp(y | 0, 0, W.h - 1) * W.w + clamp(x | 0, 0, W.w - 1);
const DX = [1, 0, -1, 0, 1, -1, -1, 1], DY = [0, 1, 0, -1, 1, 1, -1, -1];

// Seasonal temperature swing at a row: opposite hemispheres, stronger toward the poles.
let _sd = -1, _sv = 0;
function seasonDelta(y, d) {
  if (!C.seasons) return 0;
  const q = Math.floor(d); if (q !== _sd) { _sd = q; _sv = Math.cos((doyOf(d) - 196) / YEAR * 6.2832) * 15; }
  return _sv * -(y / W.h - .5) * 2 * C.seasonAmp;
}
const tileTemp = (i, d) => W.temp[i] + W.cl.dT + (d === undefined ? 0 : seasonDelta((i / W.w) | 0, d));

function classify(i) {
  const e = W.elev[i] - W.cl.sea, t = W.temp[i] + W.cl.dT, r = W.rain[i];
  if (e < 0) {
    if (t < -13) return W.flow[i] === 9 ? BIO.LAKE : BIO.ICE;
    if (W.flow[i] === 9) return BIO.LAKE;
    return e < -.16 ? BIO.DEEP : e < -.05 ? BIO.SEA : BIO.SHALLOW;
  }
  if (e > .33) return t < -9 || e > .42 ? BIO.PEAK : BIO.MOUNTAIN;
  if (e > .22) return t < -12 ? BIO.PEAK : BIO.HILLS;
  if (t < -11) return BIO.ICE;
  if (e < .012 && r < .75 && t > -2) return BIO.BEACH;
  if (t < -3) return BIO.TUNDRA;
  if (t < 4.5) return r > .33 ? BIO.TAIGA : BIO.TUNDRA;
  if (r > .78 && e < .06) return BIO.SWAMP;
  if (t < 18) return r > .52 ? BIO.FOREST : r > .28 ? BIO.GRASS : r > .17 ? BIO.SHRUB : BIO.DESERT;
  return r > .62 ? BIO.JUNGLE : r > .36 ? BIO.SAVANNA : r > .22 ? BIO.SHRUB : BIO.DESERT;
}

function blankWorld(w, h) {
  const n = w * h;
  return {
    v: 1, w, h, t: 0, seed: 1, name: '', elev: new Float32Array(n), temp: new Float32Array(n), rain: new Float32Array(n), biome: new Uint8Array(n),
    river: new Uint8Array(n), flow: new Uint8Array(n), fert: new Float32Array(n), veg: new Float32Array(n), tree: new Uint8Array(n),
    use: new Uint8Array(n), road: new Uint8Array(n), owner: new Int32Array(n).fill(-1), res: new Uint8Array(n), fx: new Uint8Array(n), fxT: new Uint8Array(n), fault: new Uint8Array(n),
    cl: { osc: 0, aero: 0, co2: 280, dT: 0, sea: .5, sea0: .5, ph: 0, emit: 0 },
    P: new Map(), S: [], N: [], herds: [], movers: [], wx: [], epi: [], wars: [], links: [], rel: {}, houses: [], cults: [], faiths: [], volcs: [],
    log: [], nid: { p: 1, h: 1, m: 1, e: 1, w: 1, l: 1, f: 1 }, era: 0, firsts: {}, vio: 0,
    st: { b: 0, d: 0, by: 0, dy: 0, cause: {}, causeY: {}, warDead: 0, wars: 0, peak: 0, series: [], every: 1, extinct: [], off: 0 },
  };
}

function generateWorld(cfg) {
  C = { ...defaults(), ...cfg };
  const seed = cfg.seed === undefined || cfg.seed === '' ? Math.floor(Math.random() * 1e9) : (/^\d+$/.test(String(cfg.seed)) ? +cfg.seed : strHash(cfg.seed));
  seedRng(seed);
  const [w, h] = SIZES[C.size] || SIZES.medium;
  W = blankWorld(w, h); W.seed = seed; W.t = MSTART[2] + .3;
  W.name = placeName(newLang());
  genTerrain(seed);
  for (let i = 0; i < w * h; i++) { const b = BIOMES[W.biome[i]]; W.tree[i] = b.tree * C.forest * 255 * clamp(.55 + vnoise((i % w) / 5, (i / w | 0) / 5, seed + 9) * .9, 0, 1); W.veg[i] = b.water ? .5 : .8; }
  seedOres(); labelLand(); seedWildlife();
  seedTribes(C.tribes);
  recount(); sampleStats();
  return W;
}

function genTerrain(seed) {
  const { w, h } = W, n = w * h, e = W.elev, asp = w / h;
  // Plates: their seams carry faults, volcanoes and mountain ranges.
  const plates = Array.from({ length: 8 + Math.round(w / 90) }, () => ({ x: rr(0, w), y: rr(0, h), up: rnd() }));
  const bend = Math.max(44, w * .2), raw = new Float32Array(n), f = 3.1 * C.scale, blank = C.land === 'plain' || C.land === 'ocean';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, nx = x / w * asp, ny = y / h;
    const wx = x + (fbm(nx * 4, ny * 4, seed + 50, 4) - .5) * bend, wy = y + (fbm(nx * 4, ny * 4, seed + 60, 4) - .5) * bend;
    let d1 = 1e9, d2 = 1e9, p1;
    for (const p of plates) { const d = Math.hypot(wx - p.x, wy - p.y); if (d < d1) { d2 = d1; d1 = d; p1 = p; } else if (d < d2) d2 = d; }
    const seam = clamp(1 - (d2 - d1) / 9, 0, 1);
    W.fault[i] = seam * 255;
    let v = fbm(nx * f, ny * f, seed, 4) + (fbm(nx * f * 7, ny * f * 7, seed + 77, 3) - .5) * .13 * C.coast;
    const ex = Math.min(x, w - 1 - x) / w, ey = Math.min(y, h - 1 - y) / h, edge = smooth(clamp(Math.min(ex * asp, ey) * 7, 0, 1));
    const cx = x / w - .5, cy = y / h - .5;
    let m;
    if (C.land === 'ring') m = .72 - Math.abs(Math.hypot(cx * 1.2, cy) - .3) * 2.6;
    else if (C.land === 'wild') m = (fbm(nx * 1.9, ny * 1.9, seed + 7, 3) - .5) * 2.2 + .5;
    else if (C.land === 'pangaea') m = .78 - Math.hypot(cx * 1.35, cy * 1.5) * 1.25;
    else if (C.land === 'archipelago') m = .33 + (fbm(nx * 8, ny * 8, seed + 7, 4) - .5) * 1.1;
    else if (C.land === 'inland') m = .68;
    else if (C.land === 'twin') m = .25 + Math.cos(cx * 12.566 + 3.1416) * .33;
    else m = .27 + p1.up * .28 + fbm(nx * 1.5, ny * 1.5, seed + 3, 2) * .2;
    v = v * .72 + m * .46;
    if (C.edgeSea && C.land !== 'inland') v = lerp(.12, v, edge);
    raw[i] = v; e[i] = seam;
  }
  // Normalising by quantile keeps the land share predictable for every land form.
  const sorted = Float32Array.from(raw).sort(), landShare = clamp(({ continents: .42, pangaea: .4, archipelago: .3, inland: .72, twin: .4, ring: .4, wild: ri(25, 60) / 100 }[C.land] || .4) + (.5 - C.sea0) * 1.2, .05, .95);
  const cut = sorted[Math.floor(n * (1 - landShare))], hi = sorted[n - 1], lo = sorted[0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, seam = e[i], v = raw[i];
    if (blank) { e[i] = C.land === 'plain' ? .535 + vnoise(x / 18, y / 18, seed) * .03 : .36; continue; }
    let z = v >= cut ? .5 + Math.pow((v - cut) / (hi - cut), 1.5) * .3 * C.relief : .5 - Math.pow((cut - v) / (cut - lo), .8) * .42;
    if (z > .5) {
      const ridge = 1 - Math.abs(fbm(x / 14, y / 14, seed + 21, 4) - .5) * 4, inland = clamp((z - .5) * 14, 0, 1);
      z += (clamp(seam * 1.3 - .25, 0, 1) * .36 + clamp(ridge - .62, 0, 1) * .3) * C.ranges * inland * C.relief * (.5 + .7 * vnoise(x / 20, y / 20, seed + 22));
    } else if (Math.min(x, y, w - 1 - x, h - 1 - y) > 6 && vnoise(x / 3.4, y / 3.4, seed + 5) > 1 - .17 * C.islands * (.35 + seam)) z = .505 + seam * .08 + hash(i, 8) * .02;
    e[i] = clamp(z, 0, 1);
  }
  W.cl.sea = W.cl.sea0 = .5;
  // Distance to water drives rainfall; mountains cast rain shadows along the prevailing wind.
  const dw = new Int16Array(n).fill(999), q = [];
  for (let i = 0; i < n; i++) if (e[i] < .5) { dw[i] = 0; q.push(i); }
  for (let k = 0; k < q.length; k++) { const i = q[k], x = i % w, y = i / w | 0; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = y + DY[d]; if (inMap(a, b)) { const j = b * w + a; if (dw[j] > dw[i] + 1) { dw[j] = dw[i] + 1; q.push(j); } } } }
  for (let y = 0; y < h; y++) {
    const lat = Math.abs(y / h - .5) * 2, wind = lat < .33 || lat > .75 ? 1 : -1;
    let shadow = 0;
    for (let k = 0; k < w; k++) {
      const x = wind > 0 ? k : w - 1 - k, i = y * w + x, up = Math.max(0, e[i] - .5);
      shadow = Math.max(shadow * .93, clamp(up * 2.6 - .35, 0, .6));
      W.temp[i] = 29 - (C.tempSpan ? 0 : 13) - Math.pow(lat, 1.5) * 47 * C.tempSpan - up * 34 + (fbm(x / 22, y / 22, seed + 31, 3) - .5) * 9 * C.variety + C.temp0;
      const belt = .58 + .32 * Math.cos(lat * 9.2) - (lat > .8 ? .1 : 0);
      W.rain[i] = clamp((belt * .62 + (fbm(x / 26, y / 26, seed + 41, 4) - .5) * .75 * C.variety + .195 - Math.min(dw[i], 30) * .007 - shadow * (up > .2 ? .2 : .8)) * C.rain0, .02, 1);
    }
  }
  genLakes(seed); genRivers();
  for (let i = 0; i < n; i++) W.biome[i] = classify(i);
  for (let i = 0; i < n; i++) W.fert[i] = baseFert(i);
  for (let k = 0; k < 400 && W.volcs.length < Math.round(n / 3000 * C.volcano); k++) { const i = ri(0, n - 1); if (W.fault[i] > 190 && e[i] > .56 && !W.volcs.some(v => dist(v.x, v.y, i % w, i / w | 0) < 9)) { W.volcs.push({ x: i % w, y: i / w | 0, last: 0 }); W.elev[i] = Math.max(e[i], .86); W.biome[i] = classify(i); } }
}

let _sn = null;
function soilNoise(i) { if (!_sn || _sn.length < W.w * W.h) { _sn = new Float32Array(W.w * W.h); for (let k = 0; k < _sn.length; k++) _sn[k] = .75 + hash(k, 5) * .5; } return _sn[i]; }
function baseFert(i) {
  const b = BIOMES[W.biome[i]]; if (b.water) return 0;
  return clamp(C.soil * b.fert * soilNoise(i) * (W.river[i] ? 1.45 : 1) + (W.river[i] && b.fert < .3 && W.biome[i] !== BIO.ICE && W.biome[i] < BIO.MOUNTAIN ? .4 : 0), 0, 1.5);
}

// Basins sunk just below sea level, away from the coast. Flow value 9 marks fresh water.
function genLakes(seed) {
  const { w, h } = W; let k = Math.round(w * h / 2600 * C.lakes);
  for (let a = 0; a < k * 30 && k > 0; a++) {
    const x = ri(5, w - 6), y = ri(5, h - 6), e = W.elev[y * w + x] - .5; if (e < .02 || e > .16) continue;
    const r = rr(1.2, 3.6) * (chance(.15) ? 1.8 : 1); let ok = true;
    for (let d = 0; d < 8 && ok; d++) ok = W.elev[tidx(x + DX[d] * (r + 2), y + DY[d] * (r + 2))] > .5;
    if (!ok) continue;
    for (let b = -7; b <= 7; b++) for (let c = -7; c <= 7; c++) if (inMap(x + c, y + b) && Math.hypot(c, b) < r * (.6 + vnoise((x + c) / 2.5, (y + b) / 2.5, seed + 90) * .8)) { const i = (y + b) * w + x + c; W.elev[i] = .48; W.flow[i] = 9; }
    k--;
  }
}

function genRivers() {
  const { w, h } = W, n = w * h, e = W.elev, acc = new Float32Array(n);
  W.river.fill(0); for (let i = 0; i < n; i++) if (W.flow[i] !== 9) W.flow[i] = 0;
  // Priority flood from the sea gives every land tile a downhill exit, so rivers never dead-end.
  const seen = new Uint8Array(n), order = [], buckets = Array.from({ length: 1001 }, () => []);
  for (let i = 0; i < n; i++) if (e[i] < .5) { seen[i] = 1; buckets[0].push(i); }
  for (let b = 0; b <= 1000; b++) for (let k = 0; k < buckets[b].length; k++) {
    const i = buckets[b][k], x = i % w, y = i / w | 0; order.push(i);
    for (let d = 0; d < 8; d++) { const a = x + DX[d], c = y + DY[d]; if (!inMap(a, c)) continue; const j = c * w + a; if (seen[j]) continue; seen[j] = 1; W.flow[j] = (d < 4 ? (d + 2) % 4 : 4 + (d - 2) % 4) + 1; buckets[clamp(Math.floor((e[j] - .5) * 2000 + hash(j, 3) * 6), b, 1000)].push(j); }
  }
  const need = 34 / Math.max(.05, C.rivers);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]; if (e[i] < .5) continue;
    acc[i] += W.rain[i] * 1.1; const f = W.flow[i]; if (!f) continue;
    const j = i + DX[f - 1] + DY[f - 1] * w; acc[j] += acc[i];
    if (C.rivers > 0 && acc[i] > need) W.river[i] = acc[i] > need * 9 ? 3 : acc[i] > need * 3 ? 2 : 1;
  }
}

function seedOres() {
  const n = W.w * W.h;
  const put = (k, t, test) => { k = Math.round(k * C.ores * n / 28672); for (let a = 0; a < k * 60 && k > 0; a++) { const i = ri(0, n - 1); if (!isWater(i) && !W.res[i] && test(i)) { W.res[i] = t; k--; } } };
  const e = i => W.elev[i] - .5, hilly = i => e(i) > .12;
  put(60, 1, hilly); put(46, 2, hilly); put(52, 3, i => e(i) > .08); put(20, 4, hilly); put(44, 5, i => e(i) > .04); put(34, 6, i => e(i) < .1); put(16, 7, i => e(i) > .08); put(20, 8, () => true);
}

// Connected land masses: bands on foot can only settle the one they stand on.
function labelLand() {
  const { w, h } = W, L = new Int16Array(w * h); let id = 0;
  W.lands = [0];
  for (let s = 0; s < w * h; s++) if (!L[s] && !isWater(s)) {
    L[s] = ++id; const q = [s];
    for (let k = 0; k < q.length; k++) { const x = q[k] % w, y = q[k] / w | 0; for (let d = 0; d < 8; d++) { const a = x + DX[d], b = y + DY[d]; if (inMap(a, b)) { const j = b * w + a; if (!L[j] && !isWater(j)) { L[j] = id; q.push(j); } } } }
    W.lands.push(q.length);
  }
  // Enclosed water becomes a lake, and a lake opened to the ocean becomes sea.
  const V = new Uint8Array(w * h), lim = Math.max(60, w * h * .012);
  for (let s = 0; s < w * h; s++) if (!V[s] && isWater(s)) {
    V[s] = 1; const q = [s]; let edge = false;
    for (let k = 0; k < q.length; k++) { const x = q[k] % w, y = q[k] / w | 0; if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = y + DY[d]; if (inMap(a, b)) { const j = b * w + a; if (!V[j] && isWater(j)) { V[j] = 1; q.push(j); } } } }
    const lake = !edge && q.length < lim ? 9 : 0;
    for (const i of q) if ((W.flow[i] === 9) !== !!lake) { W.flow[i] = lake; setBiome(i, classify(i)); }
  }
  W.land = L; W.landDirty = false;
}

// ---------- climate ----------
function climateMonth() {
  const c = W.cl;
  c.ph += 1 / 12;
  c.osc = C.climate ? (vnoise(c.ph / 260, 0, W.seed) - .5) * 5 + (vnoise(c.ph / 45, 5, W.seed) - .5) * 1.6 : c.osc * .98;
  c.aero *= .955; if (c.aero < .01) c.aero = 0;
  c.co2 += (C.warming ? c.emit / 12 : 0) - (c.co2 - 280) * .0012 / 12 * 10; c.co2 = clamp(c.co2, 180, 2000);
  const tgt = c.osc + (C.warming ? Math.log2(c.co2 / 280) * 3.2 * C.warmRate : 0) - c.aero + C.dTemp;
  c.dT += (tgt - c.dT) * .08;
  const sea = c.sea0 + (C.seaRise ? clamp(c.dT * .0016, -.03, .022) : 0);
  c.sea += (sea - c.sea) * .02;
}
// One twelfth of the map each month: vegetation, biome drift, tile effects and land use.
let _rowC = null;
function tilesMonth(m, y0 = 0, y1 = W.h) {
  const { w, h } = W; if (!_rowC || _rowC.w !== W) _rowC = { w: W, t: new Float32Array(h).fill(99), s: new Float32Array(h) };
  for (let y = m; y < y1; y += 12) { if (y < y0) continue;
    // Biomes are only reconsidered once the climate has moved noticeably since the last look.
    const moved = Math.abs(W.cl.dT - _rowC.t[y]) > .2 || Math.abs(W.cl.sea - _rowC.s[y]) > .0008; if (moved) { _rowC.t[y] = W.cl.dT; _rowC.s[y] = W.cl.sea; }
    tileRow(y, w, moved);
  }
}
function tileRow(y, w, moved) {
  for (let x = 0; x < w; x++) {
    const i = y * w + x; let nb = W.biome[i];
    if (moved) { const c = classify(i); if (c !== nb) setBiome(i, nb = c); }
    const b = BIOMES[nb], fx = W.fx[i];
    if (fx) { if (W.fxT[i] > 1) W.fxT[i]--; else if (fx !== FX.FIRE) { W.fx[i] = 0; if (fx === FX.ASH || fx === FX.LAVA || fx === FX.FLOOD) W.fert[i] = Math.min(1.5, W.fert[i] + .12); markTile(i); } }
    if (b.water) { W.veg[i] += (.6 - W.veg[i]) * .3; continue; }
    const g = fx === FX.LAVA || fx === FX.CRATER ? 0 : C.regrow * (fx ? .4 : 1);
    W.veg[i] = clamp(W.veg[i] + W.veg[i] * (1 - W.veg[i]) * .9 * g + .02 * g, .01, 1);
    W.fert[i] += (baseFert(i) - W.fert[i]) * .01;
    const wantT = W.use[i] === USE.FARM || W.use[i] === USE.URBAN || W.use[i] === USE.SOLAR ? 6 : W.use[i] === USE.PASTURE ? b.tree * 70 : Math.min(255, b.tree * C.forest * 255);
    const t = W.tree[i], nt = t + (wantT - t) * (wantT > t ? .035 * g : .25); W.tree[i] = clamp(nt + (wantT > t ? rnd() : 0), 0, 255);
    if (Math.abs(W.tree[i] - t) > 12) markTile(i);
  }
}
function setBiome(i, nb) {
  const was = BIOMES[W.biome[i]].water, is = BIOMES[nb].water;
  W.biome[i] = nb; markTile(i);
  if (!!was !== !!is) {
    W.landDirty = true;
    if (is) { W.use[i] = 0; W.road[i] = 0; W.tree[i] = 0; W.river[i] = 0; if (W.owner[i] >= 0) releaseTile(i); }
    else W.fert[i] = baseFert(i);
  }
}
function setFx(i, f, years) {
  if (isWater(i) && f !== FX.NONE) return;
  W.fx[i] = f; W.fxT[i] = clamp(Math.ceil(years), 1, 255); markTile(i);
  if (f === FX.LAVA || f === FX.CRATER || f === FX.BURNT) { W.tree[i] = 0; W.veg[i] = .03; }
}

// Renderer hook: the headless simulation replaces these with nothing.
let onTile = null, onOwner = null, onFx = null;
const markTile = i => { if (onTile) onTile(i); };
const fxAt = (kind, x, y, pow) => { if (onFx) onFx(kind, x, y, pow); };

// ---------- path finding ----------
// A* used for roads and sea lanes only; travelling groups move in straight lines.
const _pf = { n: 0 };
function findPath(ax, ay, bx, by, sea, maxNodes = 5000) {
  const { w, h } = W, n = w * h;
  if (_pf.n !== n) Object.assign(_pf, { n, g: new Float32Array(n), from: new Int32Array(n), mark: new Int32Array(n), run: 0 });
  const run = ++_pf.run, { g, from, mark } = _pf, s = ay * w + ax, t = by * w + bx, hi = [], hk = [];
  const push = (i, k) => { let c = hi.length; hi.push(i); hk.push(k); while (c) { const p = (c - 1) >> 1; if (hk[p] <= k) break; hi[c] = hi[p]; hk[c] = hk[p]; c = p; } hi[c] = i; hk[c] = k; };
  const pop = () => { const r = hi[0], i = hi.pop(), k = hk.pop(), L = hi.length; if (L) { let c = 0; for (;;) { let d = 2 * c + 1; if (d >= L) break; if (d + 1 < L && hk[d + 1] < hk[d]) d++; if (hk[d] >= k) break; hi[c] = hi[d]; hk[c] = hk[d]; c = d; } hi[c] = i; hk[c] = k; } return r; };
  g[s] = 0; mark[s] = run; from[s] = -1; push(s, 0);
  let cnt = 0;
  while (hi.length && cnt++ < maxNodes) {
    const i = pop(); if (i === t) { const p = []; for (let c = t; c !== -1; c = from[c]) p.push(c); return p.reverse(); }
    const x = i % w, y = i / w | 0;
    for (let d = 0; d < 8; d++) {
      const a = x + DX[d], b = y + DY[d]; if (!inMap(a, b)) continue;
      const j = b * w + a, wa = isWater(j); let c;
      if (sea) { if (!wa && j !== t) continue; c = 1; } else { if (wa || W.biome[j] === BIO.PEAK) continue; c = BIOMES[W.biome[j]].move + (W.river[j] ? .8 : 0); if (W.road[j]) c *= .45; }
      const ng = g[i] + c * (d > 3 ? 1.414 : 1);
      if (mark[j] !== run || ng < g[j]) { mark[j] = run; g[j] = ng; from[j] = i; push(j, ng + Math.hypot(a - bx, b - by) * (sea ? 1 : .6)); }
    }
  }
  return null;
}
function waterOnLine(ax, ay, bx, by) { const n = Math.ceil(dist(ax, ay, bx, by)); let c = 0; for (let k = 1; k < n; k++) if (isWater(tidx(lerp(ax, bx, k / n), lerp(ay, by, k / n)))) c++; return c; }
