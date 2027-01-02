'use strict';
// Forces of nature: weather systems, disasters and epidemics. The same entry points serve
// organic events and the player's tools.

// ---------- weather systems ----------
// vis: sprite family; hv: harvest effect per day for towns underneath
const WX = {
  rain: { n: 'Rain', life: [4, 14], r: [6, 13], hv: .0018 }, storm: { n: 'Thunderstorm', life: [3, 8], r: [5, 10], hv: -.0006 }, snow: { n: 'Snowfall', life: [4, 14], r: [6, 13], hv: -.0004 }, fog: { n: 'Fog', life: [2, 6], r: [5, 9], hv: 0 },
  drought: { n: 'Drought', life: [150, 700], r: [10, 24], hv: -.0017, slow: 1 }, heat: { n: 'Heat wave', life: [10, 40], r: [9, 18], hv: -.004, slow: 1 }, cold: { n: 'Cold wave', life: [12, 45], r: [10, 20], hv: -.004, slow: 1 },
  tornado: { n: 'Tornado', life: [1, 2.5], r: [1, 1.4], hv: 0 }, hurricane: { n: 'Hurricane', life: [8, 18], r: [5, 8], hv: -.01 }, locust: { n: 'Locust swarm', life: [40, 130], r: [3, 6], hv: -.008 }, clear: { n: 'Clear skies', life: [20, 60], r: [10, 16], hv: 0 },
};
function addWx(k, x, y, pow = 1, o = {}) {
  const w = WX[k], lat = Math.abs(y / W.h - .5) * 2, dir = lat < .33 || lat > .75 ? 1 : -1, sp = w.slow ? .06 : k === 'locust' ? .35 : k === 'tornado' ? 3 : 1.4;
  const e = { id: W.nid.w++, k, x, y, r: rr(...w.r) * Math.sqrt(pow), vx: dir * sp * rr(.5, 1.2), vy: sp * rr(-.35, .35), life: rr(...w.life), t0: W.t, pow, dead: 0, ...o }; W.wx.push(e); return e;
}
function weatherDay(dt) {
  const A = W.w * W.h;
  if (C.weather) {
    const want = Math.min(34, A / 1500 * C.wxPower); let n = 0; for (const e of W.wx) if (e.life < 15) n++;
    if (n < want && chance(Math.min(1, .7 * dt))) for (let q = 0; q < 3; q++) { const i = ri(0, A - 1), x = i % W.w, y = i / W.w | 0; if (rnd() > W.rain[i] * 1.2) continue; const t = tileTemp(i, W.t); addWx(t < 0 ? 'snow' : t > 15 && chance(.35) ? 'storm' : chance(.12) ? 'fog' : 'rain', x, y); break; }
  }
  for (const e of W.wx) {
    const w = WX[e.k], d = Math.min(dt, e.life); e.life -= dt; e.x += e.vx * d; e.y += e.vy * d; if (e.k === 'tornado' || e.k === 'hurricane') { e.vx += gauss() * .25 * Math.min(1, dt); e.vy += gauss() * .25 * Math.min(1, dt); }
    if (e.x < -20 || e.x > W.w + 20 || e.y < -20 || e.y > W.h + 20) { e.life = 0; continue; }
    if (e.k === 'drought' || e.k === 'heat') { for (let q = Math.ceil(dt * 2); q > 0; q--) { const i = inR(e); if (i >= 0) W.veg[i] = Math.max(.03, W.veg[i] - .05 * e.pow); } if (C.d_fire && C.disasters && chance(.0012 * dt * e.pow)) { const i = inR(e); if (i >= 0 && W.tree[i] > 90) ignite(i, e.k === 'heat' ? 'a heat wave' : 'drought'); } }
    if (e.k === 'rain' || e.k === 'storm') for (let q = Math.ceil(dt); q > 0; q--) { const i = inR(e); if (i >= 0) { W.veg[i] = Math.min(1, W.veg[i] + .03); if (W.fx[i] === FX.FIRE) { W.fx[i] = FX.BURNT; W.fxT[i] = 3; markTile(i); } } }
    if (e.k === 'locust') { const i = inR(e); if (i >= 0 && W.use[i] === USE.FARM) W.veg[i] *= .5; }
    if (e.k === 'storm' && chance(.02 * d)) { const i = inR(e); if (i >= 0) { fxAt('bolt', i % W.w, i / W.w | 0, 1); if (W.tree[i] > 150 && C.d_fire && C.disasters && chance(.05)) ignite(i, 'lightning'); } }
    if (e.k === 'tornado' || e.k === 'hurricane') harm(e, d);
    if (w.hv) for (const s of W.S) if (!s.dead && Math.abs(s.x - e.x) < e.r && Math.abs(s.y - e.y) < e.r) { const sh = has(nation(s.n), 'weathr') ? .3 : 1; s.wx = clamp(s.wx + w.hv * d * e.pow * (w.hv < 0 ? sh : 1), .1, 1.3); if ((e.k === 'heat' || e.k === 'cold') && chance(.05 * d)) { const k = casualties(s, s.pop * .0003 * e.pow / (1 + nation(s.n).fx.prod), 'dis'); e.dead += k; } }
  }
  for (const e of W.wx) if (e.life <= 0 && e.dead > 5 && !e.told) { e.told = 1; logEv('dis', `The ${WX[e.k].n.toLowerCase()} passes, ${fmt(e.dead)} dead`, { px: e.x, py: e.y }, e.dead > 5e3 ? 3 : 1); }
  W.wx = W.wx.filter(e => e.life > 0);
}
function inR(e) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * e.r, x = e.x + Math.cos(a) * r | 0, y = e.y + Math.sin(a) * r | 0; return inMap(x, y) ? y * W.w + x : -1; }
function harm(e, d) {
  const sea = isWater(tidx(e.x, e.y)); if (e.k === 'hurricane' && !sea) e.life -= d * 1.2;
  for (const s of W.S) if (!s.dead && dist(s.x, s.y, e.x, e.y) < e.r + 1 && !(e.hit && e.hit[s.id])) { (e.hit = e.hit || {})[s.id] = 1; const f = (e.k === 'tornado' ? .012 : .007) * e.pow * rr(.2, 1.4) / (1 + nation(s.n).era * .25), k = casualties(s, s.pop * f, 'dis'); e.dead += k; damageTown(s, .25 * e.pow); logEv('dis', `A ${WX[e.k].n.toLowerCase()} strikes ${s.name}${k >= 1 ? `, ${fmt(k)} dead` : ''}`, { s: s.id }, k > 500 ? 2 : 1); }
  for (let q = 0; q < 4; q++) { const i = inR(e); if (i >= 0 && !isWater(i) && W.tree[i] > 40) { W.tree[i] *= .5; markTile(i); } }
  for (const h of W.herds) if (!SP[h.k].sea && dist(h.x, h.y, e.x, e.y) < e.r && chance(.2 * d)) h.n = Math.floor(h.n * .9);
}

// ---------- wildfire ----------
function ignite(i, why) { if (isWater(i) || W.fx[i] === FX.FIRE) return false; W.fx[i] = FX.FIRE; W.fxT[i] = ri(3, 8); W.fires = W.fires || []; W.fires.push(i); markTile(i); if (why) { const s = nearTown(i % W.w, i / W.w | 0, 25); logEv('dis', `A wildfire starts${s ? ' near ' + s.name : ''}, set by ${why}`, { px: i % W.w, py: i / W.w | 0 }, 1); } return true; }
function firesDay(dt) {
  if (!W.fires || !W.fires.length) return; const next = [], steps = Math.min(6, Math.max(1, Math.round(dt)));
  for (let z = 0; z < steps; z++) { const cur = z ? next.splice(0) : W.fires.filter(i => W.fx[i] === FX.FIRE); for (const i of cur) {
    if (W.fx[i] !== FX.FIRE) continue; const x = i % W.w, y = i / W.w | 0, wet = W.rain[i];
    if (cur.length < 500) for (let d = 0; d < 4; d++) { const a = x + DX[d], b = y + DY[d]; if (!inMap(a, b)) continue; const j = b * W.w + a; if (W.fx[j] !== FX.NONE || isWater(j) || W.road[j] > 2) continue; if (chance(Math.min(1, dt) * (.03 + W.tree[j] / 255 * .2 + W.veg[j] * .03) * (1.35 - wet) * (tileTemp(j, W.t) > 12 ? 1 : .3))) { W.fx[j] = FX.FIRE; W.fxT[j] = ri(2, 6); next.push(j); markTile(j); } }
    W.fxT[i] = Math.max(0, W.fxT[i] - rround(Math.min(dt, 1))); if (W.fxT[i] <= 0) { setFx(i, FX.BURNT, ri(2, 5)); const o = W.owner[i]; if (o >= 0) { const s = W.S[o]; if (d2(s, i) < 3) { damageTown(s, .2); casualties(s, s.pop * .003, 'dis'); } } } else next.push(i);
  } }
  W.fires = next;
}

// ---------- disasters ----------
const DIS = {
  quake: { n: 'Earthquake', c: 'd_quake' }, volcano: { n: 'Volcanic eruption', c: 'd_volcano' }, tsunami: { n: 'Tsunami', c: 'd_tsunami' }, flood: { n: 'Flood', c: 'd_flood' }, drought: { n: 'Drought', c: 'd_drought' }, fire: { n: 'Wildfire', c: 'd_fire' }, tornado: { n: 'Tornado', c: 'd_tornado' },
  hurricane: { n: 'Hurricane', c: 'd_hurricane' }, cold: { n: 'Cold wave', c: 'd_blizzard' }, heat: { n: 'Heat wave', c: 'd_heat' }, meteor: { n: 'Meteor', c: 'd_meteor' }, locust: { n: 'Locust swarm', c: 'd_locust' }, nuke: { n: 'Nuclear blast' }, bomb: { n: 'Explosion' },
};
function blast(x, y, r, kill_, dmg, cause = 'dis') {
  let dead = 0; for (const s of W.S.slice()) { if (s.dead) continue; const d = dist(s.x, s.y, x, y), R_ = r + Math.sqrt(s.b.length) * .45; if (d < R_) { const f = clamp(1.15 - d / R_, .05, 1); dead += casualties(s, s.pop * clamp(kill_ * f, 0, .97), cause); damageTown(s, dmg * f); if (kill_ > .1) refugees(s, .1); if (s.pop < 2) endTown(s, 'is wiped out'); } }
  for (const h of W.herds) if (dist(h.x, h.y, x, y) < r) h.n = Math.floor(h.n * (1 - kill_)); return dead;
}
const eachIn = (x, y, r, f) => { for (let b = Math.floor(y - r); b <= y + r; b++) for (let a = Math.floor(x - r); a <= x + r; a++) if (inMap(a, b)) { const d = dist(a, b, x, y); if (d <= r) f(b * W.w + a, d, a, b); } };
function disaster(k, x, y, p = 1, by) {
  x = clamp(Math.round(x), 0, W.w - 1); y = clamp(Math.round(y), 0, W.h - 1); const s = nearTown(x, y, 30), at = s ? (dist(s.x, s.y, x, y) < 4 ? 'in ' : 'near ') + s.name : isWater(y * W.w + x) ? 'at sea' : 'in the wilderness', ref = { px: x, py: y }; let dead = 0, txt = '', im = 1;
  const era = s ? nation(s.n).era : 0;
  if (k === 'quake') { const m = clamp(5.5 + p * 1.1 + gauss() * .8, 4.5, 9.5), r = (m - 3.6) * 2.6; fxAt('quake', x, y, m / 6); dead = blast(x, y, r, Math.pow(10, (m - 9.2) * .9) * (era > 6 ? .35 : 1), clamp((m - 4.8) * .22, .05, .9)); eachIn(x, y, r * .4, i => { if (chance(.1)) setFx(i, FX.RUBBLE, 3); }); txt = `Magnitude ${m.toFixed(1)} earthquake ${at}`; if (m > 7 && coastal(x, y) || isWater(y * W.w + x)) if (C.d_tsunami && chance(.7)) disaster('tsunami', x, y, p); }
  else if (k === 'volcano') {
    const r = 2 + p * 1.6; eachIn(x, y, r * 3.2, (i, d) => { if (isWater(i)) { if (d < r * .7) { W.elev[i] = Math.min(.6, W.elev[i] + .06 * p); setBiome(i, classify(i)); } return; } if (d < r * .8 + rnd() * .8) { setFx(i, FX.LAVA, ri(4, 9)); W.elev[i] = Math.min(1, W.elev[i] + .02); } else if (chance(1 - d / (r * 3.3))) setFx(i, FX.ASH, ri(3, 10)); });
    dead = blast(x, y, r * 1.5, .3 * p, .9) + blast(x, y, r * 3.5, .015 * p, .25); W.cl.aero += p > 1.6 ? 1.5 * p : .25 * p; fxAt('erupt', x, y, p); let v = W.volcs.find(q => dist(q.x, q.y, x, y) < 3); if (!v) W.volcs.push(v = { x, y }); v.last = W.t; txt = `A volcano erupts ${at}`; if (p > 1.6) { txt += ', darkening skies across the world'; im = 3; }
  } else if (k === 'tsunami') { const r = 9 + p * 4; fxAt('wave', x, y, r); eachIn(x, y, r, i => { if (!isWater(i) && W.elev[i] - W.cl.sea < .03 * p && chance(.5)) { const a = i % W.w, b = i / W.w | 0; if (coastal(a, b)) { setFx(i, FX.FLOOD, 1); W.veg[i] *= .4; } } }); for (const t of W.S.slice()) if (!t.dead && t.port && dist(t.x, t.y, x, y) < r) { dead += casualties(t, t.pop * rr(.01, .09) * p / (1 + nation(t.n).era * .12), 'dis'); damageTown(t, .4 * p); } txt = `A tsunami strikes the coast ${at}`; }
  else if (k === 'flood') { const r = 4 + p * 3; eachIn(x, y, r, i => { if (!isWater(i) && (W.river[i] || W.elev[i] - W.cl.sea < .04 || chance(.15))) setFx(i, FX.FLOOD, ri(1, 2)); }); for (const t of W.S) if (!t.dead && dist(t.x, t.y, x, y) < r) { dead += casualties(t, t.pop * rr(.001, .012) * p / (1 + nation(t.n).era * .2), 'dis'); damageTown(t, .2 * p); t.wx -= .35 * p; } fxAt('wave', x, y, r); txt = `Floods ${at}`; }
  else if (k === 'fire') { let c = 0; eachIn(x, y, 1 + p, i => { if (chance(.6) && ignite(i)) c++; }); txt = `Wildfire ${at}`; }
  else if (k === 'meteor') {
    const r = 1.3 + p * p * 1.5; fxAt('meteor', x, y, p); eachIn(x, y, r * 1.1, (i, d) => { if (!isWater(i)) { W.elev[i] = Math.max(W.cl.sea - (p > 2 && d < r * .5 ? .04 : -.01), W.elev[i] - .05 * p * (1 - d / (r * 1.2))); setBiome(i, classify(i)); setFx(i, FX.CRATER, ri(20, 60)); } }); eachIn(x, y, r * 2.4, i => { if (chance(.3)) ignite(i); });
    dead = blast(x, y, r * 2.2, .5 * Math.min(1.8, p), .9); W.cl.aero += Math.max(0, p - 1.3) * 3; txt = `A meteor strikes ${at}`; im = 2; if (p > 2) { txt = `A giant meteor strikes ${at}; the sky goes dark`; im = 4; } if (isWater(y * W.w + x) && C.d_tsunami) disaster('tsunami', x, y, p * 1.4);
  } else if (k === 'nuke') { const r = 3 + p * 2; fxAt('nuke', x, y, p); eachIn(x, y, r, (i, d) => { if (!isWater(i) && chance(1.2 - d / r)) setFx(i, FX.RAD, ri(20, 70)); if (!isWater(i)) { W.tree[i] *= .1; W.veg[i] *= .2; } }); dead = blast(x, y, r * 1.2, .75 * p, .95, 'war'); W.st.warDead += dead; W.cl.aero += .35 * p; im = 3; txt = `${by ? by + '’s n' : 'N'}uclear blast ${at}`; }
  else if (k === 'bomb') { fxAt('boom', x, y, p); dead = blast(x, y, 1.5 * p, .05 * p, .4, 'god'); txt = `An explosion ${at}`; }
  else if (WX[k]) { addWx(k, x, y, p, { dis: 1 }); txt = `${{ drought: 'A drought begins', heat: 'A heat wave settles', cold: 'Bitter cold settles', tornado: 'A tornado touches down', hurricane: 'A hurricane forms', locust: 'Locusts swarm' }[k] || WX[k].n} ${at}`; }
  if (dead >= 1) txt += `, ${fmt(dead)} dead`; if (dead > 1000) im = Math.max(im, 3); else if (dead > 50) im = Math.max(im, 2);
  logEv('dis', txt, ref, im); W.st.disN = (W.st.disN || 0) + 1; return dead;
}
// Return periods follow the record: small events are common, great ones rare. Severity has the heavy tail of
// the Gutenberg-Richter law, so about one event in thirty is severe and one in three hundred catastrophic.
const severity = () => clamp(.3 * Math.pow(Math.max(rnd(), 1e-4), -.37), .3, 2.4);
function disastersMonth() {
  if (!C.disasters || C.disFreq <= 0) return; const n = W.w * W.h, f = C.disFreq * Math.pow(n / 28672, .5) / 12, m = monthOf(W.t), warm = i => tileTemp(i, W.t);
  const spot = t => { for (let q = 0; q < 60; q++) { const i = ri(0, n - 1); if (t(i)) return i; } return -1; }, go = (k, yr, t) => { if (C[DIS[k].c] && chance(yr * f)) { const i = spot(t); if (i >= 0) disaster(k, i % W.w, i / W.w | 0, severity() * C.disPower); } }, dry = i => !isWater(i) && W.rain[i] < .6;
  go('quake', .05, i => W.fault[i] > 150);
  // A volcano needs generations to recharge; most mountains stay quiet for centuries.
  if (C.d_volcano && W.volcs.length && chance(.004 * f * Math.min(6, W.volcs.length))) { const v = pick(W.volcs); if (!v.last || W.t - v.last > 120 * YEAR) disaster('volcano', v.x, v.y, severity() * C.disPower); }
  go('flood', .1, i => W.river[i] > 1 && warm(i) > 0); go('drought', .05, i => dry(i) && warm(i) > 12); go('fire', .08, i => W.tree[i] > 120 && warm(i) > 14 && W.rain[i] < .7); go('tornado', .06, i => W.biome[i] === BIO.GRASS && warm(i) > 12);
  // Storm seasons: late summer and autumn of each hemisphere.
  go('hurricane', .09, i => W.biome[i] <= 1 && warm(i) > 22 && ((i / W.w | 0) < W.h / 2 ? m > 5 && m < 11 : m > 10 || m < 4)); go('cold', .04, i => !isWater(i) && warm(i) < 2); go('heat', .03 + clamp(W.cl.dT * .03, 0, .25), i => !isWater(i) && warm(i) > 24); go('locust', .025, i => W.use[i] === USE.FARM && warm(i) > 16);
  // Impacts strike the whole planet alike, so map size does not change their rate.
  if (C.d_meteor && chance(C.disFreq / (C.meteorYr * 12))) { const i = ri(0, n - 1); disaster('meteor', i % W.w, i / W.w | 0, Math.min(2.6, severity() * .8 * C.disPower)); }
}

// ---------- epidemics ----------
const ILL_A = ['Red', 'Grey', 'Sweating', 'Spotted', 'Black', 'Coughing', 'Shaking', 'Yellow', 'Winter', 'River', 'White', 'Blue'], ILL_B = ['Fever', 'Plague', 'Pox', 'Flux', 'Lung', 'Death', 'Ague', 'Rot', 'Flu'];
function outbreak(s, sev = 1, name) { const e = { id: W.nid.e++, n: name || `${pick(ILL_A)} ${pick(ILL_B)}`, inf: rr(.9, 2.4) * (.7 + sev * .3), let: clamp(Math.pow(rnd(), 3.2) * .32 * sev + .004, .002, .7), t0: W.t, s: s.id, dead: 0, peak: 0, im: {} }; W.epi.push(e); s.epi[e.id] = .01; logEv('ill', `${e.n} breaks out in ${s.name}`, { s: s.id }, 1); return e; }
function epidemicsMonth() {
  if (C.disease && chance(.011 * C.disRate)) { const s = pickW(liveTowns(), t => Math.pow(t.pop, .45) * (Object.keys(t.live).length * .3 + 1) * Math.max(.1, 1.3 - nation(t.n).fx.med * .45)); if (s && s.pop > 120) outbreak(s, 1); }
  for (const e of W.epi) {
    if (e.end) continue; let act = 0;
    for (const s of W.S) {
      if (s.dead) continue; const i = s.epi[e.id]; if (!i) continue; const n = nation(s.n), im = e.im[s.id] || 0, care = Math.exp(-.55 * n.fx.med), dens = clamp(.55 + Math.log10(s.pop + 1) * .17, .5, 1.6), ni = clamp(i * (1 + e.inf * dens * (1 - im) * (.45 + care * .55) - .95), 0, 1 - im), rec = i * .8, k = casualties(s, s.pop * i * e.let * care * C.disLethal * .6, 'epi'); e.dead += k; e.im[s.id] = Math.min(.98, im + rec * .9); if (ni < .0015) delete s.epi[e.id]; else { s.epi[e.id] = ni; act++; }
      if (ni > .01) { s.fr *= 1 - ni * .1; for (const id of s.nb) { const t = town(id); if (!t.dead && !t.epi[e.id] && !e.im[id] && chance(ni * 1.6 * (1 + n.fx.tr * .8) * (.4 + n.pol.open * .6))) { t.epi[e.id] = .004; } } if (chance(ni * .25)) { const t = nearTown2(s, 16); if (t && !t.epi[e.id] && !e.im[t.id]) t.epi[e.id] = .003; } }
    }
    const aff = Object.keys(e.im).length; if (aff > 30 && !e.pan && e.dead > 2000) { e.pan = 1; logEv('ill', `${e.n} becomes a pandemic`, {}, 3); } if (!act) { e.end = W.t; if (e.dead > 20) logEv('ill', `${e.n} dies out after killing ${fmt(e.dead)}`, { s: e.s }, e.dead > 5e3 ? 3 : 1); }
  }
  if (W.epi.length > 120) W.epi = W.epi.filter((e, i) => !e.end || e.dead > 1e4 || i > W.epi.length - 60);
}
function nearTown2(s, max) { let b = null, bd = max; for (const t of W.S) if (!t.dead && t !== s) { const d = dist(t.x, t.y, s.x, s.y); if (d < bd) { bd = d; b = t; } } return b; }
