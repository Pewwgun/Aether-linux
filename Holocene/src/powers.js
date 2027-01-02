'use strict';
// The player's hand: terrain sculpting with undo, creation of life, and intervention in
// people, towns and states. Everything acts on the same data the simulation uses.

// Height above the sea, temperature and rainfall that make each biome, so a painted biome is
// real climate and stays consistent when the world warms or cools.
const PAINT = {
  [BIO.GRASS]: [.06, 12, .4], [BIO.FOREST]: [.07, 12, .68], [BIO.JUNGLE]: [.06, 26, .85], [BIO.SAVANNA]: [.06, 25, .48], [BIO.DESERT]: [.06, 27, .08], [BIO.SHRUB]: [.06, 14, .22], [BIO.TUNDRA]: [.06, -6, .35], [BIO.TAIGA]: [.07, 1, .6], [BIO.SWAMP]: [.03, 15, .9], [BIO.ICE]: [.06, -18, .3], [BIO.HILLS]: [.26, null, null], [BIO.MOUNTAIN]: [.37, null, null], [BIO.PEAK]: [.48, null, null], [BIO.BEACH]: [.006, null, .4],
};
const Undo = { stack: [], cur: null };
const EDIT = ['elev', 'temp', 'rain', 'river', 'flow', 'fert', 'tree', 'veg', 'res', 'fx', 'fxT'];
function touch(i) { const u = Undo.cur; if (u && !u.has(i)) u.set(i, EDIT.map(k => W[k][i])); }
function beginEdit() { Undo.cur = new Map(); Undo.last = null; }
function endEdit() {
  const u = Undo.cur; Undo.cur = null; if (!u || !u.size) return; Undo.stack.push(u); if (Undo.stack.length > 25) Undo.stack.shift(); settleEdit(u.keys());
}
// After land changes shape, everyone standing on it has to cope at once.
function settleEdit() { labelLand(); for (const s of W.S.slice()) if (!s.dead) { if (isWater(s.y * W.w + s.x)) flee(s, 'is swallowed by the water'); else s.port = coastal(s.x, s.y); } linksYear(); recount(); }
function undoEdit() { const u = Undo.stack.pop(); if (!u) return false; for (const [i, v] of u) { EDIT.forEach((k, n) => { W[k][i] = v[n]; }); setBiome(i, classify(i)); W.fert[i] = v[5]; } settleEdit(); return true; }
function reshape(i) { const b = classify(i); if (b !== W.biome[i]) setBiome(i, b); markTile(i); }

function brush(k, x, y, r, pw = 1, arg) {
  if (k === 'river') { drawRiver(x, y, r); return; }
  const sea = W.cl.sea; let avg = 0, c = 0; if (k === 'level') eachIn(x, y, r, i => { avg += W.elev[i]; c++; });
  eachIn(x, y, r, (i, d) => {
    touch(i); const f = Math.pow(1 - d / (r + .7), .7), jit = .75 + hash(i, 77) * .5; let e = W.elev[i];
    if (k === 'raise') e = e < sea ? Math.min(sea + .01, e + .035 * f * pw * jit + .004) : e + .016 * f * pw * jit; else if (k === 'lower') e = e > sea && e < sea + .02 ? sea - .012 : e - .018 * f * pw * jit;
    else if (k === 'level') e = lerp(e, avg / c, .3 * f); else if (k === 'dig') e = Math.min(e, sea - .012 - .1 * f * pw * jit); else if (k === 'fill') { if (e < sea + .02) e = sea + .018 + .04 * f * jit; }
    else if (k === 'deep') e = Math.min(e, sea - .2); else if (k === 'warm') W.temp[i] += .9 * f * pw; else if (k === 'cool') W.temp[i] -= .9 * f * pw; else if (k === 'wet') W.rain[i] = clamp(W.rain[i] + .035 * f * pw, .02, 1); else if (k === 'dry') W.rain[i] = clamp(W.rain[i] - .035 * f * pw, .02, 1);
    else if (k === 'plant') { if (!isWater(i)) { W.tree[i] = Math.min(255, W.tree[i] + 120 * f); W.veg[i] = Math.min(1, W.veg[i] + .3); } } else if (k === 'clear') { W.tree[i] = 0; } else if (k === 'fertile') { if (!isWater(i)) { W.fert[i] = Math.min(1.5, W.fert[i] + .15 * f); W.veg[i] = Math.min(1, W.veg[i] + .1); } } else if (k === 'barren') { W.fert[i] = Math.max(0, W.fert[i] - .15 * f); W.veg[i] *= .8; }
    else if (k === 'dryup') { if (W.river[i]) { W.river[i] = 0; if (W.flow[i] !== 9) W.flow[i] = 0; } if (W.flow[i] === 9) e = sea + .03; } else if (k === 'ore') { if (!isWater(i) && chance(.12)) W.res[i] = arg; } else if (k === 'noore') W.res[i] = 0; else if (k === 'clean') { W.fx[i] = 0; W.fxT[i] = 0; }
    else if (k === 'biome') { const p = PAINT[arg]; if (arg === BIO.HILLS || arg === BIO.MOUNTAIN || arg === BIO.PEAK) e = Math.max(sea + p[0] + (hash(i, 9) - .5) * .06, 0); else { if (e < sea + .012 || e > sea + .21 || p[0] < .02) e = sea + p[0] * (.8 + hash(i, 9) * .4); if (arg === BIO.BEACH) e = sea + .006; W.temp[i] = p[1] === null ? Math.max(W.temp[i], 4 - W.cl.dT) : p[1] - W.cl.dT + (hash(i, 4) - .5) * 2; if (p[2] !== null) W.rain[i] = clamp(p[2] + (hash(i, 6) - .5) * .06, .02, 1); } }
    if (e !== W.elev[i]) { W.elev[i] = clamp(e, 0, 1); if (W.flow[i] === 9 && W.elev[i] >= sea) W.flow[i] = 0; if (W.river[i] && W.elev[i] < sea) W.river[i] = 0; }
    const was = W.biome[i]; reshape(i); if (was !== W.biome[i] && !isWater(i)) { W.fert[i] = baseFert(i); W.tree[i] = clamp(BIOMES[W.biome[i]].tree * 255 * (.5 + hash(i, 2)), 0, 255); W.veg[i] = Math.max(W.veg[i], .6); }
  });
}
// A river runs along the stroke, each tile draining into the next.
function drawRiver(x, y, r) {
  x |= 0; y |= 0; const size = r < 2 ? 1 : r < 5 ? 2 : 3, L = Undo.last; if (!inMap(x, y)) return; if (!L) { Undo.last = [x, y]; return; } let [cx, cy] = L;
  while (cx !== x || cy !== y) { const sx = Math.sign(x - cx), sy = Math.sign(y - cy), i = cy * W.w + cx; touch(i); let d = 0; for (let k = 0; k < 8; k++) if (DX[k] === sx && DY[k] === sy) d = k; if (!isWater(i)) { W.river[i] = size; W.flow[i] = d + 1; W.fert[i] = baseFert(i); for (let k = 0; k < 8; k++) if (inMap(cx + DX[k], cy + DY[k])) { const j = (cy + DY[k]) * W.w + cx + DX[k]; touch(j); W.rain[j] = Math.min(1, W.rain[j] + .03); reshape(j); } markTile(i); } cx += sx; cy += sy; }
  Undo.last = [x, y]; const j = y * W.w + x; touch(j); if (!isWater(j)) { W.river[j] = size; markTile(j); }
}

// ---------- life ----------
function spawnPeople(x, y, k) {
  const i = tidx(x, y); if (isWater(i) || W.biome[i] >= BIO.PEAK) return 'People need dry land'; const s = W.owner[i] >= 0 ? W.S[W.owner[i]] : nearTown(x, y, 3);
  if (s) { const g = { c: new Array(36).fill(0), ids: [], lin: {}, cult: s.cult, rel: {}, sk: s.sk, anc: [], pop: k }; for (let q = 0; q < k; q++) { const p = newPerson({ x: q % 2, bd: W.t - rr(17, 32) * YEAR, s: -1, g: randGenes(), sk: clamp(rnd() * 5, 0, 5), hr: ri(0, 4), cu: s.cult, lin: {}, h: 0 }); p.founder = 1; if (q % 2 === 0) { W.houses.push({ id: W.houses.length, n: p.sn, fo: p.id, tribe: s.name, col: freshColor(new Set()), t: W.t }); } p.h = W.houses.length - 1; p.lin = { [p.h]: 1 }; g.lin[p.h] = (g.lin[p.h] || 0) + 1 / k; g.ids.push(p.id); life(p, 'Came into the world by your hand'); } addPeople(s, g, `Joined ${s.name}`); logEv('god', `${k} strangers appear in ${s.name}`, { s: s.id }, 1); recount(); return; }
  if (W.biome[i] >= BIO.MOUNTAIN) return 'Too steep to settle'; spawnTribe(Math.floor(x), Math.floor(y), k); recount();
}
function spawnAnimals(k, x, y, n) { const sp = SP[k], i = tidx(x, y); if (isWater(i) !== !!sp.sea) return sp.sea ? `${sp.pl} need water` : `${sp.pl} need land`; newHerd(k, x, y, n || Math.max(2, Math.round(sp.grp * .5)), null); W.fauna = W.fauna || {}; W.fauna[k] = (W.fauna[k] || 0) + 1; }

// ---------- direct intervention ----------
function smite(x, y) { fxAt('bolt', x, y, 2); const s = nearTown(x, y, 2.2); let d = 0; if (s) { d = casualties(s, Math.min(s.pop * .05, rr(1, 9)), 'god'); damageTown(s, .08); s.un = clamp(s.un - 4, 0, 100); } const h = W.herds.find(q => dist(q.x, q.y, x, y) < 1.5); if (h) h.n = Math.floor(h.n * .7); const i = tidx(x, y); if (W.tree[i] > 90) ignite(i); logEv('god', `Lightning from a clear sky${s ? ' strikes ' + s.name : ''}${d >= 1 ? `, ${fmt(d)} dead` : ''}`, { px: x, py: y }, 1); }
const townsIn = (x, y, r) => W.S.filter(s => !s.dead && dist(s.x, s.y, x, y) <= Math.max(1.6, r));
function power_(k, x, y, r) {
  const ts = townsIn(x, y, r); if (!ts.length && k !== 'erase') return 'No settlement here';
  for (const s of ts) { const n = nation(s.n);
    if (k === 'bless') { s.blessed = W.t + 15 * YEAR; s.curse = 0; s.food = s.pop * .8; s.agit = -25; } else if (k === 'curse') { s.curse = W.t + 12 * YEAR; s.blessed = 0; s.agit = 25; } else if (k === 'heal') { for (const e in s.epi) { const E = W.epi.find(q => q.id == e); if (E) E.im[s.id] = .98; } s.epi = {}; for (const id of s.ids) person(id).hp = 1; for (const b of s.b) b[5] = 1; s.rev++; }
    else if (k === 'inspire') { const p = person(pick(s.ids)) || promote(s, 0, 20, 40); if (p) { p.genius = 1; p.g[T.INT] = Math.max(p.g[T.INT], .92); p.f += 20; life(p, 'Was touched by inspiration'); logEv('god', `${p.n} ${p.sn} of ${s.name} wakes with a new idea`, { p: p.id, s: s.id }, 1); } n.sciBoost = (n.sciBoost || 0) + 1; } else if (k === 'calm') { s.un = 0; s.agit = -40; n.stab = clamp(n.stab + 6, 0, 100); for (const f of n.fac) f.sup *= .7; } else if (k === 'rage') { s.un = 100; s.agit = 60; n.stab = clamp(n.stab - 12, 0, 100); } else if (k === 'prophet') { const p = person(pick(s.ids)) || promote(s, 0, 25, 50); if (p) foundFaith(p, s); } else if (k === 'plague') outbreak(s, 2.2);
    fxAt(k === 'curse' || k === 'rage' || k === 'plague' ? 'hex' : 'glow', s.x, s.y, 1); }
  if (k === 'erase') { eachIn(x, y, r, i => { if (W.tree[i]) { W.tree[i] = 0; markTile(i); } }); W.herds = W.herds.filter(h => dist(h.x, h.y, x, y) > r + .5); for (const s of ts) endTown(s, 'vanishes overnight'); recount(); }
  else if (k !== 'inspire' && k !== 'prophet' && k !== 'plague') logEv('god', `${{ bless: 'A blessing falls on', curse: 'A curse settles on', heal: 'A wind of healing crosses', calm: 'An unnatural calm fills', rage: 'Fury seizes' }[k]} ${listAnd(ts.slice(0, 3).map(s => s.name))}`, { s: ts[0].id }, 1);
}
const setPol = (n, k, v) => { n.pol[k] = v; n.lock[k] = W.t + 25 * YEAR; };
const PERSON_ACTS = [
  ['Bless', p => { p.bless = 2; for (let i = 0; i < 8; i++) if (i !== T.AGG) p.g[i] = clamp(p.g[i] + .15, 0, 1); life(p, 'Was blessed'); }], ['Make a genius', p => { p.genius = 1; p.g[T.INT] = .98; life(p, 'Was given a brilliant mind'); }], ['Make deathless', p => { p.immortal = !p.immortal; life(p, p.immortal ? 'Ceased to age' : 'Became mortal again'); }],
  ['Give power', p => { const n = nation(town(p.s).n); enthrone(n, p, 'by divine will'); }], ['Found a faith', p => { foundFaith(p, town(p.s)); }], ['Stoke ambition', p => { p.g[T.AMB] = 1; p.g[T.AGG] = clamp(p.g[T.AGG] + .3, 0, 1); life(p, 'Was filled with ambition'); }], ['Strike down', p => { const s = town(p.s); fxAt('bolt', s.x, s.y, 1); kill(p, 'god', 'by a bolt from the sky'); logEv('god', `${p.n} ${p.sn} is struck down`, { p: p.id, s: s.id }, 1); }, 1],
];
const TOWN_ACTS = [['Bless', s => power_('bless', s.x, s.y, 0)], ['Heal and rebuild', s => power_('heal', s.x, s.y, 0)], ['Fill the granaries', s => { s.food = s.pop; s.fr = 1.2; }], ['Calm', s => power_('calm', s.x, s.y, 0)], ['Add settlers', s => { const k = Math.max(20, s.pop * .25); for (const x of [0, 18]) for (let b = 3; b < 8; b++) s.c[x + b] += k / 10; s.pop = popOf(s); recount(); }], ['Become independent', s => { const n = nation(s.n); if (townsOf(n).length > 1) { const m = splitNation(n, [s], null); logEv('nation', `${m.n} leaves ${n.n} by your will`, { n: m.id, s: s.id }, 2); m.gov = n.gov; } }], ['Incite unrest', s => power_('rage', s.x, s.y, 0), 1], ['Curse', s => power_('curse', s.x, s.y, 0), 1], ['Plague', s => outbreak(s, 2.2), 1]];
const NATION_ACTS = [['Grant knowledge', n => { const o = TECHS.filter(t => !n.tech[t.id] && t.need.every(r => n.tech[r])).sort((a, b) => a.era - b.era)[0]; if (o) learn(n, o.id); }], ['Advance an era', n => { const e = n.era; for (const t of TECHS) if (t.era <= e && !n.tech[t.id]) n.tech[t.id] = 1; if (ERA_TECHS[e + 1]) learn(n, ERA_TECHS[e + 1][0].id); }], ['Fill the treasury', n => { n.gold += Math.max(100, n.gdp); }], ['Steady the state', n => { n.stab = 95; n.legit = 1; n.exh = 0; for (const f of n.fac) f.sup *= .3; }], ['Replace the ruler', n => { const p = person(n.ld); if (p) { delete p.rule; delete p.title; n.ld = 0; life(p, 'Was removed from power by fate'); } succession(n, null, 'fate'); }], ['Start a movement', n => { const ks = Object.keys(FACTIONS).filter(k => n.era >= FACTIONS[k].era && n.era <= FACTIONS[k].max && !n.fac.some(f => f.ty === k) && FACTIONS[k].wants !== n.gov && (k !== 'separatist' || townsOf(n).length > 2)); if (ks.length) { const f = newFaction(n, pick(ks), townsOf(n)); if (f) f.sup = .35; } }], ['Trigger a revolution', n => { const ts = townsOf(n); let f = n.fac.slice().sort((a, b) => b.sup - a.sup).find(q => q.ty !== 'separatist'); if (!f) f = newFaction(n, n.era < 4 ? 'clan' : n.era < 6 ? 'republican' : 'communist', ts); f.sup = .95; n.stab = 5; revolution(n, f, FACTIONS[f.ty], ts, person(n.ld)); }, 1], ['Start a civil war', n => { const ts = townsOf(n); if (ts.length > 1) civilWar(n, null, ts); }, 1], ['End all its wars', n => { for (const w of W.wars) if (!w.end && sideOf(w, n.id) >= 0) endWar(w, null); }]];
