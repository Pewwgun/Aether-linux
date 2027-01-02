'use strict';
// Entry point of every other thread. Its name says whether it runs the whole world or a share of nature.
if (self.name === 'world') { importScripts('core.js', 'world.js', 'tech.js', 'people.js', 'settle.js', 'ecology.js', 'nation.js', 'war.js', 'events.js', 'sim.js', 'nature.js', 'powers.js', 'threads.js'); hostWorld(); }
else {
  importScripts('core.js', 'world.js', 'ecology.js', 'sim.js', 'nature.js'); natureAlone();
  onmessage = e => { const r = natureJob(e.data); r.job = e.data.job; const b = []; for (const k of ['fert', 'tree', 'veg']) if (r[k]) b.push(r[k].buffer); if (r.eaten) b.push(r.eaten[0].buffer, r.eaten[1].buffer); postMessage(r, b); };
}
postMessage('ready');
