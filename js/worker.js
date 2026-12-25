import { buildTile, setGraph, setSites, transfers } from './tiles.js';
let X0 = 0, Z0 = 0;
onmessage = e => { const m = e.data; if (m.graph) { X0 = m.X0; Z0 = m.Z0; setGraph(m.graph); setSites(m.sites); postMessage({ ready: 1 }); return; } try { const r = buildTile(m.ab, m.i, m.j, X0, Z0, m.lc); postMessage(r, transfers(r)); } catch (err) { postMessage({ ti: m.i, tj: m.j, err: String(err && err.stack || err) }); } };
