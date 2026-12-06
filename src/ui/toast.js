/* Toasts: one message at a time, in a live region. With an Undo button it stays 6 s, otherwise 3.2 s. */
import { t } from '../core/i18n.js';
import { h } from './dom.js';
import { icon } from './icons.js';

let region = null;
let timer = null;

/* The live region, appended once by the shell. */
export function createToastRegion() {
  region = h('div', { class: 'toast-region', 'aria-live': 'polite' });
  return region;
}

/* kind: 'info' | 'error'. `undo` is a function run when the Undo button is pressed. */
export function toast(message, { kind = 'info', undo = null } = {}) {
  if (!region) return;
  clearTimeout(timer);
  const bad = kind === 'error';
  const el = h('div', { class: `pb-toast is-show${bad ? ' pb-toast--bad' : ''}`, role: bad ? 'alert' : 'status' },
    icon(bad ? 'alert' : 'check'),
    h('span', {}, message),
    undo ? h('button', {
      type: 'button',
      class: 'pb-btn pb-btn--ghost pb-btn--sm',
      onclick: () => { clearTimeout(timer); undo(); hide(); },
    }, t('toast.undo')) : null);
  const hide = () => {
    if (!el.isConnected) return;
    el.classList.replace('is-show', 'is-hide');
    setTimeout(() => el.remove(), 180);
  };
  region.replaceChildren(el);
  timer = setTimeout(hide, undo ? 6000 : 3200);
}
