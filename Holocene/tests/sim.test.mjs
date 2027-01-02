import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './harness.mjs';

const world = (cfg, years = 0) => { const r = load(); r(`generateWorld(${JSON.stringify({ seed: 7, size: 'tiny', ...cfg })});for(let i=0;i<${years};i++)advance(365)`); return r; };

test('every land form and the larger sizes generate', () => {
  for (const land of ['continents', 'pangaea', 'archipelago', 'inland', 'twin', 'ring', 'wild', 'plain', 'ocean']) { const r = world({ land }), n = r('W.biome.filter(b=>b>4).length/W.biome.length'); assert.ok(land === 'ocean' ? n < .05 : land === 'plain' ? n > .7 : n > .1 && n < .9, `${land}: ${n}`); }
  assert.equal(world({ size: 'huge' })('W.w*W.h'), 448 * 256);
});
test('the same seed makes the same history', () => { const f = () => world({}, 25)('W.pop+"|"+W.log.map(e=>e.x).join()'); assert.equal(f(), f()); });
test('a founding group grows and everyone traces back to a founder', () => {
  const r = world({}, 160); assert.ok(r('W.pop') > r('120') * 2, `population ${r('W.pop')}`);
  assert.equal(r(`(()=>{let bad=0;for(const p of W.P.values()){let q=p,g=0;while(q&&!q.founder&&g++<400)q=person(q.fa)||person(q.mo)||(q.anc&&person(q.anc[0]));if(!q||!q.founder)bad++}return bad})()`), 0);
});
test('people counts add up', () => { const r = world({ era0: '5' }, 30); assert.ok(Math.abs(r('liveTowns().reduce((a,s)=>a+popOf(s),0)') - r('W.pop')) < r('W.pop') * .02 + 5); });
test('countries have distinct names and complete flags', () => {
  const r = world({ era0: '6', size: 'small' }, 40), N = JSON.parse(r('JSON.stringify(W.N.map(n=>({n:n.n,d:!!n.dead,f:n.flag,full:n.gov&&fullNation(n)})))')); const live = N.filter(n => !n.d).map(n => n.n); assert.equal(new Set(live).size, live.length);
  for (const n of N) { assert.match(n.n, /^[A-Z]/); assert.ok(n.full.includes(n.n)); assert.equal(new Set(n.f.c).size, 3); assert.ok(n.f.l && n.f.ec); }
});
test('flooding a settlement destroys it and undo restores the land', () => {
  const r = world({}, 5); r('globalThis.s0=liveTowns()[0];globalThis.e0=W.elev[tidx(s0.x,s0.y)];beginEdit();brush("deep",s0.x,s0.y,5,3);endEdit();for(let i=0;i<40;i++)advance(1)'); assert.ok(r('isWater(tidx(s0.x,s0.y))')); assert.ok(r('s0.dead||s0.camp||!isWater(tidx(s0.x,s0.y))'), 'town survives under water');
  r('undoEdit()'); assert.ok(Math.abs(r('W.elev[tidx(s0.x,s0.y)]-e0')) < .01);
});
test('every brush, disaster, weather and power runs', () => {
  const r = world({ era0: '7' }, 3);
  r(`for(const k of ['raise','lower','level','dig','fill','deep','river','dryup','warm','cool','wet','dry','plant','clear','fertile','barren','noore','clean']){beginEdit();brush(k,20,20,3,1);endEdit()}for(let b=4;b<18;b++)brush('biome',30,20,2,1,b);brush('ore',30,20,3,1,2)`);
  for (const k of ['quake', 'volcano', 'tsunami', 'flood', 'drought', 'fire', 'tornado', 'hurricane', 'cold', 'heat', 'meteor', 'locust', 'bomb', 'nuke']) r(`{const s=liveTowns()[0];if(s){disaster('${k}',s.x,s.y,1);for(let i=0;i<9;i++)advance(3)}}`);
  for (const k of ['bless', 'curse', 'heal', 'inspire', 'calm', 'rage', 'prophet', 'plague', 'erase']) r(`{const s=liveTowns()[0];if(s)power_('${k}',s.x,s.y,4);advance(40)}`);
  r('for(let i=0;i<5;i++)advance(365)'); assert.ok(Number.isFinite(r('W.pop')));
});
test('every intervention on a person, town and country runs', () => {
  for (const [A, o] of [['PERSON_ACTS', 'W.P.get(liveTowns()[0].ids[0])'], ['TOWN_ACTS', 'liveTowns()[0]'], ['NATION_ACTS', 'liveNations()[0]']]) { const n = load()(`${A}.length`); for (let i = 0; i < n; i++) { const r = world({ era0: '6' }, 2); r(`${A}[${i}][1](${o});recount();for(let i=0;i<4;i++)advance(365)`); assert.ok(Number.isFinite(r('W.pop')), `${A} ${i}`); } }
});
test('a saved world continues', () => {
  const r = world({}, 60), t = r('saveWorld()'), q = load(); q(`loadWorld(${JSON.stringify(t)})`); for (const e of ['W.pop', 'W.t', 'W.P.size', 'W.nNations', 'W.log.length']) assert.equal(q(e), r(e), e); q('for(let i=0;i<20;i++)advance(365)'); assert.ok(q('W.pop') > 0);
});
test('switched-off systems stay off', () => {
  const r = world({ war: false, disasters: false, disease: false, era0: '4' }, 60); assert.equal(r('W.wars.length'), 0); assert.equal(r('W.epi.length'), 0); assert.ok(!r('W.log.some(e=>e.k==="dis")'));
});
test('countries hold connected land beyond the fields they work', () => {
  const r = world({ era0: '6', size: 'small' }, 30); r('claimLand()'); const held = r('CLAIM.reduce((a,v)=>a+(v>=0),0)'), worked = r('W.owner.reduce((a,v,i)=>a+(v>=0&&!isWater(i)),0)'); assert.ok(held > worked, `${held} vs ${worked}`);
  assert.equal(r('CLAIM.reduce((a,v,i)=>a+(v>=0&&(isWater(i)||!!W.S[v].dead)?1:0),0)'), 0); assert.equal(r('W.owner.reduce((a,v,i)=>a+(v>=0&&!isWater(i)&&CLAIM[i]!==v),0)'), 0);
});
test('meteors are rare on every map size', () => {
  for (const size of ['small', 'giant']) { const r = world({ size, tribes: 0, wild0: 0 }); r('globalThis.hits=0;{const d=disaster;disaster=(k,...a)=>{if(k==="meteor")hits++;}};for(let i=0;i<20000*12;i++){W.t+=30.4;disastersMonth()}'); const h = r('hits'); assert.ok(h >= 2 && h <= 25, `${size}: ${h} in 20,000 years`); }
});
test('countries spread over open land', () => {
  const r = world({ size: 'small' }, 200), share = r('claimLand(),CLAIM.reduce((a,v)=>a+(v>=0?1:0),0)/W.biome.reduce((a,b,i)=>a+(isWater(i)?0:1),0)'); assert.ok(share > .25, `holds ${share}`);
  const still = world({ size: 'small', expansion: 0 }, 60); assert.equal(still('W.movers.filter(m=>m.k==="settlers").length'), 0);
});
test('the world family tree places every recorded person once, below their parents, without overlap', () => {
  const r = world({ size: 'small' }, 150); r('buildWorldTree()'); assert.equal(r('WT.nodes.length'), r('W.P.size'));
  assert.equal(r('WT.nodes.filter(o=>o.par.some(q=>q.y+WT_H>o.y)).length'), 0); assert.equal(r('WT.nodes.filter(o=>o.par.length!==[o.p.fa,o.p.mo].filter(i=>W.P.has(i)).length).length'), 0);
  assert.equal(r('{const a=[...WT.nodes].sort((a,b)=>a.y-b.y);let n=0;for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length&&a[j].y<a[i].y+WT_H-.01;j++)if(Math.abs(a[i].x-a[j].x)<WT_W-.01)n++;n}'), 0);
});
