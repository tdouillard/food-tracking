/* App shell: loads the data, routes between the screens (hash router) and keeps them in step with the sync. */
import { dayKey } from './core/dates.js';
import { getLanguage, t } from './core/i18n.js';
import { h } from './ui/dom.js';
import { renderLog } from './ui/log.js';
import { renderProgress } from './ui/progress.js';
import { renderSettings } from './ui/settings.js';
import { renderToday } from './ui/today.js';
import { renderWeight } from './ui/weight.js';
import { renderWelcome } from './ui/welcome.js';

const ROUTES = {
  '/': { render: renderToday, nav: 'today', icon: '🏠' },
  '/log': { render: renderLog, nav: 'log', icon: '➕' },
  '/weight': { render: renderWeight, nav: 'weight', icon: '⚖️' },
  '/progress': { render: renderProgress, nav: 'progress', icon: '📈' },
  '/settings': { render: renderSettings, nav: 'settings', icon: '⚙️' },
};

export function parseHash(hash) {
  const [path, search = ''] = String(hash || '').replace(/^#/, '').split('?');
  return { path: ROUTES[path] ? path : '/', query: Object.fromEntries(new URLSearchParams(search)) };
}

export function createApp({ root, repo, auth, sync, off, today = () => dayKey(), win = window }) {
  const state = { profile: null, meals: [], weights: [] };
  let syncTimer = null;
  let syncError = '';

  const main = h('main', { id: 'main', tabindex: '-1' });
  const toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
  const syncBadge = h('span', { class: 'sync', hidden: true });
  const nav = h('nav', { class: 'tabbar', 'aria-label': 'Main' });

  const ctx = {
    repo, auth, sync, off, state,
    today,
    navigate(path) {
      const target = '#' + path;
      if (win.location.hash === target) render();
      else win.location.hash = target;
    },
    async reload() {
      [state.profile, state.meals, state.weights] = await Promise.all([repo.getProfile(), repo.listMeals(), repo.listWeights()]);
      render();
    },
    rerender: () => render(),
    toast(message, kind = 'info') {
      const el = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
      toasts.append(el);
      setTimeout(() => el.remove(), 3500);
    },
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

  function scheduleSync() {
    if (!auth.hasAccess) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => ctx.syncNow().catch(() => {}), 2000);
  }

  function drawSyncBadge() {
    syncBadge.hidden = !auth.signedIn;
    syncBadge.className = `sync ${syncError ? 'bad' : auth.hasAccess ? 'ok' : 'off'}`;
    syncBadge.textContent = syncError ? '⚠' : auth.hasAccess ? '☁' : '○';
    syncBadge.title = syncError || (auth.hasAccess ? t('account.syncOn') : t('account.noAccess'));
  }

  function drawNav(active) {
    nav.replaceChildren(...Object.entries(ROUTES).map(([path, r]) => h('a', {
      href: '#' + path, class: path === active ? 'active' : '', 'aria-current': path === active ? 'page' : null,
    }, h('span', { 'aria-hidden': 'true' }, r.icon), h('span', {}, t(`nav.${r.nav}`)))));
  }

  let lastPath = null;
  function render() {
    const { path, query } = parseHash(win.location.hash);
    document.documentElement.lang = getLanguage();
    document.title = t('app.title');
    drawSyncBadge();
    if (!state.profile) {
      nav.hidden = true;
      renderWelcome(main, ctx);
      return;
    }
    nav.hidden = false;
    drawNav(path);
    ROUTES[path].render(main, ctx, query);
    if (path !== lastPath) {
      win.scrollTo?.(0, 0);
      lastPath = path;
    }
  }

  root.replaceChildren(
    h('header', { class: 'topbar' }, h('span', { class: 'brand' }, `🍎 ${t('app.title')}`), syncBadge),
    main, nav, toasts);

  return {
    scheduleSync,
    async start() {
      await repo.migrateLegacy();
      await ctx.reload();
      win.addEventListener('hashchange', render);
      win.addEventListener('online', scheduleSync);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(); });
      if (auth.hasAccess) ctx.syncNow().catch(() => {});
    },
  };
}
