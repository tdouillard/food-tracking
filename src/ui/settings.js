/* Settings: profile and goal, language and theme, the Hub account (sync), and backup of the data. */
import { LANGUAGES, getLanguage, saveLanguage, t } from '../core/i18n.js';
import { h, replace } from './dom.js';
import { profileForm } from './profile-form.js';
import { insights } from '../core/insights.js';

const THEME_KEY = 'food-tracking.theme';

export const getTheme = () => { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } };

export function applyTheme(theme = getTheme()) {
  if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function accountSection(ctx) {
  const { auth } = ctx;
  const body = [];

  if (!auth.signedIn) {
    body.push(h('p', { class: 'muted' }, t('account.signedOutHelp')));
    body.push(auth.ssoEnabled
      ? h('button', { class: 'btn', onclick: () => auth.signIn().catch((e) => ctx.toast(e.message, 'error')) }, t('account.signIn'))
      : h('p', { class: 'notice' }, t('account.notConfigured')));
  } else {
    body.push(h('p', {}, t('account.signedInAs', { name: auth.displayName })));
    if (!auth.hasAccess) body.push(h('p', { class: 'notice' }, t('account.noAccess')));
    else {
      const status = h('p', { class: 'muted small' }, '');
      ctx.sync.lastSync().then((at) => { status.textContent = at ? t('account.lastSync', { when: new Date(at).toLocaleString(getLanguage()) }) : t('account.neverSynced'); });
      body.push(status);
      body.push(h('button', { class: 'btn', onclick: async (e) => {
        e.target.disabled = true;
        try {
          const r = await ctx.syncNow();
          ctx.toast(t('account.synced', { pulled: r.pulled, pushed: r.pushed }));
        } catch (err) {
          ctx.toast(err.message || t('account.syncFailed'), 'error');
        } finally {
          e.target.disabled = false;
        }
      } }, t('account.syncNow')));
    }
    body.push(h('button', { class: 'btn ghost', onclick: async () => { await auth.signOut(); ctx.rerender(); } }, t('account.signOut')));
  }
  body.push(h('a', { class: 'link', href: auth.hubUrl, rel: 'noopener' }, `← ${t('account.hub')}`));
  return h('section', { class: 'card' }, h('h2', {}, t('account.title')), ...body);
}

export function renderSettings(root, ctx) {
  const { state } = ctx;
  const info = insights(state, ctx.today());
  const currentKg = info.weight ? info.weight.trendKg : state.profile.startWeightKg;

  const lang = h('select', { value: getLanguage(), 'aria-label': t('settings.language'), onchange: (e) => { saveLanguage(e.target.value); ctx.rerender(); } },
    ...Object.keys(LANGUAGES).map((code) => h('option', { value: code }, code === 'fr' ? 'Français' : 'English')));
  const theme = h('select', { value: getTheme(), 'aria-label': t('settings.theme'), onchange: (e) => { localStorage.setItem(THEME_KEY, e.target.value); applyTheme(); } },
    ...['auto', 'light', 'dark'].map((v) => h('option', { value: v }, t(`settings.theme.${v}`))));

  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const [picked] = e.target.files;
    if (!picked) return;
    try {
      const count = await ctx.repo.importData(JSON.parse(await picked.text()));
      await ctx.reload();
      ctx.toast(t('settings.imported', { count }));
    } catch {
      ctx.toast(t('settings.importFailed'), 'error');
    }
    e.target.value = '';
  } });

  replace(root, 
    h('h1', {}, t('nav.settings')),
    h('section', { class: 'card' }, h('h2', {}, t('settings.profile')),
      profileForm({
        initial: state.profile,
        withWeight: false,
        currentKg,
        today: ctx.today(),
        submitLabel: t('common.save'),
        onSubmit: async (profile) => {
          await ctx.repo.saveProfile({ ...state.profile, ...profile });
          await ctx.reload();
          ctx.toast(t('settings.saved'));
        },
      })),
    h('section', { class: 'card' }, h('h2', {}, t('settings.appearance')),
      h('label', { class: 'field' }, t('settings.language'), lang),
      h('label', { class: 'field' }, t('settings.theme'), theme)),
    accountSection(ctx),
    h('section', { class: 'card' }, h('h2', {}, t('settings.data')),
      h('p', { class: 'muted small' }, t('settings.dataHelp')),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost', onclick: async () => download(`food-tracking-${ctx.today()}.json`, JSON.stringify(await ctx.repo.exportData(), null, 2)) }, t('settings.export')),
        h('button', { class: 'btn ghost', onclick: () => file.click() }, t('settings.import')),
        file,
        h('button', { class: 'btn danger', onclick: async () => {
          if (!window.confirm(t('settings.confirmWipe'))) return;
          await ctx.repo.clearAll();
          await ctx.reload();
          ctx.navigate('/');
        } }, t('settings.wipe')))),
    h('p', { class: 'muted small center' }, t('settings.foot')));
}
