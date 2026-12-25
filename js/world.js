// Loads the packed city, streams tiles around the player and answers every "what is here" question.
import { gl, buffer, vao } from './gl.js';
import * as TR from './trees.js';
import { buildTile, setGraph, setSites, TILE } from './tiles.js';
export const W = { tiles: new Map(), list: [], graph: null, land: null, places: null, X0: 0, Z0: 0, NX: 0, NZ: 0, viewR: 900, busy: 0, onTile: [], onDrop: [], gone: new Set() };
const TXT = document.documentElement.hasAttribute('data-link'); // the shared page carries its data as plain JSON (tools/publish.py)
async function load(url, onp) { if (TXT) url = url.replace('.bin', '.json');
  const r = await fetch(url); if (!r.ok && r.status) throw new Error(url + ' ' + r.status); let b;
  if (r.body && r.body.getReader && onp) { const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(value.length); } b = new Uint8Array(n); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; } } else b = new Uint8Array(await r.arrayBuffer());
  if (TXT) { const s = atob(JSON.parse(new TextDecoder().decode(b)).data), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u.buffer; }
  if (b[0] === 0x1f && b[1] === 0x8b) return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
export const loadBin = load;
let city, dv, worker = null, queue = new Map(), ready = [], fallback = false;
export async function loadWorld(base, onp) {
  const [c, g, l, p] = await Promise.all([load(base + 'city.bin', onp), load(base + 'graph.bin', onp), load(base + 'land.bin', onp), fetch(base + 'places.json').then(r => r.json())]);
  city = c; dv = new DataView(c); W.NX = dv.getUint32(8, true); W.NZ = dv.getUint32(12, true); W.X0 = dv.getFloat32(20, true); W.Z0 = dv.getFloat32(24, true); W.places = p; W.graph = parseGraph(g);
  const ld = new DataView(l), rw = ld.getUint32(4, true), rh = ld.getUint32(8, true), cs = ld.getFloat32(12, true), a = new Uint8Array(l); W.land = { w: rw, h: rh, cell: cs, lc: a.subarray(16, 16 + rw * rh), urban: a.subarray(16 + rw * rh, 16 + rw * rh + rw * rh / 16), comm: a.subarray(16 + rw * rh + rw * rh / 16) };
  const sites = Object.entries(p.sites).map(([k, v]) => [k, ...v.slice(0, 5)]); setGraph(slim(W.graph)); setSites(sites); try { worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); worker.onmessage = e => got(e.data); worker.onerror = () => { fallback = true; worker = null; W.busy = 0; queue.clear(); }; worker.postMessage({ graph: slim(W.graph), sites, X0: W.X0, Z0: W.Z0 }); } catch (e) { fallback = true; }
}
const slim = g => ({ nN: g.nN, nE: g.nE, pts: g.pts, off: g.off, a: g.a, b: g.b, len: g.len, width: g.width, cls: g.cls, lanes: g.lanes, flags: g.flags, surf: g.surf });
function parseGraph(b) {
  const d = new DataView(b), nN = d.getUint32(4, true), nE = d.getUint32(8, true), nP = d.getUint32(12, true); let o = 16; const f = n => { const a = new Float32Array(b.slice(o, o + n * 4)); o += n * 4; return a; }, u = n => { const a = new Uint32Array(b.slice(o, o + n * 4)); o += n * 4; return a; }, h = n => { const a = new Uint16Array(b.slice(o, o + n * 2)); o += n * 2; return a; }, c = n => { const a = new Uint8Array(b.slice(o, o + n)); o += n; return a; };
  const g = { nN, nE, nP, nodes: f(nN * 2), pts: f(nP * 2), off: u(nE + 1), a: u(nE), b: u(nE), len: f(nE), width: f(nE), name: h(nE), side: h(nE), cls: c(nE), lanes: c(nE), flags: c(nE), surf: c(nE), dens: c(nE), speed: c(nE) };
  const cnt = new Uint32Array(nN + 1); for (let e = 0; e < nE; e++) { cnt[g.a[e] + 1]++; cnt[g.b[e] + 1]++; } for (let i = 0; i < nN; i++) cnt[i + 1] += cnt[i]; const adj = new Uint32Array(nE * 2), at = cnt.slice(); for (let e = 0; e < nE; e++) { adj[at[g.a[e]]++] = e * 2; adj[at[g.b[e]]++] = e * 2 + 1; } g.adjO = cnt; g.adj = adj; // edge*2 + (1 if the node is the far end)
  const CS = 64; g.cs = CS; const m = new Map(); g.grid = m; for (let e = 0; e < nE; e++) for (let k = g.off[e]; k < g.off[e + 1] - 1; k++) { const x0 = g.pts[k * 2], z0 = g.pts[k * 2 + 1], x1 = g.pts[k * 2 + 2], z1 = g.pts[k * 2 + 3], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 32) + 1; let last = -1; for (let q = 0; q <= n; q++) { const key = ((Math.floor((x0 + (x1 - x0) * q / n) / CS) + 512) << 11) | (Math.floor((z0 + (z1 - z0) * q / n) / CS) + 512); if (key === last) continue; last = key; let l = m.get(key); if (!l) m.set(key, l = []); if (l[l.length - 1] !== k || l[l.length - 2] !== e) l.push(e, k); } }
  return g;
}
// nearest road: returns {e, k, t, s (distance along the edge), d, off (signed, + = right of a->b), x, z, ux, uz}
export function nearestRoad(x, z, R = 80, ok = null, out = {}) {
  const g = W.graph, c = g.cs, i0 = Math.floor((x - R) / c), i1 = Math.floor((x + R) / c), j0 = Math.floor((z - R) / c), j1 = Math.floor((z + R) / c); let b = R, f = null;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = g.grid.get(((i + 512) << 11) | (j + 512)); if (!l) continue; for (let q = 0; q < l.length; q += 2) { const e = l[q], k = l[q + 1]; if (ok && !ok(e)) continue; const ax = g.pts[k * 2], az = g.pts[k * 2 + 1], dx = g.pts[k * 2 + 2] - ax, dz = g.pts[k * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-6; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < b) { b = d; f = out; out.e = e; out.k = k; out.t = t; out.d = d; out.x = px; out.z = pz; const L = Math.sqrt(L2); out.ux = dx / L; out.uz = dz / L; out.off = -(x - px) * out.uz + (z - pz) * out.ux; } } }
  if (f) { let s = 0; for (let k = g.off[f.e]; k < f.k; k++) s += Math.hypot(g.pts[k * 2 + 2] - g.pts[k * 2], g.pts[k * 2 + 3] - g.pts[k * 2 + 1]); f.s = s + f.t * Math.hypot(g.pts[f.k * 2 + 2] - g.pts[f.k * 2], g.pts[f.k * 2 + 3] - g.pts[f.k * 2 + 1]); } return f;
}
const key = (i, j) => j * 1000 + i;
const A = [[0, 4, 5122, false, 20, 0], [1, 4, 5120, true, 20, 8], [2, 2, 5122, false, 20, 12], [3, 4, 5121, true, 20, 16]];
function mesh(m) { if (!m.n) return null; const nv = m.v.byteLength / 20, small = nv < 65536, vb = buffer(m.v), ib = buffer(small ? new Uint16Array(m.i) : m.i, gl.ELEMENT_ARRAY_BUFFER); return { vb, ib, n: m.n, sz: small ? 2 : 4, ty: small ? 5123 : 5125, va: vao([[vb, A]], ib), bytes: m.v.byteLength + m.n * (small ? 2 : 4) }; }
const kill = m => { if (m) { gl.deleteVertexArray(m.va); gl.deleteBuffer(m.vb); if (m.ib) gl.deleteBuffer(m.ib); } };
function got(r) { if (r.ready) return; W.busy--; queue.delete(key(r.ti, r.tj)); if (r.err) { console.error('tile', r.ti, r.tj, r.err); W.tiles.set(key(r.ti, r.tj), { i: r.ti, j: r.tj, bad: 1, cx: W.X0 + r.ti * TILE + 128, cz: W.Z0 + r.tj * TILE + 128 }); return; } ready.push(r); }
function upload(r) {
  const t = { i: r.ti, j: r.tj, cx: W.X0 + r.ti * TILE + 128, cz: W.Z0 + r.tj * TILE + 128, cls: r.cls, rg: r.rg, segs: r.segs, poles: r.poles, gas: r.gas, parks: r.parks, dyn: r.dyn, trees: r.trees, gs: r.gs, gi: r.gi, g: mesh(r.g), md: mesh(r.md), b: mesh(r.b), n: mesh(r.n), s: mesh(r.s), lm: mesh(r.lm), props: r.props };
  if (r.wi.length) { const vb = buffer(r.wv), ib = buffer(r.wi, gl.ELEMENT_ARRAY_BUFFER); t.w = { vb, ib, n: r.wi.length, va: vao([[vb, [[0, 4, gl.SHORT, false, 12, 0], [1, 2, gl.SHORT, false, 12, 8]]]], ib) }; }
  TR.fixTrees(t.trees); t.tr = TR.tileTrees(t); W.tiles.set(key(t.i, t.j), t); W.list = [...W.tiles.values()].filter(q => !q.bad); TR.markDirty(); for (const f of W.onTile) f(t);
}
function drop(k, t) { W.tiles.delete(k); if (!t.bad) { for (const m of [t.g, t.md, t.b, t.n, t.s, t.lm, t.w, t.tr]) kill(m); for (const f of W.onDrop) f(t); } W.list = [...W.tiles.values()].filter(q => !q.bad); TR.markDirty(); }
function slice(i, j) { const o = 28 + (j * W.NX + i) * 8, a = dv.getUint32(o, true), n = dv.getUint32(o + 4, true); return a ? city.slice(a, a + n) : null; }
export function stream(x, z, blocking = false) {
  const R = W.viewR, i0 = Math.floor((x - R - W.X0) / TILE), i1 = Math.floor((x + R - W.X0) / TILE), j0 = Math.floor((z - R - W.Z0) / TILE), j1 = Math.floor((z + R - W.Z0) / TILE), want = [];
  for (let i = Math.max(0, i0); i <= Math.min(W.NX - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(W.NZ - 1, j1); j++) { const k = key(i, j), dx = Math.max(0, Math.abs(x - (W.X0 + i * TILE + 128)) - 128), dz = Math.max(0, Math.abs(z - (W.Z0 + j * TILE + 128)) - 128), d = Math.hypot(dx, dz); if (d < R && !W.tiles.has(k) && !queue.has(k) && dv.getUint32(28 + (j * W.NX + i) * 8, true)) want.push([d, i, j]); }
  want.sort((a, b) => a[0] - b[0]); const max = blocking ? 99 : 3;
  for (const [, i, j] of want) { if (W.busy >= max) break; const ab = slice(i, j); W.busy++; queue.set(key(i, j), 1); if (worker) { worker.postMessage({ i, j, ab }, [ab]); } else { try { got(buildTile(ab, i, j, W.X0, W.Z0)); } catch (e) { got({ ti: i, tj: j, err: String(e.stack || e) }); } break; } }
  const n = blocking ? 9 : 1; for (let q = 0; q < n && ready.length; q++) upload(ready.shift());
  for (const [k, t] of W.tiles) if (Math.abs(t.cx - x) > R + 128 + 200 || Math.abs(t.cz - z) > R + 128 + 200) drop(k, t);
  return want.length + W.busy + ready.length;
}
// is every piece of the city within r metres loaded?
export const settled = (x, z, r) => { for (let i = Math.max(0, Math.floor((x - r - W.X0) / TILE)); i <= Math.min(W.NX - 1, Math.floor((x + r - W.X0) / TILE)); i++) for (let j = Math.max(0, Math.floor((z - r - W.Z0) / TILE)); j <= Math.min(W.NZ - 1, Math.floor((z + r - W.Z0) / TILE)); j++) if (!W.tiles.has(key(i, j)) && dv.getUint32(28 + (j * W.NX + i) * 8, true)) return false; return true; };
export const tileAt = (x, z) => { const t = W.tiles.get(key(Math.floor((x - W.X0) / TILE), Math.floor((z - W.Z0) / TILE))); return t && !t.bad ? t : null; };
export function classAt(x, z) { const t = tileAt(x, z); if (!t) return 0; const i = Math.floor(x - t.cx + 128), j = Math.floor(z - t.cz + 128); return t.cls[Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))]; }
export const groundY = (x, z) => { const c = classAt(x, z); return c === 4 ? .15 : c === 10 ? .22 : c === 7 || c === 8 ? -1.8 : 0; };
export const isWater = c => c === 7 || c === 8;
export function landAt(x, z) { const L = W.land, i = Math.floor((x - W.X0) / L.cell), j = Math.floor((z - W.Z0) / L.cell); return i >= 0 && j >= 0 && i < L.w && j < L.h ? L.lc[j * L.w + i] : 0; }
export function fieldAt(f, x, z) { const L = W.land, i = Math.floor((x - W.X0) / (L.cell * 4)), j = Math.floor((z - W.Z0) / (L.cell * 4)), w = L.w >> 2, h = L.h >> 2; return i >= 0 && j >= 0 && i < w && j < h ? L[f][j * w + i] / 255 * 1.5 : 0; }
// colliders: each tile carries an 8 m grid (with a 64 m apron) over wall segments and round posts
let stamp = 1; const seenS = new WeakMap();
export function collide(x, z, r, onSeg, onPole) {
  const ti = Math.floor((x - W.X0) / TILE), tj = Math.floor((z - W.Z0) / TILE);
  for (let i = ti - 1; i <= ti + 1; i++) for (let j = tj - 1; j <= tj + 1; j++) { const t = W.tiles.get(key(i, j)); if (!t || t.bad) continue; const ox = t.cx - 128, oz = t.cz - 128, a0 = Math.floor((x - r - ox) / 8) + 8, a1 = Math.floor((x + r - ox) / 8) + 8, b0 = Math.floor((z - r - oz) / 8) + 8, b1 = Math.floor((z + r - oz) / 8) + 8; if (a1 < 0 || b1 < 0 || a0 > 47 || b0 > 47) continue; const nS = t.segs.length / 6; stamp++; let sn = seenS.get(t); if (!sn) seenS.set(t, sn = new Uint32Array(nS + t.poles.length / 4));
    for (let b = Math.max(0, b0); b <= Math.min(47, b1); b++) for (let a = Math.max(0, a0); a <= Math.min(47, a1); a++) { const c = b * 48 + a; for (let q = t.gs[c]; q < t.gs[c + 1]; q++) { const id = t.gi[q]; if (sn[id] === stamp) continue; sn[id] = stamp; if (id < nS) { const o = id * 6, s = t.segs; if (s[o + 4] > 0) onSeg(s[o] + ox, s[o + 1] + oz, s[o + 2] + ox, s[o + 3] + oz, s[o + 4], s[o + 5], t, o); } else if (onPole) { const o = (id - nS) * 4, p = t.poles; if (p[o + 2] > 0) onPole(p[o] + ox, p[o + 1] + oz, p[o + 2], p[o + 3], t, o); } } } }
}
// distance along a ray to the first wall (2-D, ignores anything lower than y)
export function rayWalls(x, z, dx, dz, L, y = 1) {
  let best = L; const n = Math.ceil(L / 12); for (let q = 0; q <= n; q++) { const cx = x + dx * L * q / Math.max(1, n), cz = z + dz * L * q / Math.max(1, n); if (L * q / Math.max(1, n) > best + 12) break; collide(cx, cz, 7, (ax, az, bx, bz, h) => { if (h < y) return; const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) return; const t = ((ax - x) * ez - (az - z) * ex) / den, u = ((ax - x) * dz - (az - z) * dx) / den; if (t > .02 && t < best && u >= 0 && u <= 1) best = t; }); } return best;
}
