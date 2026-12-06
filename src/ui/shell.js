/* The app's frame, built once: header, nav, main, the floating add button, and the overlays (toasts, scrim, sheet).
   app.js fills in what changes between screens. Only Pebble classes here, no inline styles. */
import { t } from '../core/i18n.js';
import { h } from './dom.js';
import { icon } from './icons.js';
import { createSheet } from './sheet.js';
import { createToastRegion } from './toast.js';

export function buildShell({ onAdd }) {
  const title = h('h1', { class: 'pb-host__name pb-truncate' });
  const status = h('p', { class: 'pb-host__status pb-truncate' });
  const actions = h('div', { class: 'app-top__actions' });
  const header = h('header', { class: 'pb-top app-top' }, h('div', { class: 'app-top__title' }, title, status), actions);
  const nav = h('nav', { class: 'pb-nav' });
  const main = h('main', { class: 'pb-main', id: 'main', tabindex: '-1' });
  const fab = h('button', {
    type: 'button',
    class: 'fab pb-btn pb-btn--primary',
    hidden: true,
    onclick: (e) => onAdd(e.currentTarget),
  }, icon('plus'), h('span', {}, t('shell.addMeal')));
  const app = h('div', { class: 'pb-app' }, header, main, nav, fab);
  const toasts = createToastRegion();
  const { dialog, scrim } = createSheet();
  return { app, header, title, status, actions, nav, main, fab, overlays: [toasts, scrim, dialog] };
}
