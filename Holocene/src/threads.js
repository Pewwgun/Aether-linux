'use strict';
// The world on a thread of its own. From 5 years a second the page lends the world to a worker, which runs it
// without pausing for drawing and sends back pictures of its state several times a second. The page always holds
// a complete world: the last picture. Taking the world back therefore needs no waiting. The page carries on from
// what is on screen and the worker's unseen progress is dropped, so a tool acts on exactly what the player saw.

// ---------- shared: pictures ----------
// Only the living change as a rule. A cheap mark notices the few dead whose record was touched.
const personMark = p => p.dd === undefined ? NaN : p.dd + p.kids.length * 37 + p.ak * 1009 + p.ev.length * 7919 + p.f * 3.17 + (p.sp || 0) * .13 + (p.wid || 0) * .07;
function takePicture(marks) {
  const w = {}, buf = []; for (const k in W) { if (k === 'P') continue; if (ArrayBuffer.isView(W[k])) { w[k] = W[k].slice(); buf.push(w[k].buffer); } else w[k] = W[k]; }
  const P_ = [], gone = []; for (const p of W.P.values()) { const m = personMark(p); if (marks.get(p.id) !== m) { P_.push(p); marks.set(p.id, m); } } if (marks.size > W.P.size) for (const id of marks.keys()) if (!W.P.has(id)) { gone.push(id); marks.delete(id); }
  return [{ w, people: P_, gone, rs: _rs }, buf];
}
function showPicture(m) {
  const was = W, n = m.w; for (let i = 0; i < n.biome.length; i++) { if (was.biome[i] !== n.biome[i] || was.use[i] !== n.use[i] || was.road[i] !== n.road[i] || was.river[i] !== n.river[i] || was.fx[i] !== n.fx[i] || Math.abs(was.tree[i] - n.tree[i]) > 12 || was.elev[i] !== n.elev[i]) markTile(i); if (was.owner[i] !== n.owner[i] && onOwner) onOwner(i); }
  const from = was.nid.l; for (const k in W) if (k !== 'P' && !(k in n)) delete W[k]; Object.assign(W, n); for (const id of m.gone) W.P.delete(id); for (const p of m.people) W.P.set(p.id, p); _rs = m.rs; if (onLog) for (const e of W.log) if (e.id >= from) onLog(e);
}

// ---------- worker side ----------
function hostWorld() {
  const H = { on: 0, days: 0, due: 0, at: 0, seen: 1, sent: 0, marks: null, wait: 0 }, ch = new MessageChannel(), now = () => performance.now(); ch.port1.onmessage = turn; NAT.done = () => { if (H.wait) turn(); };
  startNature();
  function again(ms) { if (ms) setTimeout(turn, ms); else ch.port2.postMessage(0); }
  function turn() {
    H.wait = 0; if (!H.on) return; const t = now(); H.due = Math.min(H.due + H.days * (t - H.at) / 1000, Math.max(H.days * .25, 31)); H.at = t;
    const room = natureStep(W.w * W.h > 4000), did = H.due > 0 && room > 0 ? advance(Math.min(H.due, room), t + 10, now) : 0; H.due -= did;
    if (H.seen && now() - H.sent > 180) { H.seen = 0; H.sent = now(); const [m, b] = takePicture(H.marks); m.k = H.on; postMessage(m, b); }
    if (!did && room <= 0) { H.wait = 1; return; } again(did && H.due > 0 ? H.rest : Math.max(4, H.rest));
  }
  onmessage = e => { const m = e.data; if (m.take) { W = m.w; C = m.c; _rs = m.rs; H.marks = new Map(); for (const p of W.P.values()) H.marks.set(p.id, personMark(p)); const idle = !H.on && !H.wait; H.on = m.take; H.days = m.days; H.rest = m.rest; H.due = 0; H.at = now(); H.seen = 1; H.sent = now() - 120; if (idle) again(0); } else if (m.days) H.days = m.days; else if (m.seen) H.seen = 1; else if (m.stop) H.on = 0; };
}

// ---------- page side ----------
const TH = { w: null, ready: 0, away: 0, turn: 0, days: 0, cool: 0, moved: 0 };
function startThreads() {
  if (typeof Worker === 'undefined' || (navigator.hardwareConcurrency || 2) < 2) return; const fail = e => { if (e && e.preventDefault) e.preventDefault(); TH.ready = TH.away = 0; if (TH.w) TH.w.terminate(); TH.w = null; };
  try { const w = TH.w = new Worker('src/worker.js', { name: 'world' }); w.onerror = fail; w.onmessageerror = fail; w.onmessage = e => { const m = e.data; if (m === 'ready') { TH.ready = 1; return; } if (!TH.away || m.k !== TH.turn) return; const t = W.t; showPicture(m); TH.moved += W.t - t; w.postMessage({ seen: 1 }); }; } catch (e) { fail(); }
}
// Takes the world back at once. Everything that changes the world from the page calls this first.
function bringHome(rest = 600) { if (!TH.away) return; TH.away = 0; TH.cool = performance.now() + rest; TH.w.postMessage({ stop: 1 }); }
// Called once a frame. True while the worker moves time, so the page must not.
function lendWorld(want, days, rest) {
  if (!want || !TH.ready || !C.threads) { bringHome(0); return false; } if (TH.away) { if (TH.days !== days) { TH.days = days; TH.w.postMessage({ days }); } return true; } if (performance.now() < TH.cool) return false;
  TH.turn++; TH.away = 1; TH.days = days; TH.w.postMessage({ take: TH.turn, w: W, c: C, rs: _rs, days, rest }); return true;
}
