'use strict';
// Wildlife. Animals live in herds, packs and shoals that graze, hunt, migrate, breed, split and
// starve. Vegetation, climate, predators and people all act on them, and they act back.

// food: person-years of food per animal; gz: vegetation eaten; grp: size at which a group splits
const SPECIES = [
  { k: 'rabbit', n: 'Rabbit', pl: 'Rabbits', t: [-4, 24], bio: [8, 9, 10, 15], grp: 90, br: 1.9, life: 4, spd: 1.2, food: .004, gz: .03 },
  { k: 'deer', n: 'Deer', pl: 'Deer', t: [-10, 20], bio: [7, 8, 9, 15], grp: 70, br: .42, life: 12, spd: 1.6, food: .08, gz: .3 },
  { k: 'boar', n: 'Boar', pl: 'Boar', t: [-2, 26], bio: [8, 13, 14, 10], grp: 50, br: .75, life: 10, spd: 1, food: .1, gz: .25, dom: 'farm', as: 'pigs' },
  { k: 'bison', n: 'Bison', pl: 'Bison', t: [-12, 16], bio: [9, 10, 6], grp: 160, br: .28, life: 18, spd: 1.5, food: .4, gz: .7 },
  { k: 'aurochs', n: 'Aurochs', pl: 'Aurochs', t: [-2, 30], bio: [9, 8, 11, 10], grp: 90, br: .32, life: 18, spd: 1, food: .4, gz: .7, dom: 'herd', as: 'cattle' },
  { k: 'goat', n: 'Wild goat', pl: 'Wild goats', t: [-10, 28], bio: [15, 10, 16, 9], grp: 70, br: .6, life: 12, spd: 1, food: .06, gz: .2, dom: 'farm', as: 'goats' },
  { k: 'horse', n: 'Wild horse', pl: 'Wild horses', t: [-8, 24], bio: [9, 10, 11], grp: 80, br: .28, life: 22, spd: 2.2, food: .3, gz: .6, dom: 'herd', as: 'horses' },
  { k: 'antelope', n: 'Antelope', pl: 'Antelope', t: [14, 40], bio: [11, 9, 10, 12], grp: 200, br: .5, life: 11, spd: 2.2, food: .07, gz: .22 },
  { k: 'camel', n: 'Wild camel', pl: 'Wild camels', t: [10, 45], bio: [12, 10], grp: 40, br: .2, life: 30, spd: 1.4, food: .35, gz: .25, dom: 'herd', as: 'camels' },
  { k: 'elephant', n: 'Elephant', pl: 'Elephants', t: [16, 40], bio: [11, 13, 9], grp: 40, br: .1, life: 55, spd: 1.1, food: 2, gz: 2.4, danger: .3 },
  { k: 'mammoth', n: 'Mammoth', pl: 'Mammoths', t: [-28, 5], bio: [6, 7, 9], grp: 40, br: .11, life: 55, spd: 1.1, food: 2.6, gz: 2, danger: .3 },
  { k: 'fox', n: 'Fox', pl: 'Foxes', t: [-18, 24], bio: [6, 7, 8, 9, 10], grp: 14, br: .75, life: 7, spd: 1.6, food: .01, eats: ['rabbit', 'goat', 'boar'], need: 14, omni: .55 },
  { k: 'wolf', n: 'Wolf', pl: 'Wolves', t: [-22, 20], bio: [6, 7, 8, 9, 15], grp: 18, br: .48, life: 10, spd: 2.2, food: .04, eats: ['deer', 'bison', 'goat', 'boar', 'aurochs', 'rabbit', 'horse'], need: 9, danger: .25, dom: 'dog', as: 'dogs' },
  { k: 'bear', n: 'Bear', pl: 'Bears', t: [-20, 18], bio: [7, 8, 15, 6], grp: 8, br: .2, life: 25, spd: 1, food: .3, eats: ['deer', 'fish', 'rabbit'], need: 5, omni: .6, danger: .4 },
  { k: 'lion', n: 'Lion', pl: 'Lions', t: [14, 42], bio: [11, 9, 10], grp: 16, br: .34, life: 14, spd: 1.9, food: .1, eats: ['antelope', 'horse', 'aurochs', 'camel', 'boar'], need: 10, danger: .5 },
  { k: 'croc', n: 'Crocodile', pl: 'Crocodiles', t: [18, 42], bio: [14, 13, 5], grp: 14, br: .3, life: 45, spd: .6, food: .08, eats: ['antelope', 'boar', 'fish', 'deer'], need: 3, omni: .3, danger: .5 },
  { k: 'fish', n: 'Fish shoal', pl: 'Fish', t: [-20, 40], bio: [1, 2, 3], grp: 900, br: 1.5, life: 5, spd: 1.4, food: .01, gz: .008, sea: 1 },
  { k: 'whale', n: 'Whale', pl: 'Whales', t: [-20, 34], bio: [0, 1], grp: 20, br: .09, life: 70, spd: 2.4, food: 5, gz: .2, sea: 1 },
];
const SP = Object.fromEntries(SPECIES.map((s, i) => [s.k, (s.i = i, s)]));

function habitat(sp, i, d) {
  const b = W.biome[i]; if (!!sp.sea !== !!BIOMES[b].water) return 0; if (W.fx[i] === FX.FIRE || W.fx[i] === FX.LAVA) return 0;
  const k = sp.bio.indexOf(b), t = tileTemp(i, d); let v = k < 0 ? .22 : 1 - k * .12; if (t < sp.t[0]) v *= Math.max(.1, 1 - (sp.t[0] - t) * .07); if (t > sp.t[1]) v *= Math.max(.1, 1 - (t - sp.t[1]) * .07); return v;
}
function newHerd(k, x, y, n, from) {
  const sp = SP[k]; const h = { id: W.nid.h++, k, x, y, tx: x, ty: y, n, en: .8, gen: from ? from.gen + 1 : 1, pa: from ? from.id : 0, t0: W.t, ct: from ? from.ct : (sp.t[0] + sp.t[1]) / 2, vig: from ? from.vig : .5, ev: [] };
  if (from && C.animalEvo) { h.ct += gauss() * 2 * C.mutation; h.vig = clamp(h.vig + gauss() * .07 * C.mutation, 0, 1); }
  W.herds.push(h); return h;
}
function seedWildlife() {
  if (!C.wild) return; const n = Math.round(W.w * W.h / 235 * C.wild0), lim = Math.min(n, C.maxHerds * .8);
  for (let a = 0, c = 0; a < lim * 30 && c < lim; a++) { const i = ri(0, W.w * W.h - 1), sp = pickW(SPECIES, s => s.eats ? .5 : s.sea ? .5 : 1.3); if (habitat(sp, i) < .8) continue; newHerd(sp.k, i % W.w + rnd(), (i / W.w | 0) + rnd(), Math.max(2, Math.round(sp.grp * (sp.eats ? rr(.6, .95) : rr(.3, .8)))), null); c++; }
}
function herdsDay(dt) {
  for (const h of W.herds) {
    const sp = SP[h.k], dx = h.tx - h.x, dy = h.ty - h.y, d = Math.hypot(dx, dy), st = sp.spd * .16 * dt * (.7 + h.vig * .6);
    if (d > .3) { const f = Math.min(1, st / d), nx = h.x + dx * f, ny = h.y + dy * f; if (isWater(tidx(nx, ny)) === !!sp.sea) { h.x = nx; h.y = ny; } else { h.tx = h.x; h.ty = h.y; } }
    if (d <= .3 || dt > 8 ? chance(dt > 8 ? .3 : dt * .12) : false) graze(h, sp);
  }
}
// Chooses where to go next by sampling nearby ground. Poor food or bad season widens the search,
// which is what turns into seasonal migration.
function graze(h, sp) {
  const poor = h.en < .5, rad = C.aMigrate ? (poor ? 16 : 5) * (sp.sea ? 1.6 : 1) : 3; let bv = -1, bx = h.x, by = h.y;
  for (let k = 0; k < 7; k++) {
    const x = clamp(h.x + (rnd() - .5) * 2 * rad, 1, W.w - 2), y = clamp(h.y + (rnd() - .5) * 2 * rad, 1, W.h - 2), i = tidx(x, y); let v = habitat(sp, i, W.t) * (sp.gz ? .25 + W.veg[i] : 1);
    if (W.owner[i] >= 0) v *= W.use[i] ? .2 : .6; if (v > bv) { bv = v; bx = x; by = y; }
  }
  if (sp.eats && C.predation) { let p = null, pd = 14; for (const q of W.herds) if (sp.eats.includes(q.k)) { const d = Math.abs(q.x - h.x) + Math.abs(q.y - h.y); if (d < pd) { pd = d; p = q; } } if (p) { bx = clamp(p.x + rr(-1, 1), 0, W.w - 1); by = clamp(p.y + rr(-1, 1), 0, W.h - 1); } }
  h.tx = bx; h.ty = by;
}
function herdsMonth() {
  if (!C.wild) return; const cnt = {}; let need = false;
  const south = y => y > W.h / 2, m = monthOf(W.t), M = coarse ? 3 : 1;
  for (const h of W.herds) {
    if (coarse && (h.id + m) % 3) { cnt[h.k] = (cnt[h.k] || 0) + h.n; if (h.n < 1) need = true; continue; }
    const sp = SP[h.k], i = tidx(h.x, h.y); if (isWater(i) !== !!sp.sea) { h.n -= rround(h.n * .5); const q = nearestGround(h.x, h.y, !!sp.sea); if (q >= 0) { h.x = h.tx = q % W.w; h.y = h.ty = q / W.w | 0; } else h.n = 0; if (h.n < 1) { need = true; continue; } }
    const temp = tileTemp(i, W.t); let food = 0;
    if (sp.gz) { const eat = h.n * sp.gz * .0016 * M; food = W.veg[i] * (.5 + .5 * habitat(sp, i)); W.veg[i] = Math.max(.02, W.veg[i] - Math.min(eat, W.veg[i] * .6)); if (!sp.sea) for (let d = 0; d < 4; d++) { const a = i + DX[d] + DY[d] * W.w; if (W.veg[a] !== undefined) { food = Math.max(food, W.veg[a] * .8); W.veg[a] = Math.max(.02, W.veg[a] - Math.min(eat * .5, W.veg[a] * .3)); } } food = clamp(food * 1.7, 0, 1); }
    if (sp.omni) food = Math.max(food, sp.omni * W.veg[i]);
    if (sp.eats && C.predation) for (const q of W.herds) { if (q.n < 1 || !sp.eats.includes(q.k) || Math.abs(q.x - h.x) > 3 || Math.abs(q.y - h.y) > 3) continue;
      // Scarce prey is hard to find, which keeps predators from finishing it off.
      const Q = SP[q.k], half = Q.grp * .22, find = q.n * q.n / (q.n * q.n + half * half), want = M * h.n * sp.need / 12 * Math.min(1, .3 / Q.food / sp.need * 4), k = Math.min(Math.floor(q.n * .22), rround(want * find * (1.1 - q.vig * .4 + h.vig * .3))); q.n -= k; if (q.n < 1) need = true; food = clamp(food + k / Math.max(.1, want), 0, 1); if (food > .8) break; }
    else if (sp.eats && !C.predation) food = .8;
    h.en = clamp(lerp(h.en, food, .3), 0, 1);
    const stress = C.animalEvo ? Math.max(0, Math.abs(temp - h.ct) - (sp.t[1] - sp.t[0]) * .6) * .012 : 0;
    const spring = ((m + (south(h.y) ? 6 : 0)) % 12), season = M > 1 ? 1 : spring >= 2 && spring <= 5 ? 2.2 : .4, b = M * h.n * sp.br / 12 * C.aBirth * season * clamp((h.en - .25) * 1.9, 0, 1.15) * (1 - Math.min(1, h.n / (sp.grp * 1.6))), d = M * h.n * ((1 / sp.life) * (1.3 - h.vig * .6) / 12 + (h.en < .3 ? (.3 - h.en) * .55 : 0) + stress);
    h.n += rround(b) - rround(d);
    // Stragglers from beyond the herd keep tiny groups alive while the land still suits them.
    if (h.n < sp.grp * (sp.eats ? .45 : .15) && h.en > (sp.eats ? .3 : .45) && chance(.1 * M)) h.n += 1;
    if (sp.danger && W.owner[i] >= 0 && C.hunting && chance(.01 * sp.danger)) mauled(h.k, W.owner[i]);
    if (h.n < 1) { need = true; continue; }
    if (h.n > sp.grp && W.herds.length < C.maxHerds) { const k = Math.floor(h.n * rr(.35, .5)); h.n -= k; const c = newHerd(h.k, clamp(h.x + rr(-2, 2), 0, W.w - 1), clamp(h.y + rr(-2, 2), 0, W.h - 1), k, h); if (isWater(tidx(c.x, c.y)) !== !!sp.sea) { c.x = h.x; c.y = h.y; } }
    else if (h.n < sp.grp * .12) for (const q of W.herds) if (q !== h && q.k === h.k && q.n > 0 && q.n < sp.grp * .7 && dist(q.x, q.y, h.x, h.y) < 7) { q.n += h.n; h.n = 0; need = true; break; }
    cnt[h.k] = (cnt[h.k] || 0) + h.n;
  }
  if (need) W.herds = W.herds.filter(h => h.n >= 1);
  census(cnt);
}
function mauled(k, sid) { const s = W.S[sid], sp = SP[k]; if (!s || s.dead) return; const v = person(pick(s.ids)); if (v && ageOf(v) > 7 && !v.immortal && chance(.35)) { kill(v, 'hunt', `after an attack by ${sp.pl.toLowerCase()}`); logEv('wild', `${v.n} ${v.sn} of ${s.name} is killed by ${sp.pl.toLowerCase()}`, { s: s.id, p: v.id }, 1); } }
function census(cnt) {
  for (const sp of SPECIES) { const a = W.fauna ? W.fauna[sp.k] : 0; if (a > 0 && !cnt[sp.k]) { W.st.extinct.push([sp.k, W.t]); logEv('wild', `The last wild ${sp.pl.toLowerCase().replace('wild ', '')} are gone`, {}, 3); } }
  W.fauna = cnt;
}
function nearestGround(x, y, sea) { for (let r = 1; r < 7; r++) for (let k = 0; k < 12; k++) { const i = tidx(x + Math.cos(k * .524) * r, y + Math.sin(k * .524) * r); if (isWater(i) === sea) return i; } return -1; }

function huntYear(s, n) {
  let got = 0; const r = n.era < 2 ? 9 : 6, per = s.pop * (n.era < 1 ? .5 : n.era < 2 ? .2 : n.era < 6 ? .05 : .01) * (1 + n.fx.hunt * .5);
  for (const h of W.herds) { if (Math.abs(h.x - s.x) > r || Math.abs(h.y - s.y) > r || h.n < 1) continue; const sp = SP[h.k]; if (sp.sea && (!s.port || n.fx.naval < 1)) continue; if (sp.k === 'whale' && n.fx.naval < 3) continue; if (sp.danger && !(has(n, 'spear'))) continue;
    // Thin herds scatter and are seldom found, so hunting alone rarely ends a species.
    const wary = h.n * h.n / (h.n * h.n + sp.grp * sp.grp * .12), k = Math.min(h.n * (n.pol.green > .6 ? .01 : .09) * wary, (per - got) / sp.food, sp.eats ? 1 : 1e9) * (sp.eats ? wary : 1); if (k <= 0) continue; const c = rround(k); h.n -= c; got += c * sp.food * 1.6; if (got >= per) break; }
  return got;
}
// Tame animals: taken from wild herds nearby or traded along roads, limited by pasture.
function livestockYear(s, n, past) {
  let food = 0; const room = 20 + past * 60 + Math.min(s.pop * .4, s.tiles.length * 12); let tot = 0; for (const k in s.live) tot += s.live[k];
  for (const sp of SPECIES) { if (!sp.dom || s.live[sp.k] || !has(n, sp.dom)) continue; let got = 0; for (const h of W.herds) if (h.k === sp.k && h.n > 4 && Math.abs(h.x - s.x) < 9 && Math.abs(h.y - s.y) < 9 && chance(.15)) { got = Math.ceil(h.n * .2); h.n -= got; break; } if (!got) for (const t of s.nb) if (town(t) && town(t).live[sp.k] > 10 && chance(.25)) { got = 6; break; } if (got) { s.live[sp.k] = got; first('tame_' + sp.k, `${s.name} tames ${sp.pl.toLowerCase().replace('wild ', '')} and raises the first ${sp.as}`, { s: s.id }); } }
  for (const k in s.live) { const sp = SP[k], g = s.live[k] * (k === 'wolf' ? .1 : .22) * (1 - tot / room) * (s.fr < .8 ? .2 : 1); s.live[k] = Math.max(0, s.live[k] + g - (s.fr < .85 ? s.live[k] * .15 : 0)); if (s.live[k] < 2) delete s.live[k]; else food += s.live[k] * sp.food * .22; }
  return food;
}
