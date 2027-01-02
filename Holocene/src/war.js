'use strict';
// Relations between states, wars, armies and peace.

const relKey = (a, b) => a < b ? a + '_' + b : b + '_' + a;
// op: opinion −100..100, ten: tension 0..100, tr: 0 none 1 trade pact 2 alliance, brd: shared border tiles, gr: grudge
function relOf(a, b, make) { const k = relKey(a, b); let r = W.rel[k]; if (!r && make) r = W.rel[k] = { a: Math.min(a, b), b: Math.max(a, b), op: 0, ten: 5, tr: 0, truce: 0, brd: 0, gr: 0, war: 0 }; return r; }
const atWar = (a, b) => { const r = W.rel[relKey(a, b)]; return !!(r && r.war); };
const power = n => n.pop * ERAS[n.era].army * n.str * (.5 + n.stab / 100) * (.6 + n.pol.mil * .7) * (n.nuk > 1 ? 1.5 : 1);
const warById = id => W.wars.find(w => w.id === id);

// Who touches whom: land borders from the tile map, plus the sea for sailing nations.
function contactYear() {
  const cnt = new Map(), { w, h, owner } = W;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = owner[i]; if (o < 0) continue; const a = W.S[o].n; for (let d = 0; d < 2; d++) { if (d ? y + 1 >= h : x + 1 >= w) continue; const p = owner[d ? i + w : i + 1]; if (p < 0) continue; const b = W.S[p].n; if (a !== b) { const k = relKey(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); } } }
  const L = liveNations(); for (const n of L) n.nbr = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j], k = relKey(a.id, b.id), c = cnt.get(k) || 0; let r = W.rel[k]; const ca = town(a.cap), cb = town(b.cap); if (!ca || !cb) continue;
    const reach = Math.min(ERAS[a.era].rad * (1 + a.fx.naval * .25), ERAS[b.era].rad * (1 + b.fx.naval * .25)) + 8, near = c > 0 || dist(ca.x, ca.y, cb.x, cb.y) < reach || r && r.war;
    if (near) { if (!r) r = relOf(a.id, b.id, true); a.nbr.push(b.id); b.nbr.push(a.id); } if (r) r.brd = c;
  }
  for (const k in W.rel) { const r = W.rel[k]; if (W.N[r.a].dead || W.N[r.b].dead) delete W.rel[k]; }
}
function cultDist(a, b) { if (a === b) return 0; const A = cult(a), B_ = cult(b); let d = .25; for (const k in A.v) d += Math.abs(A.v[k] - B_.v[k]) * .2; if (A.pa === b || B_.pa === a || A.pa && A.pa === B_.pa) d *= .6; return d; }
function diplomacyYear() {
  for (const k in W.rel) {
    const r = W.rel[k], a = nation(r.a), b = nation(r.b); if (a.dead || b.dead) continue; if (!a.nbr.includes(b.id) && !r.war) { r.op *= .98; continue; }
    const la = person(a.ld), lb = person(b.ld), agg = ((la ? la.g[T.AGG] : .5) + (lb ? lb.g[T.AGG] : .5)) / 2, mil = (cult(a.cult).v.mil + cult(b.cult).v.mil) / 2 + (a.faith ? ten(town(a.cap), 'mil') : 0);
    let want = 22 - cultDist(a.cult, b.cult) * 42 + (a.faith && a.faith === b.faith ? 16 : a.faith && b.faith ? -14 : 0) - Math.abs(GOVS[a.gov].free - GOVS[b.gov].free) * 26 * (a.era > 4 ? 1 : .3) + r.tr * 11 - Math.min(18, r.brd * .5) - r.gr + (W.league ? 12 : 0);
    for (const m of a.nbr) if (m !== b.id && atWar(a.id, m) && atWar(b.id, m)) want += 20;
    if (la && lb && la.h && la.h === lb.h) want += 10;
    r.op = clamp(lerp(r.op, want, .14) + gauss() * 3, -100, 100); r.gr *= .965;
    if (r.war) continue;
    r.ten = clamp(r.ten + (Math.min(1.5, r.brd * .05) * (agg + mil - .35) * 2 - r.op * .03 - 1.1 - r.tr * 1.2) * C.aggression, 0, 100);
    // Crises strike even calm relations: an incident, an insult, a claim.
    if (a.era > 0 && chance(.02 * C.aggression)) { const q = rr(12, 40); r.ten = Math.min(100, r.ten + q); r.op -= q * .8; if (q > 32 && a.era > 2) logEv('dip', `${pick(['A border incident', 'A seized ship', 'A murdered envoy', 'A disputed claim', 'A spying scandal', 'An insult at court'])} sours relations between ${a.n} and ${b.n}`, { n: a.id }, 1); }
    if (C.trade && r.tr === 0 && r.op > 12 && a.era > 1 && b.era > 1 && chance(.12)) { r.tr = 1; logEv('dip', `${a.n} and ${b.n} sign a trade pact`, { n: a.id }, 0); }
    else if (C.alliances && r.tr === 1 && r.op > 34 && a.era > 1 && chance(.07)) { r.tr = 2; if (la && lb && a.era < 7 && GOVS[a.gov].succ === 'heir' && GOVS[b.gov].succ === 'heir') royalMatch(a, b, la, lb); logEv('dip', `${a.n} and ${b.n} form an alliance`, { n: a.id }, 2); }
    else if (r.tr && r.op < -12) { r.tr = 0; r.ten += 10; logEv('dip', `${a.n} and ${b.n} break their ${r.op < -20 ? 'alliance' : 'pact'}`, { n: a.id }, 1); }
    if (C.war && W.t > r.truce && r.tr < 2) { if (!considerWar(a, b, r, la)) considerWar(b, a, r, lb); }
  }
  const L = liveNations(); if (!W.league && W.era >= 7 && L.length > 4 && W.st.warDead > 5e4 && chance(.06)) { W.league = W.t; logEv('dip', 'The nations found a World Assembly to keep the peace', {}, 4); }
  if (W.taboo) W.taboo *= .985;
}
function royalMatch(a, b, la, lb) { const k = (p, n) => p.kids.map(person).filter(q => q && q.dd === undefined && !q.sp && ageOf(q) > 15 && ageOf(q) < 45 && q.s >= 0); for (const x of k(la)) for (const y of k(lb)) if (x.x !== y.x) { wed(x, y); const s = town(x.s), d = town(y.s); if (s !== d) { s.ids = s.ids.filter(i => i !== x.id); x.s = d.id; d.ids.push(x.id); } life(x, `Marriage sealed the alliance of ${a.n} and ${b.n}`); x.f += 15; y.f += 15; return; } }
function considerWar(a, b, r, L) {
  const g = L ? L.g[T.AGG] * .6 + L.g[T.AMB] * .4 : .5, ga = GOVS[a.gov], gb = GOVS[b.gov]; if (a.exh > .25 || a.stab < 22) return false; if (r.brd < 1 && a.fx.naval < 2) return false;
  let want = r.ten / 90 + Math.max(0, -r.op) / 120 + (g - .5) * .9 + (cult(a.cult).v.mil - .5) * .6 + (a.pol.mil - .4) * .4 + (town(a.cap).fr < .9 ? .25 : 0) - .3;
  want *= C.aggression * ga.war; if (ga.vote && gb.vote) want *= .12; if (b.nuk > 1) want *= a.nuk > 1 ? .3 : .12; if (W.league) want *= .75; if (a.era === 0) want *= .5; if (want <= 0) return false;
  let pb = power(b); for (const m of b.nbr) { const q = relOf(b.id, m); if (q && q.tr === 2 && m !== a.id) pb += power(nation(m)) * .6; } const ratio = power(a) / Math.max(1, pb); if (ratio < .7) return false;
  if (!chance(.16 * want * clamp(ratio, .5, 2))) return false;
  const ores = {}; for (const s of townsOf(b)) for (const o in s.ore || {}) if (a.resUse[o]) ores[o] = 1; for (const s of townsOf(a)) for (const o in s.ore || {}) delete ores[o]; const o = Object.keys(ores);
  const cs = [[a.era < 1 ? 'hunting grounds' : 'a border dispute', 1 + r.brd * .05], [o.length ? RES[pick(o)].toLowerCase() : '', o.length ? 1.6 : 0], ['faith', a.faith && b.faith && a.faith !== b.faith ? 1.3 : 0], ['revenge', r.gr > 15 ? 1.5 : 0], ['conquest', g > .6 ? 1.5 : .2], ['the liberation of kin', townsOf(b).some(s => s.cult === a.cult && b.cult !== a.cult) ? 2 : 0], ['ideology', a.era > 5 && Math.abs(ga.free - gb.free) > .5 ? 1.2 : 0], ['the throne', ga.succ === 'heir' && gb.succ === 'heir' && b.legit < .4 && a.era > 1 ? 1.4 : 0], ['grain', town(a.cap).fr < .92 ? 1.6 : 0]];
  declareWar(a.id, b.id, pickW(cs, c => c[1])[0]); return true;
}
function declareWar(a, b, cause, name) {
  const A = nation(a), D = nation(b); if (A.dead || D.dead || a === b) return null; const r = relOf(a, b, true); if (r.war) return warById(r.war);
  const k = W.wars.filter(w => w.pair === relKey(a, b)).length, w = { id: W.nid.w++, n: name || `${k ? ['Second ', 'Third ', 'Fourth ', 'Fifth '][k - 1] || 'Great ' : ''}${A.n}–${D.n} War`, pair: relKey(a, b), A: [a], D: [b], t0: W.t, cause, cas: [0, 0], civ: 0, sc: 0, cap: [], bat: 0 };
  W.wars.push(w); W.st.wars++; r.tr = 0; setFoes(w); A.st.wars++; D.st.wars++; logEv('war', `${A.n} goes to war with ${D.n} over ${cause}`, { n: a, n2: b, s: D.cap, w: w.id }, 3);
  for (const side of ['D', 'A']) { const m = side === 'D' ? b : a, foe = side === 'D' ? a : b; for (const q of nation(m).nbr) { const Q = nation(q), z = relOf(m, q); if (q !== foe && z && z.tr === 2 && !Q.dead && !atWar(q, foe) && !(relOf(q, foe) || {}).tr && Q.exh < .4 && chance(side === 'D' ? .7 : .35)) { w[side].push(q); Q.st.wars++; logEv('war', `${Q.n} joins the ${w.n} beside ${nation(m).n}`, { n: q, w: w.id }, 2); } } }
  setFoes(w); if (w.A.length + w.D.length > 6 && W.era >= 6) { w.n = W.ww ? 'Second World War' : 'World War'; W.ww = (W.ww || 0) + 1; if (W.ww > 2) w.n = 'World War ' + roman(W.ww); logEv('war', `The conflict becomes the ${w.n}`, { w: w.id }, 4); }
  return w;
}
function setFoes(w) { for (const a of w.A) for (const d of w.D) { const r = relOf(a, d, true); r.war = w.id; r.tr = 0; } flagWars(); }
function flagWars() { for (const n of W.N) n.atWar = false; for (const w of W.wars) if (!w.end) for (const i of [...w.A, ...w.D]) W.N[i].atWar = true; }
const sideOf = (w, n) => w.A.includes(n) ? 0 : w.D.includes(n) ? 1 : -1;

function warsMonth() {
  for (const w of W.wars) {
    if (w.end) continue; const yrs = (W.t - w.t0) / YEAR;
    for (const side of ['A', 'D']) for (const id of w[side]) {
      const n = nation(id); if (n.dead) continue; n.exh = clamp(n.exh + .0035 + (n.lit > .6 ? .002 : 0), 0, 1); const mine = W.movers.filter(m => m.k === 'army' && m.n === id && m.w === w.id), max = n.pop * ERAS[n.era].army * (.35 + n.pol.mil * .8), have = mine.reduce((a, m) => a + m.tr, 0);
      if (mine.length < Math.min(1 + Math.floor((n.towns || 1) / 4), 4) && have < max * .7 && n.exh < .85 && chance(.4)) mobilise(n, w, max - have, side);
      else for (const m of mine) if (m.tr < m.tr0 && have < max) m.tr += Math.min(m.tr0 - m.tr, max * .04);
      if (C.nukes && n.nuk >= 1) nuclear(n, w, side);
    }
    const ex = s => w[s].reduce((a, i) => a + nation(i).exh, 0) / w[s].length, ea = ex('A'), ed = ex('D'), lead = Math.abs(w.sc);
    if (yrs > .5 && chance(.012 + Math.max(ea, ed) * .07 + (lead > 1.2 ? .05 : 0) + (yrs > 8 ? .05 : 0) + (yrs > 2 && !w.bat ? .08 : 0))) endWar(w, lead < .35 ? null : w.sc > 0 ? 'A' : 'D');
  }
  if (W.wars.length > 400) { const c = W.wars.filter(w => w.end); W.wars = W.wars.filter(w => !w.end || w.cas[0] + w.cas[1] > 1e3 || c.indexOf(w) > c.length - 150); }
}
function foeTown(n, w, x, y, side) { let b = null, bd = 1e9; for (const s of W.S) { if (s.dead || !w[side === 'A' ? 'D' : 'A'].includes(s.n)) continue; let d = dist(x, y, s.x, s.y) * (s.id === nation(s.n).cap ? .85 : 1); if (d > 140) continue; if (d < bd && (n.fx.naval > 1 || waterOnLine(x, y, s.x, s.y) < 4)) { bd = d; b = s; } } return b; }
function mobilise(n, w, max, side) {
  const ts = townsOf(n).filter(s => s.pop > 15 && !s.siege); if (!ts.length) return; const c = town(n.cap), t = foeTown(n, w, c.x, c.y, side); if (!t) return; const h = ts.reduce((a, s) => dist(s.x, s.y, t.x, t.y) / Math.sqrt(s.pop) < dist(a.x, a.y, t.x, t.y) / Math.sqrt(a.pop) ? s : a);
  const tr = Math.max(4, max * rr(.45, .8)), cs = candidates(n).filter(p => !p.fac && p.x === 0 && !p.cmd), g = cs.length ? pickW(cs, q => Math.pow(q.g[T.STR] + q.g[T.CHA] + q.g[T.INT] + (FIGHT.test(q.job) ? .8 : 0), 5)) : null; if (g) { g.cmd = 1; g.f += 4; life(g, `Given command in the ${w.n}`); }
  W.movers.push({ id: W.nid.m++, k: 'army', n: n.id, w: w.id, sd: side, x: h.x, y: h.y, tx: t.x, ty: t.y, tg: t.id, home: h.id, tr, tr0: tr, mor: 1, gen: g ? g.id : 0, loss: 0, t0: W.t, sp: ERAS[n.era].speed * .42 }); first('army', `${n.n} raises the first army`, { s: h.id, n: n.id }, 2);
}
const genSkill = m => { const g = person(m.gen); return g && g.dd === undefined ? .85 + (g.g[T.INT] + g.g[T.STR] + g.g[T.CHA]) * .12 : .9; };
function moversDay(dt) {
  // Walks a snapshot: arrivals may queue new groups, which then wait for the next step.
  for (const m of W.movers.slice()) {
    if (m.gone) continue; if (m.k === 'army') { armyDay(m, dt); continue; }
    const d = dist(m.x, m.y, m.tx, m.ty), st = m.sp * dt; if (d <= st + .3) { m.gone = 1; arriveSettlers(m); } else { m.x += (m.tx - m.x) / d * st; m.y += (m.ty - m.y) / d * st; }
  }
  W.movers = W.movers.filter(m => !m.gone);
}
function disband(m) { const n = nation(m.n), h = town(m.home), s = h && !h.dead && h.n === m.n ? h : n && !n.dead ? town(n.cap) : null; if (s) flushLoss(m, s); const g = person(m.gen); if (g) delete g.cmd; m.gone = 1; return false; }
function flushLoss(m, s) { s = s || town(m.home); if (!s || s.dead || s.n !== m.n) s = town(nation(m.n).cap); if (m.loss < .5 || !s || s.dead) return; let k = m.loss; m.loss = 0; const w = warById(m.w); if (w) w.cas[m.sd === 'A' ? 0 : 1] += k; const n = nation(m.n); n.exh = clamp(n.exh + k / Math.max(30, n.pop) * 7, 0, 1);
  // The dead come from every town of the state, most of all the army's home.
  const ts = townsOf(n); casualties(s, k * (ts.length > 1 ? .4 : 1), 'war', true); if (ts.length > 1) { const t = n.pop - s.pop; for (const q of ts) if (q !== s && t > 0) casualties(q, k * .6 * q.pop / t, 'war', true); } }
function armyDay(m, dt) {
  const w = warById(m.w), n = nation(m.n); if (!w || w.end || n.dead || m.gone) return disband(m); m.ft = 0;
  let foe = null, fd = 1.9; for (const q of W.movers) if (q.k === 'army' && q.w === m.w && q.sd !== m.sd && !q.gone) { const d = dist(q.x, q.y, m.x, m.y); if (d < fd) { fd = d; foe = q; } }
  const k = .035 * Math.min(dt, 12) * C.warLethal;
  if (foe) {
    const fn = nation(foe.n), ea = m.tr * n.str * m.mor * genSkill(m), eb = foe.tr * fn.str * foe.mor * genSkill(foe), t = ea + eb || 1, la = Math.min(m.tr, m.tr * k * 1.7 * eb / t), lb = Math.min(foe.tr, foe.tr * k * 1.7 * ea / t);
    m.tr -= la; m.loss += la; foe.tr -= lb; foe.loss += lb; m.mor = clamp(m.mor - la / (m.tr0 + 1) * 1.5, .1, 1); foe.mor = clamp(foe.mor - lb / (foe.tr0 + 1) * 1.5, .1, 1); m.ft = foe.ft = 1; fxAt('fight', m.x, m.y, n.era);
    if (m.bt !== foe.id) { m.bt = foe.id; foe.bt = m.id; w.bat++; const pl = nearTown(m.x, m.y); logEv('war', `Battle near ${pl ? pl.name : 'the frontier'} between ${n.n} and ${fn.n}`, { n: n.id, px: m.x, py: m.y, w: w.id }, m.tr + foe.tr > 2000 ? 2 : 1); }
    for (const [a, b] of [[m, foe], [foe, m]]) if (a.tr < a.tr0 * .3 || a.mor < .35) { w.sc += (b.sd === 'A' ? 1 : -1) * .18; const g = person(a.gen), v = person(b.gen); if (v) { v.f += 25; life(v, `Won a battle against ${nation(a.n).n}`); } if (g && g.dd === undefined && !g.immortal && chance(.3)) kill(g, 'war', `in battle against ${nation(b.n).n}`); disband(a); b.bt = 0; b.mor = Math.min(1, b.mor + .2); }
    return !m.gone;
  }
  let t = town(m.tg); const foes = w[m.sd === 'A' ? 'D' : 'A']; if (!t || t.dead || !foes.includes(t.n)) { t = foeTown(n, w, m.x, m.y, m.sd); if (!t) return disband(m); m.tg = t.id; m.tx = t.x; m.ty = t.y; }
  const d = dist(m.x, m.y, t.x, t.y), st = m.sp * dt * (W.road[tidx(m.x, m.y)] ? 1.5 : 1) / Math.max(1, BIOMES[W.biome[tidx(m.x, m.y)]].move * .6); m.mor = Math.min(1, m.mor + .004 * dt);
  if (d > .9) { const f = Math.min(1, st / d); m.x += (t.x - m.x) * f; m.y += (t.y - m.y) * f; if (d > st + .9) return true; }
  // Siege: militia and walls against the attackers.
  const tn = nation(t.n), def = (t.pop * .09 + 3) * tn.str * (1 + tn.fx.def * (.3 + t.infra * .7)) * (.5 + tn.stab / 120), ea = m.tr * n.str * m.mor * genSkill(m); m.ft = 1; t.siege = W.t + 40; if (t.hold === undefined) t.hold = 1;
  const r = ea / Math.max(.1, def), la = Math.min(m.tr, m.tr * k * clamp(.8 / r, .1, 2.2)); m.tr -= la; m.loss += la; t.hold -= k * .9 * clamp(r, 0, 3); m.mor = clamp(m.mor - la / (m.tr0 + 1), .1, 1); t.food *= 1 - .01 * dt; t.fr *= 1 - .004 * dt;
  const kd = casualties(t, Math.min(t.pop * .02, def / tn.str * k * .25 * Math.min(r, 2)), 'war'); w.cas[m.sd === 'A' ? 1 : 0] += kd; if (chance(.06 * dt)) damageTown(t, .05 * (n.era > 5 ? 2 : 1)); fxAt('fight', t.x + rr(-1, 1), t.y + rr(-1, 1), n.era);
  if (m.bt !== 't' + t.id) { m.bt = 't' + t.id; w.bat++; logEv('war', `${n.n} lays siege to ${t.name}`, { s: t.id, n: n.id, w: w.id }, t.pop > 3e3 ? 2 : 1); }
  if (t.hold <= 0) capture(t, n, m, w); else if (m.tr < m.tr0 * .3 || m.mor < .35) { w.sc += (m.sd === 'A' ? -1 : 1) * .15; logEv('war', `${t.name} holds against ${n.n}`, { s: t.id, w: w.id }, 1); tn.legit = clamp(tn.legit + .04, 0, 1); return disband(m); }
  return true;
}
function nearTown(x, y, max = 40) { let b = null, bd = max; for (const s of W.S) if (!s.dead) { const d = dist(x, y, s.x, s.y); if (d < bd) { bd = d; b = s; } } return b; }
function capture(s, n, m, w) {
  const o = nation(s.n), wasCap = o.cap === s.id, L = person(n.ld), cruel = (L ? L.g[T.AGG] : .5) * (1 - n.pol.tol * .5), k = casualties(s, s.pop * rr(.004, .05) * cruel * C.warLethal, 'war'); w.cas[m.sd === 'A' ? 1 : 0] += k; damageTown(s, .2 + cruel * .2); refugees(s, .05 + cruel * .1); s.hold = .5; s.siege = 0; m.bt = 0; flushLoss(m);
  w.sc += (m.sd === 'A' ? 1 : -1) * (wasCap ? .9 : .3); o.legit = clamp(o.legit - (wasCap ? .25 : .08), 0, 1); n.legit = clamp(n.legit + .05, 0, 1); const g = person(m.gen); if (g) { g.f += 30; life(g, `Captured ${s.name}`); } fxAt('boom', s.x, s.y, .5);
  if (!C.conquest) { logEv('war', `${n.n} sacks ${s.name}`, { s: s.id, n: n.id, w: w.id }, 2); s.food = 0; disband(m); return; }
  logEv('war', `${n.n} captures ${s.name}${wasCap ? ', capital of ' + o.n : ''}`, { s: s.id, n: n.id, w: w.id }, wasCap || s.pop > 2e4 ? 3 : 2); w.cap.push([s.id, o.id, n.id]);
  const ol = person(o.ld); if (wasCap && ol && ol.s === s.id) { if (chance(.4)) kill(ol, 'exec', `after the fall of ${s.name}`); }
  transferTown(s, n.id, `is conquered by ${n.n}`); s.agit = 25; for (const q of W.movers) if (q.k === 'army' && q.home === s.id && q.n !== n.id) q.home = o.cap;
}
function transferTown(s, nid, why) { const o = nation(s.n); if (s.n === nid) return; s.n = nid; s.rev++; for (const f of o.fac) if (f.reg) f.reg = f.reg.filter(i => i !== s.id); for (const id of s.ids.slice()) { const p = person(id); if (p.rule === o.id) { const t = W.S.find(q => !q.dead && q.n === o.id); if (t) { s.ids.splice(s.ids.indexOf(id), 1); p.s = t.id; t.ids.push(id); } } } if (onOwner) for (const i of s.tiles) onOwner(i); const left = townsOf(o); if (!left.length) endNation(o, why); else if (o.cap === s.id) moveCapital(o, left); }
function endWar(w, win, forced) {
  if (w.end) return; w.end = W.t; w.win = win; const A = w.A.map(nation), D = w.D.map(nation), yrs = (W.t - w.t0) / YEAR;
  for (const a of w.A) for (const d of w.D) { const r = relOf(a, d, true); r.war = 0; r.truce = W.t + rr(8, 18) * YEAR; r.ten = 15; r.gr = clamp(r.gr + 20 + w.cap.length * 5, 0, 70); r.op = Math.min(r.op, -20); }
  for (const m of W.movers) if (m.k === 'army' && m.w === w.id) disband(m); let txt = 'in a stalemate';
  if (win) { const V = win === 'A' ? A : D, X = win === 'A' ? D : A; V[0].legit = clamp(V[0].legit + .15, 0, 1); V[0].stab += 5; X[0].legit = clamp(X[0].legit - .2, 0, 1); txt = `in victory for ${V[0].n}`; if (!X[0].dead && !forced && X[0].gdp) { const g = X[0].gdp * .05; X[0].gold -= g; V[0].gold += g; if (w.cause === 'ideology' && X[0].stab < 40 && C.govChange && GOVS[V[0].gov].era <= X[0].era) changeGov(X[0], V[0].gov, 'is remade by the victors'); } }
  else if (C.conquest) for (const [sid, from, to] of w.cap) { const s = town(sid), f = nation(from); if (!s.dead && !f.dead && s.n === to && chance(.5)) transferTown(s, from, 'is dissolved by treaty'); }
  if (/Civil/.test(w.n) && win && C.conquest) { const V = win === 'A' ? A[0] : D[0], X = win === 'A' ? D[0] : A[0]; if (!X.dead && !V.dead) { for (const s of townsOf(X)) transferTown(s, V.id, 'is reunited with ' + V.n); txt = `and ${V.n} is whole again`; } }
  flagWars(); logEv('war', `The ${w.n} ends ${txt} after ${yrs < 1 ? 'months' : Math.round(yrs) + (Math.round(yrs) === 1 ? ' year' : ' years')}, ${fmt(w.cas[0] + w.cas[1])} dead`, { w: w.id, n: w.A[0] }, 3);
}
function nuclear(n, w, side) {
  const losing = (side === 'A' ? -w.sc : w.sc) > .6, L = person(n.ld), p = (losing ? .035 : .002) * (.3 + (L ? L.g[T.AGG] : .5)) * (1 - (W.taboo || 0) * .7) * C.aggression; if (!chance(p)) return;
  const foes = w[side === 'A' ? 'D' : 'A'], t = pickW(W.S.filter(s => !s.dead && foes.includes(s.n)), s => s.pop); if (!t) return; const f = nation(t.n); strike(n, t); if (f.nuk >= 1 && !f.dead) { let k = Math.min(6, Math.ceil(f.nuk * .2)); while (k-- > 0 && f.nuk >= 1) { const u = pickW(townsOf(n), s => s.pop); if (!u) break; strike(f, u); } }
}
function strike(n, t) { n.nuk -= 1; logEv('war', `${n.n} drops a nuclear weapon on ${t.name}`, { s: t.id, n: n.id }, 4); W.taboo = clamp((W.taboo || 0) + .5, 0, 1); first('nuke', `The first nuclear weapon is used in war, against ${t.name}`, { s: t.id }, 4); disaster('nuke', t.x, t.y, 1, n.n); }
