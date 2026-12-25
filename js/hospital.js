// First-person hospital wake-up: eyelids open on a ceiling fan, then nurse Tala leans in.
import { gl, texImage } from './gl.js';
import { R } from './render.js';
import * as MD from './models.js';
import * as PP from './people.js';
import { nurseFace, nursePose, TALA } from './nurse.js';
import { clamp, lerp, quat, damp } from './math.js';
const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, m = new Float32Array(12), w = new Float32Array(12), o = new Float32Array(12), q = [0, 0, 0, 1], I = [0, 0, 0, 1], pose = new PP.Pose(), W1 = [1, 1, 1];
let cv, g, tex, ready = false; const F = '"Avenir Next Condensed","DIN Condensed","sans-serif-condensed","Arial Narrow",sans-serif';
function posters() {
  cv = document.createElement('canvas'); cv.width = cv.height = 1024; g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const at = (k, f) => { g.save(); g.beginPath(); g.rect((k & 3) * 256, (k >> 2) * 128, 256, 128); g.clip(); g.translate((k & 3) * 256, (k >> 2) * 128); f(); g.restore(); }, T = (t, x, y, w2, px, c, wt = 900) => { g.font = `${wt} ${px}px ${F}`; const k = Math.min(1, w2 / g.measureText(t).width); g.font = `${wt} ${px * k}px ${F}`; g.fillStyle = c; g.fillText(t, x, y); };
  at(0, () => { g.fillStyle = '#fffdf4'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#c8201c'; g.fillRect(0, 0, 256, 34); T('PAALALA', 128, 19, 230, 28, '#fff'); T('BAWAL ANG MAINIT', 128, 58, 236, 36, '#1b2a3a'); T('ANG ULO DITO', 128, 92, 220, 36, '#1b2a3a'); T('Hinga nang malalim. Kumalma. Uminom ng tubig.', 128, 118, 236, 13, '#3a5a5a', 600); });
  at(1, () => { g.fillStyle = '#0a7f64'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#fff'; g.beginPath(); g.arc(62, 64, 42, 0, 7); g.fill(); T('H', 62, 68, 60, 66, '#0a7f64'); T('EMERGENCY', 172, 44, 150, 30, '#fff'); T('WARD 3 • KAMA 7', 172, 76, 150, 20, '#d8fff0', 700); T('24 ORAS', 172, 100, 150, 16, '#d8fff0', 600); });
  at(2, () => { g.fillStyle = '#ffe9a8'; g.fillRect(0, 0, 256, 128); T('MAGSUOT NG', 128, 30, 220, 30, '#7a2a10'); T('HELMET', 128, 72, 220, 56, '#c8201c'); T('Isa lang ang ulo mo, boss.', 128, 112, 226, 18, '#7a2a10', 700); });
  at(3, () => { g.fillStyle = '#f3f8fb'; g.fillRect(0, 0, 256, 128); T('NUEVA ECIJA', 128, 26, 220, 22, '#2a6f9a', 700); T('SMILE! KASI', 128, 58, 220, 34, '#1b4c6e'); T('BUHAY KA PA', 128, 94, 220, 36, '#0a7f64'); });
  return texImage(cv, { flip: true, srgb: true, aniso: 8 }); }
function monitor(t, hr) { g.save(); g.translate(0, 128); g.fillStyle = '#04100c'; g.fillRect(0, 0, 256, 128); g.lineWidth = 2.6; g.lineJoin = 'round'; g.strokeStyle = '#37ff8b'; g.beginPath(); const hd = (t * 62) % 176; for (let x = 0; x < 176; x++) { if (Math.abs(x - hd) < 7) { g.moveTo(x + 6, 46); continue; } const p = ((x < hd ? t : t - 176 / 62) - (hd - x) / 62) * hr / 60 % 1, a = Math.abs(p - .30) < .022 ? -34 * (1 - Math.abs(p - .30) / .022) : Math.abs(p - .345) < .016 ? 12 : Math.abs(p - .5) < .06 ? -7 * Math.cos((p - .5) * 26) : Math.abs(p - .18) < .035 ? -4 : 0; x ? g.lineTo(x + 6, 46 + a) : g.moveTo(6, 46 + a); } g.stroke(); g.strokeStyle = '#3ac7ff'; g.beginPath(); for (let x = 0; x < 176; x++) { const p = (t * hr / 60 - x / 40); g.lineTo(x + 6, 100 - Math.abs(Math.sin(p * 3.14)) ** 2 * 20); } g.stroke(); g.textAlign = 'right'; g.font = `800 44px ${F}`; g.fillStyle = '#37ff8b'; g.fillText(String(hr), 248, 42); g.fillStyle = '#3ac7ff'; g.fillText('98', 248, 96); g.restore(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); const d = g.getImageData(0, 128, 256, 128); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 1024 - 256, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
export function initHospital() { if (ready) return; ready = true; tex = posters(); PP.special.nurse = { tex: nurseFace(), cols: 3, rows: 1 }; }
const ROOM = { sun: [-.80, .50, -.33], sunC: [1.62, 1.46, 1.22], sky: [.74, .78, .82], hor: [.80, .80, .77], gnd: [1.0, .98, .92], half: 2.1, cx: .35, cy: 1.2, cz: .7, dim: 1 };
const S = { t: 0, talk: 0, lean: 0, look: 0, on: false }; { const l = Math.hypot(...ROOM.sun); ROOM.sun = ROOM.sun.map(v => v / l); }
function queue(cam) {
  MD.begin(); PP.begin(); const L = MD.MD.ward.lods[0]; MD.rows(m, -cam.x, -cam.y, -cam.z, I); MD.put(L.body, m, W1, W1, 0, 0, .3); const f = L.fan; quat.euler(q, 0, S.t * 7.5, 0); MD.rows(w, f.p[0], f.p[1], f.p[2], q); MD.put(f, MD.mulRows(o, m, w), W1, W1, 0, 0, .3);
  const n = PP.PM.nurse, r = PP.newRow(); PP.solve(n, S.pose || pose, r); quat.euler(q, 0, S.nh, 0); MD.rows(w, S.nx, 0, S.nz, q); const look = { ...TALA, face: S.mouth }; PP.put(n, 0, MD.mulRows(o, m, w), r, look); MD.flush(); PP.flush(); }
ROOM.depth = V => { gl.disable(gl.CULL_FACE); PP.drawPeople(V, true); }; ROOM.draw = V => { MD.setDecals(tex); MD.drawModels(V, false); MD.setDecals(null); PP.setEnvK(.55); PP.drawPeople(V, false); PP.setEnvK(1); };
export const hospital = S, requeue = queue;
export function enter() { initHospital(); Object.assign(S, { on: true, t: 0, talk: 0, mouth: 0, nx: 1.35, nz: .95, nh: -2.2 }); R.room = ROOM; }
export function leave() { S.on = false; R.room = null; }
// cam is filled in; returns eyelid closure 0..1 so the UI can draw the blink
export function update(dt, cam, talking) {
  S.t += dt; const t = S.t; S.talk = damp(S.talk, talking ? 1 : 0, 9, dt); const v = Math.sin(t * 11) * .5 + Math.sin(t * 17.3 + 1) * .35 + Math.sin(t * 6.1) * .3; S.mouth = S.talk > .3 ? (v > .35 ? 2 : v > -.25 ? 1 : 0) : 0;
  const a = sm((t - 1.9) / 1.5), l = sm((t - 2.7) / 1.4); S.nx = lerp(1.35, .60, a); S.nz = lerp(1.02, .60, a); S.nh = lerp(-2.55, -2.42, a); pose.clear(); nursePose(pose, t, { lean: .25 + .95 * l, talk: S.talk, turn: lerp(.35, -.09, l), nod: .06 * l, tilt: .05 + .07 * l, look: [-.03, .05], reach: sm((t - 3.0) / 1.2) }); S.pose = pose; if (Math.floor(t * 20) !== S.mt) { S.mt = Math.floor(t * 20); monitor(t, t < 3.4 ? 74 : 108); }
  const k = sm((t - 1.6) / 1.5), br = Math.sin(t * 1.9) * .004; cam.x = lerp(0, .02, k); cam.y = .985 + br + .05 * k; cam.z = -.26; cam.t = t; cam.fov = lerp(66, 44, k) * Math.PI / 180; const yaw = lerp(-.12, .625, k) + .012 * Math.sin(t * .7), pit = lerp(.86, .455, k) + .010 * Math.sin(t * .9); cam.fx = Math.sin(yaw) * Math.cos(pit); cam.fy = Math.sin(pit); cam.fz = Math.cos(yaw) * Math.cos(pit); cam.roll = lerp(.10, .035, k); queue(cam);
  let lid = t < .5 ? 1 : t < 1.0 ? 1 - .45 * sm((t - .5) / .5) : t < 1.35 ? .55 + .45 * sm((t - 1.0) / .35) : t < 2.0 ? 1 - sm((t - 1.35) / .65) : 0; const bk = (t - 3.3) / .26; if (bk > 0 && bk < 1) lid = Math.sin(bk * Math.PI); return lid; }
