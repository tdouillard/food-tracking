/* "No access": signed in on the Hub, but the account has no access to this app. The app says so, instead of quietly staying local. */
import { t } from '../core/i18n.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

export function renderNoAccess(root, ctx) {
  const { auth } = ctx;
  replace(root,
    h('section', { class: 'pb-card welcome no-access' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, icon('alert')),
      h('h2', {}, t('noAccess.title')),
      h('p', {}, t('noAccess.text')),
      h('a', { class: 'pb-btn pb-btn--primary pb-btn--block', href: auth.hubUrl, rel: 'noopener' }, icon('grid'), h('span', {}, t('noAccess.hub'))),
      h('button', { type: 'button', class: 'pb-btn pb-btn--ghost pb-btn--block', onclick: async () => { await auth.signOut(); ctx.rerender(); } },
        t('menu.signOut'))));
}
