/* Connections: the services that feed the app. Withings (the scale) is the one that works today; the others are listed as coming soon.
   The state (not connected, connecting, connected) is ctx.state.connections, loaded by app.js and by the actions here. Every
   network call goes through ctx.connections (services/connections.js); the browser never sees a token. */
import { formatNumber, getLanguage, t } from '../core/i18n.js';
import { syncIsDue } from '../core/withings.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

/* Services listed as coming soon: name, hue of the app icon, initials. */
const SOON = [['Garmin Connect', 205, 'Ga'], ['Apple Health', 350, 'Ah'], ['Google Fit', 140, 'Gf']];

/* ctx.state -> the last-sync value an automatic sync already ran for (so a failing sync is not retried on every render). */
const autoSyncedFor = new WeakMap();

/* 'connected' | 'connecting' (loading, or a connection in progress) | 'off' */
export function connectionStatus(state) {
  if (state.connectionsBusy === 'connect' || state.connections === undefined) return 'connecting';
  return state.connections?.withings?.connected ? 'connected' : 'off';
}

const setBusy = (ctx, value) => { ctx.state.connectionsBusy = value; };

/* Reads the connection state from the server into ctx.state. Errors are kept for the screen to show. */
async function loadStatus(ctx) {
  try {
    ctx.state.connections = await ctx.connections.status();
    ctx.state.connectionsError = '';
  } catch (e) {
    ctx.state.connections = null;
    ctx.state.connectionsError = e.message;
  }
}

/* A failing optional call (the pull after a sync) must not hide the result of the main one. */
async function quietly(fn) {
  try {
    return await fn?.();
  } catch {
    return undefined;
  }
}

/* Imports the weigh-ins Withings has since the last sync, then pulls them onto this device. */
async function runSync(ctx, { automatic = false } = {}) {
  setBusy(ctx, 'sync');
  ctx.rerender();
  try {
    const { imported = 0 } = await ctx.connections.syncWithings();
    await quietly(ctx.syncNow);
    await loadStatus(ctx);
    if (!automatic) ctx.toast(imported ? t('connections.synced', { count: formatNumber(imported) }) : t('connections.syncedNone'));
  } catch (e) {
    ctx.state.connectionsError = e.message;
    if (!automatic) ctx.toast(t('connections.syncFailed'), 'error');
  } finally {
    setBusy(ctx, null);
  }
  await ctx.reload();
}

/* When the screen opens and the last sync is over a day old (or never), sync once for this value of lastSyncAt. */
function maybeAutoSync(ctx) {
  const withings = ctx.state.connections?.withings;
  if (!ctx.connections || !withings?.connected || ctx.state.connectionsBusy) return;
  if (!syncIsDue(withings.lastSyncAt)) return;
  const key = withings.lastSyncAt ?? '';
  if (autoSyncedFor.get(ctx.state) === key) return;
  autoSyncedFor.set(ctx.state, key);
  Promise.resolve().then(() => runSync(ctx, { automatic: true })).catch(() => {});
}

/* Consent: what Food Tracking will read, and the Allow / Cancel buttons. */
function openConsent(ctx, trigger) {
  const scope = (text) => h('li', {}, icon('check'), h('span', {}, text));
  ctx.openSheet(h('div', {},
    h('div', { class: 'pb-sheet__head' },
      h('span', { class: 'provider__logo', 'aria-hidden': 'true' }, 'W'),
      h('div', { class: 'pb-fill' }, h('h2', { class: 'pb-sheet__title', 'data-first': '', tabindex: '-1' }, t('connections.consentTitle'), h('small', {}, t('connections.consentSub'))))),
    h('ul', { class: 'scopes' }, scope(t('connections.consentWeight')), scope(t('connections.consentBody'))),
    h('p', { class: 'pb-note consent-note' }, t('connections.consentNote')),
    h('div', { class: 'pb-sheet__actions' },
      h('button', { type: 'button', class: 'pb-btn pb-btn--primary pb-btn--block', onclick: () => runConnect(ctx) }, icon('link'), h('span', {}, t('connections.allow'))),
      h('button', { type: 'button', class: 'pb-btn pb-btn--block', onclick: () => ctx.closeSheet() }, t('common.cancel')))),
  { trigger });
}

/* Asks the server for the Withings consent page, then leaves for it. It comes back to #/connections?withings=ok|error. */
async function runConnect(ctx) {
  ctx.closeSheet();
  setBusy(ctx, 'connect');
  ctx.state.connectionsError = '';
  ctx.rerender();
  try {
    const url = await ctx.connections.connectWithings();
    (ctx.win ?? globalThis.window).location.assign(url);
  } catch (e) {
    setBusy(ctx, null);
    ctx.state.connectionsError = e.message;
    ctx.toast(t('connections.connectFailed'), 'error');
    ctx.rerender();
  }
}

/* Disconnect confirmation. The weigh-ins already imported stay in the app. */
function openDisconnect(ctx, trigger) {
  const count = formatNumber(ctx.state.connections?.withings?.importedCount ?? 0);
  ctx.openSheet(h('div', {},
    h('div', { class: 'pb-sheet__head' }, h('div', { class: 'pb-fill' }, h('h2', { class: 'pb-sheet__title', 'data-first': '', tabindex: '-1' }, t('connections.disconnectTitle')))),
    h('p', { class: 'pb-small' }, t('connections.disconnectText', { count })),
    h('div', { class: 'pb-sheet__actions' },
      h('button', { type: 'button', class: 'pb-btn pb-btn--danger-solid pb-btn--block', onclick: () => runDisconnect(ctx) }, t('connections.confirmDisconnect')),
      h('button', { type: 'button', class: 'pb-btn pb-btn--block', onclick: () => ctx.closeSheet() }, t('connections.keepConnected')))),
  { trigger });
}

async function runDisconnect(ctx) {
  ctx.closeSheet({ restore: false });
  setBusy(ctx, 'disconnect');
  ctx.rerender();
  try {
    await ctx.connections.disconnectWithings();
    await loadStatus(ctx);
    ctx.toast(t('connections.disconnected'));
  } catch (e) {
    ctx.state.connectionsError = e.message;
    ctx.toast(t('connections.error', { message: e.message }), 'error');
  } finally {
    setBusy(ctx, null);
  }
  ctx.rerender();
}

const kv = (value, label) => h('div', {}, h('span', { class: 'kv-grid__v' }, value), h('span', {}, label));

function formatDateTime(iso) {
  if (!iso || Number.isNaN(Date.parse(iso))) return t('connections.never');
  return new Date(iso).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
}

function connectedBody(ctx, withings) {
  const busy = Boolean(ctx.state.connectionsBusy);
  const syncing = ctx.state.connectionsBusy === 'sync';
  const scope = (text) => h('li', {}, icon('check'), h('span', {}, text));
  return h('div', { class: 'pb-stack' },
    h('div', { class: 'kv-grid' },
      kv(formatDateTime(withings.lastSyncAt), t('connections.lastSync')),
      kv(formatNumber(withings.importedCount), t('connections.imported'))),
    h('div', {},
      h('p', { class: 'pb-eyebrow' }, t('connections.shared')),
      h('ul', { class: 'scopes' }, scope(t('connections.scopeWeight')), scope(t('connections.scopeBody')))),
    h('div', { class: 'pb-btn-row' },
      h('button', { type: 'button', class: 'pb-btn pb-btn--primary', disabled: busy, 'aria-busy': syncing ? 'true' : undefined, onclick: () => runSync(ctx) },
        syncing ? h('span', { class: 'pb-spinner', 'aria-hidden': 'true' }) : icon('refresh'),
        h('span', {}, syncing ? t('connections.syncing') : t('connections.syncNow'))),
      h('button', { type: 'button', class: 'pb-btn pb-btn--danger', disabled: busy, onclick: (e) => openDisconnect(ctx, e.currentTarget) },
        icon('power'), h('span', {}, t('connections.disconnect')))));
}

function connectingBody() {
  return h('div', { class: 'pb-stack', role: 'status', 'aria-live': 'polite' },
    h('p', { class: 'pb-small' }, t('connections.connecting')),
    h('div', { class: 'skeleton skeleton--wide' }),
    h('div', { class: 'skeleton skeleton--short' }));
}

function offBody(ctx, ready) {
  const { auth } = ctx;
  return h('div', { class: 'pb-stack' },
    h('p', { class: 'pb-small pb-muted' }, t('connections.withingsText')),
    h('button', {
      type: 'button', class: 'pb-btn pb-btn--primary pb-btn--block',
      disabled: !ready || Boolean(ctx.state.connectionsBusy),
      onclick: (e) => openConsent(ctx, e.currentTarget),
    }, icon('link'), h('span', {}, t('connections.connect'))),
    auth.signedIn ? null : h('p', { class: 'pb-note' }, t('connections.signInToConnect')));
}

const PILL = {
  connected: { cls: 'pb-status--on', dot: '', text: 'connections.statusOn' },
  connecting: { cls: 'pb-status--warn', dot: ' pb-dot--warn', text: 'connections.statusConnecting' },
  off: { cls: 'pb-status--off', dot: ' pb-dot--off', text: 'connections.statusOff' },
};

function withingsCard(ctx, status, ready) {
  const pill = PILL[status];
  const body = status === 'connected' ? connectedBody(ctx, ctx.state.connections.withings)
    : status === 'connecting' ? connectingBody()
      : offBody(ctx, ready);
  return h('section', { class: 'pb-card provider', 'aria-labelledby': 'withings-title' },
    h('div', { class: 'provider__head' },
      h('span', { class: 'provider__logo', 'aria-hidden': 'true' }, 'W'),
      h('div', { class: 'pb-fill' },
        h('h2', { class: 'pb-card__title settings-card__title', id: 'withings-title' }, 'Withings'),
        h('p', { class: 'pb-note' }, t('connections.withingsDevices'))),
      h('span', { class: `pb-status ${pill.cls}` }, h('span', { class: `pb-dot${pill.dot}`, 'aria-hidden': 'true' }), t(pill.text))),
    body,
    ctx.state.connectionsError
      ? h('p', { class: 'pb-alert pb-alert--bad', role: 'alert' }, icon('alert'), h('span', {}, t('connections.error', { message: ctx.state.connectionsError })))
      : null);
}

function soonRow(name, hue, initials) {
  const badge = h('span', { class: 'pb-appicon', 'aria-hidden': 'true' }, initials);
  badge.style.setProperty('--h', String(hue));
  return h('div', { class: 'pb-row-btn soon-row' },
    badge,
    h('span', { class: 'pb-row-btn__main' }, h('span', { class: 'pb-row-btn__name' }, name), h('span', { class: 'pb-row-btn__meta' }, t('connections.soonMeta'))),
    h('span', { class: 'pb-tag pb-tag--flat' }, t('connections.soon')));
}

function latestText(weights = []) {
  const last = weights[weights.length - 1];
  if (!last) return t('connections.noWeighIn');
  return t('connections.latest', {
    kg: formatNumber(last.kg, 1),
    source: last.source === 'withings' ? t('connections.fromWithings') : t('connections.entered'),
  });
}

export function renderConnections(root, ctx) {
  const { auth, state } = ctx;
  const ready = Boolean(ctx.connections) && auth.signedIn && auth.hasAccess;
  const status = connectionStatus(state);
  ctx.setHeader?.({ status: status === 'connected' ? t('connections.headerOn') : t('connections.headerOff') });
  maybeAutoSync(ctx);

  /* Not signed in: the screen is still there, and Connect is disabled (the service needs the Hub account). */
  const localAlert = auth.signedIn ? null
    : h('div', { class: 'pb-alert pb-alert--info connections-alert' }, icon('info'), h('span', {}, t('connections.localOnly')),
      auth.ssoEnabled
        ? h('button', { type: 'button', class: 'pb-btn pb-btn--sm pb-btn--primary', onclick: () => auth.signIn().catch((e) => ctx.toast(e.message, 'error')) }, t('menu.signIn'))
        : null);

  replace(root,
    localAlert,
    h('div', { class: 'view-grid view-grid--even' },
      withingsCard(ctx, status, ready),
      h('div', { class: 'stack-5' },
        h('div', { class: 'pb-list', 'aria-label': t('connections.more') }, ...SOON.map(([name, hue, initials]) => soonRow(name, hue, initials))),
        h('p', { class: 'pb-note' }, latestText(state.weights)))));
}
