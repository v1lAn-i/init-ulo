// Cabanatuan traffic. Every AI driver steers a real Vehicle along the road graph, and most of them are terrible at it:
// they tailgate, overtake into oncoming traffic, cut in, stop dead, turn or U-turn without a signal and never give way.
import { W, nearestRoad, tileAt } from './world.js';
import { R } from './render.js';
import { Vehicle, VT, parksOf } from './vehicles.js';
import { Ped, randomLook } from './crowd.js';
import { clamp, lerp, rand, pick, chance, wrapA, sphereVisible, PI } from './math.js';
import { G } from './state.js';
import { line, curse } from './lines.js';

// sp  speed as a multiple of the limit        max  hard cap (m/s)          gap  time headway (s), small = tailgating   s0   bumper gap when stopped
// side lateral safety margin (m)              opp  dislike of the wrong side   onc  respect for oncoming traffic       sig  chance of using a turn signal
// mir  chance of checking the mirror          stop/ut  sudden stops / U-turns per second near the player              wob  wandering inside the lane (m)
// lat  sideways speed (m/s)                   turn  cornering (m/s2)       imp  impatience                             brave  gets out to fight
export const K = {
  tricycle: { sp: [1.15, 1.6], min: 8.5, max: 14.5, gap: .32, s0: .9, side: .16, opp: .5, onc: .55, sig: .03, mir: 0, stop: .020, ut: .013, wob: .34, lat: 2.6, turn: 4.6, imp: 1.5, brave: .55, honk: .5, line: 'trike' },
  moto: { sp: [1.2, 1.75], min: 8, max: 21, gap: .28, s0: .7, side: .10, opp: .3, onc: .5, sig: .12, mir: .1, stop: .003, ut: .003, wob: .5, lat: 3.4, turn: 5.4, imp: 2.2, brave: .5, honk: .4, line: 'moto' },
  ebike: { sp: [.35, .5], min: 3.6, max: 5.4, gap: .9, s0: 1.2, side: .2, opp: .7, onc: .9, sig: .3, wrong: .6, mir: 0, stop: .022, ut: .010, wob: .85, lat: 1.0, turn: 2.6, imp: .25, brave: .12, honk: .1, line: 'ebike' },
  jeepney: { sp: [.85, 1.15], min: 7, max: 15, gap: .45, s0: 1.2, side: .22, opp: .9, onc: .8, sig: .15, mir: .1, stop: .030, ut: 0, wob: .16, lat: 1.5, turn: 3.2, imp: 1.0, brave: .5, honk: .6, line: 'jeep' },
  sedan: { sp: [.9, 1.3], min: 7, max: 27, gap: .6, s0: 1.3, side: .28, opp: 1.2, onc: 1, sig: .45, mir: .4, stop: .003, ut: .002, wob: .10, lat: 2.0, turn: 4.0, imp: 1.1, brave: .4, honk: .5, line: 'player' },
  suv: { sp: [1.1, 1.55], min: 8, max: 31, gap: .28, s0: 1.0, side: .22, opp: .45, onc: .5, sig: .2, mir: .15, stop: .004, ut: .003, wob: .10, lat: 2.6, turn: 4.2, imp: 2.0, brave: .55, honk: .9, beam: 1, line: 'suv' },
  van: { sp: [1.05, 1.5], min: 8, max: 29, gap: .32, s0: 1.0, side: .22, opp: .5, onc: .55, sig: .25, mir: .2, stop: .012, ut: .001, wob: .10, lat: 2.3, turn: 3.7, imp: 1.9, brave: .5, honk: .8, beam: 1, line: 'bus' },
  bus: { sp: [1.05, 1.4], min: 7, max: 25, gap: .4, s0: 1.6, side: .3, opp: .6, onc: .6, sig: .4, mir: .1, stop: .008, ut: 0, wob: .08, lat: 1.5, turn: 2.6, imp: 1.6, brave: .35, honk: 1, beam: 1, line: 'bus' },
  truck: { sp: [.75, 1.0], min: 6, max: 19, gap: .8, s0: 1.8, side: .3, opp: 1.4, onc: 1, sig: .4, mir: .2, stop: .002, ut: 0, wob: .12, lat: 1.2, turn: 2.4, imp: .6, brave: .45, honk: .6, line: 'bus' },
  kuliglig: { sp: [.3, .5], min: 3.5, max: 6, gap: 1, s0: 1.4, side: .25, opp: 1.2, onc: 1, sig: 0, mir: 0, stop: .004, ut: .002, wob: .3, lat: .9, turn: 2.2, imp: .2, brave: .3, honk: 0, line: 'walk' },
};
K.pickup = { ...K.suv, sp: [1, 1.4], imp: 1.6 }; K.police = { ...K.sedan, sp: [1, 1.3], brave: .1 }; K.ambulance = { ...K.van, sp: [1.6, 2], max: 33, imp: 3, brave: 0, stop: 0 };
const BIG = new Set(['bus', 'truck', 'jeepney']), SPEECH = { t: 0 }; // SPEECH stops everybody from shouting at once
export const TR = { list: [], target: 0, near: [], sum: 0, max: [28, 46, 72], fill: 0 };

// ---------- the route: a queue of road pieces, each driven in one direction ----------
const cumOf = new Map();
function cum(e) {
  let c = cumOf.get(e); if (c) return c; const g = W.graph, k0 = g.off[e], n = g.off[e + 1] - k0; c = new Float32Array(n);
  for (let i = 1; i < n; i++) c[i] = c[i - 1] + Math.hypot(g.pts[(k0 + i) * 2] - g.pts[(k0 + i) * 2 - 2], g.pts[(k0 + i) * 2 + 1] - g.pts[(k0 + i) * 2 - 1]);
  cumOf.set(e, c); if (cumOf.size > 4000) cumOf.delete(cumOf.keys().next().value); return c;
}
const A = {}, B = {}, C = {}, O = {};
// point at distance s along piece q, shifted `lat` metres to the right of the centreline
function pt(q, s, lat, o) {
  const g = W.graph, c = q.c, n = c.length; let u = q.d > 0 ? s : q.L - s; u = clamp(u, 0, q.L); let i = 1; while (i < n - 1 && c[i] < u) i++;
  const k = g.off[q.e] + i, x0 = g.pts[k * 2 - 2], z0 = g.pts[k * 2 - 1], x1 = g.pts[k * 2], z1 = g.pts[k * 2 + 1], L = c[i] - c[i - 1] || 1e-3, f = (u - c[i - 1]) / L;
  let ux = (x1 - x0) / L, uz = (z1 - z0) / L; if (q.d < 0) { ux = -ux; uz = -uz; }
  o.x = x0 + (x1 - x0) * f - uz * lat; o.z = z0 + (z1 - z0) * f + ux * lat; o.ux = ux; o.uz = uz; return o;
}
function piece(e, d, a) {
  const g = W.graph, c = cum(e), q = { e, d, c, L: c[c.length - 1], one: g.flags[e] & 1, med: g.flags[e] & 4, hw: g.width[e] / 2, cls: g.cls[e], sp: g.speed[e] / 3.6, ang: 0 };
  q.lane = laneOf(q, a); return q;
}
function laneOf(q, a) { // where this driver likes to sit, measured to the right of the centreline
  const n = W.graph.lanes[q.e] || 2, k = a.k, h = a.v.T.hw; let lat;
  if (q.one) { const w = q.hw * 2 / Math.max(1, n), i = Math.min(n - 1, (a.seed * n) | 0); lat = q.hw - w * (i + .5); }
  else { const per = Math.max(1, Math.round(n / 2)), in0 = q.med ? 1 : 0, w = (q.hw - in0) / per, i = Math.min(per - 1, (a.seed * per * (k === 'ebike' || k === 'suv' ? 1.35 : 1)) | 0); lat = q.hw - w * (i + .5); if (per === 1 && q.hw > 3.6) lat = Math.min(lat, 2.05); }
  if (k === 'moto') lat += (a.seed - .5) * 1.2; if (k === 'tricycle') lat -= .15; if (k === 'ebike') lat -= .3; // e-bikes own the middle of the road
  return clamp(lat, q.one ? -q.hw + h : (q.med ? 1 : 0) + h * .6, q.hw - h - .1);
}
function nextPiece(a, q) {
  const g = W.graph, node = q.d > 0 ? g.b[q.e] : g.a[q.e], opt = []; pt(q, q.L, 0, A); const h0 = Math.atan2(A.ux, A.uz), P0 = G.player, dx = P0 ? P0.x - A.x : 0, dz = P0 ? P0.z - A.z : 0, pd = Math.hypot(dx, dz) || 1; let sum = 0; // routes drift towards the player so the streets around stay busy
  for (let i = g.adjO[node]; i < g.adjO[node + 1]; i++) {
    const e = g.adj[i] >> 1, d = g.adj[i] & 1 ? -1 : 1, c = g.cls[e]; if (e === q.e || c === 8 || (c === 9 && a.k !== 'kuliglig')) continue;
    if (g.flags[e] & 1 && d < 0 && !(a.K.imp > 1.4 && chance(.02))) continue; if (c === 0 && (a.v.T.open && !BIG.has(a.k))) continue;
    const k = g.off[e], n = g.off[e + 1] - 1, s = d > 0 ? k : n, t = d > 0 ? k + 1 : n - 1, ang = wrapA(Math.atan2(g.pts[t * 2] - g.pts[s * 2], g.pts[t * 2 + 1] - g.pts[s * 2 + 1]) - h0);
    let w = (g.dens[e] / 255 + .03) * (.22 + (1 + Math.cos(ang)) * .55); if (c === 7) w *= .03; if (BIG.has(a.k) && c > 4) w *= .02; if (Math.abs(ang) > 2.5) w *= .05; if (pd > 85) w *= 1 + .75 * (dx * Math.sin(h0 + ang) + dz * Math.cos(h0 + ang)) / pd; opt.push([e, d, w, ang]); sum += w;
  }
  if (!opt.length) { q.ang = PI; return piece(q.e, -q.d, a); }
  let r = Math.random() * sum, o = opt[0]; for (const b of opt) { r -= b[2]; if (r <= 0) { o = b; break; } } q.ang = o[3]; return piece(o[0], o[1], a);
}
function fill(a) { const r = a.r; let L = -a.s; for (const q of r) L += q.L; while (L < 80 && r.length < 6) { const q = nextPiece(a, r[r.length - 1]); r.push(q); L += q.L; } }
const trim = (q, n, lat) => { const t = Math.abs(q.ang); return Math.min(q.L * .45, n.L * .45, Math.max(0, -Math.sign(q.ang) * lat) * Math.tan(Math.min(t, 2.2) / 2) + Math.min(4, t * 2.4)); };
// a point `dist` metres further along the route; corners are cut with a straight chord that the steering rounds off
function ahead(a, dist, lat, o) {
  let j = 0, s = a.s + dist; const r = a.r;
  for (;;) {
    const q = r[j], n = r[j + 1], y = j ? q.lane : lat; if (!n) return pt(q, Math.min(s, q.L), y, o);
    const t = trim(q, n, y), end = q.L - t; if (s <= end) return pt(q, s, y, o); pt(q, end, y, A); pt(n, t, n.lane, B); const cx = B.x - A.x, cz = B.z - A.z, c = Math.hypot(cx, cz) || .01;
    if (s - end < c) { const f = (s - end) / c; o.x = A.x + cx * f; o.z = A.z + cz * f; o.ux = cx / c; o.uz = cz / c; return o; } s = t + s - end - c; j++;
  }
}
function locate(a) { // where along the current piece are we?
  const v = a.v, q = a.r[0], g = W.graph, c = q.c, n = c.length; let bd = 1e9, s = 0, off = 0;
  for (let i = 1; i < n; i++) {
    const m = (c[i] + c[i - 1]) / 2, near = q.d > 0 ? m : q.L - m; if (n > 6 && Math.abs(near - a.s) > (c[i] - c[i - 1]) / 2 + 40) continue;
    const k = g.off[q.e] + i, x0 = g.pts[k * 2 - 2], z0 = g.pts[k * 2 - 1], dx = g.pts[k * 2] - x0, dz = g.pts[k * 2 + 1] - z0, L = c[i] - c[i - 1] || 1e-3, t = clamp(((v.x - x0) * dx + (v.z - z0) * dz) / (L * L), 0, 1), px = x0 + dx * t, pz = z0 + dz * t, d = Math.hypot(v.x - px, v.z - pz);
    if (d < bd) { bd = d; s = c[i - 1] + L * t; off = (-(v.x - px) * dz + (v.z - pz) * dx) / L; }
  }
  if (q.d < 0) { s = q.L - s; off = -off; } a.s = s; a.off = off; a.far = bd;
}
function advance(a) {
  const r = a.r; locate(a); let n = 0;
  while (r.length > 1 && a.s > r[0].L - Math.max(.8, trim(r[0], r[1], a.lat) * .9) && n++ < 3) { const o = r.shift(); a.s = 0; if (Math.abs(o.ang) > .5) a.dc = 0; locate(a); a.lat = clamp(a.off, r[0].lane - 2.5, r[0].lane + 2.5); a.sig = 0; a.v.ind = 0; } fill(a);
}

// ---------- making a driver ----------
const EBIKERS = ['lola', 'lola', 'tita', 'tita', 'tita', 'manong'];
function crewFor(v) {
  const n = v.name, L = [], add = (seat, m, job) => L.push({ seat, m, look: randomLook(m, job) });
  if (n === 'tricycle') { add(0, pick(['man', 'man', 'manong']), 'trike'); if (chance(.6)) add(1, pick(['dalaga', 'tita', 'lola', 'man'])); if (chance(.32)) add(2, pick(['dalaga', 'tita', 'man'])); if (chance(.12)) add(3, 'man'); }
  else if (n === 'moto') { add(0, chance(.86) ? 'man' : 'dalaga', 'rider'); if (chance(.3)) add(1, pick(['dalaga', 'man', 'tita']), 'rider'); }
  else if (n === 'ebike') { add(0, pick(EBIKERS)); if (chance(.42)) add(1, pick(['lola', 'tita', 'dalaga'])); if (chance(.15)) add(2, pick(['tita', 'dalaga'])); }
  else if (n === 'jeepney') { add(0, pick(['manong', 'man'])); for (let i = 1; i < v.T.seats.length; i++) if (chance(.46)) add(i, pick(['man', 'dalaga', 'tita', 'lola', 'manong'])); }
  else if (n === 'kuliglig') add(0, 'manong'); return L;
}
export function driver(v, r0, s) {
  const k = v.name, a = { v, k, K: K[k], seed: Math.random(), r: [], s, off: 0, lat: 0, dc: 0, think: rand(.2), lead: null, gap: 99, lv: 0, block: 0, honkT: rand(2, 5), stopT: 0, revT: 0, revS: 0, uT: 0, push: 0, mad: 0, sig: 0, fear: 0, ph: rand(9), spF: 0, stuck: 0, cutT: 0, far: 0, slow: 0, slowV: 0, force: 0, dcF: 0, tail: 0, jam: 0, emg: 0 };
  a.spF = rand(a.K.sp[0], a.K.sp[1]); v.ai = a; a.r.push(piece(r0.e, r0.d, a)); a.lat = a.r[0].lane; fill(a); if (!v.crew.length) v.crew = crewFor(v);
  a.drv = v.crew.find(c => c.seat === 0) || (() => { const m = k === 'suv' || k === 'sedan' ? pick(['man', 'man', 'manong', 'tita', 'dalaga']) : pick(['man', 'manong']); return { m, look: randomLook(m) }; })(); if (k === 'ambulance') v.siren = 1; return a;
}
const MIX = {
  0: { sedan: 5, suv: 5, van: 3, pickup: 2, bus: 1.5, truck: 2 },
  1: { tricycle: 6.5, moto: 4, sedan: 2.4, suv: 2.4, pickup: 1.1, van: 1.5, jeepney: 1.6, bus: .8, truck: .8, ebike: 1.1, police: .1, ambulance: .06 },
  3: { tricycle: 7, moto: 4, sedan: 1.5, suv: 1.4, pickup: .6, van: .6, jeepney: .9, ebike: 1.4, truck: .25, police: .06 },
  5: { tricycle: 5.5, moto: 4, ebike: 1.5, sedan: .6, suv: .5, pickup: .3 },
};
function mix(cls, urban) {
  const M = { ...(cls === 0 ? MIX[0] : cls <= 2 ? MIX[1] : cls <= 4 ? MIX[3] : MIX[5]) }; if (cls && urban < .35) { M.tricycle *= .55; M.kuliglig = cls > 2 ? 1.6 : .35; if (M.truck) M.truck *= 2; M.ebike *= .4; }
  let s = 0; for (const k in M) s += M[k]; let r = Math.random() * s; for (const k in M) if ((r -= M[k]) <= 0) return k; return 'tricycle';
}

// ---------- population around the player ----------
let edT = 0, spT = 0; const seenE = new Set();
function gather(x, z) { // roads within reach, weighted by how busy they really are
  const g = W.graph, c = g.cs, Rr = 270, L = TR.near; L.length = 0; seenE.clear(); let sum = 0, load = 0;
  for (let i = Math.floor((x - Rr) / c); i <= Math.floor((x + Rr) / c); i++) for (let j = Math.floor((z - Rr) / c); j <= Math.floor((z + Rr) / c); j++) {
    const l = g.grid.get(((i + 512) << 11) | (j + 512)); if (!l) continue;
    for (let q = 0; q < l.length; q += 2) { const e = l[q]; if (seenE.has(e)) continue; seenE.add(e); const k = g.cls[e]; if (k >= 8 || g.len[e] < 12) continue; const n = Math.max(1, g.lanes[e] / 2), D = g.dens[e] / 255, len = Math.min(g.len[e], 420), kk = l[q + 1], near = clamp(1.7 - Math.hypot(g.pts[kk * 2] - x, g.pts[kk * 2 + 1] - z) / 190, .35, 1.5); sum += len * n * (Math.pow(D, 1.6) + .012) * near * (k === 7 ? .1 : 1); load += len * n * (D * D + .01); L.push(e, sum); }
  }
  TR.sum = sum; TR.target = Math.round(clamp(load / 28, 4, TR.max[G.q]) * G.opt.traffic);
}
function spawn(px, pz, dMin) {
  const g = W.graph, L = TR.near; if (!L.length) return null; const r = Math.random() * TR.sum; let i = 0; while (i < L.length - 2 && L[i + 1] < r) i += 2;
  const e = L[i], c = cum(e), len = c[c.length - 1], d = g.flags[e] & 1 || chance(.5) ? 1 : -1, s = rand(4, len - 4), n = pt({ e, d, c, L: len }, s, 0, C), D = Math.hypot(n.x - px, n.z - pz); if (D > 262 || D < dMin) return null;
  if (dMin > 60 && D < 205 && R.pl && sphereVisible(R.pl, n.x - G.cam.x, 1 - G.cam.y, n.z - G.cam.z, 4)) return null; // never pop into view
  const k = mix(g.cls[e], g.dens[e] / 255 * 1.4), T = VT[k]; for (const o of G.cars) if (Math.hypot(o.x - n.x, o.z - n.z) < T.rad + o.T.rad + 3) return null;
  const v = new Vehicle(k, n.x, n.z, Math.atan2(n.ux, n.uz)), a = driver(v, { e, d }, s), q = a.r[0]; pt(q, s, q.lane, C); v.x = C.x; v.z = C.z; v.h = Math.atan2(C.ux, C.uz);
  const p = tileAt(v.x, v.z); if (p) for (const k of parksOf(p)) if (k.on && Math.hypot(k.x - v.x, k.z - v.z) < T.hw + 1.6) return null; const sp = Math.min(want(a, q), 9) * .8; v.vx = C.ux * sp; v.vz = C.uz * sp; v.u = v.pu = sp; G.cars.push(v); return v;
}
export function reset() { TR.fill = 1; edT = 0; for (const v of G.cars) if (v.ai) v.gone = 1; }
export function init() { TR.fill = 1; }
export function refocus() { TR.fill = 1; edT = 0; } // fill the streets around the centre of attention at once

// ---------- seeing and deciding ----------
const want = (a, q) => { const k = a.K; let v = clamp(q.sp * a.spF, k.min, k.max); if (q.cls === 7) v = Math.min(v, 5); if (W.graph.surf[q.e] === 2) v *= .72; if (a.fear > 0) v *= 1.5; return v; };
const D = [0, 6, 14, 25, 40], P = D.map(() => ({ x: 0, z: 0, ux: 0, uz: 0 })), N = []; let nN = 0;
function see(x, z, h, hl, hw, vx, vz, o) { // turn a neighbour into route coordinates: metres ahead, metres to the right of my lane
  let bs = 0, bl = 1e9, bu = 0, bw = 0;
  for (let i = 0; i < 5; i++) { const p = P[i], dx = x - p.x, dz = z - p.z, f = dx * p.ux + dz * p.uz, l = -dx * p.uz + dz * p.ux, len = i < 4 ? D[i + 1] - D[i] : 14; if (i && f < 0 || f > len + (i < 4 ? 1.5 : 0) || i === 0 && f < -14) continue; if (Math.abs(l) < Math.abs(bl)) { bl = l; bs = D[i] + f; bu = p.ux; bw = p.uz; } }
  if (Math.abs(bl) > 12) return; const n = N[nN] || (N[nN] = {}); nN++; const c = Math.abs(Math.sin(h) * bu + Math.cos(h) * bw), s = Math.sqrt(Math.max(0, 1 - c * c)); n.s = bs; n.l = bl; n.vs = vx * bu + vz * bw; n.vl = -vx * bw + vz * bu; n.el = c * hl + s * hw; n.ew = s * hl + c * hw; n.o = o;
}
function think(a, near) {
  const v = a.v, k = a.K, q = a.r[0], T = v.T, u = Math.max(0, v.u), lane = q.lane, pl = G.player, pc = pl.car; for (let i = 0; i < 5; i++) ahead(a, D[i], lane, P[i]); nN = 0;
  for (const o of G.cars) { if (o === v || o.fly && o.y > 2.5) continue; const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz < 2700) see(o.x + Math.sin(o.h) * o.T.zc, o.z + Math.cos(o.h) * o.T.zc, o.h, o.T.hl, o.T.hw, o.vx, o.vz, o); }
  if (near) { if (!pc && pl.st !== 'dead' && pl.y < 1) see(pl.x, pl.z, 0, .35, .35, pl.vx, pl.vz, pl); for (const p of G.peds) if (!p.gone && p.y < 1 && Math.abs(p.x - v.x) + Math.abs(p.z - v.z) < 30) see(p.x, p.z, 0, .3, p.st === 'down' ? .5 : .3, p.vx, p.vz, p); }
  const t = tileAt(v.x + v.fx * 12, v.z + v.fz * 12); if (t) for (const o of parksOf(t)) { if (!o.on || o.v) continue; const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz < 1700) see(o.x, o.z, o.h, o.T.hl, o.T.hw, 0, 0, null); }
  // choose the sideways position that gets me there fastest: this is where overtaking, filtering, cutting and counterflow come from
  const v0 = want(a, q), d0 = a.off - lane, shoulder = a.k === 'moto' ? .35 : a.k === 'tricycle' ? .1 : 0, hi = q.hw - T.hw - .1 + shoulder - lane, lo = (q.one ? -q.hw + T.hw : q.med ? 1 + T.hw : -q.hw + T.hw + .2) - lane, side = a.push > 0 ? .02 : k.side, tj = q.L - a.s; let best = 1e9, bc = a.dc;
  for (let i = -9; i <= 5; i++) {
    const c = i * .8; if (c && (c > hi || c < lo)) continue; let J = .16 * Math.abs(c) + .30 * Math.abs(c - a.dc); const wrong = q.one ? 0 : clamp((T.hw * .5 - lane - c) / 2, 0, 1); J += k.opp * wrong * (tj < 25 && !(a.fear > 0) ? 2.2 : 1); if (a.slow > 0) J += Math.abs(c) * .5;
    for (let j = 0; j < nN; j++) {
      const n = N[j], ov = T.hw + n.ew + side - Math.abs(n.l - c); if (ov <= 0) continue; const g = n.s - T.hl - n.el;
      if (g < .1 && n.s > -(T.hl + n.el + .4)) { if (Math.abs(c - d0) > .5 && Math.abs(n.l - c) < Math.abs(n.l - d0)) J += 7; } // somebody is right beside me
      else if (n.s < 0) { const cl = n.vs - u; if (cl > .5 && -n.s / cl < 1.6 && Math.abs(c - d0) > .8) J += 4 * k.mir; } // mirrors: optional
      else if (n.vs < -1) { const tt = g / (u - n.vs + .1); if (tt < 5) J += k.onc * (1 - tt / 5) * 9 + (tt < 1.1 ? 9 : 0); } // oncoming
      else { const va = Math.max(0, n.vs) + Math.max(0, g - 3) * .24; J += k.imp * clamp((v0 - va) / v0, 0, 1) * 2.4 + (g < 1 ? 2.2 : 0); } // slower than me
    }
    if (J < best) { best = J; bc = c; }
  }
  a.dc = a.force > 0 ? a.dcF : bc;
  // the one I must not drive into (yet)
  let lead = null, bg = 60; const lc = a.lat - lane;
  for (let j = 0; j < nN; j++) { const n = N[j]; if (n.s < .2) continue; const g = n.s - T.hl - n.el; if (g < -1.4) continue; const tt = Math.min(1.1, Math.max(0, g) / Math.max(u, 2)) * (n.o && n.o.T ? .55 : .9), l = n.l + n.vl * tt, w = T.hw + n.ew + side * .6, now = Math.abs(n.l - lc) <= w; if (!now && Math.abs(l - lc) > w && Math.abs(n.l - a.dc) > w) continue; if (!now && g > 14) continue; if (g < bg) { bg = g; lead = n; } }
  if (lead) { a.lead = lead.o || a; a.gap = bg; a.lv = lead.vs; } else { a.lead = null; a.gap = 99; }
  // last-moment check straight ahead of the bumper, whatever the route says
  const fx = v.fx, fz = v.fz; a.emg = 0; for (const o of G.cars) {
    if (o === v || o.fly) continue; const dx = o.x - v.x, dz = o.z - v.z, f = dx * fx + dz * fz; if (f < 0 || f > 22) continue; const c = Math.abs(Math.sin(o.h) * fx + Math.cos(o.h) * fz), s = Math.sqrt(Math.max(0, 1 - c * c)), l = Math.abs(dx * fz - dz * fx) - T.hw - (s * o.T.hl + c * o.T.hw); if (l > .06) continue;
    const g = f - T.hl - (c * o.T.hl + s * o.T.hw), vs = o.vx * fx + o.vz * fz; if (g < -1) continue; if (g < u * .16 + (u - vs) * .30 + .3) a.emg = .22; if (g < a.gap) { a.gap = g; a.lead = o; a.lv = vs; }
  }
}
function control(a, dt) {
  const v = a.v, k = a.K, T = v.T, u = v.u, up = Math.max(0, u), q = a.r[0]; v.hand = false; if (a.revT > 0) { a.revT -= dt; v.thr = -.7; v.steer = a.revS; return; }
  if (a.lead && a.gap < 90) a.gap -= (up - a.lv) * dt; const turning = a.uT > 0; if (turning) a.uT -= dt;
  const lt = q.lane + a.dc + Math.sin(G.t * .55 + a.ph) * k.wob * (a.slow > 0 || q.hw < 3.6 ? .3 : 1), rate = Math.min(k.lat * (a.force > 0 ? 1.5 : 1), .5 + up * .42); a.lat += clamp(lt - a.lat, -rate * dt, rate * dt);
  const Ld = clamp(2.6 + up * .42, 3.2, 15) + T.L * .35; ahead(a, Ld, a.lat, O); const al = wrapA(Math.atan2(O.x - v.x, O.z - v.z) - v.h), cv = 2 * Math.sin(clamp(al, -1.57, 1.57)) / Ld, lim = T.st / (1 + Math.pow(Math.abs(u) / T.sv, 1.7));
  v.steer = Math.abs(al) > 1.9 ? (turning ? 1 : Math.sign(al)) : clamp(Math.atan(cv * T.L) / lim, -1, 1);
  // speed: the limit is a suggestion, corners are not
  let vt = want(a, q) * (v.hp < 40 ? .6 : 1); if (a.slow > 0) { a.slow -= dt; vt = Math.min(vt, a.slowV); } if (Math.abs(al) > .5) vt = Math.min(vt, turning ? 4.2 : lerp(6, 3, clamp(Math.abs(al) - .5, 0, 1)));
  if (a.r[1]) { const t = Math.abs(q.ang); if (t > .28) { const d = Math.max(0, q.L - a.s - 3), vc2 = k.turn * clamp(9 / t, 3.2, 40); vt = Math.min(vt, Math.sqrt(vc2 + 2 * 3.8 * d)); } }
  ahead(a, 5 + up * 1.5, a.lat, C); const bend = Math.abs(wrapA(Math.atan2(C.ux, C.uz) - v.h)); if (bend > .3 && !turning) vt = Math.min(vt, Math.sqrt(k.turn * clamp((5 + up * 1.5) / bend, 3, 90)) * 1.05);
  let ac = u < vt ? T.acc * clamp((vt - u) * .5, 0, 1) : -clamp((u - vt) * 1.4, 0, T.brk * .6); if (a.stopT > 0) { a.stopT -= dt; ac = u > .3 ? -T.brk * .8 : -1; }
  if (a.push > 0) { a.push -= dt; ac = u < 1.7 ? T.acc * .5 : -1; }
  else if (a.lead) { const g = Math.max(.05, a.gap), ds = k.s0 + Math.max(0, u * k.gap * (a.tail > 0 ? .4 : 1) + u * (u - a.lv) / (2 * Math.sqrt(T.acc * 5))), f = (ds / g) ** 2; ac = Math.min(ac, T.acc * (1 - f)); if (T.acc * f > T.brk * 1.2 && u > 6 && chance(dt * .8)) honk(a, false); if (g < .25 && u < .6) ac = -2; }
  if (a.emg > 0 && a.push <= 0) { a.emg -= dt; ac = -T.brk; }
  v.thr = ac >= 0 ? clamp(ac / T.acc + (u < 1 && ac > .4 ? .25 : 0), 0, 1) : u > .25 ? clamp(ac / T.brk, -1, 0) : 0; v.hold = ac < -.5 && u < .4 ? 1 : 0; if (ac < -1 && u < .3) v.hand = true;
}
function signal(a) { const v = a.v, q = a.r[0]; if (a.sig || q.L - a.s > 32 || Math.abs(q.ang) < .5 || q.L < 14) return; a.sig = 1; let s = q.ang > 0 ? 1 : -1; if (!chance(a.K.sig)) { const pc = G.player.car; if (pc && v.cd < 34 && pc.speed > 2) G.later(1.1, () => { const c = G.player.car; if (!c || !v.ai || v.dead || a.nsT > G.t) return; const dx = v.x - c.x, dz = v.z - c.z, f = Math.sin(c.h) * dx + Math.cos(c.h) * dz; if (f > 0 && f < 26 && Math.abs(Math.cos(c.h) * dx - Math.sin(c.h) * dz) < 9) { a.nsT = G.t + 12; G.fire('rude', 'nosig', v, 4); if (chance(.35)) say(v, line(a.K.line)); } }); return; } if (a.K.wrong && chance(a.K.wrong)) s = -s; v.ind = s; }
export function uturn(a) { const q = a.r[0]; if (q.one || q.med || q.hw < 2.9 || q.L < 18) return false; a.r = [piece(q.e, -q.d, a)]; a.s = q.L - a.s; a.off = -a.off; a.lat = a.off; a.dc = 0; a.uT = 5; a.sig = 0; fill(a); return true; }

// ---------- temper ----------
export function say(v, t, d) { if (!t || v.cd > 60) return; if (G.t < SPEECH.t && v.cd > 9) return; SPEECH.t = G.t + 1.3; G.say(v, t, d); }
// One horn at a time within earshot, then some peace; the same driver waits even longer before leaning on it again.
let quiet = 0; export function honk(a, hard) { const v = a.v; if (!a.K.honk || G.t < quiet || G.t < (a.hornT || 0) || v.cd > 110) return false; quiet = G.t + rand(5, 11); a.hornT = G.t + rand(20, 50); v.horn = (hard ? rand(.7, 1.4) : rand(.22, .5)) * (v.T.horn === 'jeep' ? 1.8 : 1); if (a.K.beam && chance(.7)) v.beam = 1.1; return true; }
function temper(a, dt, pd) {
  const v = a.v, p = G.player, pc = p.car; if (a.mad > 0) a.mad -= dt * .15; a.honkT -= dt; const onP = a.lead && (a.lead === pc || a.lead === p) && a.gap < 9;
  if (a.lead && a.gap < 7 && v.u < want(a, a.r[0]) * .45) a.block += dt; else a.block = Math.max(0, a.block - dt * 2);
  if (a.block > 1 / a.K.imp && a.honkT < 0 && v.cd < 120) { a.honkT = rand(1.4, 5) / a.K.imp + (onP ? 0 : 3); const hk = chance(.35 + a.K.honk * .5) && honk(a, a.block > 4); if (onP) { if (hk) G.fire('honked', v); if (chance(.55)) { say(v, a.k === 'ebike' || chance(.25) ? line(a.K.line) : curse()); G.fire('cursed', v); } } else if (chance(.12)) say(v, curse()); }
  if (pd < 30 && a.k !== 'sedan' && chance(dt * .012)) say(v, line(a.K.line));
  if (pc && pd < 14) { // did they just cut in front of me?
    const c = Math.cos(pc.h), s = Math.sin(pc.h), dx = v.x - pc.x, dz = v.z - pc.z, f = s * dx + c * dz, l = c * dx - s * dz, same = Math.cos(v.h - pc.h) > .6;
    if (same && Math.abs(l) > pc.T.hw + v.T.hw * .8) a.beside = G.t; else if (same && f > 1 && f < pc.T.hl + v.T.hl + 7 && a.beside && G.t - a.beside < 1.6 && pc.speed > 3 && a.cutT < G.t) { a.cutT = G.t + 9; a.beside = 0; G.fire('rude', 'cut', v, 7); }
    if (!same && f > 1.5 && f < 13 && Math.abs(l) < 5.5 && Math.abs(Math.sin(v.h - pc.h)) > .6 && pc.speed > 3.5 && v.speed > 2 && !(a.nyT > G.t)) { a.nyT = G.t + 9; G.fire('rude', 'noyield', v, 6); if (chance(.4)) say(v, curse()); } // shot across my path
  }
}
// Every few seconds somebody near the player does something infuriating
let dirT = 6;
function director(dt) {
  dirT -= dt; const pc = G.player.car; if (dirT > 0 || !pc) return; dirT = rand(2.6, 6.5); const c = Math.cos(pc.h), s = Math.sin(pc.h), sp = pc.speed, L = []; if (sp < 2.5) { dirT = 1.5; return; }
  for (const v of G.cars) {
    const a = v.ai; if (!a || a.stopT > 0 || a.uT > 0 || a.revT > 0 || a.fear > 0 || v.fly) continue; const dx = v.x - pc.x, dz = v.z - pc.z, f = s * dx + c * dz, l = c * dx - s * dz, same = Math.cos(v.h - pc.h); if (Math.abs(f) > 70 || Math.abs(l) > 13) continue; const slow = a.k === 'ebike' || a.k === 'kuliglig', big = BIG.has(a.k);
    if (same > .7) { if (f > 9 && f < 36 && Math.abs(l) < 2.6 && !big) L.push([a, 'stop', a.K.stop * 90 + .3]); if (f > 9 && f < 34 && (a.k === 'tricycle' || a.k === 'ebike' || a.k === 'moto')) L.push([a, 'uturn', a.k === 'tricycle' ? 2.6 : 1]); if (f > -9 && f < 12 && Math.abs(l) > 1.6 && Math.abs(l) < 6 && !slow) L.push([a, 'cut', a.k === 'tricycle' ? 3.4 : 2]); if (f < -5 && f > -40 && !slow) L.push([a, 'tail', a.K.beam ? 2.4 : 1.1]); if (slow && f > 8 && f < 40) L.push([a, 'crawl', 2]); }
    else if (same < -.7) { if (f > 14 && f < 40 && (a.k === 'tricycle' || a.k === 'ebike')) L.push([a, 'uturn', 2.4]); if (f > 45 && !slow && !big && sp > 6) L.push([a, 'counter', a.K.beam ? 1.5 : .9]); }
  }
  if (!L.length) { dirT = 1.2; return; } let w = 0; for (const o of L) w += o[2]; let r = Math.random() * w, o = L[0]; for (const q of L) if ((r -= q[2]) <= 0) { o = q; break; } provoke(o[0], o[1]);
}
export function provoke(a, what) {
  const v = a.v, pc = G.player.car, q = a.r[0];
  if (what === 'stop') { a.stopT = rand(1.4, 3.6); say(v, line(a.K.line)); G.later(.5, () => { if (v.cd < 40 && !v.dead) G.fire('rude', 'stop', v, 5); }); }
  else if (what === 'uturn') { if (uturn(a)) { if (chance(.6)) say(v, line(a.K.line)); G.fire('rude', 'uturn', v, 8); } else provoke(a, 'stop'); }
  else if (what === 'cut' && pc) { a.force = 3.2; const c = Math.cos(pc.h), s = Math.sin(pc.h), l = c * (v.x - pc.x) - s * (v.z - pc.z); a.dcF = clamp(a.off - q.lane + l * 1.05, (q.one || !q.med ? -q.hw + v.T.hw : 1) - q.lane, q.hw - v.T.hw - q.lane); v.boost = 1.25; a.after = 'brake'; a.beside = G.t; if (chance(.5)) say(v, line(a.K.line)); }
  else if (what === 'tail') { a.tail = 5; honk(a, true); a.spF = Math.max(a.spF, 1.6); if (chance(.8)) say(v, curse()); G.fire('rude', 'tail', v, 5); }
  else if (what === 'crawl') { a.slow = 6; a.slowV = 2.4; say(v, line('ebike')); G.fire('rude', 'crawl', v, 4); }
  else if (what === 'counter' && !q.one && !q.med) { a.force = 2.6; a.dcF = -q.lane - Math.min(q.hw * .45, 2.4); v.beam = 2.4; honk(a, true); G.fire('rude', 'counter', v, 9); }
}
G.on('rude', (t, v, n) => { G.player.addRage(n); G.stats.rude = (G.stats.rude || 0) + 1; });
G.on('honked', () => G.player.addRage(1.5)); G.on('cursed', () => { G.stats.cursed++; G.player.addRage(2.5); });

// ---------- getting out, getting thrown out, getting back in ----------
function out(v, seat, st, side = 1) { // a crew member becomes a pedestrian next to the vehicle
  const a = v.ai, c = seat ? v.crew.find(c => c.seat === seat) : a ? a.drv : v.crew.find(c => c.seat === 0 && !c.me); if (!c) return null;
  const o = v.local(side * (v.T.hw + .5), seat ? rand(-1, .6) : v.T.door[1], [0, 0, 0]), p = new Ped(c.m, o[0], o[2], v.h + side * PI / 2, { look: { ...c.look }, st }); p.look.face = p.face0 = c.look.face % 8; v.crew = v.crew.filter(q => q !== c); G.peds.push(p); return p;
}
export function getOut(v, st = 'angry') {
  if (!v.ai) return null; const p = out(v, 0, st, chance(.5) ? 1 : -1); if (!p) return null; p.mad = st === 'angry' ? 1 : 0; p.home = v; p.cool = rand(.6, 1.4);
  v.owner = p; v.ai = null; v.thr = 0; v.steer = 0; v.hand = true; v.ind = 0; v.loose = 1; return p;
}
G.on('jacked', (v, side) => {
  const a = v.ai; if (!a) return; const p = out(v, 0, 'walk', side); if (p) { const s = Math.sin(v.h), c = Math.cos(v.h); p.launch(c * side * 2.6, 1.6, -s * side * 2.6); p.mad = chance(a.K.brave + .1) ? 1 : 0; p.home = v; v.owner = p; p.say(line('jack')); }
  for (const q of [...v.crew]) if (q.seat && !q.me) { const r = out(v, q.seat, 'flee', chance(.5) ? 1 : -1); if (r && chance(.3)) r.say(line('scared')); } v.crew = []; v.ai = null; G.fire('stolen', v);
});
G.on('driverback', (v, p) => { if (v.dead || v.rider) return; v.crew.push({ seat: 0, m: p.m, look: p.look }); v.owner = null; v.hand = false; if (!rejoin(v)) v.loose = 1; });
export function rejoin(v) { const n = nearestRoad(v.x, v.z, 40, e => W.graph.cls[e] > 0 && W.graph.cls[e] < 8, {}); if (!n) return false; const d = W.graph.flags[n.e] & 1 ? 1 : Math.sin(v.h) * n.ux + Math.cos(v.h) * n.uz > 0 ? 1 : -1, c = cum(n.e), a = driver(v, { e: n.e, d }, d > 0 ? n.s : c[c.length - 1] - n.s); locate(a); a.lat = a.off; return true; }
G.on('left', v => { const p = v.owner; if (p && !p.ko && !p.gone && Math.hypot(p.x - v.x, p.z - v.z) < 45 && !v.dead) G.later(2.5, () => { if (!v.rider && !v.dead && !p.ko && !p.gone && p.st !== 'angry' && p.st !== 'fly' && p.st !== 'down') { p.car = v; p.set('getin'); } }); });
G.on('burning', v => { const D = v.ai && getOut(v, 'flee'); if (D) { D.home = null; D.say(line('fire')); if (chance(.25)) D.ignite(v.killer); } for (const q of [...v.crew]) if (!q.me && q.seat) out(v, q.seat, 'flee', chance(.5) ? 1 : -1); });
G.on('explode', v => { if (v.ai) { const all = [out(v, 0, 'walk'), ...v.crew.filter(c => c.seat).slice(0, 2).map(c => out(v, c.seat, 'walk', -1))]; for (const p of all) if (p) { p.launch(rand(-5, 5), rand(5, 8), rand(-5, 5)); p.hp = 0; p.ko = true; } v.ai = null; } v.crew = v.crew.filter(c => c.me); });
G.on('blast', (x, y, z) => { for (const v of G.cars) { const a = v.ai; if (!a) continue; const d = Math.hypot(v.x - x, v.z - z); if (d < 75) { a.fear = rand(5, 10); a.stopT = 0; if (d < 24 && v.T.open && chance(.3)) { const p = getOut(v, 'flee'); if (p) { p.home = null; p.say(line('scared')); } } } } });
G.on('crash', (a, b, k, x, z, ram) => { // fault is always somebody else's
  const P = G.player, pc = P.car; if (k < 1.4) return;
  for (const [m, o] of [[a, b], [b, a]]) {
    if (!m || !m.ai) continue; const A = m.ai; A.stopT = Math.max(A.stopT, k > 4 ? rand(.8, 2) : 0); if (o && o.ai && m.cd < 45 && chance(.5)) say(m, curse()); if (!o || o !== pc) continue;
    A.mad += k * .2; const theirs = ram === m; if (k > 1.6) { G.fire('bumped', m, k); P.addRage(theirs ? 7 + k : 2 + k * .5); say(m, theirs && chance(.3) ? line('sorry') : A.k === 'ebike' ? line('ebike') : curse()); honk(A, false); }
    if (k > 2.6 && chance(A.K.brave * (theirs ? .5 : 1))) { A.stopT = Math.max(A.stopT, 3); A.after = null; G.later(1.1, () => { if (!m.ai || m.dead || m.fly || m.cd > 40 || m.speed > 9 || m.hp <= 0 || P.car && P.car.speed > 8) return; const p = getOut(m, 'shout'); if (p) { p.mad = 1; p.shoutT = 1.2; p.say(chance(.4) ? 'Baba ka dyan!' : curse()); } }); }
  }
});
G.on('hitcar', (v, by) => { if (!v.ai || !by.isPlayer) return; if (chance(v.ai.K.brave)) { const p = getOut(v, 'angry'); if (p) p.say(curse()); } else { v.ai.fear = 5; say(v, line('scared')); } });
G.on('dragout', ped => { if (!G.player.car) return; ped.say(chance(.5) ? 'Baba ka dyan!' : line('fight')); G.player.leave(true); });
G.on('hitped', (v, p) => { if (!v.ai) return; v.ai.stopT = Math.max(v.ai.stopT, rand(.8, 2.4)); if (!p.isPlayer) { if (chance(.4)) say(v, curse()); } else { say(v, chance(.7) ? curse() : line('sorry')); G.player.addRage(12); } });

// ---------- every frame ----------
export function step(dt) {
  const p = G.player, c = G.focus || p.car || (G.mode === 'title' ? G.cam : p), L = TR.list; edT -= dt; if (edT <= 0) { edT = 1.2; gather(c.x, c.z); } L.length = 0; for (const v of G.cars) if (v.ai) L.push(v);
  if (TR.fill) { TR.fill = 0; for (let i = 0; i < 900 && L.length < TR.target; i++) { const v = spawn(c.x, c.z, G.focus ? 3 : 26); if (v) L.push(v); } }
  spT -= dt; if (spT <= 0 && L.length < TR.target) { spT = .10; for (let i = 0; i < 5; i++) if (spawn(c.x, c.z, 68)) break; } if (G.mode === 'play') director(dt);
  for (const v of L) {
    const a = v.ai, d = Math.hypot(v.x - c.x, v.z - c.z); if (v.dead) continue; if (v.fly) { a.lost = 1; continue; } if (a.lost) { v.ai = null; if (!rejoin(v)) v.loose = 1; continue; }
    if (a.fear > 0) a.fear -= dt; if (a.force > 0) { a.force -= dt; if (a.force <= 0) { v.boost = 1; if (a.after === 'brake' && v.cd < 30) { a.after = 0; a.stopT = chance(.5) ? rand(.4, 1.1) : 0; } } } if (a.tail > 0) { a.tail -= dt; if (chance(dt * .3)) honk(a, false); }
    advance(a); a.think -= dt; if (a.think <= 0) { a.think = d < 90 ? rand(.10, .16) : rand(.25, .4); think(a, d < 115); signal(a); } control(a, dt); temper(a, dt, d);
    if (d < 70 && a.uT <= 0) { if (chance(dt * a.K.stop * .5) && a.stopT <= 0 && v.u > 4) { a.stopT = rand(1.5, 5); if (chance(.4)) say(v, line(a.K.line)); } if (chance(dt * a.K.ut * .5)) uturn(a); }
    // stuck against something: shove, or back up and try again
    if (v.speed < .35 && a.stopT <= 0 && a.lead !== p) a.stuck += dt; else if (v.speed > 1) a.stuck = Math.max(0, a.stuck - dt * 3);
    if (a.stuck > (a.lead ? 5 + a.seed * 6 : 1.6)) { if (a.lead && chance(.65)) { a.push = 1.6; a.stuck -= 2.2; } else { a.revT = rand(.7, 1.5); a.revS = Math.abs(v.steer) > .2 ? -Math.sign(v.steer) : chance(.5) ? 1 : -1; a.stuck = 0; a.jam++; } }
    const vis = v.seen && d < 200; if (d > 300 || v.gone || !vis && (a.jam > 3 || a.far > 14 || d > 210 && L.length > TR.target) || v.y < -1.2 && v.age > 40) { const i = G.cars.indexOf(v); if (i >= 0) G.cars.splice(i, 1); }
  }
  for (const v of G.cars) if (v.owner && (v.owner.gone || v.owner.ko)) v.owner = null;
}
