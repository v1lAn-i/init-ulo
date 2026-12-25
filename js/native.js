// The thin bridge to the iOS / Android shell. In a plain browser it falls back to web features.
const ios = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.iu, and = window.IU;
export const kind = ios ? 'ios' : and ? 'android' : 'web';
const post = m => { try { ios.postMessage(m); } catch (_) {} };
export const NB = {
  kind, vib: true,
  haptic(n) { if (!this.vib) return; if (ios) post({ k: 'haptic', n }); else if (and) and.haptic(n); else if (navigator.vibrate) try { navigator.vibrate(n === 2 ? [60, 30, 120] : n ? 28 : 12); } catch (_) {} },
  open(url) { if (ios) post({ k: 'open', url }); else if (and) and.open(url); else window.open(url, '_blank', 'noopener'); },
  awake(on) { if (ios) post({ k: 'awake', on }); else if (and) and.awake(on); } };
