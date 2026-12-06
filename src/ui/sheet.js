/* Sheet: one <dialog> for every panel that slides up (add food, weigh-in...). A centred modal from 1024px (showModal, focus stays
   inside); a bottom sheet with a scrim on phones (show). The content is a DOM node, never an HTML string. Escape closes, and
   focus goes back to the element that opened it. Screens do not add their own close button: the sheet has one. */
import { t } from '../core/i18n.js';
import { h } from './dom.js';
import { icon } from './icons.js';

let host = null; // { dialog, scrim, body, wide }
let opener = null;
let onCloseCb = null;

/* Builds the sheet once (the shell appends the returned nodes). */
export function createSheet() {
  const wide = globalThis.matchMedia?.('(min-width: 1024px)') ?? null;
  const body = h('div', { class: 'pb-sheet__body' });
  const dialog = h('dialog', {
    class: 'pb-sheet',
    id: 'sheet',
    oncancel: (e) => { e.preventDefault(); closeSheet(); },
    onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); closeSheet(); } },
  }, body);
  const scrim = h('div', { class: 'scrim', hidden: true, onclick: () => closeSheet() });
  wide?.addEventListener?.('change', () => { if (dialog.open) closeSheet({ restore: false }); });
  host = { dialog, scrim, body, wide };
  return { dialog, scrim };
}

export const isSheetOpen = () => Boolean(host?.dialog.open);

/* Opens `content` (a DOM node). Focus goes to [data-first], else the first control. `trigger` gets the focus back on close. */
export function openSheet(content, { trigger = document.activeElement, onClose = null } = {}) {
  if (!host) throw new Error('openSheet: the sheet is not mounted');
  const { dialog, scrim, body, wide } = host;
  if (!dialog.open) {
    opener = trigger;
    onCloseCb = onClose;
    if (wide?.matches) dialog.showModal();
    else { scrim.hidden = false; dialog.show(); }
  }
  const close = h('button', { type: 'button', class: 'pb-close sheet-close', 'aria-label': t('shell.sheetClose'), onclick: () => closeSheet() }, icon('x'));
  body.replaceChildren(h('div', { class: 'pb-grabber', 'aria-hidden': 'true' }), close, content);
  const first = body.querySelector('[data-first]')
    ?? body.querySelector('input:not([type="hidden"]), select, textarea, button:not(.sheet-close):not([disabled]), a[href]');
  (first ?? body.querySelector('.sheet-close'))?.focus({ preventScroll: true });
}

/* Closes the sheet. `restore: false` leaves the focus where it is (used when the page itself changes). */
export function closeSheet({ restore = true } = {}) {
  if (!host?.dialog.open) return;
  const { dialog, scrim, body } = host;
  dialog.close();
  scrim.hidden = true;
  body.replaceChildren();
  const back = opener;
  const cb = onCloseCb;
  opener = null;
  onCloseCb = null;
  cb?.();
  if (restore && back?.isConnected) back.focus({ preventScroll: true });
}
