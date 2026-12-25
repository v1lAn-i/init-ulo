// Shared game state and a tiny event bus so that modules do not import each other in circles.
export const G = {
  t: 0, dt: 0, q: 2, mode: 'title', time: 1, cars: [], peds: [], props: [], player: null, cam: null, focus: null, shake: 0,
  stats: { km: 0, wrecks: 0, curses: 0, cursed: 0, hits: 0, deaths: 0, smites: 0 }, opt: { swear: 'all', shouts: true, music: true, sfx: true, control: 'buttons', nav: 'game', traffic: 1, gyro: false, vib: true },
  on(k, f) { (H[k] || (H[k] = [])).push(f); }, fire(k, ...a) { const l = H[k]; if (l) for (const f of l) f(...a); },
  later(sec, f) { L.push([G.t + sec, f]); }, runLater() { for (let i = 0; i < L.length; i++) if (L[i][0] <= G.t) { const f = L[i][1]; L.splice(i--, 1); f(); } }, // timers in game time
  snd() {}, say() {}, haptic() {}, toast() {} }; // filled in by audio.js / ui.js
const H = {}, L = [];
