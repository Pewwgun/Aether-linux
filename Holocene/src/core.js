'use strict';
// Shared foundations: random numbers, noise, configuration, calendar, names.
// Every script of the game is a classic script sharing one global scope, so the
// page also runs straight from disk, where browsers refuse ES modules.

// ---------- random ----------
let _rs = 1;
function seedRng(s) { _rs = (s >>> 0) || 1; }
function rnd() {
  _rs = (_rs + 0x6D2B79F5) | 0;
  let t = Math.imul(_rs ^ (_rs >>> 15), 1 | _rs);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rnd() * (b - a);
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = p => rnd() < p;
const pick = a => a[Math.floor(rnd() * a.length)];
function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) * 0.866 * 1.15; }
function pickW(items, weight) {
  let t = 0; const w = items.map(i => { const v = Math.max(0, weight(i)); t += v; return v; });
  if (t <= 0) return items.length ? pick(items) : undefined;
  let r = rnd() * t;
  for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}
// Rounds a fractional expected count so that the long-run mean is preserved.
const rround = x => { const f = Math.floor(x); return f + (rnd() < x - f ? 1 : 0); };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
// Stateless hash in [0,1): lets visuals derive stable positions without storing them.
function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function strHash(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; }

// ---------- noise ----------
function vnoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  return lerp(lerp(hash(x0, y0, seed), hash(x0 + 1, y0, seed), fx), lerp(hash(x0, y0 + 1, seed), hash(x0 + 1, y0 + 1, seed), fx), fy);
}
function fbm(x, y, seed, oct = 5) {
  let a = .5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, seed + i * 101); n += a; a *= .5; x *= 2.03; y *= 2.03; }
  return s / n;
}

// ---------- configuration ----------
// One schema drives defaults, the settings screen and save files. `gen` marks values
// that only matter when a world is created.
const B = (k, label, def, help) => ({ k, label, type: 'bool', def, help });
const R = (k, label, def, min, max, step, help, unit) => ({ k, label, type: 'range', def, min, max, step, help, unit });
const O = (k, label, def, opts, help) => ({ k, label, type: 'select', def, opts, help });
const SCHEMA = [
  { id: 'gen', name: 'World generation', gen: true, items: [
    O('size', 'World size', 'medium', { tiny: 'Tiny, 64 × 40', small: 'Small, 128 × 80', medium: 'Medium, 224 × 128', large: 'Large, 320 × 192', huge: 'Huge, 448 × 256', giant: 'Giant, 640 × 384' }, 'Huge and giant worlds suit computers and recent phones.'),
    O('land', 'Land form', 'continents', { continents: 'Continents', pangaea: 'One supercontinent', archipelago: 'Archipelago', inland: 'Inland seas', twin: 'Two hemispheres', ring: 'Ring around a central sea', wild: 'Unpredictable', plain: 'Blank land, to sculpt', ocean: 'Blank ocean, to sculpt' }),
    R('scale', 'Size of land masses', 1, .4, 2.5, .05, 'Low values make a few large shapes, high values many small ones.', '×'),
    R('coast', 'Coastline detail', 1, 0, 2, .1, 'From smooth shores to fjords and islets.', '×'),
    R('islands', 'Scattered islands', 1, 0, 3, .1, '', '×'),
    B('edgeSea', 'Ocean at the map edge', true, 'Off lets continents run past the border.'),
    R('sea0', 'Sea level', .5, .2, .8, .01, 'Higher values drown more land.'),
    R('relief', 'Mountain height', 1, .3, 1.8, .05, '', '×'),
    R('ranges', 'Mountain ranges', 1, 0, 2, .1, 'How much of the land is rugged.', '×'),
    R('rivers', 'Rivers', 1, 0, 3, .1, '', '×'),
    R('lakes', 'Lakes', 1, 0, 4, .1, '', '×'),
    R('temp0', 'Base temperature', 0, -15, 15, 1, 'Shift of the annual mean.', '°C'),
    R('tempSpan', 'Poles against equator', 1, 0, 1.6, .05, 'Zero gives one climate everywhere.', '×'),
    R('rain0', 'Rainfall', 1, .3, 2, .05, '', '×'),
    R('variety', 'Regional variety', 1, 0, 2, .1, 'How sharply climates differ between regions.', '×'),
    R('forest', 'Forest cover', 1, 0, 2, .05, '', '×'),
    R('soil', 'Soil fertility', 1, .3, 2, .05, '', '×'),
    R('ores', 'Resource deposits', 1, 0, 3, .1, '', '×'),
    R('volcano', 'Volcanoes', 1, 0, 4, .1, '', '×'),
    R('tribes', 'Founding tribes', 5, 0, 16, 1, 'Zero leaves the world to the animals.'),
    R('founders', 'Founders per tribe', 24, 2, 120, 1, 'Every human descends from these people.'),
    O('era0', 'History begins in the', '0', { 0: 'Stone Age', 1: 'Neolithic', 2: 'Bronze Age', 3: 'Classical era', 4: 'Middle Ages', 5: 'Renaissance', 6: 'Industrial age', 7: 'Modern age', 8: 'Digital age', 9: 'Distant future' }, 'Later starts give each founding people a larger population and the knowledge of its time.'),
    R('wild0', 'Starting wildlife', 1, 0, 3, .1, '', '×'),
  ]},
  { id: 'time', name: 'Time and seasons', items: [
    B('dayNight', 'Day and night', true, 'Shown up to about one day per second; faster time keeps daylight.'),
    B('seasons', 'Seasons', true),
    R('seasonAmp', 'Season strength', 1, 0, 2, .1, '', '×'),
    O('budget', 'Simulation effort', 'auto', { auto: 'Automatic', low: 'Battery saver', high: 'Full power' }, 'How much of each frame accelerated time may use.'),
  ]},
  { id: 'pop', name: 'Population and reproduction', items: [
    B('births', 'Human births', true), R('birthRate', 'Birth rate', 1, 0, 3, .05, '', '×'),
    B('ageing', 'Death of old age and illness', true), R('deathRate', 'Mortality', 1, 0, 3, .05, '', '×'),
    R('childMort', 'Child mortality', 1, 0, 3, .05, '', '×'),
    R('lifespan', 'Natural lifespan', 1, .5, 3, .05, '', '×'),
    R('capacity', 'Carrying capacity', 1, .2, 5, .1, 'People each tile can feed.', '×'),
    B('transition', 'Demographic transition', true, 'Educated, urban societies choose smaller families.'),
    B('migrate', 'Migration', true), R('expansion', 'Drive to settle new land', 1, 0, 3, .1, 'How eagerly countries send settlers into unclaimed country.', '×'), R('migRate', 'Migration rate', 1, 0, 3, .1, '', '×'),
  ]},
  { id: 'evo', name: 'Heredity and evolution', items: [
    B('genes', 'Inherited traits', true, 'Children take after their parents; selection shifts whole peoples.'),
    R('mutation', 'Mutation', 1, 0, 4, .1, '', '×'),
    B('animalEvo', 'Animal adaptation', true, 'Herds adapt to local climate over generations.'),
  ]},
  { id: 'tech', name: 'Technology', items: [
    B('tech', 'Technological progress', true), R('techRate', 'Pace of discovery', 1, .1, 10, .1, '', '×'),
    R('diffuse', 'Spread between neighbours', 1, 0, 3, .1, '', '×'),
    B('darkAges', 'Knowledge can be lost', true, 'Collapsing states may forget techniques.'),
    O('maxEra', 'Latest era', '9', { 0: 'Stone Age', 1: 'Neolithic', 2: 'Bronze Age', 3: 'Classical', 4: 'Medieval', 5: 'Renaissance', 6: 'Industrial', 7: 'Modern', 8: 'Digital', 9: 'Distant future' }, 'History does not progress past this era.'),
  ]},
  { id: 'econ', name: 'Economy', items: [
    B('economy', 'Economy', true), R('prod', 'Productivity', 1, .2, 4, .1, '', '×'),
    B('trade', 'Trade', true), B('recessions', 'Booms and recessions', true),
    R('inequality', 'Tendency to inequality', 1, 0, 2, .1, '', '×'),
  ]},
  { id: 'pol', name: 'Politics', items: [
    B('factions', 'Political movements', true), R('instab', 'Instability', 1, 0, 3, .1, '', '×'),
    B('revolution', 'Revolutions and coups', true), B('separatism', 'Separatism and independence', true),
    B('civilWar', 'Civil wars', true), B('terror', 'Extremist violence', true),
    B('assassin', 'Assassinations', true), B('elections', 'Elections', true), B('govChange', 'Governments evolve', true),
  ]},
  { id: 'war', name: 'War and diplomacy', items: [
    B('war', 'Wars', true), R('aggression', 'Aggression', 1, 0, 3, .1, '', '×'),
    R('warLethal', 'Lethality', 1, .1, 3, .1, '', '×'), B('alliances', 'Alliances', true),
    B('conquest', 'Territory changes hands', true), B('nukes', 'Nuclear weapons', true),
  ]},
  { id: 'cult', name: 'Culture and religion', items: [
    B('culture', 'Cultural change', true), R('diverge', 'Cultural divergence', 1, 0, 3, .1, '', '×'),
    B('religion', 'Religions', true), R('faithSpread', 'Spread of faiths', 1, 0, 3, .1, '', '×'),
  ]},
  { id: 'eco', name: 'Wildlife', items: [
    B('wild', 'Animal life', true), R('aBirth', 'Animal birth rate', 1, 0, 3, .1, '', '×'),
    B('predation', 'Predation', true), B('aMigrate', 'Animal migration', true),
    B('hunting', 'Hunting by humans', true), B('domestic', 'Domestication', true),
    R('regrow', 'Vegetation regrowth', 1, .1, 4, .1, '', '×'),
  ]},
  { id: 'clim', name: 'Climate and weather', items: [
    B('weather', 'Weather', true), R('wxPower', 'Weather intensity', 1, 0, 3, .1, '', '×'),
    B('climate', 'Natural climate cycles', true), B('warming', 'Industrial warming', true),
    R('warmRate', 'Climate sensitivity', 1, 0, 4, .1, '', '×'), B('seaRise', 'Changing sea level', true),
    R('dTemp', 'Global temperature shift', 0, -15, 15, .5, 'Applied on top of everything else, at once.', '°C'),
  ]},
  { id: 'dis', name: 'Disasters', items: [
    B('disasters', 'Natural disasters', true), R('disFreq', 'Frequency', 1, 0, 6, .1, '', '×'), R('disPower', 'Severity', 1, .2, 3, .1, '', '×'),
    B('d_quake', 'Earthquakes', true), B('d_volcano', 'Volcanic eruptions', true), B('d_tsunami', 'Tsunamis', true),
    B('d_flood', 'Floods', true), B('d_drought', 'Droughts', true), B('d_fire', 'Wildfires', true),
    B('d_tornado', 'Tornadoes', true), B('d_hurricane', 'Hurricanes', true), B('d_blizzard', 'Cold waves', true),
    B('d_heat', 'Heat waves', true), B('d_meteor', 'Meteor impacts', true), B('d_locust', 'Locust swarms', true),
    R('meteorYr', 'Years between meteor impacts', 2000, 50, 20000, 50, 'An average. Most are small and many fall into the sea; a world-changing one is far rarer.'),
  ]},
  { id: 'ill', name: 'Disease', items: [
    B('disease', 'Epidemics', true), R('disRate', 'Outbreak frequency', 1, 0, 5, .1, '', '×'), R('disLethal', 'Lethality', 1, 0, 3, .1, '', '×'),
  ]},
  { id: 'cplx', name: 'Simulation complexity', items: [
    B('threads', 'Use extra processor cores', true, 'Runs the world on its own threads from 5 years a second upwards.'), R('tracked', 'Individually simulated people', 900, 100, 4000, 50, 'Everyone beyond this lives in age cohorts that remember their ancestry.'),
    R('maxTowns', 'Settlement limit', 220, 20, 500, 10), R('maxNations', 'Nation limit', 48, 2, 90, 1), R('maxHerds', 'Herd limit', 260, 20, 700, 10),
  ]},
  { id: 'view', name: 'Display', items: [
    B('borders', 'Borders', true), B('cityMarks', 'City markers', true, 'Squares on distant cities and the outline around a selected one.'), B('labels', 'Place names', true), B('wxFx', 'Weather effects', true), B('lights', 'City lights', true),
    R('objSize', 'Size of people and buildings', 1, .6, 4, .1, 'At 1 they are small against the land. Higher values are easier to see from afar.', '×'),
    R('crowd', 'People and vehicles shown', 1, 0, 2, .1, '', '×'), B('shake', 'Screen shake', true), B('toasts', 'News pop-ups', true), B('autosave', 'Save automatically', true),
  ]},
];
const CFG_ITEMS = SCHEMA.flatMap(g => g.items);
const defaults = () => Object.fromEntries(CFG_ITEMS.map(i => [i.k, i.def]));
let C = defaults();
const SIZES = { tiny: [64, 40], small: [128, 80], medium: [224, 128], large: [320, 192], huge: [448, 256], giant: [640, 384] };
// Limits that suit each size; the new-world screen applies them unless the player sets their own.
const SIZE_LIMITS = { tiny: [14, 40, 400], small: [70, 110, 600], medium: [220, 260, 900], large: [300, 380, 1200], huge: [400, 520, 1600], giant: [500, 700, 2000] };

// ---------- calendar ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MLEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MSTART = MLEN.reduce((a, l) => (a.push(a[a.length - 1] + l), a), [0]);
const YEAR = 365;
const yearOf = d => Math.floor(d / YEAR) + 1;
const doyOf = d => ((Math.floor(d) % YEAR) + YEAR) % YEAR;
function monthOf(d) { const y = ((Math.floor(d + 1e-7) % YEAR) + YEAR) % YEAR; let m = 11; while (MSTART[m] > y) m--; return m; }
function dateParts(d) { const m = monthOf(d); return { y: yearOf(d + 1e-7), m, d: doyOf(d + 1e-7) - MSTART[m] + 1, h: (d % 1) * 24 }; }
const yStr = y => y > 0 ? String(y) : (1 - y) + ' before founding';
function dateStr(d, short) {
  const p = dateParts(d); return `${p.d} ${short ? MONTHS[p.m].slice(0, 3) : MONTHS[p.m]} ${p.y > 0 ? p.y : '−' + (1 - p.y)}`;
}
const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];
const seasonOf = (d, south) => SEASONS[(Math.floor(((monthOf(d) + 1) % 12) / 3) + (south ? 2 : 0)) % 4];

// ---------- formatting ----------
function fmt(n) {
  n = Math.round(n); const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + ' bn';
  if (a >= 1e7) return (n / 1e6).toFixed(1) + ' m';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + ' m';
  if (a >= 1e5) return Math.round(n / 1e3) + 'k';
  return n.toLocaleString('en-GB');
}
const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function listAnd(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

// ---------- names ----------
// A culture speaks a generated language: its sound inventory shapes every name its people use.
const ONS = ['b', 'd', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'h', 'y', 'w', 'z', 'sh', 'th', 'kh', 'ch', 'br', 'dr', 'tr', 'st', 'f', 'j', 'l', 'm', 'n', 'r', 's', 't', 'v', 'c'];
const VOW = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'i', 'o', 'a', 'e', 'o', 'ai', 'ia', 'ea'];
const COD = ['', '', '', 'n', 'r', 'l', 's', 'm', 'k', 'th', 'nd', 'sh', 'rn', 't', 'x'];
const PLACE_END = ['a', 'ar', 'um', 'is', 'or', 'en', 'ek', 'os', 'ia', 'ath', 'un', 'eth', 'on', 'ul'];
const some = (a, n) => { const c = a.slice(), o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return o; };
const newLang = () => ({ on: some(ONS, 9), vo: some(VOW, 4), co: some(COD, 5), pe: some(PLACE_END, 3), fe: pick(['a', 'e', 'i', 'ia', 'is']), me: pick(['o', 'us', 'an', 'ur', '', 'ek']) });
function mutLang(l) { const n = JSON.parse(JSON.stringify(l)); n.on[ri(0, n.on.length - 1)] = pick(ONS); n.on[ri(0, n.on.length - 1)] = pick(ONS); n.vo[ri(0, n.vo.length - 1)] = pick(VOW); n.co[ri(0, n.co.length - 1)] = pick(COD); n.pe[0] = pick(PLACE_END); return n; }
const syl = l => pick(l.on) + pick(l.vo) + (chance(.34) ? pick(l.co) : '');
function rawWord(l, n) { let s = ''; for (let i = 0; i < n; i++) s += syl(l); return s.replace(/(.)\1\1/g, '$1$1').replace(/[aeiou]{4,}/g, m => m.slice(0, 2)); }
const personName = (l, sex) => cap(rawWord(l, chance(.3) ? 1 : 2) + (sex ? l.fe : l.me)).slice(0, 11);
const surName = l => cap(rawWord(l, 2)).slice(0, 11);
const placeName = l => cap(rawWord(l, chance(.35) ? 1 : 2) + pick(l.pe)).slice(0, 12);
const COLORS = ['#d9483b', '#3f7fd1', '#e0a92e', '#4fa35a', '#9a5fc4', '#e2793a', '#3cb0ae', '#c9538c', '#8a9c3a', '#6a6fd8', '#b07a4a', '#5fb7e3', '#b5383f', '#7fc26b', '#d8c46a', '#8c4f6e', '#47788a', '#ee8f9d', '#657a2e', '#c8c3d8', '#2f6f58', '#f0b98a', '#70503a', '#a8d0b4'];
function freshColor(used) {
  const c = COLORS.filter(x => !used.has(x)); if (c.length) return pick(c);
  const h = rnd() * 360, s = rr(.4, .7), l = rr(.42, .66), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
