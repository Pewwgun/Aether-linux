'use strict';
// Human beings. Up to a limit everyone is an individual with parents, children and a life
// story; beyond it, births join the age cohorts of their settlement. Cohorts keep ancestry:
// each settlement remembers lineage shares of the founding houses and which recorded people
// its unrecorded children descend from, so anyone who later steps into history has a family tree.

const TRAITS = ['Intellect', 'Strength', 'Charisma', 'Ambition', 'Piety', 'Temper', 'Vitality', 'Fertility'];
const T = { INT: 0, STR: 1, CHA: 2, AMB: 3, PIE: 4, AGG: 5, VIT: 6, FER: 7 };
const AGEB = 18; // five-year age groups; index 0..17 men, 18..35 women
const person = id => W.P.get(id);
const town = id => W.S[id];
const nation = id => W.N[id];
const ageOf = p => Math.floor(((p.dd !== undefined ? p.dd : W.t) - p.bd) / YEAR);
const fullName = p => p ? (p.title ? p.title + ' ' : '') + p.n + ' ' + p.sn + (p.ord ? ' ' + roman(p.ord) : '') : 'Unknown';
const roman = n => { let s = ''; for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += r; n -= v; } return s; };
const cult = id => W.cults[id];

// ---------- chronicle ----------
const LOG_MAX = 3500;
function logEv(kind, text, ref = {}, imp = 1) {
  const e = { id: W.nid.l++, t: W.t, k: kind, x: text, i: imp, ...ref };
  if (e.s !== undefined && e.px === undefined && W.S[e.s]) { e.px = W.S[e.s].x; e.py = W.S[e.s].y; }
  W.log.push(e);
  if (W.log.length > LOG_MAX) { const cut = W.log.length - LOG_MAX * .6; W.log = W.log.filter((l, i) => l.i >= 3 || i > cut); if (W.log.length > LOG_MAX) W.log.splice(0, W.log.length - LOG_MAX * .8); }
  if (onLog) onLog(e);
  return e;
}
let onLog = null;
function first(key, text, ref, imp = 3) { if (!W.firsts[key]) { W.firsts[key] = W.t; logEv('first', text, ref, imp); return true; } return false; }
function life(p, text) { if (!p) return; p.ev.push([Math.floor(W.t), text]); if (p.ev.length > 40) p.ev.splice(6, 1); }

// ---------- demographic counters ----------
function countBirths(s, k) { W.st.b += k; W.st.by += k; const n = nation(s.n); if (n) { n.st.b += k; n.st.by += k; } s.by += k; }
function countDeaths(s, k, cause) {
  if (k <= 0) return; const a = W.st; a.d += k; a.dy += k; a.cause[cause] = (a.cause[cause] || 0) + k; a.causeY[cause] = (a.causeY[cause] || 0) + k;
  const n = s && nation(s.n); if (n) { n.st.d += k; n.st.dy += k; n.st.cause[cause] = (n.st.cause[cause] || 0) + k; } if (s) s.dy += k;
}
function popOf(s) { let t = s.ids.length; for (let i = 0; i < 36; i++) t += s.c[i]; return t; }

// ---------- individuals ----------
function newPerson(o) {
  const p = {
    id: W.nid.p++, n: '', sn: '', x: o.x, bd: o.bd === undefined ? W.t : o.bd, fa: o.fa || 0, mo: o.mo || 0, sp: 0, kids: [], ak: 0, s: o.s, g: o.g, sk: o.sk, hr: o.hr, lin: o.lin, h: o.h, gen: o.gen || 0,
    job: '', f: 0, hp: 1, ev: [], cu: o.cu, re: o.re || 0,
  };
  if (o.anc) p.anc = o.anc;
  const l = cult(p.cu).lang; p.n = personName(l, p.x); p.sn = o.sn || surName(l);
  W.P.set(p.id, p); return p;
}
function mixGenes(a, b) {
  const g = new Array(8);
  for (let i = 0; i < 8; i++) g[i] = C.genes ? +clamp((a.g[i] + b.g[i]) / 2 + gauss() * .11 + (rnd() - .5) * .03 * C.mutation, 0, 1).toFixed(3) : +clamp(.5 + gauss() * .15, 0, 1).toFixed(3);
  return g;
}
const randGenes = s => { const m = (s && s.gm) || null; return Array.from({ length: 8 }, (_, i) => +clamp((m ? m[i] : .5) + gauss() * .14, 0, 1).toFixed(3)); };
function mixLin(a, b) {
  const o = {}; for (const k in a) o[k] = a[k] / 2; for (const k in b) o[k] = (o[k] || 0) + b[k] / 2;
  const e = Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 6), t = e.reduce((q, x) => q + x[1], 0) || 1;
  return Object.fromEntries(e.map(([k, v]) => [k, +(v / t).toFixed(4)]));
}
function makeChild(mo, fa, s, tracked) {
  countBirths(s, 1);
  if (!tracked) {
    s.c[chance(.512) ? 0 : 18] += 1; mo.ak++; fa.ak++;
    s.anc.push([chance(.5) ? mo.id : fa.id, Math.floor(W.t)]); if (s.anc.length > 40) s.anc.splice(ri(0, 20), 1);
    return null;
  }
  const c = newPerson({ x: chance(.512) ? 0 : 1, fa: fa.id, mo: mo.id, s: s.id, g: mixGenes(mo, fa), sk: clamp((mo.sk + fa.sk) / 2 + gauss() * .25, 0, 5), hr: chance(.5) ? mo.hr : fa.hr, lin: mixLin(mo.lin, fa.lin), h: fa.h, sn: fa.sn, gen: Math.max(mo.gen, fa.gen) + 1, cu: s.cult, re: mo.re || fa.re });
  mo.kids.push(c.id); fa.kids.push(c.id); s.ids.push(c.id);
  life(c, `Born in ${s.name} to ${mo.n} and ${fa.n}`);
  life(mo, `Gave birth to ${c.n}`); life(fa, `Became ${c.x ? 'father to a daughter' : 'father to a son'}, ${c.n}`);
  return c;
}
// Lifts someone out of the cohorts. Ancestry comes from a recorded forebear of this settlement
// or, failing that, from a founder of its most common house.
function promote(s, sex, amin, amax) {
  const bs = []; for (let b = Math.floor(amin / 5); b <= Math.min(17, Math.floor(amax / 5)); b++) if (s.c[sex * 18 + b] >= 1) bs.push(b);
  if (!bs.length) return null;
  const b = pickW(bs, k => s.c[sex * 18 + k]), age = clamp(b * 5 + rnd() * 5, amin, amax + .99); s.c[sex * 18 + b] -= 1;
  const bd = W.t - age * YEAR; let an = null;
  const fits = s.anc.filter(a => a[1] < bd - 16 * YEAR && W.P.has(a[0])); const ex = s.anc.filter(a => Math.abs(a[1] - bd) < 6 * YEAR && W.P.has(a[0]));
  if (ex.length) an = { p: person(pick(ex)[0]), gap: 1 };
  else if (fits.length) { const a = pick(fits), q = person(a[0]); an = { p: q, gap: 1 + Math.max(1, Math.round((bd - a[1]) / YEAR / 27)) }; }
  const hk = pickW(Object.keys(s.lin), k => s.lin[k]) || 0, H = W.houses[hk];
  if (!an && H) { const q = person(H.fo); if (q) an = { p: q, gap: Math.max(1, Math.round((bd - q.bd) / YEAR / 27)) }; }
  const a = an && an.p;
  const p = newPerson({ x: sex, bd, s: s.id, g: randGenes(s), sk: clamp((s.sk || 2) + gauss() * .4, 0, 5), hr: a && chance(.4) ? a.hr : ri(0, 4), lin: Object.keys(s.lin).length ? { ...topN(s.lin, 6) } : (a ? { ...a.lin } : {}), h: a ? a.h : +hk, sn: a && an.gap < 4 ? a.sn : undefined, gen: a ? a.gen + an.gap : 0, cu: s.cult, re: mainFaith(s), anc: a ? [a.id, an.gap] : undefined });
  s.ids.push(p.id); life(p, `Stepped into the records of ${s.name}`);
  if (age >= 16) giveJob(p, s);
  return p;
}
const topN = (o, k) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k), t = e.reduce((q, x) => q + x[1], 0) || 1; return Object.fromEntries(e.map(([a, v]) => [a, +(v / t).toFixed(4)])); };

const CAUSE = { age: 'old age', ill: 'illness', infant: 'infancy', hunger: 'hunger', war: 'war', epi: 'epidemic', dis: 'disaster', vio: 'violence', terror: 'terror attacks', god: 'divine wrath', birth: 'childbirth', hunt: 'wild animals', exec: 'execution' };
function kill(p, cause, note) {
  if (!p || p.dd !== undefined) return;
  p.dd = W.t; p.dc = cause;
  const s = town(p.s);
  if (s) { const k = s.ids.indexOf(p.id); if (k >= 0) s.ids.splice(k, 1); countDeaths(s, 1, cause); }
  life(p, `Died ${note || 'of ' + CAUSE[cause]} at ${ageOf(p)}`);
  const sp = person(p.sp); if (sp && sp.dd === undefined) { life(sp, `Lost ${p.x ? 'wife' : 'husband'} ${p.n}`); sp.sp = 0; sp.wid = p.id; }
  if (p.fac) { const n = s && nation(s.n); if (n) for (const f of n.fac) if (f.ld === p.id) f.ld = 0; }
  if (p.rule !== undefined) { const n = nation(p.rule); delete p.rule; if (n && !n.dead && n.ld === p.id) { n.ld = 0; n.lastLd = p.id; succession(n, p, cause); } }
}

const JOBS = [
  ['Forager', 'Forager', 'Hunter', 'Toolmaker', 'Shaman'], ['Farmer', 'Farmer', 'Herder', 'Potter', 'Hunter', 'Shaman'], ['Farmer', 'Farmer', 'Herder', 'Smith', 'Scribe', 'Priest', 'Trader', 'Warrior'], ['Farmer', 'Farmer', 'Mason', 'Smith', 'Scholar', 'Priest', 'Merchant', 'Soldier', 'Sailor'],
  ['Farmer', 'Farmer', 'Miller', 'Blacksmith', 'Monk', 'Merchant', 'Knight', 'Mason'], ['Farmer', 'Printer', 'Artisan', 'Sailor', 'Banker', 'Scholar', 'Priest', 'Musketeer'], ['Factory worker', 'Factory worker', 'Miner', 'Farmer', 'Clerk', 'Engineer', 'Teacher', 'Soldier', 'Railwayman'],
  ['Office worker', 'Factory worker', 'Driver', 'Farmer', 'Doctor', 'Teacher', 'Engineer', 'Soldier', 'Shopkeeper', 'Journalist'], ['Programmer', 'Designer', 'Nurse', 'Scientist', 'Courier', 'Teacher', 'Technician', 'Soldier', 'Farmer', 'Streamer'], ['Habitat engineer', 'Gene artist', 'Drone herder', 'Historian', 'Orbital pilot', 'Mind tutor', 'Peacekeeper', 'Terraformer'],
];
const SMART = /Scrib|Schol|Scien|Engin|Teach|Doctor|Program|Monk|Shaman|Mind|Hist/, FIGHT = /Warr|Sold|Knight|Musk|Peace/;
function giveJob(p, s) {
  const n = nation(s.n); p.job = pickW(JOBS[n ? n.era : 0], j => 1 + (SMART.test(j) ? p.g[T.INT] * 2 - .6 : 0) + (FIGHT.test(j) ? p.g[T.STR] + p.g[T.AGG] - .6 : 0) + (/Priest|Monk|Shaman/.test(j) ? p.g[T.PIE] * 1.5 - .6 : 0));
}

// Yearly chance of dying at an age, before health, hunger and other circumstances.
function mortality(age, med, lifeMul) {
  const L = C.lifespan * (1 + lifeMul), a = age > 40 ? 40 + (age - 40) / L : age, young = Math.exp(-1.15 * med);
  if (a < 1) return .15 * C.childMort * young; if (a < 5) return .026 * C.childMort * young; if (a < 15) return .006 * young; if (a < 45) return .0085 * young + .0005;
  return .0125 * Math.exp((a - 45) * .077) * Math.exp(-.33 * med) * (.6 + .4 * young);
}
function personYear(p, s, n) {
  const age = (W.t - p.bd) / YEAR, g = p.g;
  if (C.ageing && !p.immortal) {
    let q = mortality(age, n.fx.med + (p.bless || 0), n.fx.life) * C.deathRate * s.mm * (1.35 - g[T.VIT] * .7);
    if (age < 1) q = Math.min(q, .6);
    if (chance(Math.min(q, .95))) { kill(p, s.fr < .72 && chance(.6) ? 'hunger' : age < 3 ? 'infant' : age > 62 ? 'age' : 'ill'); return; }
  }
  if (age >= 16 && !p.job) { giveJob(p, s); life(p, `Became a ${p.job.toLowerCase()}`); }
  if (age < 16) return;
  if (!p.sp && age < 60 && chance(p.wid ? .16 : .42)) marry(p, s, age);
  if (p.x && p.sp && C.births && age < 47) {
    const fa = person(p.sp);
    if (fa && fa.dd === undefined && fa.x === 0 && fa.s === p.s) {
      const fa_ = age < 20 ? .8 : age < 30 ? 1.25 : age < 36 ? 1 : age < 41 ? .6 : .22;
      // Only the married bear children here, so their rate sits above the cohort average.
      if (chance(Math.min(.8, s.tfr / 5.4 * .285 * fa_ * (.55 + (g[T.FER] + fa.g[T.FER]) * .45)))) {
        const k = chance(.015) ? 2 : 1, keep = s.ids.length < s.quota || p.rule !== undefined || fa.rule !== undefined || (p.f + fa.f > 60);
        for (let i = 0; i < k; i++) makeChild(p, fa, s, keep);
        if (k === 2) life(p, 'Had twins');
        if (C.ageing && chance(.012 * Math.exp(-1.4 * n.fx.med) * C.deathRate)) kill(p, 'birth');
      }
    }
  }
  if (p.dd === undefined) deeds(p, s, n, age);
}
function related(a, b) { return a.fa && (a.fa === b.fa || a.fa === b.id || b.fa === a.id) || a.mo && (a.mo === b.mo || a.mo === b.id || b.mo === a.id) || b.mo === a.id || a.kids.includes(b.id) || b.kids.includes(a.id); }
function marry(p, s, age) {
  let best = null, bv = -1e9; const want = 1 - p.x;
  for (const id of s.ids) {
    const q = person(id); if (!q || q.sp || q.x !== want || q.id === p.id) continue; const a2 = (W.t - q.bd) / YEAR; if (a2 < 17 || Math.abs(a2 - age) > 18 || related(p, q)) continue;
    const v = -Math.abs(a2 - age) * .1 + q.g[T.CHA] + q.f * .01 + rnd() * .6; if (v > bv) { bv = v; best = q; }
  }
  if (!best) { if (s.ids.length < s.quota * 1.3 || p.f > 20 || p.rule !== undefined) best = promote(s, want, 18, clamp(age + 4, 20, 50)); if (!best) return; }
  wed(p, best);
}
function wed(a, b) { a.sp = b.id; b.sp = a.id; delete a.wid; delete b.wid; life(a, `Married ${b.n} ${b.sn}`); life(b, `Married ${a.n} ${a.sn}`); }

// Exceptional lives: rare, driven by traits, and felt by the whole society.
const ART = ['a great epic', 'a cycle of songs', 'a celebrated mural', 'a monument', 'a collection of tales', 'a masterwork'];
function deeds(p, s, n, age) {
  const g = p.g, k = .0011 * (p.genius ? 40 : 1); if (age < 20 || age > 70) return;
  if (g[T.INT] > .62 && C.tech && chance(k * (g[T.INT] - .5) * 9)) { p.f += 30; n.sciBoost = (n.sciBoost || 0) + .35; const t = n.res && TECH[n.res]; life(p, `Made a breakthrough${t ? ' toward ' + t.n.toLowerCase() : ''}`); if (p.f > 50) p.epithet = 'the Wise'; logEv('sci', `${p.n} ${p.sn} of ${s.name} advances the study of ${t ? t.n.toLowerCase() : 'nature'}`, { s: s.id, p: p.id, n: n.id }, 1); }
  else if (g[T.CHA] > .62 && chance(k * 2 * (g[T.CHA] - .5))) { p.f += 20; cult(s.cult).fame += 1; const w = pick(ART); life(p, `Created ${w}`); logEv('cult', `${p.n} ${p.sn} creates ${w} in ${s.name}`, { s: s.id, p: p.id }, 1); }
  else if (C.religion && g[T.PIE] > .66 && g[T.CHA] > .5 && n.era >= 1 && chance(k * 1.6 * (W.faiths.length < 3 ? 2 : .4))) foundFaith(p, s);
  else if (g[T.AMB] > .7 && p.rule === undefined && !p.fac && chance(.004)) { p.f += 8; life(p, 'Rose in local affairs'); }
  else if (g[T.AGG] > .75 && C.ageing && chance(.0025)) { const v = person(pick(s.ids)); if (v && v.id !== p.id && !v.immortal && v.rule === undefined) { life(p, `Killed ${v.n} ${v.sn} in a quarrel`); life(v, `Attacked by ${p.n} ${p.sn}`); kill(v, 'vio', `at the hands of ${p.n}`); } }
}

// ---------- cohorts ----------
const FERT_W = [.13, .27, .26, .19, .11, .04];
function cohortYear(s, n) {
  const c = s.c; let tot = 0; for (let i = 0; i < 36; i++) tot += c[i]; if (tot < .5) { c.fill(0); return; }
  let births = 0; if (C.births) for (let b = 0; b < 6; b++) births += c[21 + b] * FERT_W[b] * s.tfr / 5;
  let dead = 0, starving = 0, old = 0, inf = 0;
  for (let x = 0; x < 2; x++) for (let b = 17; b >= 0; b--) {
    const i = x * 18 + b; let q = 0;
    if (C.ageing) q = b === 0 ? (mortality(.5, n.fx.med, 0) + 4 * mortality(3, n.fx.med, 0)) / 5 : mortality(b * 5 + 2.5, n.fx.med, n.fx.life);
    q = Math.min(.9, q * C.deathRate * s.mm); const d = c[i] * q; dead += d; if (b === 0) inf += d; else if (b > 12) old += d; c[i] -= d;
    const up = b < 17 ? c[i] / 5 : 0; c[i] -= up; if (b < 17) c[i + 1] += up;
  }
  // Infants face their first year as they are born.
  const iq = C.ageing ? Math.min(.7, mortality(0, n.fx.med, 0) * C.deathRate * s.mm * .5) : 0;
  c[0] += births * .512 * (1 - iq); c[18] += births * .488 * (1 - iq); inf += births * iq; dead += births * iq;
  if (s.fr < .8) { starving = (dead - inf) * clamp((.95 - s.fr) * 1.6, 0, .8); }
  countBirths(s, births); countDeaths(s, inf, 'infant'); countDeaths(s, starving, 'hunger');
  const rest = Math.max(0, dead - inf - starving), o = Math.min(rest, old); countDeaths(s, o, 'age'); countDeaths(s, rest - o, 'ill');
}
// Removes people at once. kind 'army' takes men of fighting age, otherwise everyone is at risk.
function casualties(s, k, cause, army) {
  k = Math.min(k, s.pop); if (k <= 0) return 0;
  let coh = 0; const lo = army ? 3 : 0, hi = army ? 9 : 17, w = new Array(36).fill(0);
  for (let x = 0; x < (army ? 1 : 2); x++) for (let b = lo; b <= hi; b++) { w[x * 18 + b] = s.c[x * 18 + b]; coh += s.c[x * 18 + b]; }
  const el = s.ids.filter(id => { const p = person(id), a = ageOf(p); return !p.immortal && (!army || (p.x === 0 && a > 15 && a < 50)); });
  const all = coh + el.length; if (all < 1) return 0; k = Math.min(k, all * .98);
  const fromC = k * coh / all; if (coh > 0) for (let i = 0; i < 36; i++) if (w[i]) s.c[i] -= w[i] * Math.min(.995, fromC / coh);
  countDeaths(s, fromC, cause);
  let t = rround(k - fromC); while (t-- > 0 && el.length) kill(person(el.splice(Math.floor(rnd() * el.length), 1)[0]), cause);
  if (cause === 'war') { W.st.warDead += k; const n = nation(s.n); if (n) n.st.war += k; }
  s.pop = popOf(s); return k;
}

// ---------- moving people ----------
function takePeople(s, frac, adults) {
  const g = { c: new Array(36).fill(0), ids: [], lin: { ...s.lin }, cult: s.cult, rel: { ...s.rel }, sk: s.sk, gm: s.gm && s.gm.slice(), anc: s.anc.slice(-12) };
  for (let i = 0; i < 36; i++) { const b = i % 18, f = frac * (adults ? (b < 3 ? .9 : b < 9 ? 1.25 : b < 12 ? .6 : .15) : 1); g.c[i] = s.c[i] * Math.min(.98, f); s.c[i] -= g.c[i]; }
  const gone = new Set();
  for (const id of s.ids) { if (gone.has(id)) continue; const p = person(id); if (p.rule !== undefined && frac < .9) continue; if (chance(frac * (ageOf(p) > 58 && adults ? .2 : 1))) { gone.add(id); const fam = [p.sp, ...p.kids.filter(k => { const q = person(k); return q && ageOf(q) < 17; })]; for (const f of fam) { const q = person(f); if (q && q.dd === undefined && q.s === s.id && q.rule === undefined) gone.add(f); } } }
  s.ids = s.ids.filter(id => !gone.has(id)); for (const id of gone) { g.ids.push(id); person(id).s = -1; }
  s.pop = popOf(s); g.pop = popOf(g); return g;
}
function addPeople(s, g, why) {
  const a = s.pop, b = g.pop || popOf(g), t = a + b || 1, fb = b / t;
  for (let i = 0; i < 36; i++) s.c[i] += g.c[i];
  for (const id of g.ids) { const p = person(id); if (!p || p.dd !== undefined) continue; p.s = s.id; s.ids.push(id); if (why) life(p, why); }
  const mix = (x, y) => { const o = {}; for (const k in x) o[k] = x[k] * (1 - fb); for (const k in y) o[k] = (o[k] || 0) + y[k] * fb; for (const k in o) if (o[k] < .0015) delete o[k]; return o; };
  s.lin = mix(s.lin, g.lin); s.rel = mix(s.rel, g.rel); s.sk = lerp(s.sk, g.sk, fb); if (g.gm && s.gm) s.gm = s.gm.map((v, i) => lerp(v, g.gm[i], fb));
  for (const q of g.anc) s.anc.push(q); if (s.anc.length > 40) s.anc.splice(0, s.anc.length - 40);
  if (g.cult !== s.cult && fb > .05) { s.min = s.min || {}; s.min[g.cult] = Math.min(.9, (s.min[g.cult] || 0) + fb); }
  s.pop = popOf(s);
}

// Keeps the individual layer alive: every place has a few recorded people.
function assignQuotas(list) { let t = 0; for (const s of list) t += Math.sqrt(s.pop + 1); for (const s of list) { s.quota = Math.max(4, Math.floor(C.tracked * Math.sqrt(s.pop + 1) / t)); } }
function refillTracked(s) { const q = Math.min(s.quota, 60); if (s.ids.length < q * .7) { const k = Math.min(4, Math.ceil((q - s.ids.length) / 4)); for (let i = 0; i < k; i++) if (!promote(s, chance(.5) ? 1 : 0, 2, 45)) break; } }
function traitsOfTown(s) {
  if (!s.ids.length) return; const m = new Array(8).fill(0), l = {}; let sk = 0;
  for (const id of s.ids) { const p = person(id); for (let i = 0; i < 8; i++) m[i] += p.g[i]; sk += p.sk; for (const k in p.lin) l[k] = (l[k] || 0) + p.lin[k]; }
  const k = s.ids.length, w = k / s.pop, f = w > .9 ? 1 : .03; for (let i = 0; i < 8; i++) m[i] /= k; for (const a in l) l[a] /= k;
  s.gm = s.gm ? s.gm.map((v, i) => lerp(v, m[i], Math.max(f, .05))) : m; s.sk = s.sk === undefined ? sk / k : lerp(s.sk, sk / k, f);
  const o = {}; for (const a in s.lin) o[a] = s.lin[a] * (1 - f); for (const a in l) o[a] = (o[a] || 0) + l[a] * f; for (const a in o) if (o[a] < .0015) delete o[a]; s.lin = o;
}
// The archive drops forgotten people once it grows large, but never an ancestor of anyone living
// or anyone who made history.
function pruneArchive(limit) {
  if (W.P.size < limit) return; const keep = new Set(), st = [];
  const add = id => { if (id && !keep.has(id) && W.P.has(id)) { keep.add(id); st.push(id); } };
  for (const p of W.P.values()) if (p.dd === undefined || p.f >= 30 || p.founder || W.t - p.dd < 40 * YEAR) add(p.id);
  for (const s of W.S) if (s && !s.dead) for (const a of s.anc) add(a[0]);
  for (const n of W.N) { add(n.ld); for (const r of n.rulers) add(r[0]); }
  while (st.length) { const p = person(st.pop()); add(p.fa); add(p.mo); if (p.anc) add(p.anc[0]); }
  for (const [id, p] of W.P) if (!keep.has(id)) { for (const k of [p.fa, p.mo]) { const q = person(k); if (q) { q.kids = q.kids.filter(x => x !== id); q.ak++; } } W.P.delete(id); }
}
