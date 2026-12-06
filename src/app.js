/* App shell: loads the data, routes between the screens (hash router) and keeps them in step with the sync.
   The frame (header, nav, sheet, toasts) comes from ui/shell.js; this file decides what is shown. */
import { dayKey } from './core/dates.js';
import { formatDate, getLanguage, t } from './core/i18n.js';
import { parseWithingsReturn } from './core/withings.js';
import { createConnections } from './services/connections.js';
import { checkReminder } from './services/reminder.js';
import { h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { openAddSheet } from './ui/add.js';
import { renderConnections } from './ui/connections.js';
import { renderGuest } from './ui/guest.js';
import { profileMenu } from './ui/profile-menu.js';
import { renderNoAccess } from './ui/no-access.js';
import { renderProgress } from './ui/progress.js';
import { renderSettings } from './ui/settings.js';
import { buildShell } from './ui/shell.js';
import { closeSheet, openSheet } from './ui/sheet.js';
import { renderToday } from './ui/today.js';
import { toast as showToast } from './ui/toast.js';
import { getTheme, toggleAppTheme } from './ui/theme.js';
import { disposeCharts } from './ui/charts.js';
import { renderWeight } from './ui/weight.js';
import { renderWelcome } from './ui/welcome.js';

/* `redirect` routes are sent on to another route (the old add page is now a sheet on Today). */
const ROUTES = {
  '/': { render: renderToday, nav: 'today', icon: 'home' },
  '/log': { redirect: true },
  '/weight': { render: renderWeight, nav: 'weight', icon: 'scale' },
  '/progress': { render: renderProgress, nav: 'progress', icon: 'chart' },
  '/connections': { render: renderConnections, nav: 'connections', icon: 'plug' },
  '/settings': { render: renderSettings, nav: 'settings', icon: 'settings' },
};
const NAV_PATHS = ['/', '/weight', '/progress', '/connections'];

export function parseHash(hash) {
  const [path, search = ''] = String(hash || '').replace(/^#/, '').split('?');
  return { path: ROUTES[path] ? path : '/', query: Object.fromEntries(new URLSearchParams(search)) };
}

export function createApp({ root, repo, auth, sync, off, client = null, today = () => dayKey(), win = window }) {
  /* connections (Withings): the service exists when the app has its client; ctx.connections is set only when signed in with access. */
  const connectionsService = client ? createConnections({ client }) : null;
  const state = { profile: null, meals: [], weights: [], mode: null, connections: undefined, connectionsError: '', connectionsBusy: null };
  const frame = buildShell({ onAdd: (trigger) => openAdd({ trigger }) });
  let syncTimer = null;
  let syncError = '';
  const syncBadge = h('span', { class: 'sync', hidden: true });
  let headerOverride = {};
  let view = { path: '/', guest: false, onboarding: false, full: false };
  let lastPath = null;

  const ctx = {
    repo, auth, sync, off, state, win,
    get connections() { return connectionsService && auth.signedIn && auth.hasAccess ? connectionsService : null; },
    today,
    navigate(path) {
      closeSheet({ restore: false });
      const target = '#' + path;
      if (win.location.hash === target) render();
      else win.location.hash = target;
    },
    async reload() {
      const [profile, meals, weights, mode] = await Promise.all([repo.getProfile(), repo.listMeals(), repo.listWeights(), repo.getMeta('mode')]);
      Object.assign(state, { profile, meals, weights, mode: mode ?? null });
      render();
    },
    rerender: () => render(),
    /* ctx.toast(message, kind, { undo }): `undo` adds an Undo button that stays for 6 s. */
    toast(message, kind = 'info', options = {}) { showToast(message, { kind, ...options }); },
    /* Screens set the header title and status line during their render (defaults: the screen name, the date on Today). */
    setHeader(next) { Object.assign(headerOverride, next); drawHeader(); },
    openSheet: (content, options) => openSheet(content, options),
    closeSheet: (options) => closeSheet(options),
    openAdd: (options) => openAdd(options),
    async syncNow() {
      try {
        const result = await sync.sync();
        syncError = '';
        if (result.pulled) await ctx.reload();
        drawSyncBadge();
        return result;
      } catch (e) {
        syncError = e.message;
        drawSyncBadge();
        throw e;
      }
    },
  };

  /* The Withings connection state (ctx.state.connections), read from the server: null when there is no connection service. */
  async function refreshConnections() {
    if (!ctx.connections) {
      state.connections = null;
      state.connectionsError = '';
    } else {
      try {
        state.connections = await ctx.connections.status();
        state.connectionsError = '';
      } catch (e) {
        state.connections = null;
        state.connectionsError = e.message;
      }
    }
    if (parseHash(win.location.hash).path === '/connections') render();
  }

  /* The Withings callback brings the browser back with ?withings=ok|error: say so once (render cleans the address). */
  async function finishWithingsReturn(outcome) {
    showToast(outcome === 'ok' ? t('connections.returnOk') : t('connections.returnError'), { kind: outcome === 'ok' ? 'info' : 'error' });
    await refreshConnections();
  }

  /* The evening reminder: keeps its background check in step and shows the in-app one when due. */
  function remind() {
    return checkReminder({ repo, meals: state.meals, today: today(), notify: (message) => showToast(message) }).catch(() => {});
  }

  function scheduleSync() {
    if (!auth.hasAccess) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => ctx.syncNow().catch(() => {}), 2000);
  }

  /* The sync state, shown next to the header actions. */
  function drawSyncBadge() {
    syncBadge.hidden = !auth.signedIn;
    syncBadge.className = `sync ${syncError ? 'bad' : auth.hasAccess ? 'ok' : 'off'}`;
    syncBadge.textContent = syncError ? '⚠' : auth.hasAccess ? '☁' : '○';
    syncBadge.title = syncError || (auth.hasAccess ? t('account.syncOn') : t('account.noAccess'));
  }

  function drawNav(path, show) {
    frame.nav.hidden = !show;
    frame.nav.setAttribute('aria-label', t('nav.main'));
    const button = (p, cls = '') => h('button', {
      type: 'button',
      class: `pb-nav__btn${cls ? ` ${cls}` : ''}`,
      'aria-current': p === path ? 'page' : null,
      onclick: () => ctx.navigate(p),
    }, icon(ROUTES[p].icon), h('span', {}, t(`nav.${ROUTES[p].nav}`)));
    frame.nav.replaceChildren(
      h('div', { class: 'pb-nav__brand' }, t('app.title'), h('small', {}, t('shell.brandSub'))),
      ...NAV_PATHS.map((p) => button(p)),
      h('div', { class: 'pb-nav__spacer' }),
      button('/settings', 'pb-nav__btn--desktop'));
  }

  function drawHeader() {
    const { path, guest, onboarding, full } = view;
    const defaults = {
      title: guest || onboarding ? t('app.title') : t(`nav.${ROUTES[path].nav}`),
      status: guest
        ? t('shell.guestStatus')
        : full && path === '/' ? formatDate(today(), { weekday: 'long', day: 'numeric', month: 'long' }) : '',
    };
    const { title, status } = { ...defaults, ...headerOverride };
    frame.title.textContent = title;
    frame.status.textContent = status;

    const dark = getTheme() === 'dark';
    const themeButton = h('button', {
      type: 'button',
      class: 'pb-btn pb-btn--icon pb-btn--round',
      'data-role': 'theme',
      'aria-label': dark ? t('shell.themeToLight') : t('shell.themeToDark'),
      title: dark ? t('shell.themeToLight') : t('shell.themeToDark'),
      onclick: () => {
        toggleAppTheme();
        drawHeader();
        frame.actions.querySelector('[data-role="theme"]')?.focus();
      },
    }, icon(dark ? 'sun' : 'moon'));
    const addButton = h('button', {
      type: 'button',
      class: 'pb-btn pb-btn--primary only-desktop',
      hidden: !full,
      onclick: (e) => openAdd({ trigger: e.currentTarget }),
    }, icon('plus'), h('span', {}, t('shell.addMeal')));
    const menu = guest ? null : profileMenu(ctx);
    frame.actions.replaceChildren(...[syncBadge, addButton, themeButton, menu].filter(Boolean));
    drawSyncBadge();
  }

  /* The add-food sheet (ui/add.js), opened from the add buttons and from Today's `?add=1` link. */
  function openAdd({ type, day, trigger } = {}) {
    openAddSheet(ctx, { type, day, trigger: trigger ?? document.activeElement });
  }

  function render() {
    disposeCharts();
    const { path, query } = parseHash(win.location.hash);
    if (path === '/log') {
      win.location.hash = '#/?' + new URLSearchParams({ ...query, add: '1' }).toString();
      return render();
    }
    const returned = path === '/connections' ? parseWithingsReturn(win.location.hash) : null;
    if (returned) win.history.replaceState(null, '', '#/connections');
    const noAccess = auth.signedIn && !auth.hasAccess;
    const guest = !auth.signedIn && !state.profile && state.mode !== 'local';
    const onboarding = !state.profile;
    const full = !guest && !noAccess && !onboarding;

    if (path !== lastPath) {
      closeSheet({ restore: false });
      lastPath = path;
      frame.main.scrollTop = 0;
    }
    document.documentElement.lang = getLanguage();
    document.title = t('app.title');
    view = { path, guest, onboarding, full };
    headerOverride = {};
    frame.app.classList.toggle('is-guest', guest);

    const page = h('section', { class: 'pb-view' });
    frame.main.replaceChildren(page);
    if (guest) renderGuest(page, ctx);
    else if (noAccess) renderNoAccess(page, ctx);
    else if (onboarding) renderWelcome(page, ctx);
    else ROUTES[path].render(page, ctx, query);

    drawNav(path, full);
    frame.fab.hidden = !(full && path === '/');
    drawHeader();

    /* The old "add" links (#/log) land here: open the add sheet once, then drop the parameter from the address. */
    if (full && path === '/' && query.add) {
      win.history.replaceState(null, '', '#/');
      openAdd({ type: query.type, day: query.day });
    }

    if (returned) finishWithingsReturn(returned);
  }

  root.replaceChildren(frame.app, ...frame.overlays);

  return {
    scheduleSync,
    async start() {
      await repo.migrateLegacy();
      await ctx.reload();
      void refreshConnections();
      void remind();
      win.addEventListener('hashchange', render);
      win.addEventListener('online', scheduleSync);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        scheduleSync();
        void remind();
      });
      if (auth.hasAccess) ctx.syncNow().catch(() => {});
    },
  };
}
