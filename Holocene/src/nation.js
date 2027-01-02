'use strict';
// States: leadership, policy, grievances, political movements and research.

// Each government has several ways to style itself; a state keeps the one its identity picks.
const STYLES = {
  band: ['The {n} people', 'The {n} bands', 'Hearths of {n}'], chiefdom: ['{n} Chiefdom', 'Clans of {n}', 'Chieftaincy of {n}'], monarchy: ['Kingdom of {n}', '{n} Crownlands', 'Throne of {n}'], empire: ['{n} Empire', 'Empire of {n}', 'Great {n}'], feudal: ['Realm of {n}', 'Duchies of {n}', 'Fiefs of {n}'], theocracy: ['Holy {n}', 'See of {n}', 'Sacred {n}'],
  cityrep: ['Republic of {n}', 'Free Cities of {n}', '{n} League'], democracy: ['Republic of {n}', 'Commonwealth of {n}', 'United {n}', '{n} Federal Republic'], dictator: ['State of {n}', '{n} National State', 'Nation of {n}'], commune: ['People’s Republic of {n}', 'Workers’ Republic of {n}', '{n} Union'], constit: ['United Kingdom of {n}', 'Crown of {n}', 'Dominion of {n}'],
  junta: ['Military Government of {n}', '{n} Directorate'], technate: ['{n} Technate', '{n} Systems State'], federation: ['{n} Federation', 'Concord of {n}'], aigov: ['{n} Stewardship', 'Lattice of {n}'],
};
const fullNation = n => { const a = STYLES[n.gov]; return a[n.sty % a.length].replace('{n}', n.n); };

// ---------- names and flags ----------
// Map colours: the candidate least like any living country's, measured with the eye's weight on green.
function countryColor() {
  const live = W.N.filter(x => !x.dead).map(x => hexRgb(x.col)), seen = new Set(W.N.filter(x => !x.dead).map(x => x.col)); let best, bd = -1;
  for (let k = 0; k < 24; k++) { const c = freshColor(seen), q = hexRgb(c); let d = 1e9; for (const o of live) d = Math.min(d, 2 * (q[0] - o[0]) ** 2 + 4 * (q[1] - o[1]) ** 2 + 3 * (q[2] - o[2]) ** 2); if (d > bd) { bd = d; best = c; } seen.add(c); }
  return best;
}
const LAND_END = ['ia', 'land', 'mark', 'stan', 'ora', 'esh', 'and', 'ria', 'heim', 'ova', 'en', 'al'];
function countryName(c, par, at) {
  const L = c.lang, used = new Set(W.N.filter(x => !x.dead).map(x => x.n)), stem = c.n.replace(/(ari|ite|ese|an|ir|ish|oi)$/, ''), h = par && person(par.ld);
  for (let k = 0; k < 30; k++) {
    const r = rnd(); let n = r < .34 ? stem + (L.le || (L.le = pick(LAND_END))) : r < .5 ? rawWord(L, 2) + pick(LAND_END) : r < .6 && at ? at.name : r < .68 && par && par.cult === c.id ? pick(['North ', 'South ', 'East ', 'West ', 'New ', 'Upper ']) + par.n.replace(/^(North|South|East|West|New|Upper|Free) /, '') : r < .74 && h ? h.sn + pick(['ia', 'land', 'ine']) : placeName(L);
    n = n.replace(/([aeiou])\1+/g, '$1').replace(/[aeiou]{3,}/g, m => m.slice(0, 2)); n = n.split(' ').map(cap).join(' '); if (n.length > 3 && n.length < 15 && !used.has(n)) return n;
  }
  return placeName(L) + ' ' + (W.N.length + 1);
}
// A flag is data: layout l, three colours c, emblem e, its place p and colour ec. Cloth colours are a
// small heraldic set, so neighbouring flags stay crisp at map size.
const CLOTH_F = ['#c8372f', '#22478f', '#f4efe2', '#edb93a', '#2a7a4b', '#1f1b2a', '#5fb0d8', '#e07b2c', '#7c2f62', '#2b8f8a'];
const LAYOUTS = ['hband3', 'vband3', 'hband2', 'vband2', 'solid', 'cross', 'nordic', 'saltire', 'canton', 'wedge', 'diagonal', 'border', 'stripes', 'rays', 'quarters', 'chevron'];
const EMB_ERA = [['hand', 'sun', 'paw', 'moon'], ['sun', 'wheat', 'tree', 'moon', 'bull'], ['sun', 'bull', 'wheel', 'moon', 'mount'], ['eagle', 'laurel', 'wheel', 'sun', 'moon'], ['lion', 'castle', 'crown', 'key', 'eagle', 'tree'], ['ship', 'crown', 'eagle', 'star', 'key'], ['star', 'gear', 'eagle', 'wheat'], ['star', 'sun', 'tree', 'gear', 'mount'], ['star', 'ring', 'wave', 'tree'], ['ring', 'atom', 'wave', 'star']];
function makeFlag(n, par) {
  const g = n.gov, e = n.era, c = cult(n.cult), at = town(n.cap), P = par && par.flag; let col = some(CLOTH_F, 3);
  // Kin share colours: a breakaway or a reformed state keeps part of the older banner.
  if (P) { col = P.c.slice(); col[ri(0, 2)] = pick(CLOTH_F.filter(x => !col.includes(x))); if (chance(.5)) col.reverse(); } else if (c.fc) col[0] = c.fc; c.fc = c.fc || col[0];
  if (g === 'commune') { col[0] = '#c8372f'; if (col[1] === col[0]) col[1] = '#edb93a'; } if (g === 'theocracy' && !col.includes('#f4efe2')) col[1] = '#f4efe2'; if (n.pol.green > .6) col[0] = '#2a7a4b'; if (new Set(col).size < 3) for (let i = 0; i < 3; i++) if (col.indexOf(col[i]) !== i) col[i] = pick(CLOTH_F.filter(x => !col.includes(x)));
  let l = e < 2 ? pick(['solid', 'solid', 'border', 'hband2']) : g === 'commune' ? pick(['solid', 'canton', 'hband2', 'wedge']) : g === 'theocracy' ? pick(['cross', 'nordic', 'vband2', 'solid', 'rays']) : g === 'dictator' || g === 'junta' ? pick(['hband3', 'diagonal', 'solid', 'rays', 'border']) : g === 'empire' ? pick(['quarters', 'rays', 'border', 'saltire', 'hband2']) : e < 6 ? pick(['quarters', 'cross', 'saltire', 'nordic', 'hband2', 'chevron', 'border', 'stripes']) : pick(LAYOUTS);
  if (P && chance(.35)) l = P.l; const sea = at && at.port && chance(.3), faith = n.faith && W.faiths[n.faith], need = l === 'solid' || l === 'border' || e < 3;
  let em = need || chance(.55) ? pick(EMB_ERA[e]) : ''; if (g === 'commune') em = pick(['star', 'gear', 'wheat']); if (g === 'monarchy' && chance(.4)) em = pick(['crown', 'lion']); if (g === 'aigov') em = 'ring'; if (sea && em) em = e > 2 ? pick(['ship', 'wave']) : 'wave'; if (faith && g === 'theocracy') em = pick(['sun', 'moon', 'laurel', 'key']); if (P && P.e && chance(.5)) em = P.e; if ('cross nordic saltire quarters stripes'.includes(l) && g !== 'theocracy' && chance(.6)) em = '';
  const p = l === 'canton' || l === 'stripes' ? 'canton' : l === 'wedge' || l === 'chevron' ? 'hoist' : 'mid', under = { hband3: col[1], vband3: col[1], canton: col[1], stripes: col[1], wedge: col[2], chevron: col[2], cross: col[1], nordic: col[1], saltire: col[1] }[l] || col[0], lum = h => { const q = hexRgb(h); return q[0] * .3 + q[1] * .59 + q[2] * .11; };
  const ec = CLOTH_F.filter(x => Math.abs(lum(x) - lum(under)) > 85).sort((a, b) => col.includes(b) - col.includes(a) || rnd() - .5)[0] || '#f4efe2'; return { l, c: col, e: em, p, ec };
}
function newFlag(n, par) { if (n.flag) { n.oldFlags = n.oldFlags || []; n.oldFlags.push([n.flag, W.t]); if (n.oldFlags.length > 8) n.oldFlags.shift(); } n.flag = makeFlag(n, n.flag ? n : par); }
const townsOf = n => W.S.filter(s => !s.dead && s.n === n.id);
const liveNations = () => W.N.filter(n => !n.dead);

function newNation(cultId, par) {
  const c = cult(cultId), n = {
    id: W.N.length, n: '', sty: ri(0, 11), col: countryColor(), cult: cultId, faith: par ? par.faith : 0, gov: par ? par.gov : 'band', ld: 0, rulers: [], cap: -1, t0: W.t, pa: par ? par.id : -1,
    tech: par ? { ...par.tech } : {}, res: null, prog: 0, lit: par ? par.lit : .02, stab: 60, legit: .7, exh: 0, ineq: par ? par.ineq : .15, gdp: 0, gold: 10, cyc: 1, pool: 0, nuk: 0, fear: 0,
    pol: par ? { ...par.pol } : { tax: .05, wel: .1, edu: .05, mil: .25, tol: .5, rep: .2, open: .5, green: .1 }, lock: {}, fac: [], resUse: {}, st: { b: 0, d: 0, by: 0, dy: 0, cause: {}, war: 0, wars: 0, ly: [0, 0], series: [], every: 1 }, nbr: [], pop: 0, atWar: false, bn: ri(0, 5), ev: [],
  };
  n.n = countryName(c, par, null); W.N.push(n); techEffects(n); resUse(n); newFlag(n, par);
  if (par) { const r = relOf(n.id, par.id, true); r.op = 20; r.truce = W.t + 15 * YEAR; }
  return n;
}
function resUse(n) { n.resUse = { 1: n.era >= 1 || has(n, 'megalith') }; for (const t of TECHS) if (t.fx.res && n.tech[t.id]) n.resUse[t.fx.res] = true; if (has(n, 'coin')) n.resUse[4] = true; }
function endNation(n, why) {
  if (n.dead) return; n.dead = true; n.deadT = W.t; n.why = why; const l = person(n.ld); if (l) { delete l.rule; delete l.title; } n.ld = 0;
  for (const w of W.wars) if (!w.end) { w.A = w.A.filter(i => i !== n.id || w.A.length === 1); w.D = w.D.filter(i => i !== n.id || w.D.length === 1); if (w.A.includes(n.id) || w.D.includes(n.id)) endWar(w, w.A.includes(n.id) ? 'D' : 'A', true); }
  W.movers = W.movers.filter(m => !(m.k === 'army' && m.n === n.id)); flagWars();
  logEv('nation', `${fullNation(n)} ${why || 'ceases to exist'} after ${Math.max(1, Math.round((W.t - n.t0) / YEAR))} years`.replace(/ 1 years$/, ' a year'), { n: n.id }, 3);
}
function moveCapital(n, left) { const b = left.reduce((a, s) => s.pop > a.pop ? s : a); n.cap = b.id; n.legit -= .15; logEv('nation', `${b.name} becomes the capital of ${n.n}`, { s: b.id, n: n.id }, 1); }

// ---------- leadership ----------
function candidates(n) { const o = []; for (const s of W.S) if (!s.dead && s.n === n.id) for (const id of s.ids) { const p = person(id), a = ageOf(p); if (a >= 20 && a < 75 && p.rule === undefined) o.push(p); } return o; }
function heirOf(n, o) {
  const ok = p => p && p.dd === undefined && p.s >= 0 && town(p.s) && town(p.s).n === n.id && p.rule === undefined, seen = new Set();
  const line = (p, d) => { if (!p || d > 3 || seen.has(p.id)) return null; seen.add(p.id); const k = p.kids.map(person).filter(Boolean).sort((a, b) => a.bd - b.bd); for (const c of k) { if (ok(c)) return c; const g = line(c, d + 1); if (g) return g; } return null; };
  let h = line(o, 0); if (h) return h; for (const pid of [o.fa, o.mo]) { h = line(person(pid), 0); if (h && h.id !== o.id) return h; } return null;
}
function succession(n, old, cause) {
  if (n.dead) return; const g = GOVS[n.gov]; let p = null, how = '';
  if (old && g.succ === 'heir') { p = heirOf(n, old); if (p) how = (old.kids.includes(p.id) ? `${p.x ? 'daughter' : 'son'} of ${old.n}` : `a relative of ${old.n}`); else { n.legit -= .3; n.stab -= 12; how = 'after a disputed succession'; if (n.era > 0) logEv('pol', `${old.n} of ${n.n} dies without an heir`, { n: n.id, p: old.id }, 2); } }
  if (!p) { const c = candidates(n); if (c.length) p = pickW(c, q => { const a = ageOf(q); return Math.pow(.1 + q.g[T.CHA] * (g.succ === 'coup' ? .4 : 1) + q.g[T.AMB] * .8 + (g.succ === 'elder' ? a / 50 : 0) + (g.succ === 'coup' ? q.g[T.AGG] : 0) + (g.succ === 'council' ? q.g[T.INT] : 0) + q.f * .008, 4); }); }
  if (!p) { const s = town(n.cap); if (s && !s.dead) p = promote(s, chance(.75) ? 0 : 1, 25, 60); }
  if (!p) { n.ld = 0; return; } enthrone(n, p, how || (g.succ === 'elect' ? 'by election' : g.succ === 'coup' ? 'by force' : 'by acclaim'));
}
function enthrone(n, p, how) {
  const o = person(n.ld); if (o && o.id !== p.id) { delete o.rule; delete o.title; life(o, `Left power in ${n.n}`); }
  const last = n.rulers[n.rulers.length - 1]; if (last && last[3] === undefined) last[3] = W.t;
  p.rule = n.id; n.ld = p.id; p.f = Math.max(p.f, 60) + 20; p.title = GOVS[n.gov].ruler; if (p.title === 'Monarch') p.title = p.x ? 'Queen' : 'King'; if (p.title === 'Emperor' && p.x) p.title = 'Empress';
  if (GOVS[n.gov].succ === 'heir') { let k = 1; for (const r of n.rulers) if (r[2] === p.n && r[0] !== p.id) k++; p.ord = k > 1 ? k : 0; }
  const same = o && o.h === p.h; n.legit = clamp(GOVS[n.gov].succ === 'coup' ? .4 : same ? .8 : .62, 0, 1);
  n.rulers.push([p.id, W.t, p.n, undefined]); if (n.rulers.length > 90) n.rulers.splice(1, 1); life(p, `Became ${p.title.toLowerCase()} of ${n.n} ${how || ''}`.trim());
  if (n.era > 0 || n.pop > 300) logEv('lead', `${fullName(p)} takes power in ${n.n}${how ? ', ' + how : ''}`, { n: n.id, p: p.id }, 1);
}
function changeGov(n, g, how) { if (n.gov === g || !GOVS[g]) return; const o = govName(n); n.gov = g; n.legit = .65; n.govT = W.t; n.exh *= .5; logEv('pol', `${n.n} ${how || 'changes'} from ${o.toLowerCase()} to ${GOVS[g].n.toLowerCase()}`, { n: n.id }, 2); first('gov' + g, `${n.n} is the first ${GOVS[g].n.toLowerCase()}`, { n: n.id }, 2); n.sty = ri(0, 11); newFlag(n); if (/turns|remade|slides/.test(how || '') && chance(.35)) { const old = n.n; n.n = countryName(cult(n.cult), null, town(n.cap)); logEv('nation', `${old} takes the name ${n.n} and raises a new flag`, { n: n.id }, 2); } const p = person(n.ld); if (p) { p.title = GOVS[g].ruler === 'Monarch' ? (p.x ? 'Queen' : 'King') : GOVS[g].ruler; } }
function govYear(n, ts) {
  const g = GOVS[n.gov], e = n.era, c = cult(n.cult).v; let to = null;
  if (n.gov === 'band') { if (n.pop > 160 || e >= 2) to = 'chiefdom'; }
  else if (n.gov === 'chiefdom' && e >= 2 && (n.pop > 1200 || e > 3)) to = n.faith && c.pie > .62 && chance(.5) ? 'theocracy' : e >= 3 && c.open > .58 && c.trad < .55 ? 'cityrep' : 'monarchy';
  else if (n.gov === 'monarchy' && e < 6 && ts.length > 9 && new Set(ts.map(s => s.cult)).size > 1) to = 'empire';
  else if ((n.gov === 'monarchy' || n.gov === 'empire') && e === 4 && n.stab < 45) to = 'feudal';
  else if (n.gov === 'feudal' && e >= 5) to = 'monarchy';
  else if ((n.gov === 'monarchy' || n.gov === 'empire') && e >= 6 && n.lit > .4 && n.stab > 50) to = 'constit';
  else if (e > g.max) to = c.open + n.lit > 1.05 ? 'democracy' : 'dictator';
  else if (n.gov === 'constit' && e >= 7 && chance(.1)) to = 'democracy';
  else if (e >= 9 && GOVS[n.gov].vote && has(n, 'mind') && n.stab > 62 && chance(.1)) to = c.coll > .5 ? 'aigov' : 'federation';
  if (to && chance(.06)) { changeGov(n, to, 'evolves'); if (GOVS[to].succ === 'elect') election(n); }
}

// ---------- the state year ----------
function nationYear(n) {
  const ts = townsOf(n); if (!ts.length) { endNation(n, 'fades away'); return; } const e0 = n.era, g = GOVS[n.gov], cv = cult(n.cult).v, ld = person(n.ld);
  n.pop = ts.reduce((a, s) => a + s.pop, 0); n.peak = Math.max(n.peak || 0, n.pop); n.towns = ts.length; n.area = ts.reduce((a, s) => a + s.tiles.length, 0); n.st.ly = [n.st.by, n.st.dy]; n.st.by = n.st.dy = 0;
  if (!ld || ld.dd !== undefined) succession(n, ld, 'vacancy');
  if (!town(n.cap) || town(n.cap).dead || town(n.cap).n !== n.id) moveCapital(n, ts);
  const cap_ = town(n.cap), L = person(n.ld), lg = L ? L.g : [.5, .5, .5, .5, .5, .5, .5, .5];
  n.gdp = C.economy ? ts.reduce((a, s) => a + s.pop * s.wealth, 0) : n.pop; n.pool *= .55;
  if (L && n.era > 0) { const mf = {}; for (const s of ts) { const f = mainFaith(s); if (f) mf[f] = (mf[f] || 0) + s.pop; } const bf = Object.keys(mf).sort((a, b) => mf[b] - mf[a])[0]; if (bf && +bf !== n.faith && mf[bf] > n.pop * .5 && chance(.08)) { n.faith = +bf; logEv('faith', `${W.faiths[bf].n} becomes the faith of ${n.n}`, { n: n.id }, 2); } if (n.faith && n.lit > .8 && g.free > .6 && chance(.03)) n.faith = 0; }
  const ca = {}; for (const s of ts) ca[s.cult] = (ca[s.cult] || 0) + s.pop; const bc = +Object.keys(ca).sort((a, b) => ca[b] - ca[a])[0]; if (bc !== n.cult && ca[bc] > n.pop * .6 && chance(.1)) n.cult = bc;
  // Policy drifts toward what this government, culture, ruler and situation favour.
  const want = { tax: g.tax + (n.atWar ? .05 : 0), wel: (g.equal ? .6 : g.vote ? .35 : .08) * (n.era > 5 ? 1 : .4), edu: clamp(n.era * .05 + cv.open * .15 + lg[0] * .15, 0, .8), mil: clamp(cv.mil * .5 + lg[5] * .25 + (n.atWar ? .35 : 0) + (g.war - 1), .03, 1), tol: clamp(cv.open * .55 + g.free * .35 + n.lit * .2 + (n.faith ? ten(cap_, 'tol') : 0) - n.fear * .3, 0, 1), rep: clamp((1 - g.free) * .55 + n.fear * .4 + lg[5] * .2 - .1, 0, 1), open: clamp(cv.open * .6 + g.free * .4 - n.fear * .2, 0, 1), green: n.era < 6 ? .1 : clamp(n.lit * .3 + (W.cl.dT - W.cl.osc) * .12 + (n.greenB || 0), 0, 1) };
  for (const k in want) if (!(n.lock[k] > W.t)) n.pol[k] = lerp(n.pol[k], want[k], .12);
  const rich = n.gdp / Math.max(1, n.pop); n.gold = clamp(n.gold + n.gdp * (n.pol.tax - .5 * (n.pol.wel * .3 + n.pol.edu * .2 + n.pol.mil * .35) * (n.atWar ? 1.7 : 1)) * .1, -n.gdp, n.gdp * 3);
  if (C.recessions && n.era > 4) { n.cyc = lerp(n.cyc, 1 + Math.sin(W.t / YEAR * .7 + n.id) * .06, .3); if (chance(.022)) { n.cyc = rr(.62, .8); if (n.pop > 2e5) logEv('econ', `The economy of ${n.n} collapses into depression`, { n: n.id }, 2); } } else n.cyc = 1;
  n.ineq = clamp(lerp(n.ineq, (.15 + Math.min(e0, 7) * .045 + n.fx.ineq - n.pol.wel * .35 - (g.equal ? .2 : 0)) * C.inequality, .08), .02, .95);
  n.lit = lerp(n.lit, clamp(n.fx.lit * (.35 + n.pol.edu * 1.3), .01, .995), .035); n.exh = Math.max(0, n.exh - (n.atWar ? 0 : .05)); n.fear = Math.max(0, n.fear - .04);
  if (L) n.legit = clamp(n.legit + (lg[2] - .45) * .03 + (cap_.fr > 1 ? .01 : -.03), 0, 1);
  grievances(n, ts, g, cap_); if (C.govChange) govYear(n, ts);
  if (C.factions) factionsYear(n, ts, g, L); else n.fac = [];
  if (C.elections && GOVS[n.gov].vote && W.t > (n.vote || 0)) { n.vote = W.t + 4 * YEAR; election(n); }
  if (C.tech) research(n, ts, lg); if (n.fx.nuke && C.nukes && n.pol.mil > .3) n.nuk = Math.min(60, n.nuk + .4 * n.pol.mil * (n.pol.green > .6 ? .2 : 1));
  if (n.era >= 2 && n.stab > 58 && rich > 2 && chance(.006 + (n.era > 6 ? .004 : 0))) wonder(n, ts);
  n.emit = n.era >= 6 ? n.pop / 1e6 * Math.max(0, n.fx.pol) * (1 - n.pol.green * .7) : 0;
  pushSeries(n.st, [Math.round(n.pop), +rich.toFixed(1), Math.round(n.stab), n.towns]);
}
function newEra(n, e0) { if (n.era > e0) { first('era' + n.era, `${n.n} leads the world into the ${ERAS[n.era].n}`, { n: n.id, s: n.cap }, 4) || logEv('era', `${n.n} enters the ${ERAS[n.era].n}`, { n: n.id, s: n.cap }, 2); if (n.era >= 6 && e0 < 6) n.stab -= 8; if (n.era === 2 || n.era === 6 && chance(.4)) newFlag(n); } W.era = Math.max(...liveNations().map(x => x.era)); }
const WONDERS = ['Lighthouse', 'Great Temple', 'Hanging Gardens', 'Colossus', 'Grand Library', 'Sun Gate', 'Cathedral', 'Palace', 'Observatory', 'Triumphal Arch', 'Iron Tower', 'Opera House', 'Skyneedle', 'Orbital Lift', 'Memory Vault'];
function wonder(n, ts) { const s = pickW(ts.filter(t => !t.wonder && t.pop > 400), t => t.pop); if (!s) return; const k = clamp(Math.floor((n.era - 2) * 1.7 + rnd() * 3), 0, WONDERS.length - 1); s.wonder = [`${WONDERS[k]} of ${s.name}`, n.era, W.t]; if (s.b.length) { const b = s.b.reduce((a, q) => Math.hypot(q[0], q[1]) < Math.hypot(a[0], a[1]) ? q : a); b[2] = 4; b[3] = n.era; } s.rev++; n.stab += 4; logEv('cult', `The ${s.wonder[0]} is completed`, { s: s.id, n: n.id }, 3); }

// Research speed depends on people, schooling, peace, neighbours and gifted minds rather than a clock.
function research(n, ts, lg) {
  const open = TECHS.filter(t => !n.tech[t.id] && t.era <= Math.min(n.era + (n.era < 9 ? 1 : 0), +C.maxEra) && t.need.every(r => n.tech[r]) && (t.era <= n.era || ERA_TECHS[n.era].filter(q => n.tech[q.id]).length >= ERA_TECHS[n.era].length * .6));
  if (!n.res || n.tech[n.res] || !open.some(t => t.id === n.res)) {
    if (!open.length) { n.res = null; return; } const cap_ = town(n.cap), sick = (n.st.cause.epi || 0) > n.pop * .1, hungry = cap_.fr < 1;
    n.res = pickW(open, t => (t.era < n.era ? 3 : 1) * (1 + (hungry ? (t.fx.food || 0) * 8 : 0) + (n.atWar ? ((t.fx.war || 0) + (t.fx.def || 0)) * 3 : 0) + (sick ? (t.fx.med || 0) * 5 : 0) + (cap_.port ? (t.fx.naval || 0) * .8 : 0)) * (n.nbr.some(m => nation(m).tech[t.id]) ? 2.5 : 1)).id; n.prog = 0;
  }
  const t = TECH[n.res], E = ERAS[t.era], per = E.dur / ERA_TECHS[t.era].length, known = n.nbr.reduce((a, m) => a + (nation(m).tech[t.id] ? 1 : 0), 0);
  const v = C.techRate / per * clamp(Math.pow(n.pop / E.pop, .22), .3, 2.2) * (.7 + n.lit * .5) * GOVS[n.gov].sci * (.6 + n.stab / 150) * (.8 + lg[0] * .4) * (.8 + n.pol.edu * .5) * (1 + Math.min(known, 4) * .55 * C.diffuse) * (1 + (n.faith ? ten(town(n.cap), 'sci') : 0)) * (n.exh > .5 ? .7 : 1);
  n.prog += v + (n.sciBoost || 0) * .4; n.sciBoost = 0;
  if (n.prog >= 1) { learn(n, t.id); n.prog = 0; n.res = null; }
  else if (C.darkAges && n.stab < 18 && n.era > 1 && n.era < 7 && chance(.03)) { const l = ERA_TECHS[n.era].filter(q => n.tech[q.id]); if (l.length) { const q = pick(l); delete n.tech[q.id]; techEffects(n); logEv('sci', `${n.n} forgets the craft of ${q.n.toLowerCase()} in the chaos`, { n: n.id }, 2); } }
}
function learn(n, id) { n.tech[id] = 1; const e0 = n.era; techEffects(n); resUse(n); const t = TECH[id]; if (!first('tech_' + id, `${n.n} is first to master ${t.n.toLowerCase()}`, { n: n.id, s: n.cap }, 2)) logEv('sci', `${n.n} adopts ${t.n.toLowerCase()}`, { n: n.id }, 0); if (id === 'orbit') first('sat', `${n.n} places the first satellite in orbit`, { s: n.cap }, 4); if (id === 'moon') first('moonc', `People of ${n.n} live on the Moon`, { s: n.cap }, 4); if (id === 'ark') first('arkl', `An ark from ${n.n} leaves for another star`, { s: n.cap }, 4); if (e0 !== n.era) newEra(n, e0); }

// ---------- grievance and movements ----------
function grievances(n, ts, g, cap_) {
  let tot = 0, pw = 0; const reach = ERAS[n.era].rad * (1.1 + n.fx.tr), base = { hunger: 0, inequality: 0, liberty: 0, culture: 0, faith: 0, war: 0, distance: 0, nature: 0, power: 0 };
  for (const s of ts) {
    const mf = mainFaith(s), q = s.grief = {
      hunger: clamp((.97 - s.fr) * 2.6, 0, 1), inequality: clamp(n.ineq * (1 - n.pol.wel * .5) * 1.25 - .1, 0, 1), liberty: clamp((1 - g.free) * (.12 + n.lit) * .85 + n.pol.rep * .25 - .06, 0, 1),
      culture: s.cult !== n.cult ? (1 - n.pol.tol * .8) * .8 : 0, faith: n.faith && mf && mf !== n.faith ? (1 - n.pol.tol) * .8 : 0, war: clamp(n.exh, 0, 1), distance: clamp(dist(s.x, s.y, cap_.x, cap_.y) / reach - .5, 0, 1) * (1 - g.cen * .4), nature: clamp(n.fx.pol * .07 * s.urban * (1 - n.pol.green), 0, .6), power: clamp(.75 - n.legit, 0, 1),
    };
    let u = 0; for (const k in q) { u += q[k] * (k === 'hunger' ? 55 : 34); base[k] += q[k] * s.pop; }
    u = (u - n.fx.hap * .13 - ten(s, 'hap') * 2 - (s.wonder ? 4 : 0) - n.pol.rep * 8) * C.instab + (s.agit || 0); s.agit = (s.agit || 0) * .6; s.un = clamp(lerp(s.un, clamp(u, 0, 100), .35), 0, 100); tot += s.un * s.pop; pw += s.pop;
  }
  n.unrest = tot / Math.max(1, pw); n.grief = {}; for (const k in base) n.grief[k] = base[k] / Math.max(1, pw);
  const size = Math.max(0, ts.length - 4 - g.cen * 14 - n.era * 3) * .9;
  n.stab = clamp(lerp(n.stab, g.stab + n.fx.stab + n.legit * 26 - 6 - n.unrest * .6 - size - n.exh * 12 - (n.gold < 0 ? 8 : 0) + n.pol.rep * 6 + (n.faith ? ten(cap_, 'stab') : 0), .3), 0, 100);
}
function factionsYear(n, ts, g, L) {
  if (n.fac.length < 5 && n.pop > 60 && chance((.015 + n.unrest * .0016) * C.instab)) {
    const ks = Object.keys(FACTIONS).filter(k => { const F = FACTIONS[k]; return n.era >= F.era && n.era <= F.max && !n.fac.some(f => f.ty === k) && F.wants !== n.gov && !(k === 'separatist' && (!C.separatism || ts.length < 3)) && !(k === 'extremist' && !C.terror) && !(k === 'sect' && !C.religion) && !(k === 'republican' && g.vote) && !(k === 'royalist' && g.succ === 'heir') && !(k === 'nobles' && n.gov === 'feudal'); });
    const k = pickW(ks, q => { const v = n.grief[FACTIONS[q].grief]; return v * v * (q === 'separatist' ? 1 + n.grief.culture * 2 : 1) + .004; }); if (k) newFaction(n, k, ts);
  }
  const mood = n.unrest / 100;
  for (const f of n.fac.slice()) {
    const F = FACTIONS[f.ty]; if (n.era > F.max) { dropFaction(n, f, 'fades as times change'); continue; }
    let gr = 0; if (f.reg) { const r = f.reg.filter(id => town(id) && !town(id).dead && town(id).n === n.id); f.reg = r; if (!r.length) { dropFaction(n, f); continue; } for (const id of r) { const q = town(id).grief; gr += Math.max(q.distance || 0, q.culture || 0, (q[F.grief] || 0)) / r.length; } } else gr = n.grief[F.grief] || 0;
    if (!person(f.ld) || person(f.ld).dd !== undefined || person(f.ld).rule !== undefined) { const c = candidates(n).filter(p => !p.fac); if (c.length) { const p = pickW(c, q => Math.pow(q.g[T.CHA] + q.g[T.AMB], 4)); p.fac = f.id; f.ld = p.id; p.f += 15; life(p, `Became leader of ${f.n}`); } }
    const ch = person(f.ld) ? person(f.ld).g[T.CHA] : .4; f.sup = clamp(f.sup + (gr * .9 + mood * .35 - .26) * .13 * (.6 + ch) - n.pol.rep * .012 * (f.mil > .5 ? 2 : 1), 0, .95); f.mil = clamp(f.mil + n.pol.rep * .02 - g.free * .015 + mood * .01, .02, 1);
    if (f.sup < .025) { dropFaction(n, f, chance(.5) ? 'loses its following' : 'dissolves'); continue; }
    act(n, f, F, ts, g, L); if (n.dead) return;
  }
}
function newFaction(n, k, ts) {
  const F = FACTIONS[k]; let reg = null, at = pickW(ts, s => s.un * Math.sqrt(s.pop)); if (k === 'separatist') { at = pickW(ts.filter(s => s.id !== n.cap), s => (s.grief.culture || 0) * 2 + (s.grief.distance || 0) + .02); if (!at) return; reg = ts.filter(s => s.id !== n.cap && (s.cult === at.cult && s.cult !== n.cult || dist(s.x, s.y, at.x, at.y) < 14) && dist(s.x, s.y, at.x, at.y) < 30).map(s => s.id).slice(0, Math.max(1, Math.floor(ts.length * .45))); }
  const fv = mainFaith(at), c = candidates(n).filter(p => !p.fac && p.rule === undefined), p = c.length ? pickW(c, q => Math.pow(q.g[T.CHA] + q.g[T.AMB], 4) * (q.s === at.id ? 3 : 1)) : null;
  const nm = pick(F.names).replace('{P}', at.name).replace('{N}', n.n).replace('{C}', cult(at.cult).n).replace('{S}', p ? p.sn : at.name).replace('{F}', fv ? W.faiths[fv].n : 'the Dawn');
  const f = { id: W.nid.f++, ty: k, n: nm, ld: p ? p.id : 0, sup: rr(.05, .12), mil: F.mil, reg, t0: W.t, acts: 0, at: at.id }; n.fac.push(f); if (p) { p.fac = f.id; p.f += 15; life(p, `Founded ${nm}`); }
  logEv('pol', `${nm} (${F.n}) forms in ${at.name} over ${GRIEFS[F.grief]}`, { s: at.id, n: n.id }, n.pop > 2e4 ? 2 : 1); return f;
}
function dropFaction(n, f, why) { n.fac = n.fac.filter(x => x !== f); const p = person(f.ld); if (p) delete p.fac; if (why && n.pop > 1000) logEv('pol', `${f.n} ${why} in ${n.n}`, { n: n.id }, 0); }
// What a movement does depends on its support, its temper and how the government answers.
function act(n, f, F, ts, g, L) {
  const at = f.reg ? town(f.reg[0]) : town(f.at) && !town(f.at).dead && town(f.at).n === n.id ? town(f.at) : town(n.cap), weak = clamp((45 - n.stab) / 45, 0, 1);
  if (F.wants === 'secede') { if (f.sup > .5 && chance(.08 + weak * .3)) secede(n, f); else if (f.sup > .2 && f.mil > .5 && C.terror && n.era > 5 && chance(.06)) attack(n, f, at); return; }
  if (f.sup > .55 && (f.mil > .45 || g.free < .4) && chance(.05 + weak * .35) && C.revolution) { revolution(n, f, F, ts, L); return; }
  if (f.ty === 'nobles' && f.sup > .35 && weak > .2 && C.civilWar && ts.length > 3 && chance(.15)) { civilWar(n, f, ts); return; }
  if (C.terror && /extremist|nationalist|communist|human|sect/.test(f.ty) && f.mil > .75 && n.era >= 6 && f.sup < .5 && chance(.16)) { attack(n, f, at); return; }
  if (C.assassin && L && f.mil > .6 && chance(.004 + weak * .012)) { const kp = person(f.ld); if (chance(.45)) { logEv('pol', `${fullName(L)} of ${n.n} is assassinated by ${f.n}`, { n: n.id, p: L.id, s: n.cap }, 3); n.fear += .3; n.stab -= 10; if (kp) kp.f += 10; kill(L, 'vio', `by assassination`); } else { logEv('pol', `An attempt on the life of ${fullName(L)} fails`, { n: n.id, p: L.id }, 2); n.pol.rep = clamp(n.pol.rep + .15, 0, 1); } return; }
  if (f.sup > .22 && chance(.16)) {
    f.acts++; const concede = g.free * .5 + (L ? L.g[T.CHA] * .3 - L.g[T.AGG] * .35 : 0) + f.sup * .4 > rr(.15, .85);
    if (concede) { f.sup *= .55; n.legit = clamp(n.legit + .08, 0, 1); const w = F.wants; let t = 'wins concessions'; if (w === 'welfare' || w === 'reform') { n.pol.wel = clamp(n.pol.wel + .2, 0, 1); n.ineq *= .88; t = 'wins relief for the poor'; } else if (w === 'green') { n.greenB = (n.greenB || 0) + .2; n.pol.green = clamp(n.pol.green + .25, 0, 1); t = 'wins laws to protect nature'; } else if (w === 'democracy' && n.era >= 5) { if (C.govChange) { changeGov(n, GOVS[n.gov].succ === 'heir' && chance(.6) ? 'constit' : 'democracy', 'reforms itself'); election(n); } dropFaction(n, f); return; } else if (w === 'theocracy') { n.pol.tol = clamp(n.pol.tol + .2, 0, 1); t = 'wins protection for its faith'; } logEv('pol', `${f.n} ${t} in ${n.n}`, { n: n.id, s: at.id }, 1); }
    else { const k = at.pop * rr(.0001, .0015) * (n.pol.rep + .3); casualties(at, k, 'vio'); f.mil = clamp(f.mil + .12, 0, 1); f.sup = clamp(f.sup + (chance(.5) ? .05 : -.08), 0, 1); n.pol.rep = clamp(n.pol.rep + .05, 0, 1); at.un = clamp(at.un + 12, 0, 100); fxAt('riot', at.x, at.y, 1); logEv('pol', `${n.n} crushes a protest of ${f.n} in ${at.name}${k >= 1 ? `, ${fmt(k)} dead` : ''}`, { n: n.id, s: at.id }, n.pop > 2e4 ? 2 : 1); }
  }
}
function attack(n, f, s) { const k = casualties(s, Math.min(s.pop * .01, rr(3, 40) * (chance(.06) ? 20 : 1)), 'terror'); f.acts++; damageTown(s, .04); n.fear = clamp(n.fear + .15, 0, 1); f.sup = clamp(f.sup - .03, 0, 1); n.stab -= 2; s.un = clamp(s.un + 6, 0, 100); fxAt('boom', s.x, s.y, .6); logEv('terror', `${f.n} attacks ${s.name}, ${fmt(Math.max(1, k))} dead`, { s: s.id, n: n.id }, 2); }
function revolution(n, f, F, ts, L) {
  n.st.revs = (n.st.revs || 0) + 1; const loyal = n.stab / 100 + n.pol.mil * .4 + n.pol.rep * .2, force = f.sup + f.mil * .3 + rnd() * .3, cap_ = town(n.cap);
  casualties(cap_, cap_.pop * rr(.002, .02), 'vio'); damageTown(cap_, .15); fxAt('riot', cap_.x, cap_.y, 2);
  if (force > loyal + .15 || !C.civilWar || ts.length < 3) {
    if (force > loyal - .1) { const p = person(f.ld), ok = F.wants && GOVS[F.wants] && n.era >= GOVS[F.wants].era ? F.wants : n.era < 2 ? 'chiefdom' : n.era < 5 ? 'monarchy' : 'democracy'; logEv('pol', `Revolution in ${n.n}: ${f.n} overthrows ${L ? fullName(L) : 'the government'}`, { n: n.id, s: n.cap }, 3); if (L) { delete L.rule; n.ld = 0; if (chance(.5)) kill(L, 'exec', 'by execution after the revolution'); else life(L, `Driven from power by ${f.n}`); } changeGov(n, ok, 'turns'); if (p && p.dd === undefined) { delete p.fac; enthrone(n, p, 'by revolution'); } else succession(n, null, 'revolution'); n.stab = 42; n.exh = 0; n.ineq *= F.wants === 'commune' ? .4 : .75; n.fac = n.fac.filter(x => x !== f); if (F.wants === 'theocracy') n.faith = mainFaith(cap_) || n.faith; for (const id of n.nbr) { const r = relOf(n.id, id); if (r) { r.op -= 15; r.ten += 12; } } }
    else { logEv('pol', `An uprising of ${f.n} fails in ${n.n}`, { n: n.id, s: n.cap }, 2); const p = person(f.ld); dropFaction(n, f); if (p && p.dd === undefined && chance(.7)) { kill(p, 'exec', `by execution in ${n.n}`); } n.pol.rep = clamp(n.pol.rep + .25, 0, 1); }
  } else civilWar(n, f, ts);
}
function splitNation(n, list, f, name) {
  const at = list.reduce((a, s) => s.pop > a.pop ? s : a), m = newNation(at.cult, n); if (name) m.n = name; m.cap = at.id; for (const s of list) { s.n = m.id; s.rev++; if (onOwner) for (const i of s.tiles) onOwner(i); }
  const p = f && person(f.ld); if (f) { n.fac = n.fac.filter(x => x !== f); if (p) delete p.fac; } m.pop = list.reduce((a, s) => a + s.pop, 0); m.gold = 0; m.faith = mainFaith(at); m.fac = [];
  if (p && p.dd === undefined) { const o = town(p.s); if (o && o.n !== m.id) { o.ids = o.ids.filter(i => i !== p.id); p.s = at.id; at.ids.push(p.id); at.pop = popOf(at); } enthrone(m, p, 'as leader of ' + f.n); } else succession(m, null, 'founding');
  m.stab = 58; const r = relOf(n.id, m.id, true); r.op = -45; r.truce = 0; return m;
}
function secede(n, f) { const list = f.reg.map(town).filter(s => s && !s.dead && s.n === n.id && s.id !== n.cap); if (!list.length) { dropFaction(n, f); return null; } const m = splitNation(n, list, f), calm = GOVS[n.gov].free > .6 && chance(.55); m.pol.tol = .6; logEv('nation', `${m.n} declares independence from ${n.n}${calm ? ', which accepts' : ''}`, { n: m.id, s: m.cap }, 3); if (calm || !C.war) relOf(n.id, m.id, true).truce = W.t + 20 * YEAR; else declareWar(n.id, m.id, 'independence', `War of ${m.n} Independence`); return m; }
function civilWar(n, f, ts) { const o = ts.filter(s => s.id !== n.cap).sort((a, b) => b.un - a.un).slice(0, Math.max(1, Math.round(ts.length * rr(.3, .5)))); if (!o.length) return null; const F = FACTIONS[f ? f.ty : 'nobles'], m = splitNation(n, o, f, (chance(.5) ? 'Free ' : 'New ') + n.n.replace(/^(Free|New) /, '')); if (F.wants && GOVS[F.wants] && GOVS[F.wants].era <= n.era) m.gov = F.wants; n.stab -= 10; logEv('war', `Civil war breaks out in ${n.n}`, { n: n.id, s: m.cap }, 3); if (C.war) declareWar(m.id, n.id, 'civil war', `${n.n} Civil War`); return m; }
function election(n) {
  const fs = n.fac.filter(f => f.mil < .65 && f.ty !== 'separatist' && f.ld && person(f.ld) && person(f.ld).dd === undefined), L = person(n.ld), inc = (.25 + n.legit * .4 + (town(n.cap).fr > 1 ? .05 : -.1)) * rr(.7, 1.2); let w = null, b = inc;
  for (const f of fs) { const v = f.sup * rr(.8, 1.6) + person(f.ld).g[T.CHA] * .15; if (v > b) { b = v; w = f; } }
  if (GOVS[n.gov].succ !== 'elect') { if (w) { const W_ = FACTIONS[w.ty].wants; if (W_ === 'welfare') n.pol.wel = clamp(n.pol.wel + .15, 0, 1); if (W_ === 'green') n.greenB = (n.greenB || 0) + .2; w.sup *= .7; n.legit += .05; logEv('pol', `${w.n} wins the election in ${n.n}`, { n: n.id }, 1); } return; }
  if (w) { const p = person(w.ld), t = FACTIONS[w.ty].wants; delete p.fac; w.ld = 0; enthrone(n, p, `elected for ${w.n}`); w.sup *= .7; if (t === 'welfare') n.pol.wel = clamp(n.pol.wel + .2, 0, 1); if (t === 'green') n.greenB = (n.greenB || 0) + .25; if (t === 'dictator' && chance(.3)) changeGov(n, 'dictator', 'slides'); }
  else if (!L || chance(.45)) succession(n, null, 'election');
}
function pushSeries(st, row) { if (((st.k = (st.k || 0) + 1) % st.every)) return; st.series.push([yearOf(W.t), ...row]); if (st.series.length > 300) { st.series = st.series.filter((_, i) => i % 2 === 0); st.every *= 2; } }

// ---------- territory ----------
// Towns only list the tiles they work. A country also holds the land around and between them: each claim
// spreads from worked land, and mountains, rivers and deserts slow it, so borders settle along them.
// Derived from the map, never saved. CLAIM[tile] is the id of the holding town, or -1.
let CLAIM = new Int32Array(0); const REACH = [7, 10, 14, 20, 26, 36, 54, 78, 96, 110];
function claimLand() {
  const n = W.w * W.h, w = W.w, c = CLAIM.length === n ? CLAIM : (CLAIM = new Int32Array(n)), Q = Array.from({ length: 118 }, () => []), cost = new Uint8Array(n).fill(255);
  for (let i = 0; i < n; i++) { const o = W.owner[i]; if (o >= 0 && !isWater(i) && W.S[o] && !W.S[o].dead) { c[i] = o; cost[i] = 0; } else c[i] = -1; }
  const step = (i, j, d) => { if (cost[j] <= d || isWater(j)) return; const b = W.biome[j], k = d + 2 + (b >= BIO.MOUNTAIN ? 5 : b === BIO.ICE ? 4 : b === BIO.DESERT ? 1 : 0) + (W.river[j] ? 2 : 0) + (hash(j, 77) < .4 ? 1 : 0); if (k < cost[j] && k <= REACH[nation(W.S[c[i]].n).era]) { cost[j] = k; c[j] = c[i]; Q[k].push(j); } };
  const out = (i, d) => { const x = i % w; if (x) step(i, i - 1, d); if (x < w - 1) step(i, i + 1, d); if (i >= w) step(i, i - w, d); if (i < n - w) step(i, i + w, d); };
  for (let i = 0; i < n; i++) if (cost[i] === 0) out(i, 0); for (let d = 1; d < Q.length; d++) for (const i of Q[d]) if (cost[i] === d) out(i, d);
  return c;
}
const holderOf = i => CLAIM.length === W.biome.length && CLAIM[i] >= 0 && W.S[CLAIM[i]] && !W.S[CLAIM[i]].dead ? W.S[CLAIM[i]] : W.owner[i] >= 0 ? W.S[W.owner[i]] : null;
