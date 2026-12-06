/* Profile menu: the avatar button and its Pebble popover (who you are, Open Hub, language, Settings, Account, sign in / out).
   A plain function returning a DOM node; the future <hub-profile-menu> replaces it. Opening, closing and focus are handled here. */
import { LANGUAGES, getLanguage, saveLanguage, t } from '../core/i18n.js';
import { h } from './dom.js';
import { icon } from './icons.js';

const LANGUAGE_NAMES = { en: 'English', fr: 'Français' };

/* Two letters from a display name ("Ana Lopez" → "AL"). */
export function initials(name = '') {
  const letters = String(name).split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('');
  return letters.toUpperCase() || '?';
}

/* `ctx` gives the auth state and the actions (navigate, rerender, toast). */
export function profileMenu(ctx) {
  const { auth } = ctx;
  const signed = auth.signedIn;

  const panel = h('div', { class: 'pb-menu', id: 'profile-menu', role: 'menu', 'aria-label': t('menu.profileTitle'), hidden: true },
    h('div', { class: 'who' },
      h('span', { class: 'avatar avatar--lg', 'aria-hidden': 'true' }, signed ? initials(auth.displayName) : icon('user')),
      h('div', {},
        h('b', {}, signed ? auth.displayName : t('menu.localName')),
        h('span', {}, signed ? auth.user?.email || '' : t('menu.localState')),
        signed ? null : h('span', {}, t('menu.localMode')))),
    h('div', { class: 'pb-menu__section menu-section' },
      h('a', { class: 'pb-btn pb-btn--ghost pb-btn--link', role: 'menuitem', href: auth.hubUrl, rel: 'noopener' }, icon('grid'), h('span', {}, t('menu.hub'))),
      h('div', { class: 'pb-menu__group' },
        h('label', { class: 'pb-menu__label', for: 'lang-select' }, t('settings.language')),
        h('select', {
          class: 'pb-select',
          id: 'lang-select',
          name: 'language',
          value: getLanguage(),
          onchange: (e) => { saveLanguage(e.target.value); ctx.rerender(); },
        }, ...Object.keys(LANGUAGES).map((code) => h('option', { value: code }, LANGUAGE_NAMES[code])))),
      h('button', { type: 'button', class: 'pb-btn pb-btn--ghost', role: 'menuitem', onclick: () => { close(false); ctx.navigate('/settings'); } },
        icon('settings'), h('span', {}, t('nav.settings'))),
      signed
        ? h('a', { class: 'pb-btn pb-btn--ghost pb-btn--link', role: 'menuitem', href: auth.accountUrl() }, icon('user'), h('span', {}, t('menu.account')))
        : null,
      signed
        ? h('button', { type: 'button', class: 'pb-btn pb-btn--danger', role: 'menuitem', onclick: async () => {
          await auth.signOut();
          ctx.toast(t('menu.signedOut'));
          ctx.rerender();
        } }, icon('power'), h('span', {}, t('menu.signOut')))
        : auth.ssoEnabled
          ? h('button', { type: 'button', class: 'pb-btn pb-btn--primary', role: 'menuitem', onclick: () => auth.signIn().catch((e) => ctx.toast(e.message, 'error')) },
            icon('link'), h('span', {}, t('menu.signIn')))
          : null));

  const avatar = h('button', {
    type: 'button',
    class: 'avatar',
    id: 'profile-btn',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': 'profile-menu',
    'aria-label': t('menu.profile'),
    onclick: () => (panel.hidden ? open() : close(true)),
  }, signed ? initials(auth.displayName) : icon('user'));

  const wrap = h('div', {
    class: 'pb-menu-wrap',
    onkeydown: (e) => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); close(true); } },
  }, avatar, panel);

  function open() {
    panel.hidden = false;
    avatar.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onPointer, true);
    panel.querySelector('[role="menuitem"]')?.focus();
  }

  function close(restore) {
    if (panel.hidden) return;
    panel.hidden = true;
    avatar.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onPointer, true);
    if (restore) avatar.focus();
  }

  function onPointer(e) {
    /* The menu may have been redrawn meanwhile: then this listener has nothing left to do. */
    if (!wrap.isConnected) { document.removeEventListener('pointerdown', onPointer, true); return; }
    if (!wrap.contains(e.target)) close(false);
  }

  return wrap;
}
