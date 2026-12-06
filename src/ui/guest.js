/* Guest welcome: first launch with no account and no choice made yet. Sign in with the Hub, or keep everything on this device. */
import { t } from '../core/i18n.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

export function renderGuest(root, ctx) {
  const { auth } = ctx;
  replace(root,
    h('section', { class: 'pb-card welcome' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, icon('flame')),
      h('h2', {}, t('guest.title')),
      h('p', {}, t('guest.text')),
      /* Shown only when the app has its OAuth client id on the Hub: otherwise there is nothing to sign in to. */
      auth.ssoEnabled
        ? h('button', { type: 'button', class: 'pb-btn pb-btn--primary pb-btn--block pb-btn--lg', onclick: () => auth.signIn().catch((e) => ctx.toast(e.message, 'error')) },
          icon('link'), h('span', {}, t('guest.signIn')))
        : null,
      h('button', { type: 'button', class: 'pb-btn pb-btn--ghost pb-btn--block', onclick: async () => {
        await ctx.repo.setMeta('mode', 'local');
        await ctx.reload();
      } }, t('guest.local')),
      h('p', { class: 'pb-note' }, t('guest.note'))));
}
