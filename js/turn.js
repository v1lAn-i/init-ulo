// In a browser that stays upright (Messenger's own browser, or a phone with rotation locked) the whole page is
// drawn a quarter turn round, so holding the phone sideways just works. Everything else sees a normal landscape screen.
import { kind } from './native.js';
export const view = { w: innerWidth, h: innerHeight, rot: false };
const root = document.documentElement, touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches;
export function measure() {
  const w = innerWidth, h = innerHeight; view.rot = kind === 'web' && touch && h > w; view.w = view.rot ? h : w; view.h = view.rot ? w : h;
  root.classList.toggle('rot', view.rot); root.style.setProperty('--pw', w + 'px'); root.style.setProperty('--ph', h + 'px'); return view;
}
// touches and rectangles in the game's own coordinates
for (const k of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'wheel']) addEventListener(k, e => { if (!view.rot) return; const x = e.clientX, y = e.clientY; Object.defineProperties(e, { px: { value: x }, py: { value: y }, clientX: { value: y }, clientY: { value: innerWidth - x } }); }, true);
export const under = e => view.rot && 'px' in e ? document.elementFromPoint(e.px, e.py) : document.elementFromPoint(e.clientX, e.clientY);
export function box(el) { const r = el.getBoundingClientRect(); return view.rot ? { left: r.top, top: innerWidth - r.right, width: r.height, height: r.width } : r; }
// Android: go full screen and sideways with the first tap on PLAY; where that is not allowed nothing happens
export function widen() { if (kind !== 'web' || !touch || document.fullscreenElement || !root.requestFullscreen) return; try { const p = root.requestFullscreen({ navigationUI: 'hide' }); p && p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); } catch (_) {} }
measure();
