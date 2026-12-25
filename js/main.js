// Boot, main loop and game modes.
import { measure, widen } from './turn.js';
import * as RR from './render.js';
import { R } from './render.js';
import { W, loadWorld, stream, nearestRoad, groundY, classAt, collide } from './world.js';
import * as MD from './models.js';
import * as PP from './people.js';
import * as FX from './fx.js';
import { G } from './state.js';
import { clamp, lerp, damp, rand, pick, chance, smooth, PI } from './math.js';
import { initVehicles, Vehicle, stepVehicles, wakeParked, queueVehicles, VT, remove, blast } from './vehicles.js';
import { stepCrowd, queueCrowd, Ped, scare } from './crowd.js';
import { stepProps, queueProps } from './props.js';
import { Player } from './player.js';
import { IN, initInput, pollInput, endInput } from './input.js';
import * as TRF from './traffic.js';
import * as CB from './combat.js';
import * as HP from './hospital.js';
import * as UI from './ui.js';
import * as AU from './audio.js';
import * as NAV from './nav.js';
import { NB } from './native.js';
const cam = { x: -363, y: 3, z: -300, fx: 0, fy: 0, fz: -1, fov: 1, t: 0, roll: 0 }; G.cam = cam; window.__game = { G, W, R, IN, cam, VT, Vehicle, Ped, UI, NAV, CB, TRF, AU, FX, RR, HP, MD, PP };
const QP = new URLSearchParams(location.search), cv = document.getElementById('game');
function guess() { let s = null; try { s = localStorage.getItem('iu.q'); } catch (_) {} if (QP.has('q')) return +QP.get('q'); if (s !== null) return +s; const m = navigator.deviceMemory || 4, c = navigator.hardwareConcurrency || 4, mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); if (!mob) return 2; if (/iPhone|iPad/i.test(navigator.userAgent)) return 1; return m >= 6 && c >= 8 ? 1 : 0; }
export async function boot() {
  try {
    UI.load(); UI.init(); AU.load().catch(e => console.warn('sound', e)); const quality = clamp(guess(), 0, 2); G.q = quality; RR.initRender(cv, quality); let got = 0; const total = UI.LINK ? 41.2e6 : 13.9e6, onp = n => { got += n; UI.progress(.72 * Math.min(1, got / total)); };
    await Promise.all([loadWorld('data/', onp), MD.loadModels('data/', onp), PP.loadPeople('data/', onp)]); UI.progress(.74, 'Paving the Maharlika Highway…'); await tick(); const S = RR.buildStatic(); for (let i = 0; i < S.length; i++) { S[i](); UI.progress(.74 + .14 * (i + 1) / S.length, UI.tip(i)); await tick(); }
    MD.uploadModels(); PP.uploadPeople(); UI.progress(.90); await tick(); initVehicles(); W.viewR = RR.q.view; resize(); R.depth.push((V, near) => { if (near) { MD.drawModels(V, true); PP.drawPeople(V, true); } }); R.opaque.push(vp => { MD.drawModels(vp, false); PP.drawPeople(vp, false); }); R.trans.push(vp => MD.drawModels(vp, false, true)); FX.initFx(quality); CB.init(); initInput(document.getElementById('touch')); NAV.init(); TRF.init(); const st = QP.has('at') ? QP.get('at').split(',').map(Number) : [-352, -303, 200]; G.player = new Player(st[0], st[1], (st[2] || 0) * PI / 180); G.peds.length = 0; cam.x = st[0]; cam.z = st[1]; for (let i = 0; i < 700; i++) { const n = stream(cam.x, cam.z, true); if (i % 6 === 0) UI.progress(.92 + .08 * Math.min(1, W.list.length / Math.max(8, W.list.length + n))); if (!n) break; await new Promise(r => setTimeout(r, 6)); }
    G.player.y = groundY(G.player.x, G.player.z); starter(); UI.progress(1); addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play' && !QP.has('play')) UI.pause(true); AU.suspend(document.hidden); }); window.__game.ready = true; UI.title(true); if (NB.kind !== 'web') AU.wake(); NB.awake(true); requestAnimationFrame(frame); if (QP.has('play')) start();
  } catch (e) { console.error(e); UI.fail(e); } }
const tick = () => new Promise(r => setTimeout(r, 0));
function starter() { // a tricycle and a motorcycle parked at the kerb of the nearest street, clear of posts and walls
  const p = G.player, n = nearestRoad(p.x, p.z, 120, e => W.graph.cls[e] > 1 && W.graph.cls[e] < 8, {}); if (!n) return; const side = Math.sign(n.off) || 1, o = side * (W.graph.width[n.e] / 2 - 1.5), h = Math.atan2(n.ux, n.uz) + (side < 0 ? PI : 0); const at = (k, type, c) => { for (let q = 0; q < 24; q++) { const s = (k + (q >> 1) * 2.5) * (q & 1 ? -1 : 1), x = n.x + n.ux * s - n.uz * o, z = n.z + n.uz * s + n.ux * o; let hit = 0; collide(x, z, 2.1, () => { hit = 1; }, () => { hit = 1; }); if (hit || G.cars.some(v => Math.hypot(v.x - x, v.z - z) < 4.5)) continue; const v = new Vehicle(type, x, z, h, c); v.loose = 1; G.cars.push(v); return v; } };
  G.starter = at(3, 'tricycle', { c1: [.05, .34, .62], c2: [.92, .72, .10], seed: .3 }); at(8, 'moto', { c1: [.72, .10, .08] }); }
export function start() { widen(); G.mode = 'play'; UI.title(false); AU.start(); if (!QP.has('play')) UI.intro(); }
UI.on('start', start); UI.on('opt', k => { NAV.onOpt(k); AU.onOpt && AU.onOpt(k); }); UI.on('radio', () => AU.radio && AU.radio()); UI.on('paused', v => AU.pause && AU.pause(v)); UI.on('stuck', () => { const p = G.player, c = p.car, n = nearestRoad(p.x, p.z, 300, e => W.graph.cls[e] > 0 && W.graph.cls[e] < 8, {}); if (!n) return; const o = W.graph.width[n.e] * .25, a = Math.atan2(n.ux, n.uz), x = n.x - n.uz * o, z = n.z + n.ux * o; if (c && !c.dead) { c.fly = false; c.x = x; c.z = z; c.y = 0; c.h = a; c.vx = c.vy = c.vz = 0; c.yr = 0; c.q && (c.q[0] = c.q[1] = c.q[2] = 0, c.q[3] = 1); } p.x = x; p.z = z; p.y = 0; p.h = p.cy = a; p.vx = p.vy = p.vz = 0; if (!c && p.st !== 'dead') p.set('foot'); });
function resize() { const { w, h } = measure(); RR.resize(w, h, devicePixelRatio || 1); UI.layout(w, h); }
let last = 0, tl = 0, acc = 0; const T = { sim: 0, draw: 0 };
function frame(now) { requestAnimationFrame(frame); const ms = Math.min(250, now - last || 16); last = now; if (UI.paused || document.hidden || G.manual) { return; } if (QP.has('hz')) { acc += ms; if (acc < 1000 / +QP.get('hz') - 1) return; acc = 0; } const raw = Math.min(.05, ms / 1000); tick1(raw, ms); }
export function tick1(raw, ms = 16) { const t0 = performance.now(); RR.dynScale(ms, raw); const dt = raw * G.time; G.dt = dt; G.t += dt; cam.t = G.t; G.runLater(); const p = G.player;
  if (G.mode === 'hospital') { hospital(raw); return; } if (G.mode === 'title') { titleCam(raw); world(dt); } else { pollInput(raw, !!p.car); UI.actions(); NAV.step(dt); if (G.mode === 'play') { p.step(dt); CB.step(dt, raw); } else G.fire('tick', raw); world(dt); if (CB.camera(cam, raw)) { } else p.camera(cam, raw); endInput(); }
  FX.stepFx(dt); G.shake = Math.max(0, G.shake - raw * 1.7); stream(cam.x, cam.z, CB.SM.load); const t1 = performance.now(); if (!G.noDraw) draw(); else RR.preCam(cam); const t2 = performance.now(); T.sim = lerp(T.sim, t1 - t0, .05); T.draw = lerp(T.draw, t2 - t1, .05); G.perf = T; UI.frame(raw); AU.step(raw); }
let wp = 0; function world(dt) { if ((wp -= dt) <= 0) { wp = .2; wakeParked(); } TRF.step(dt); stepVehicles(dt); stepProps(dt); stepCrowd(dt); for (let i = G.cars.length - 1; i >= 0; i--) { const v = G.cars[i]; if (v.y < -1.5 && !v.rider) v.sunk = (v.sunk || 0) + dt; const far = v.cd > 130; if (v.dead && (v.age > 30 && (far || !v.seen) || v.age > 90) || v.loose && !v.rider && v.cd > 260 && !CB.SM.on || v.sunk > 25) G.cars.splice(i, 1); } }
function draw() { RR.preCam(cam); MD.begin(); PP.begin(); queueVehicles(); queueProps(); queueCrowd(); if (G.player && G.mode !== 'title') G.player.draw(cam); CB.queue(cam); MD.flush(); PP.flush(); RR.render(cam); }
function titleCam(dt) { tl += dt; const tc = [4.27, 15.5, 2.0, .30], a = tc[0] + Math.sin(tl * .045) * .20, r = tc[1] + Math.sin(tl * .06) * 1.5, x = -363, z = -325; cam.x = x + Math.sin(a) * r; cam.z = z + Math.cos(a) * r; cam.y = tc[2] + Math.sin(tl * .08) * .4; const dx = x - cam.x, dy = 4.6 - cam.y, dz = z - cam.z, L = Math.hypot(dx, dy, dz); const o = tc[3], c = Math.cos(o), s = Math.sin(o); cam.fx = (dx * c + dz * s) / L; cam.fy = dy / L; cam.fz = (dz * c - dx * s) / L; cam.fov = 1.0; cam.roll = 0; cam.near = .2; }
// ---------- death and the hospital ----------
G.on('explode', (v, by) => { if (by === G.player || v.killer === G.player) G.stats.wrecks++; });
let dieT = 0; G.on('died', (by, kind) => { const p = G.player; if (G.mode === 'dying') return; G.mode = 'dying'; dieT = 0; G.stats.deaths++; CB.cancel(); if (p.car) p.leave(true); p.flaming = 0; p.st = 'dead'; p.t = 0; p.vy = Math.max(p.vy, 0); UI.died(kind); AU.duck(1); G.time = .35; });
let hosp = null, hp = { t: 0 }; function nearestHospital() { let b = null, bd = 1e12; for (const h of W.places.places) if (h.c === 'hospital') { const d = (h.x - G.player.x) ** 2 + (h.z - G.player.z) ** 2; if (d < bd) { bd = d; b = h; } } return b; }
G.on('tick', raw => { if (G.mode !== 'dying') return; const p = G.player; p.step(G.dt); dieT += raw; R.fx.gray = clamp(dieT / 1.6, 0, .85); UI.fade(smooth(2.0, 3.2, dieT)); if (dieT > 3.4) { hosp = nearestHospital(); G.time = 1; R.fx.gray = 0; G.mode = 'hospital'; HP.enter(); hp.t = 0; UI.hospital(true, hosp); AU.hospital(true); } });
function hospital(raw) { hp.t += raw; const talk = UI.nurse(hp.t, raw); cam.t = hp.t; const lid = HP.update(raw, cam, talk); UI.lid(lid); if (!hp.out) UI.fade(0); RR.render(cam); AU.step(raw); if (UI.discharged || IN.hit('enter') || IN.hit('punch')) { if (hp.t > 5.5 && !hp.out) { hp.out = 1; UI.fade(1, .6); setTimeout(discharge, 700); } } }
function discharge() { HP.leave(); UI.hospital(false); AU.hospital(false); AU.duck(0); hp.out = 0; const p = G.player, h = hosp; const n = nearestRoad(h.x, h.z, 260, e => W.graph.cls[e] > 0 && W.graph.cls[e] < 8, {}); let x = h.x, z = h.z, a = 0; if (n) { const s = Math.sign(n.off) || 1, o = (W.graph.width[n.e] / 2 + 1.6) * s; x = n.x - n.uz * o; z = n.z + n.ux * o; a = Math.atan2(n.ux, n.uz) + (s > 0 ? .35 : PI - .35 + PI); } p.x = x; p.z = z; p.h = p.cy = a; p.hp = 100; p.rage = Math.min(p.rage, 20); p.fuel = 100; p.vx = p.vy = p.vz = 0; p.ko = false; p.set('foot'); p.pose.clear(); p.lookT = 0; G.cars.length = 0; G.peds.length = 0; for (const t of W.list) if (t.pk) for (const k of t.pk) k.v = null; cam.x = x; cam.z = z; G.mode = 'play'; TRF.reset(); (async () => { for (let i = 0; i < 400; i++) { if (!stream(x, z, true)) break; await new Promise(r => setTimeout(r, 5)); } p.y = groundY(x, z); const v = new Vehicle(pick(['tricycle', 'moto', 'sedan']), x + Math.sin(a) * 3.4 + Math.cos(a) * 2.4, z + Math.cos(a) * 3.4 - Math.sin(a) * 2.4, a + PI / 2); v.loose = 1; G.cars.push(v); UI.fade(0, .8); UI.toast('Discharged', h.n); })(); }
window.__game.sim = (sec, each, hz = 60) => { G.manual = 1; G.noDraw = 1; const n = Math.round(sec * hz); let r; for (let i = 0; i < n; i++) { G.noDraw = i < n - 18 ? 1 : 0; r = each && each(i / hz, i); tick1(1 / hz, 1000 / hz); if (r === false) break; } G.noDraw = 0; if (G.mode !== 'hospital') draw(); return n; }; // test hook: run the game faster than real time
boot();
