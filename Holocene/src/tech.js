'use strict';
// Static knowledge of history: eras, technologies, governments, ideologies, customs.

// dur: years an averagely placed society spends in the era; pop: population expected by then;
// yield: people fed per fertile tile; lab: people fed per farm worker; rad: reach of travel.
const ERAS = [
  { n: 'Stone Age', dur: 420, pop: 120, yield: 11, lab: 2.1, area: 20, rad: 12, speed: .9, army: .22, str: 1, split: 70, d: 'Bands of foragers follow game and seasons.' },
  { n: 'Neolithic', dur: 480, pop: 900, yield: 60, lab: 2.2, area: 22, rad: 14, speed: 1, army: .16, str: 1.5, split: 170, d: 'Villages form around the first fields and herds.' },
  { n: 'Bronze Age', dur: 460, pop: 6000, yield: 150, lab: 2.4, area: 28, rad: 18, speed: 1.3, army: .1, str: 2.6, split: 420, d: 'Scribes, chariots and city walls.' },
  { n: 'Classical', dur: 480, pop: 4e4, yield: 290, lab: 2.6, area: 36, rad: 24, speed: 1.7, army: .07, str: 4.4, split: 1100, d: 'Roads, laws and legions.' },
  { n: 'Medieval', dur: 420, pop: 2e5, yield: 480, lab: 2.9, area: 44, rad: 26, speed: 1.8, army: .045, str: 7, split: 2400, d: 'Castles, guilds and cathedrals.' },
  { n: 'Renaissance', dur: 210, pop: 6e5, yield: 760, lab: 3.4, area: 52, rad: 40, speed: 2.2, army: .04, str: 13, split: 5000, d: 'Print, gunpowder and ocean voyages.' },
  { n: 'Industrial', dur: 120, pop: 3e6, yield: 2100, lab: 7, area: 62, rad: 60, speed: 5, army: .05, str: 34, split: 14000, d: 'Steam, factories and mass politics.' },
  { n: 'Modern', dur: 80, pop: 1.5e7, yield: 6500, lab: 24, area: 74, rad: 99, speed: 12, army: .035, str: 110, split: 5e4, d: 'Electricity, cars, flight and total war.' },
  { n: 'Digital', dur: 70, pop: 4e7, yield: 12000, lab: 60, area: 84, rad: 140, speed: 20, army: .012, str: 320, split: 1.2e5, d: 'Networks bind the whole world.' },
  { n: 'Distant future', dur: 220, pop: 9e7, yield: 26000, lab: 260, area: 96, rad: 250, speed: 40, army: .006, str: 1200, split: 2.5e5, d: 'Fusion, machine minds and the road to the stars.' },
];

// [id, name, era, needs, effects, flavour]
// effects: food, lab, med (mortality), sci, war, def, prod, hap, lit, tr (transport), naval, pol (pollution), space, fert
const TECH_ROWS = [
  ['fire', 'Control of fire', 0, '', { food: .1, med: .05 }], ['stone', 'Knapped tools', 0, '', { lab: .08, war: .05 }],
  ['speech', 'Storytelling', 0, '', { sci: .1, hap: 3 }], ['spear', 'Throwing spears', 0, 'stone', { food: .12, war: .15, hunt: .4 }],
  ['hides', 'Sewn hides', 0, 'stone', { med: .05, cold: 5 }], ['burial', 'Ritual burial', 0, 'speech', { hap: 3 }],
  ['dog', 'Taming of wolves', 0, 'spear', { food: .06, hunt: .3 }], ['raft', 'Rafts and canoes', 0, 'fire', { food: .05, naval: 1 }],
  ['farm', 'Agriculture', 1, 'fire', { food: .15 }], ['herd', 'Herding', 1, 'dog', { food: .12 }], ['pottery', 'Pottery', 1, 'fire', { food: .06, prod: .1 }],
  ['weave', 'Weaving', 1, 'hides', { med: .04, prod: .1 }], ['mud', 'Mud brick', 1, 'farm', { hap: 2, def: .15 }], ['megalith', 'Megaliths', 1, 'burial', { hap: 4, sci: .05 }], ['copper', 'Copper working', 1, 'pottery', { war: .2, prod: .1, res: 2 }],
  ['bronze', 'Bronze casting', 2, 'copper', { war: .3, lab: .08, prod: .15 }], ['wheel', 'The wheel', 2, 'herd', { tr: .15, prod: .1 }], ['writing', 'Writing', 2, 'pottery', { sci: .25, lit: .05 }],
  ['irrig', 'Irrigation', 2, 'mud', { food: .2 }], ['sail', 'Sailing ships', 2, 'raft', { naval: 1, tr: .1 }], ['law', 'Written law', 2, 'writing', { stab: 5 }], ['walls', 'City walls', 2, 'mud', { def: .4 }],
  ['iron', 'Iron smelting', 3, 'bronze', { war: .3, lab: .15, res: 3 }], ['coin', 'Coinage', 3, 'law', { prod: .25 }], ['roads', 'Paved roads', 3, 'wheel', { tr: .2 }], ['math', 'Mathematics', 3, 'writing', { sci: .2 }],
  ['philos', 'Philosophy', 3, 'writing', { sci: .15, stab: 2, hap: 2 }], ['aqueduct', 'Aqueducts', 3, 'irrig', { med: .1, hap: 3 }], ['cavalry', 'Cavalry', 3, 'herd', { war: .25 }],
  ['plough', 'Heavy plough', 4, 'iron', { food: .2, lab: .1 }], ['mill', 'Watermills', 4, 'aqueduct', { prod: .2, lab: .1 }], ['castle', 'Castles', 4, 'walls', { def: .5 }], ['guild', 'Guilds', 4, 'coin', { prod: .2 }],
  ['univ', 'Universities', 4, 'philos', { sci: .25, lit: .1 }], ['compass', 'Compass', 4, 'sail', { naval: 1, tr: .1 }], ['steel', 'Steel armour', 4, 'iron', { war: .3 }],
  ['print', 'Printing press', 5, 'univ', { sci: .3, lit: .2 }], ['gun', 'Gunpowder', 5, 'steel', { war: .5 }], ['bank', 'Banking', 5, 'guild', { prod: .3 }], ['ocean', 'Ocean navigation', 5, 'compass', { naval: 1, tr: .15 }],
  ['optics', 'Scientific method', 5, 'print', { sci: .35 }], ['anatomy', 'Anatomy', 5, 'univ', { med: .1 }], ['rotation', 'Crop rotation', 5, 'plough', { food: .25, lab: .1 }],
  ['steam', 'Steam engine', 6, 'optics', { prod: .6, tr: .2, pol: 1, res: 5 }], ['rail', 'Railways', 6, 'steam', { tr: .3, prod: .2 }], ['factory', 'Factories', 6, 'steam', { prod: .5, pol: 1, ineq: .15 }], ['vaccine', 'Vaccination', 6, 'anatomy', { med: .25 }],
  ['sanit', 'Sanitation', 6, 'anatomy', { med: .25, hap: 3 }], ['rifle', 'Rifled guns', 6, 'gun', { war: .5 }], ['school', 'Public schooling', 6, 'print', { lit: .35, sci: .2 }], ['union', 'Labour unions', 6, 'factory', { ineq: -.1, hap: 3 }],
  ['electric', 'Electricity', 7, 'factory', { prod: .5, hap: 5 }], ['engine', 'Combustion engine', 7, 'rail', { tr: .3, war: .4, pol: 1.2, res: 6 }], ['flight', 'Powered flight', 7, 'engine', { tr: .2, war: .4, naval: 1 }], ['fertil', 'Synthetic fertiliser', 7, 'rotation', { food: .5 }],
  ['antibio', 'Antibiotics', 7, 'vaccine', { med: .35 }], ['radio', 'Radio', 7, 'electric', { sci: .15, lit: .1, hap: 2 }], ['contra', 'Birth control', 7, 'sanit', { fert: -.3 }], ['atom', 'Nuclear fission', 7, 'electric', { prod: .2, war: .5, nuke: 1, res: 7 }],
  ['chip', 'Microchips', 8, 'radio', { sci: .4, prod: .4, res: 8 }], ['net', 'World network', 8, 'chip', { sci: .4, tr: .1, lit: .1 }], ['orbit', 'Orbital flight', 8, 'flight', { space: 1, sci: .15 }], ['gene', 'Gene medicine', 8, 'antibio', { med: .3, food: .2 }],
  ['solar', 'Clean energy', 8, 'chip', { pol: -2.4, prod: .2 }], ['robot', 'Robotics', 8, 'chip', { prod: .6, lab: .5, war: .3, ineq: .1 }], ['climate', 'Climate science', 8, 'net', { pol: -.5 }],
  ['fusion', 'Fusion power', 9, 'solar', { prod: 1, pol: -3, sci: .2 }], ['mind', 'Machine minds', 9, 'net', { sci: 1, prod: .6 }], ['moon', 'Lunar cities', 9, 'orbit', { space: 1, hap: 4 }], ['ageless', 'Rejuvenation', 9, 'gene', { med: .5, life: .35 }],
  ['vertical', 'Synthetic food', 9, 'gene', { food: 1 }], ['weathr', 'Weather control', 9, 'climate', { wx: 1 }], ['shield', 'Energy shields', 9, 'fusion', { def: 1, war: .3 }], ['neural', 'Neural link', 9, 'mind', { lit: .2, sci: .5 }], ['ark', 'Interstellar ark', 9, 'moon', { space: 1, hap: 8 }],
];
const TECHS = TECH_ROWS.map(([id, n, era, need, fx]) => ({ id, n, era, need: need ? need.split(' ') : [], fx }));
const TECH = Object.fromEntries(TECHS.map(t => [t.id, t]));
const ERA_TECHS = ERAS.map((_, e) => TECHS.filter(t => t.era === e));
const FX_KEYS = ['food', 'lab', 'med', 'sci', 'war', 'def', 'prod', 'hap', 'lit', 'tr', 'naval', 'pol', 'space', 'fert', 'stab', 'hunt', 'cold', 'nuke', 'ineq', 'life', 'wx'];

// Collapses a state's techniques into one effect table; rebuilt whenever they change.
function techEffects(n) {
  const f = {}; for (const k of FX_KEYS) f[k] = 0;
  for (const id in n.tech) { const t = TECH[id]; if (t) for (const k in t.fx) if (k in f) f[k] += t.fx[k]; }
  n.fx = f;
  let e = 0; for (let i = 1; i < 10; i++) { const a = ERA_TECHS[i - 1]; let c = 0; for (const t of a) if (n.tech[t.id]) c++; if (c >= a.length * .75 && n.tech[ERA_TECHS[i][0].id]) e = i; else break; }
  n.era = e;
  // Between eras a society slides toward the next era's figures as the relevant techniques arrive.
  const mix = (key, fxk) => { const a = ERA_TECHS[e]; let got = 0, all = 0; for (const t of a) { const w = .1 + Math.max(0, t.fx[fxk] || 0); all += w; if (n.tech[t.id]) got += w; } const A = ERAS[e][key], Z = ERAS[Math.min(9, e + 1)][key]; return A * Math.pow(Z / A, got / all * .75); };
  n.yield = mix('yield', 'food'); n.lab = mix('lab', 'lab'); n.str = mix('str', 'war');
}
const has = (n, id) => !!n.tech[id];

// succ: how leaders are chosen; free: civil liberty; tol: tolerance; cen: reach of central power
const GOVS = {
  band: { n: 'Tribal band', era: 0, max: 1, succ: 'elder', free: .8, stab: 62, war: 1, sci: .9, tax: .02, cen: .25, ruler: 'Elder' },
  chiefdom: { n: 'Chiefdom', era: 0, max: 4, succ: 'heir', free: .55, stab: 56, war: 1.1, sci: 1, tax: .06, cen: .4, ruler: 'Chief' },
  monarchy: { n: 'Kingdom', era: 2, max: 6, succ: 'heir', free: .32, stab: 55, war: 1.1, sci: 1, tax: .12, cen: .6, ruler: 'Monarch' },
  theocracy: { n: 'Theocracy', era: 2, max: 9, succ: 'council', free: .22, stab: 60, war: 1, sci: .75, tax: .12, cen: .6, ruler: 'High priest' },
  cityrep: { n: 'Classical republic', era: 3, max: 6, succ: 'council', free: .55, stab: 50, war: 1.05, sci: 1.2, tax: .12, cen: .5, ruler: 'Consul' },
  empire: { n: 'Empire', era: 2, max: 7, succ: 'heir', free: .2, stab: 54, war: 1.25, sci: 1, tax: .17, cen: .8, ruler: 'Emperor' },
  feudal: { n: 'Feudal realm', era: 4, max: 5, succ: 'heir', free: .25, stab: 52, war: 1.1, sci: .9, tax: .09, cen: .35, ruler: 'Sovereign' },
  constit: { n: 'Constitutional monarchy', era: 5, max: 9, succ: 'heir', free: .7, stab: 60, war: 1, sci: 1.15, tax: .2, cen: .6, ruler: 'Monarch', vote: 1 },
  democracy: { n: 'Democracy', era: 5, max: 9, succ: 'elect', free: .88, stab: 57, war: .95, sci: 1.25, tax: .24, cen: .6, ruler: 'President', vote: 1 },
  dictator: { n: 'Dictatorship', era: 5, max: 9, succ: 'coup', free: .1, stab: 50, war: 1.2, sci: .9, tax: .24, cen: .95, ruler: 'Supreme leader' },
  commune: { n: 'People’s republic', era: 6, max: 9, succ: 'council', free: .2, stab: 54, war: 1.1, sci: 1.05, tax: .42, cen: .95, ruler: 'Chair', equal: 1 },
  junta: { n: 'Military junta', era: 5, max: 9, succ: 'coup', free: .12, stab: 44, war: 1.3, sci: .8, tax: .25, cen: .85, ruler: 'General' },
  technate: { n: 'Technocracy', era: 8, max: 9, succ: 'council', free: .5, stab: 62, war: .9, sci: 1.5, tax: .3, cen: .8, ruler: 'Director' },
  federation: { n: 'World federation', era: 9, max: 9, succ: 'elect', free: .9, stab: 68, war: .7, sci: 1.4, tax: .28, cen: .5, ruler: 'Secretary', vote: 1 },
  aigov: { n: 'Machine stewardship', era: 9, max: 9, succ: 'council', free: .45, stab: 74, war: .8, sci: 1.7, tax: .35, cen: 1, ruler: 'Steward' },
};
const govName = n => GOVS[n.gov].n;

// wants: government a victorious movement installs; era: first era it can appear
const FACTIONS = {
  clan: { n: 'rival clan', era: 0, max: 3, grief: 'power', wants: 'chiefdom', mil: .5, names: ['{S} Clan', 'House of {S}', 'Kin of {S}'] },
  elders: { n: 'traditionalists', era: 0, max: 5, grief: 'culture', wants: null, mil: .2, names: ['Keepers of {C}', 'Circle of Elders', 'Old Way'] },
  peasant: { n: 'peasant movement', era: 2, max: 5, grief: 'hunger', wants: 'reform', mil: .55, names: ['{P} Rising', 'Sickle Band', 'Commons of {P}'] },
  sect: { n: 'religious movement', era: 2, max: 9, grief: 'faith', wants: 'theocracy', mil: .4, names: ['Children of {F}', 'Brethren of {P}', '{F} Revival'] },
  separatist: { n: 'independence movement', era: 2, max: 9, grief: 'distance', wants: 'secede', mil: .5, names: ['Free {P}', '{C} League', '{P} Independence Front'] },
  nobles: { n: 'noble league', era: 2, max: 6, grief: 'power', wants: 'feudal', mil: .5, names: ['Barons of {P}', 'League of {S}', '{P} Compact'] },
  republican: { n: 'republicans', era: 3, max: 9, grief: 'liberty', wants: 'democracy', mil: .3, names: ['{N} Reform Society', 'Citizens’ Assembly', 'Charter Movement'] },
  royalist: { n: 'royalists', era: 5, max: 9, grief: 'power', wants: 'monarchy', mil: .4, names: ['Loyal Order of {S}', 'Crown Party', 'Restoration League'] },
  labour: { n: 'labour movement', era: 6, max: 9, grief: 'inequality', wants: 'welfare', mil: .25, names: ['{N} Workers’ Union', 'Labour Party', '{P} Trades Council'] },
  communist: { n: 'communists', era: 6, max: 9, grief: 'inequality', wants: 'commune', mil: .6, names: ['Red Star of {N}', 'People’s Front', '{N} Communist Party'] },
  nationalist: { n: 'ultranationalists', era: 6, max: 9, grief: 'war', wants: 'dictator', mil: .7, names: ['{N} Awakening', 'Iron Banner', 'National Guard of {P}'] },
  green: { n: 'environmentalists', era: 7, max: 9, grief: 'nature', wants: 'green', mil: .1, names: ['Green {N}', 'Living Earth', 'River Keepers'] },
  extremist: { n: 'extremist cell', era: 6, max: 9, grief: 'liberty', wants: 'dictator', mil: .95, names: ['Black Dawn', 'Hand of {P}', 'The {S} Cell', 'Ash Column'] },
  techno: { n: 'technocrats', era: 8, max: 9, grief: 'power', wants: 'technate', mil: .1, names: ['Systems Party', 'Rational {N}', 'Open Lattice'] },
  machine: { n: 'machine advocates', era: 9, max: 9, grief: 'liberty', wants: 'aigov', mil: .15, names: ['Quiet Steward', 'The Delegates', 'Second Mind'] },
  human: { n: 'human purists', era: 9, max: 9, grief: 'culture', wants: 'democracy', mil: .5, names: ['First Hearth', 'Unaltered', 'Flesh and Soil'] },
};
const GRIEFS = { hunger: 'hunger', inequality: 'inequality', liberty: 'lack of liberty', culture: 'foreign rule', faith: 'religious grievance', war: 'war weariness', distance: 'neglect by the capital', nature: 'damage to nature', power: 'contested rule' };

const CUSTOMS = [
  [0, 'ancestor songs'], [0, 'cave painting'], [0, 'red ochre burials'], [0, 'midwinter fires'], [0, 'bone flutes'], [1, 'harvest feasts'], [1, 'standing stones'], [1, 'painted pottery'], [1, 'name days'], [1, 'bull leaping'], [2, 'star calendars'], [2, 'public games'], [2, 'funeral boats'], [2, 'dowry cattle'],
  [3, 'open-air theatre'], [3, 'public baths'], [3, 'epic poetry'], [3, 'household shrines'], [4, 'tournaments'], [4, 'pilgrimage'], [4, 'plainsong'], [4, 'market fairs'], [5, 'portrait painting'], [5, 'coffee houses'], [5, 'masked carnival'], [6, 'brass bands'], [6, 'seaside holidays'], [6, 'football'], [6, 'newspapers'], [7, 'cinema'], [7, 'jazz clubs'], [7, 'road trips'],
  [8, 'online fandoms'], [8, 'street food fairs'], [8, 'gaming leagues'], [9, 'shared dreaming'], [9, 'orbit viewing'], [9, 'ancestor simulations'], [9, 'silence festivals'],
];
const DEITY = ['the Sky Father', 'the Deep Mother', 'the Twin Suns', 'the River', 'the Horned One', 'the Silent Judge', 'the Weaver', 'the Ancestors', 'the Unnamed', 'the Lantern', 'the Green Lord', 'the Burning Wheel'];
const TENETS = [['charity', { hap: 3 }], ['holy war', { mil: .25 }], ['pacifism', { mil: -.25 }], ['asceticism', { prod: -.05 }], ['sacred learning', { sci: .1 }], ['ancestor worship', { stab: 3 }], ['mission to strangers', { spread: .6 }], ['large families', { fert: .1 }], ['care of the sick', { med: .04 }], ['caste purity', { tol: -.3 }], ['welcome to strangers', { tol: .3 }], ['reverence for nature', { eco: .2 }]];
