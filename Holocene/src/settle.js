'use strict';
// Settlements: food, growth, territory, buildings, roads, migration, culture and faith.

const liveTowns = () => W.S.filter(s => !s.dead);
const mainFaith = s => { let b = 0, v = .12; for (const k in s.rel) if (s.rel[k] > v) { v = s.rel[k]; b = +k; } return b; };
const townSize = s => s.camp ? 'Camp' : s.pop < 250 ? 'Hamlet' : s.pop < 1500 ? 'Village' : s.pop < 12000 ? 'Town' : s.pop < 250000 ? 'City' : s.pop < 3e6 ? 'Metropolis' : 'Megacity';

function newTown(x, y, nId, g) {
  const n = nation(nId), L = cult(g.cult).lang, s = {
    id: W.S.length, name: placeName(L), x, y, n: nId, c: new Array(36).fill(0), ids: [], tiles: [], lin: {}, cult: g.cult, rel: { ...g.rel }, sk: g.sk || 2, gm: g.gm, anc: [], min: {},
    pop: 0, food: 0, fr: 1.1, wealth: 1, infra: .1, un: 10, grief: {}, b: [], rev: 0, live: {}, nb: [], t0: W.t, camp: n.era === 0, wx: 1, mm: 1, tfr: 5, by: 0, dy: 0, ly: [0, 0], quota: 200, urban: 0, port: false, epi: {}, imm: {}, hist: [],
  };
  W.S.push(s); addPeople(s, g, null); s.lin = { ...g.lin };
  for (const id of s.ids) life(person(id), `Settled at ${s.name}`);
  claim(s, y * W.w + x); for (let d = 0; d < 8; d++) if (inMap(x + DX[d], y + DY[d])) { const i = (y + DY[d]) * W.w + x + DX[d]; if (W.owner[i] < 0 && !isWater(i)) claim(s, i); }
  s.port = coastal(x, y); s.food = s.pop * .4; updateBuildings(s, n); if (n.cap < 0) n.cap = s.id;
  return s;
}
function coastal(x, y) { for (let d = 0; d < 8; d++) for (let k = 1; k < 3; k++) { const a = x + DX[d] * k, b = y + DY[d] * k; if (inMap(a, b) && isWater(b * W.w + a)) return true; } return false; }
function claim(s, i) { const o = W.owner[i]; if (o === s.id) return; if (o >= 0) releaseTile(i); W.owner[i] = s.id; s.tiles.push(i); if (onOwner) onOwner(i); }
function releaseTile(i) { const o = W.owner[i]; if (o < 0) return; const s = W.S[o], k = s.tiles.indexOf(i); if (k >= 0) s.tiles.splice(k, 1); W.owner[i] = -1; if (W.use[i]) { W.use[i] = 0; markTile(i); } if (onOwner) onOwner(i); }
function endTown(s, why) {
  if (s.dead) return; s.dead = true; s.deadT = W.t; s.why = why;
  for (const i of s.tiles.slice()) releaseTile(i);
  for (const id of s.ids.slice()) kill(person(id), 'dis'); s.ids = []; s.c.fill(0); s.pop = 0; s.rev++;
  W.links = W.links.filter(l => l.a !== s.id && l.b !== s.id);
  const n = nation(s.n); if (n && !n.dead) { const left = W.S.filter(t => !t.dead && t.n === n.id); if (!left.length) endNation(n, why); else if (n.cap === s.id) moveCapital(n, left); }
  logEv('town', `${s.name} ${why}`, { s: s.id }, s.peak > 2000 ? 3 : 1);
}

// ---------- founding ----------
function siteScore(i) {
  if (isWater(i) || W.owner[i] >= 0 || W.fx[i] === FX.LAVA || W.fx[i] === FX.RAD) return -1; const b = W.biome[i]; if (b >= BIO.MOUNTAIN || b === BIO.ICE) return -1;
  const x = i % W.w, y = i / W.w | 0; let v = (W.fert[i] * 2 + BIOMES[b].wild) * (.6 + W.veg[i] * .4);
  for (let d = 0; d < 8; d++) { const a = x + DX[d] * 2, c = y + DY[d] * 2; if (!inMap(a, c)) continue; const j = c * W.w + a; v += W.fert[j] * .35 + (isWater(j) ? .18 : 0) + (W.river[j] ? .22 : 0) + (W.res[j] ? .15 : 0); }
  return v + (W.river[i] ? .5 : 0);
}
function farFromTowns(x, y, min) { for (const s of W.S) if (!s.dead && Math.abs(s.x - x) < min && Math.abs(s.y - y) < min && dist(s.x, s.y, x, y) < min) return false; return true; }
function findSite(x, y, rad, naval, gap = 6, tries = 34, frontier = 0) {
  const home = W.land[tidx(x, y)]; let best = -1, bv = .9;
  for (let k = 0; k < tries; k++) {
    const a = rnd() * 6.283, r = gap + rnd() * rad, tx = Math.round(x + Math.cos(a) * r), ty = Math.round(y + Math.sin(a) * r); if (!inMap(tx, ty)) continue;
    const i = ty * W.w + tx, sc = siteScore(i); if (sc < 0) continue; if (W.land[i] !== home && (naval < 1 || waterOnLine(x, y, tx, ty) > naval * 9)) continue;
    // Colonists favour open country: land no town works, a fair way from every neighbour.
    let v = sc - r / rad * .8; if (frontier && v > bv - .7) { let d = 1e9; for (const t of W.S) if (!t.dead) d = Math.min(d, (t.x - tx) ** 2 + (t.y - ty) ** 2); v += W.owner[i] < 0 ? .25 + clamp((Math.sqrt(d) - gap) / 9, 0, 1) * .45 : -.3; } if (v > bv && farFromTowns(tx, ty, gap)) { bv = v; best = i; }
  }
  return best;
}
function seedTribes(k) {
  const spots = [];
  for (let t = 0; t < k; t++) {
    let best = -1, bv = -1e9; for (let a = 0; a < 400; a++) { const i = ri(0, W.w * W.h - 1), sc = siteScore(i); if (sc < 0 || tileTemp(i) < 4) continue; if (W.lands[W.land[i]] < 60 && a < 300) continue; const x = i % W.w, y = i / W.w | 0; let d = 60; for (const s of spots) d = Math.min(d, dist(x, y, s[0], s[1])); const v = sc + Math.min(d, 40) * .12; if (v > bv) { bv = v; best = i; } }
    if (best < 0) break; spots.push([best % W.w, best / W.w | 0]); spawnTribe(best % W.w, best / W.w | 0, C.founders);
  }
}
// Founders arrive as families; each founding couple starts a house that later generations descend from.
function spawnTribe(x, y, count) {
  const L = newLang(), cu = newCulture(L, 0), n = newNation(cu.id, null), lat = Math.abs(y / W.h - .5) * 2;
  const skin = clamp(4.4 - lat * 5 + gauss() * .5, 0, 5), g = { c: new Array(36).fill(0), ids: [], lin: {}, cult: cu.id, rel: {}, sk: skin, anc: [], pop: count };
  const s = newTown(x, y, n.id, { ...g, pop: 0 }); let left = count;
  const mk = (sex, age, o = {}) => { const p = newPerson({ x: sex, bd: W.t - age * YEAR, s: s.id, g: o.g || randGenes(), sk: clamp(skin + gauss() * .4, 0, 5), hr: ri(0, 4), cu: cu.id, lin: {}, h: 0, ...o }); p.founder = 1; s.ids.push(p.id); life(p, `One of the founders of ${s.name}`); if (age >= 16) giveJob(p, s); return p; };
  while (left > 0) {
    const a = mk(0, rr(18, 34)); left--; const h = { id: W.houses.length, n: a.sn, fo: a.id, tribe: s.name, col: freshColor(new Set(W.houses.slice(-20).map(q => q.col))), t: W.t }; W.houses.push(h); a.h = h.id; a.lin = { [h.id]: 1 };
    if (left > 0) { const b = mk(1, rr(17, 30)); left--; b.h = h.id; b.lin = { [h.id]: 1 }; a.sp = b.id; b.sp = a.id;
      let k = Math.min(left, ri(0, 2)); while (k-- > 0) { const c = mk(chance(.5) ? 1 : 0, rr(0, 12), { fa: a.id, mo: b.id, sn: a.sn, g: mixGenes(a, b), h: h.id, lin: { [h.id]: 1 }, gen: 0 }); a.kids.push(c.id); b.kids.push(c.id); left--; } }
  }
  s.pop = popOf(s); s.food = s.pop * .4; traitsOfTown(s); s.lin = {}; for (const id of s.ids) { const p = person(id); s.lin[p.h] = (s.lin[p.h] || 0) + 1 / s.pop; }
  n.tech.fire = 1; n.tech.stone = 1; techEffects(n); const later = +C.era0 && yearOf(W.t) < 2; if (later) laterStart(n, s, +C.era0); succession(n, null, 'founding'); for (let k = 0; k < (later ? 12 : 1); k++) updateBuildings(s, n);
  logEv('town', `${count} people gather at ${s.name}: the ${cu.n} begin their history`, { s: s.id, n: n.id }, 3);
  return s;
}

// Gives a founding people the knowledge, numbers and institutions of a later age.
function laterStart(n, s, e) {
  for (const t of TECHS) if (t.era < e || t === ERA_TECHS[e][0]) { n.tech[t.id] = 1; W.firsts['tech_' + t.id] = 1; } for (let k = 1; k <= e; k++) W.firsts['era' + k] = 1; techEffects(n); resUse(n); n.lit = clamp(n.fx.lit * .5, .02, .9);
  const k = ERAS[e].split * 1.6, age = [.14, .12, .11, .1, .09, .08, .07, .06, .055, .045, .04, .03, .025, .02, .012, .006, .004, .003]; for (let b = 0; b < 18; b++) { s.c[b] = k * age[b] / 2; s.c[18 + b] = k * age[b] / 2; } s.camp = false; s.pop = popOf(s); s.food = s.pop * .5; n.pop = s.pop; for (let q = 0; q < 12; q++) growTerritory(s, n);
  let f = 0; for (const i of s.tiles) if (W.fert[i] > .25 && f < s.tiles.length * .6 && d2(s, i) > 1) { W.use[i] = USE.FARM; f++; } n.gov = e < 2 ? 'chiefdom' : e < 4 ? 'monarchy' : e === 4 ? 'feudal' : e === 5 ? 'monarchy' : pick(['constit', 'democracy', 'dictator', 'commune', 'democracy']); newFlag(n);
}

// ---------- the settlement year ----------
function townYear(s) {
  const n = nation(s.n); if (!n || s.dead) return; const e = n.era, ER = ERAS[e];
  s.pop = popOf(s); s.ly = [s.by, s.dy]; s.by = s.dy = 0;
  if (s.pop < 1.5) { endTown(s, 'is abandoned'); return; }
  if (isWater(s.y * W.w + s.x)) { flee(s, 'is swallowed by the water'); return; }
  s.peak = Math.max(s.peak || 0, s.pop);
  // Land and food
  let farm = 0, wild = 0, farms = 0, past = 0, rad = 0, coast = 0, ore = {}; const yld = n.yield;
  for (const i of s.tiles) {
    const u = W.use[i], f = W.fx[i]; if (f === FX.RAD) rad++; if (f && f !== FX.ASH && f !== FX.RUBBLE) continue;
    if (u === USE.FARM) { farm += W.fert[i] * (.6 + .4 * W.veg[i]); farms++; } else { wild += BIOMES[W.biome[i]].wild * W.veg[i]; if (u === USE.PASTURE) past++; }
    if (W.res[i]) ore[W.res[i]] = (ore[W.res[i]] || 0) + 1;
  }
  if (s.port) coast = 3 + (n.fx.naval > 0 ? 3 : 0) + n.fx.naval * 2;
  let live = 0; if (C.domestic) live = livestockYear(s, n, past);
  const K = (farm * yld + wild * 11 * (1 + n.fx.food * .1) + coast * Math.max(8, yld * .1) + live) * 2.2 * C.capacity * clamp(s.wx, .15, 1.35) * rr(.92, 1.08);
  const work = s.pop * .58, hunt = C.hunting ? huntYear(s, n) : 0;
  let food = Math.min(K * (1 - Math.exp(-work * n.lab / Math.max(K, .01))), s.pop * 1.4) + hunt;
  s.wx = 1;
  const need = s.pop, eff = C.trade ? clamp(.1 + n.fx.tr * .75, .1, .95) : 0;
  if (food > need * 1.06) { const sp = (food - need * 1.06) * eff * .9; n.pool += sp; food -= sp; }
  else if (food < need * 1.05 && eff) { const want = need * 1.05 - food, got = Math.min(want * eff, n.pool); n.pool -= got; food += got; if (got < want && e > 2 && !n.atWar) { const im = Math.min((want - got) * eff * .7, W.pool || 0); W.pool -= im; food += im; } }
  s.food += food - need; const room = need * (.25 + Math.min(e, 6) * .12); if (s.food > room) s.food = room;
  let fr = food / need; if (s.food < 0) s.food = 0; else if (fr < 1) { const use = Math.min(s.food, (1 - fr) * need); fr += use / need; }
  s.fr = lerp(s.fr, fr, .6); s.K = K / 2.4; s.urban = clamp(1 - need * 1.1 / (work * n.lab), 0, .97);
  if (s.fr < .72 && s.pop > 60 && !(s.fam > W.t)) { s.fam = W.t + 4 * YEAR; logEv('hunger', `Famine in ${s.name}`, { s: s.id }, s.pop > 5e3 ? 2 : 1); }
  // Health and family size
  const crowd = s.pop > 3000 ? 1 + .28 * clamp(Math.log10(s.pop / 3000), 0, 2) * clamp(1 - n.fx.med * .6, 0, 1) : 1, cold = clamp((-2 - tileTemp(s.y * W.w + s.x) - n.fx.cold - e * 2) * .03, 0, .5);
  s.mm = (s.fr < .92 ? 1 + (.92 - s.fr) * 4.5 : 1) * crowd * (1 + cold) * (1 + rad / Math.max(6, s.tiles.length) * 3) * (s.curse > W.t ? 1.8 : 1) * (s.blessed > W.t ? .6 : 1) * (1 - ten(s, 'med'));
  const dev = C.transition ? clamp((n.lit - .32) * 1.5 + s.urban * .25, 0, 1) : 0;
  s.tfr = 4.9 * C.birthRate * clamp(.1 + .9 * (s.fr - .55) / .5, .08, 1.06)  * (1 + ten(s, 'fert')) * (s.blessed > W.t ? 1.3 : 1) * (s.curse > W.t ? .6 : 1);
  // Developed societies settle near the number of children that replaces the parents.
  if (dev) s.tfr = lerp(s.tfr, Math.min(s.tfr, (n.era > 8 ? 2.28 : 2.02) * C.birthRate * (1 + ten(s, 'fert')) * clamp(s.fr, .3, 1.05) * (.93 + cult(s.cult).v.trad * .14)), clamp(dev * .9 - n.fx.fert * .5, 0, 1));
  cohortYear(s, n); s.pop = popOf(s);
  // Economy
  if (C.economy) {
    let rb = 0; for (const r in ore) if (r < 2 || n.resUse[r]) rb += .07 * Math.min(3, ore[r]); s.ore = ore;
    const base = [1, 1.3, 2, 3, 3.7, 5.2, 13, 38, 74, 210][e], tr = C.trade ? Math.min(.5, s.nb.length * .07) * (1 + n.fx.tr) : 0;
    const w = base * C.prod * (.55 + n.stab / 160) * (1 + rb) * (1 + tr) * (1 + n.fx.prod * .08) * (.7 + s.urban * .6) * (n.cyc || 1) * clamp(s.fr, .4, 1.1) * (s.wonder ? 1.1 : 1); s.wealth = lerp(s.wealth, w, .2);
  }
  s.infra = clamp(s.infra + (.02 + n.stab * .0004) * (1 - s.infra) - .01, 0, 1);
  // Land use, buildings, people
  landUse(s, n, need, farm, farms, yld); growTerritory(s, n); updateBuildings(s, n); traitsOfTown(s); refillTracked(s); faithYear(s, n); cultureTown(s, n);
  s.hist.push(Math.round(s.pop)); if (s.hist.length > 120) s.hist = s.hist.filter((_, i) => i % 2 === 0);
  if (s.camp && e >= 1) { s.camp = false; s.rev++; first('village', `${s.name} becomes the first permanent village`, { s: s.id }); }
  if (s.camp && (s.fr < .9 || chance(.05))) moveCamp(s);
  if (C.migrate) { migration(s, n); settlers(s, n, ER); }
  if (s.nb.length < 3 && e >= 1) tryLink(s, n);
  for (const [k, t] of [[1e4, 'ten thousand'], [1e5, 'a hundred thousand'], [1e6, 'a million'], [1e7, 'ten million']]) if (s.pop > k) first('pop' + k, `${s.name} is the first city of ${t} people`, { s: s.id });
}
const ten = (s, k) => { let v = 0; for (const f in s.rel) { const F = W.faiths[f]; if (F && s.rel[f] > .1) for (const t of F.ten) v += (TENETS[t][1][k] || 0) * s.rel[f]; } return v; };

function landUse(s, n, need, farm, farms, yld) {
  if (n.era < 1) return; const e = n.era, maxU = Math.min(s.tiles.length * .35, e < 2 ? 0 : Math.sqrt(s.b.length) * (e > 5 ? .95 : .65));
  // Farmland follows demand; the land nearest the town is broken first.
  const want = need * 1.15 / (2.2 * C.capacity * .42), have = farm * yld; let add = have < want ? 3 : 0, drop = have > want * 1.5 && farms > 3 ? 2 : 0, pastW = Math.ceil(Object.values(s.live).reduce((a, b) => a + b, 0) / 60), pastN = 0, mines = 0;
  for (const i of s.tiles) if (W.use[i] === USE.PASTURE) pastN++;
  const order = s.tiles.slice().sort((a, b) => d2(s, a) - d2(s, b)); let u = 0;
  for (const i of order) {
    const was = W.use[i]; let v = was; const bio = W.biome[i], flat = bio !== BIO.MOUNTAIN && bio !== BIO.PEAK;
    if (u < maxU && flat) { v = USE.URBAN; u++; } else if (was === USE.URBAN) v = 0;
    else if (W.res[i] && n.resUse[W.res[i]] && was !== USE.MINE && mines < 3) v = USE.MINE;
    else if (add > 0 && !was && flat && W.fert[i] > .22 && !W.fx[i]) { v = USE.FARM; add--; }
    else if (pastN < pastW && !was && W.fert[i] > .1 && flat) { v = USE.PASTURE; pastN++; }
    else if (e >= 8 && has(n, 'solar') && !was && W.fert[i] < .2 && flat && chance(.05)) v = USE.SOLAR;
    if (v === USE.MINE) mines++;
    if (v !== was) { W.use[i] = v; markTile(i); }
  }
  for (let k = order.length - 1; k >= 0 && drop > 0; k--) if (W.use[order[k]] === USE.FARM) { W.use[order[k]] = 0; markTile(order[k]); drop--; }
}
const d2 = (s, i) => { const x = i % W.w - s.x, y = (i / W.w | 0) - s.y; return x * x + y * y; };
function growTerritory(s, n) {
  const e = n.era, lim = Math.min(ERAS[e].area, 9 + s.pop / (e < 1 ? 7 : n.yield * .33)); let add = s.tiles.length < lim ? Math.min(Math.round(5 + 3 * C.expansion), Math.ceil((lim - s.tiles.length) / 3)) : 0;
  if (!add) return; const c = new Map();
  for (const i of s.tiles) { const x = i % W.w, y = i / W.w | 0; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = y + DY[d]; if (!inMap(a, b)) continue; const j = b * W.w + a; if (W.owner[j] === s.id || isWater(j) || c.has(j)) continue;
    const o = W.owner[j]; if (o >= 0) { const os = W.S[o]; if (os.n === s.n ? os.tiles.length < 30 : !C.conquest || n.str * Math.sqrt(s.pop) < 2.5 * nation(os.n).str * Math.sqrt(os.pop) || !chance(.06)) continue; if (d2(os, j) < 6) continue; if (os.n !== s.n) { const r = relOf(s.n, os.n); if (r) r.ten = Math.min(100, r.ten + 1.5); } }
    // Mountains and thick wilderness slow expansion, so natural borders emerge.
    c.set(j, W.fert[j] + BIOMES[W.biome[j]].wild * .5 + (W.res[j] ? .8 : 0) + (W.river[j] ? .2 : 0) - Math.sqrt(d2(s, j)) * .14 - BIOMES[W.biome[j]].move * .12 + rnd() * .2); } }
  for (const [j] of [...c].sort((a, b) => b[1] - a[1]).slice(0, add)) claim(s, j);
}

// ---------- buildings ----------
// Each building is [dx, dy, type, era, variant, condition], offset in pixels from the centre.
// Types: 0 dwelling, 1 larger building, 2 landmark, 3 works.
// Building positions are in building pixels; the map shows them at this fraction of a land pixel.
const BS = .26;
function updateBuildings(s, n) {
  const e = n.era, want = clamp(Math.round(1.9 * Math.pow(Math.max(s.pop, 1), .34)), 1, 260); let ch = false, k = 0;
  let add = Math.min(want - s.b.length, s.b.length < 5 ? 5 : 8);
  while (add-- > 0) { const p = plot(s, s.b.length); if (!p) break; const i = s.b.length, t = i === 0 && e > 0 ? 2 : i % 11 === 7 && e > 1 ? 2 : i % 7 === 3 && e > 4 ? 3 : i % 3 === 1 && e > 1 ? 1 : 0; s.b.push([p[0], p[1], t, e, ri(0, 3), 1]); ch = true; }
  while (s.b.length > want + 3 && s.b.length > 1) { s.b.pop(); ch = true; if (++k > 3) break; }
  for (let a = Math.ceil(s.b.length * .08); a > 0 && s.b.length; a--) { const i = ri(0, s.b.length - 1), b = s.b[i]; if (b[5] < 1) { b[5] = Math.min(1, b[5] + .5 + s.fr * .2); ch = true; } else if (b[3] < e && !(b[2] === 2 && b[3] >= 2 && hash(s.id, i) < .6)) { b[3] = e; b[4] = ri(0, 3); if (i === 0) b[2] = 2; else if (e > 1 && b[2] === 0 && hash(i, s.id) < .3) b[2] = 1; ch = true; } }
  if (ch) { s.b.sort((a, b) => a[1] - b[1]); s.rev++; }
}
function plot(s, i) {
  for (let k = 0; k < 24; k++) {
    const q = i + k * 1.7, r = q === 0 ? 0 : 7 + 6.2 * Math.sqrt(q), a = q * 2.39996 + s.id, x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r * .8);
    const tx = s.x + Math.floor((x * BS + 4) / 8), ty = s.y + Math.floor((y * BS + 4) / 8); if (!inMap(tx, ty) || isWater(ty * W.w + tx) || W.biome[ty * W.w + tx] >= BIO.MOUNTAIN) continue;
    if (s.b.some(b => Math.abs(b[0] - x) < 8 && Math.abs(b[1] - y) < 7)) continue; return [x, y];
  }
  return null;
}
function damageTown(s, f) { let ch = false; for (const b of s.b) if (chance(f)) { b[5] = clamp(b[5] - rr(.4, 1), 0, 1); ch = true; } s.infra *= 1 - f * .6; s.food *= 1 - f * .5; if (ch) s.rev++; }

// ---------- movement ----------
function moveCamp(s) {
  const t = findSite(s.x, s.y, 9, 0, 3, 30); if (t < 0) return; for (const i of s.tiles.slice()) releaseTile(i);
  s.x = t % W.w; s.y = t / W.w | 0; claim(s, t); s.b = []; s.port = coastal(s.x, s.y); for (let k = 0; k < 3; k++) growTerritory(s, nation(s.n)); updateBuildings(s, nation(s.n)); s.moves = (s.moves || 0) + 1;
}
const attract = s => s.fr * 1.2 + Math.log10(1 + s.wealth) * .5 - s.un * .008 - (s.siege ? 1 : 0) - (s.K ? clamp(s.pop / s.K - 1, 0, 1) * .3 : 0) + (s.urban || 0) * .3;
function migration(s, n) {
  let best = null, bv = attract(s) + .12; for (const id of s.nb) { const t = town(id); if (!t || t.dead) continue; if (t.n !== s.n && (atWar(s.n, t.n) || nation(t.n).pol.open < .35)) continue; const v = attract(t) - (t.n !== s.n ? .15 : 0); if (v > bv) { bv = v; best = t; } }
  if (!best) return; const f = clamp((bv - attract(s)) * .035 * C.migRate, 0, .12); if (s.pop * f < 1 || s.pop < 30) return;
  const g = takePeople(s, f, true); if (!g.pop) return; addPeople(best, g, `Moved to ${best.name}`);
}
function settlers(s, n, ER) {
  const towns = W.nTowns || 0; if (towns >= C.maxTowns * Math.min(1, .6 + n.era * .1) || C.expansion <= 0 || s.siege || s.pop < ER.split * rr(.5, 1.1) / Math.sqrt(clamp(C.expansion, .5, 2))) return;
  const press = clamp(1.25 - s.fr, 0, .6) + clamp(s.pop / (s.K || 1) - .7, 0, 1) * .3, p = (.05 + press * .35) * C.migRate * C.expansion; if (!chance(p)) return;
  const spot = findSite(s.x, s.y, ER.rad, n.fx.naval, 6, 60, 1); if (spot < 0) return;
  const g = takePeople(s, clamp(ER.split * rr(.3, .45) / s.pop, .04, .45), true); if (g.pop < 6) { addPeople(s, g); return; }
  sendGroup('settlers', s, spot % W.w, spot / W.w | 0, g, {});
}
function sendGroup(kind, s, x, y, g, o) { const m = { id: W.nid.m++, k: kind, n: s.n, from: s.id, x: s.x + .01, y: s.y, tx: x, ty: y, g, t0: W.t, sp: ERAS[nation(s.n).era].speed * .55, ...o }; W.movers.push(m); return m; }
function arriveSettlers(m) {
  const o = nation(m.n), i = m.ty * W.w + m.tx, x = m.tx, y = m.ty;
  if (m.k === 'refugees' || siteScore(i) < 0 || !farFromTowns(x, y, 4) || !o || o.dead) {
    let b = null, bd = 1e9; for (const t of W.S) if (!t.dead && !atWar(t.n, m.n)) { const d = dist(x, y, t.x, t.y) + (t.n !== m.n ? 8 : 0); if (d < bd) { bd = d; b = t; } }
    if (b) { addPeople(b, m.g, `Found refuge in ${b.name}`); return; } if (siteScore(i) < 0) { lostGroup(m, 'hunger'); return; }
  }
  let nid = m.n; const par = town(m.from), far = dist(x, y, par.x, par.y), sea = W.land[i] !== W.land[tidx(par.x, par.y)];
  // Small early groups drift apart into peoples of their own; later colonies stay with the state.
  if (!o || o.dead || (W.nNations < C.maxNations * Math.min(1, .45 + W.era * .11) && chance(o.era === 0 ? .5 : o.era === 1 ? .2 : o.era < 5 && sea ? .2 : far > ERAS[o.era].rad * .9 ? .1 : .015))) { const nn = newNation(m.g.cult, o); nid = nn.id; }
  const s = newTown(x, y, nid, m.g), n = nation(nid); if (nid !== m.n) { succession(n, null, 'founding'); logEv('nation', `${n.n} breaks away from ${o.n} to live at ${s.name}`, { s: s.id, n: nid }, 2); } else logEv('town', `Settlers from ${par.name} found ${s.name}`, { s: s.id }, 1);
  if (sea) first('sea', `${s.name} is the first settlement founded across the water`, { s: s.id });
}
function lostGroup(m, cause) { const s = { ...m.g, n: m.n, by: 0, dy: 0 }; for (const id of m.g.ids.slice()) { const p = person(id); if (p && p.dd === undefined) { countDeaths(s, 1, cause); p.dd = W.t; p.dc = cause; life(p, `Died of ${CAUSE[cause]} on the road`); if (p.rule !== undefined) { const n = nation(p.rule); delete p.rule; n.ld = 0; succession(n, p, cause); } } } countDeaths(s, m.g.c.reduce((a, b) => a + b, 0), cause); }
function flee(s, why) { const t = findSite(s.x, s.y, 25, 3, 3, 120); if (t >= 0 && s.pop > 3) { const g = takePeople(s, 1, false); for (const id of s.ids.slice()) { g.ids.push(id); person(id).s = -1; } s.ids = []; g.pop = popOf(g); s.c.fill(0); sendGroup('refugees', s, t % W.w, t / W.w | 0, g, {}); } endTown(s, why); }
function refugees(s, f) { if (s.pop < 40 || !C.migrate) return; let b = null, bd = 60; for (const t of W.S) if (!t.dead && t.id !== s.id && !atWar(t.n, s.n) && !t.siege) { const d = dist(s.x, s.y, t.x, t.y) * (t.n === s.n ? .7 : 1); if (d < bd) { bd = d; b = t; } } if (!b) return; const g = takePeople(s, f, false); if (g.pop >= 1) sendGroup('refugees', s, b.x, b.y, g, {}); }

// ---------- roads and sea lanes ----------
function tryLink(s, n) {
  if (!chance(.5)) return; s.no = s.no || {}; let b = null, bd = Math.min(30, ERAS[n.era].rad + 3);
  for (const t of W.S) { if (t.dead || t.id === s.id || s.nb.includes(t.id) || s.no[t.id] > W.t || atWar(s.n, t.n)) continue; const d = dist(s.x, s.y, t.x, t.y) + (t.n !== s.n ? 4 : 0); if (d < bd) { bd = d; b = t; } }
  if (!b) return; const sameLand = W.land && W.land[tidx(s.x, s.y)] === W.land[tidx(b.x, b.y)]; let p = sameLand ? findPath(s.x, s.y, b.x, b.y, false, 2500) : null, sea = false;
  if (p && p.length > bd * 2.6) p = null;
  if (!p && n.fx.naval > 1 && s.port && b.port) { const a = shore(s), c = shore(b); if (a >= 0 && c >= 0) { p = findPath(a % W.w, a / W.w | 0, c % W.w, c / W.w | 0, true, 4000); sea = true; } }
  if (!p) { s.no[b.id] = W.t + 30 * YEAR; return; }
  W.links.push({ id: W.nid.l++, a: s.id, b: b.id, p, sea, t: W.t }); s.nb.push(b.id); b.nb.push(s.id); paintRoads();
}
function shore(s) { for (let r = 1; r < 4; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (inMap(s.x + x, s.y + y)) { const i = (s.y + y) * W.w + s.x + x; if (isWater(i)) return i; } return -1; }
const roadLevel = e => e < 3 ? 1 : e < 6 ? 2 : e < 7 ? 3 : e < 9 ? 4 : 5;
function paintRoads() {
  const r = new Uint8Array(W.w * W.h);
  for (const l of W.links) if (!l.sea) { const v = roadLevel(Math.min(nation(town(l.a).n).era, nation(town(l.b).n).era)); for (const i of l.p) r[i] = Math.max(r[i], v); }
  for (let i = 0; i < r.length; i++) if (r[i] !== W.road[i]) { W.road[i] = r[i]; markTile(i); }
}
// Geography can cut a route: a new sea floods a road, raised land closes a strait.
function linksYear() {
  const cut = W.links.filter(l => { const a = town(l.a), b = town(l.b); if (a.dead || b.dead) return true; if (l.p.some(i => isWater(i) !== l.sea && i !== l.p[l.p.length - 1] && !(l.sea && W.biome[i] === BIO.ICE))) { logEv('trade', `The ${l.sea ? 'sea lane' : 'road'} between ${a.name} and ${b.name} is cut`, { s: a.id }, 2); delete (a.no || {})[b.id]; return true; } return false; });
  if (cut.length) { const c = new Set(cut); W.links = W.links.filter(l => !c.has(l)); }
  for (const s of W.S) if (!s.dead) s.nb = []; for (const l of W.links) { town(l.a).nb.push(l.b); town(l.b).nb.push(l.a); }
  paintRoads();
}

// ---------- culture and faith ----------
function newCulture(lang, parent, era = 0) {
  const P = parent ? cult(parent) : null, v = k => +(P ? clamp(P.v[k] + gauss() * .22, 0, 1) : clamp(.5 + gauss() * .3, 0, 1)).toFixed(2);
  if (!W.cults.length) W.cults.push(null);
  const c = { id: W.cults.length, n: rawWord(lang, 1).replace(/^./, m => m.toUpperCase()) + pick(['ari', 'ite', 'ese', 'an', 'ir', 'ish', 'oi']), lang, pa: parent || 0, t: W.t, col: freshColor(new Set(W.cults.filter(Boolean).slice(-20).map(q => q.col))), v: { mil: v('mil'), open: v('open'), trad: v('trad'), coll: v('coll'), pie: v('pie') }, cus: P ? P.cus.slice(0, 5) : [], fame: 0 };
  W.cults.push(c); if (!P) c.cus.push(pick(CUSTOMS.filter(q => q[0] === 0))[1]); return c;
}
const VALUES = { mil: 'Martial', open: 'Open', trad: 'Traditional', coll: 'Collective', pie: 'Devout' };
function cultureTown(s, n) {
  if (!C.culture) return; const main = n.cult;
  for (const k in s.min) { s.min[k] -= .004 + (1 - n.pol.tol) * .01; if (s.min[k] <= .01) delete s.min[k]; else if (s.min[k] > .52) { const o = s.cult; s.cult = +k; const v = 1 - s.min[k]; delete s.min[k]; s.min[o] = v; } }
  if (s.cult !== main) { const r = .004 * (1.4 - n.pol.tol) * (1 + n.lit) * (1.5 - cult(s.cult).v.trad) * (s.nb.some(t => town(t).cult === main) ? 1.5 : .8); s.min[main] = (s.min[main] || 0) + r * 2.4; }
}
function cultureYear() {
  if (!C.culture) return;
  for (const n of W.N) {
    if (n.dead) continue; const c = cult(n.cult), e = n.era;
    if (chance(.012)) { const cs = CUSTOMS.filter(q => q[0] <= e && q[0] >= e - 1 && !c.cus.includes(q[1])); if (cs.length) { const q = pick(cs); c.cus.push(q[1]); if (c.cus.length > 9) c.cus.shift(); logEv('cult', `The ${c.n} take up ${q[1]}`, { n: n.id }, 1); } }
    for (const k in c.v) c.v[k] = clamp(c.v[k] + gauss() * .006 + (k === 'mil' ? (n.atWar ? .003 : -.001) : k === 'trad' ? -.0004 * e : k === 'pie' ? -n.lit * .002 : 0), 0, 1);
    // A people parted from its kin for generations becomes a new one.
    if (W.t - n.t0 > 110 * YEAR && e < 7 && chance(.007 * C.diverge) && W.N.some(m => !m.dead && m.id !== n.id && m.cult === n.cult)) { const k = newCulture(mutLang(c.lang), c.id, e); for (const s of W.S) if (!s.dead && s.n === n.id && s.cult === c.id) s.cult = k.id; n.cult = k.id; logEv('cult', `The people of ${n.n} now call themselves ${k.n}, no longer ${c.n}`, { n: n.id }, 2); }
  }
}
function foundFaith(p, s) {
  if (!W.faiths.length) W.faiths.push(null); const pa = mainFaith(s), P = pa && W.faiths[pa], t = new Set(P && chance(.7) ? P.ten.slice(0, 1) : []); while (t.size < 3) t.add(ri(0, TENETS.length - 1));
  const L = cult(s.cult).lang, d = P && chance(.6) ? P.d : pick(DEITY), f = { id: W.faiths.length, n: cap(rawWord(L, 2)) + pick(['ism', 'a', 'ite Faith', ' Way', 'ya']), d, ten: [...t], pr: p.id, s: s.id, t: W.t, pa, col: freshColor(new Set(W.faiths.filter(Boolean).map(q => q.col))), fol: 0 };
  W.faiths.push(f); s.rel[f.id] = .15; for (const k in s.rel) if (k != f.id) s.rel[k] *= .85; p.re = f.id; p.f += 60; p.title = 'Prophet';
  life(p, `Founded ${f.n}, teaching devotion to ${d}`); logEv('faith', `${p.n} ${p.sn} ${P ? 'splits from ' + P.n + ' and preaches' : 'preaches'} ${f.n} in ${s.name}`, { s: s.id, p: p.id }, 3); return f;
}
function faithYear(s, n) {
  if (!C.religion) return; const sp = C.faithSpread, sec = clamp(n.lit - .5, 0, .6) * .02 * (1 - cult(s.cult).v.pie);
  for (const k in s.rel) { const F = W.faiths[k]; let r = .03 * sp * (1 + F.ten.reduce((a, t) => a + (TENETS[t][1].spread || 0), 0)) * (n.faith == k ? 1.8 : n.pol.tol < .4 ? .3 : 1); const v = s.rel[k]; let all = 0; for (const q in s.rel) all += s.rel[q]; s.rel[k] = clamp(v + v * (1 - all) * r * 2 + v * (1 - v) * (r - .03) * .5 - sec * v, 0, .98); if (s.rel[k] < .004) delete s.rel[k]; }
  let all = 0; for (const k in s.rel) all += s.rel[k]; if (all > 1) for (const k in s.rel) s.rel[k] /= all;
  for (const id of s.nb) { const t = town(id), k = mainFaith(s); if (k && t && !t.dead && !(t.rel[k] > .05) && chance(.12 * sp * (nation(t.n).pol.tol + .2))) { t.rel[k] = (t.rel[k] || 0) + .03; } }
}
