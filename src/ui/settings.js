/* Settings: what the app does on this device. Account things (name, photo, password, two-factor, language, signing out everywhere,
   deleting the account) live on the Hub and are reached from the profile menu, so they are not repeated here. */
import { setTheme, systemTheme } from 'shared-style-lib/pebble';
import { version } from '../../package.json';
import { MIN_KCAL, PACES, maxWeeklyLoss } from '../core/goals.js';
import { formatNumber, getLanguage, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { setReminderEnabled } from '../services/reminder.js';
import { versionLine } from './changelog.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';
import { profileForm } from './profile-form.js';
import { THEME_KEY } from './theme.js';

const THEME_CHOICES = ['light', 'dark', 'system'];
const TARGETS = [
  { key: 'kcal', label: 'settings.calories', unit: 'kcal', step: '10' },
  { key: 'protein', label: 'nutrient.protein', unit: 'g', step: '1' },
  { key: 'carbs', label: 'nutrient.carbs', unit: 'g', step: '1' },
  { key: 'fat', label: 'nutrient.fat', unit: 'g', step: '1' },
];

const sexOf = (profile) => (profile.sex === 'male' ? 'male' : 'female');

/* The profile with `targets` set to what the user overrode (nothing left: no `targets` key at all). */
function withTargets(profile, targets) {
  const next = { ...profile };
  if (Object.keys(targets).length) next.targets = targets;
  else delete next.targets;
  return next;
}

/* The paces the weight allows (goals.js caps a week's loss at 1% of body weight). */
export function paceOptions(kg) {
  const cap = maxWeeklyLoss(kg) + 1e-9;
  const options = PACES.filter((p) => p <= cap);
  return options.length ? options : [PACES[0]];
}

/* The theme the user chose: 'light' or 'dark', or 'system' (the default: follows the device, nothing stored). */
export function themeChoice() {
  let stored = null;
  try { stored = localStorage.getItem(THEME_KEY); } catch { /* storage blocked */ }
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

function applyThemeChoice(choice) {
  if (choice === 'system') {
    try { localStorage.removeItem(THEME_KEY); } catch { /* ignore */ }
    setTheme(systemTheme());
  } else {
    setTheme(choice, { storageKey: THEME_KEY });
  }
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Saves the profile, reloads the data (so every figure on screen follows) and confirms it. */
async function saveProfile(ctx, next, message = t('settings.saved')) {
  await ctx.repo.saveProfile(next);
  await ctx.reload();
  ctx.toast(message);
}

/* An action from the page: a failure is shown as an error toast, never thrown into the event loop. */
const guarded = (ctx, fn) => async (...args) => {
  try {
    await fn(...args);
  } catch (e) {
    ctx.toast(e.message || t('error.network'), 'error');
  }
};

const cardHead = (id, text) => h('div', { class: 'pb-card__head' }, h('h2', { class: 'pb-card__title settings-card__title', id }, text));

/* One row of a card, as in the mockup: a label and a hint on the left, the control on the right. `error` sits under it. */
function setRow({ label, hint, control, forId, labelId, error }) {
  const text = h('span', { class: 'setting__label' }, label);
  return h('div', { class: 'setting-row' },
    h('div', { class: 'setting' },
      h('div', { class: 'setting__text' }, forId ? h('label', { for: forId, id: labelId }, text) : h('span', { id: labelId }, text), h('span', {}, hint)),
      control),
    error ?? null);
}

function targetsCard(ctx, plan) {
  const floor = MIN_KCAL[sexOf(ctx.state.profile)];
  const warn = h('div', { class: 'pb-alert pb-alert--warn', role: 'status', hidden: plan.target >= floor },
    icon('alert'), h('span', {}, t('settings.floorWarn', { min: formatNumber(floor) })));

  const rows = TARGETS.map(({ key, label, unit, step }) => {
    const id = `target-${key}`;
    const errorId = `${id}-error`;
    const error = h('p', { class: 'setting-error', id: errorId, role: 'alert', hidden: true });
    const input = h('input', {
      class: 'pb-input', id, type: 'number', inputmode: 'decimal', min: '1', step,
      value: key === 'kcal' ? plan.target : plan.macros[key],
      'aria-describedby': errorId,
    });
    const fail = (message) => { input.setAttribute('aria-invalid', 'true'); error.textContent = message; error.hidden = false; };
    const clear = () => { input.removeAttribute('aria-invalid'); error.textContent = ''; error.hidden = true; };

    if (key === 'kcal') {
      input.addEventListener('input', () => {
        const v = Number(input.value);
        warn.hidden = !(v > 0 && v < floor);
      });
    }
    input.addEventListener('change', guarded(ctx, async () => {
      const v = Number(input.value);
      if (!(v > 0)) { fail(t('settings.errPositive')); return; }
      clear();
      /* Only what differs from the suggestion is kept: a value equal to the suggestion clears the override. */
      const targets = { ...(ctx.state.profile.targets || {}) };
      const rounded = Math.round(v);
      if (rounded === plan.suggested[key]) delete targets[key];
      else targets[key] = rounded;
      await saveProfile(ctx, withTargets(ctx.state.profile, targets));
    }));

    return setRow({
      forId: id,
      label: t(label),
      hint: t('settings.suggested', { value: `${formatNumber(plan.suggested[key])} ${unit}` }),
      control: h('span', { class: 'target-input' }, input, h('span', { class: 'pb-note' }, unit)),
      error,
    });
  });

  const reset = h('button', {
    type: 'button', class: 'pb-btn pb-btn--ghost', disabled: !plan.custom,
    onclick: guarded(ctx, () => saveProfile(ctx, withTargets(ctx.state.profile, {}))),
  }, t('settings.reset'));

  return h('section', { class: 'pb-card settings-card', 'aria-labelledby': 'settings-targets' },
    cardHead('settings-targets', t('settings.targets')),
    rows,
    warn,
    h('div', { class: 'settings-card__foot' }, reset));
}

function goalCard(ctx, kg) {
  const { profile } = ctx.state;

  const goalError = h('p', { class: 'setting-error', id: 'set-goal-error', role: 'alert', hidden: true });
  const goal = h('input', {
    class: 'pb-input', id: 'set-goal', type: 'number', inputmode: 'decimal', min: '30', max: '400', step: '0.5',
    value: profile.goalWeightKg, 'aria-describedby': 'set-goal-error',
  });
  goal.addEventListener('change', guarded(ctx, async () => {
    const v = Number(goal.value);
    if (!(v >= 30 && v <= 400)) {
      goal.setAttribute('aria-invalid', 'true');
      goalError.textContent = t('profile.errGoal');
      goalError.hidden = false;
      return;
    }
    goal.removeAttribute('aria-invalid');
    goalError.hidden = true;
    await saveProfile(ctx, { ...ctx.state.profile, goalWeightKg: Math.round(v * 10) / 10 });
  }));

  const options = paceOptions(kg);
  const current = Number(profile.weeklyLossKg ?? 0.5);
  const pace = h('select', { class: 'pb-select', id: 'set-pace', value: String(options.includes(current) ? current : options[options.length - 1]) },
    ...options.map((p) => h('option', { value: String(p) }, t('profile.pace', { kg: formatNumber(p, 2) }))));
  pace.addEventListener('change', guarded(ctx, () => saveProfile(ctx, { ...ctx.state.profile, weeklyLossKg: Number(pace.value) })));

  return h('section', { class: 'pb-card settings-card', 'aria-labelledby': 'settings-goal' },
    cardHead('settings-goal', t('settings.goal')),
    setRow({ forId: 'set-goal', label: t('profile.goal'), hint: t('settings.goalHint'), control: goal, error: goalError }),
    setRow({ forId: 'set-pace', label: t('settings.weeklyPace'), hint: t('settings.paceCap', { max: formatNumber(maxWeeklyLoss(kg), 2) }), control: pace }));
}

/* The body details, collapsed by default: they set the maintenance, so the targets above follow them. */
function bodyCard(ctx, kg, today) {
  return h('details', { class: 'pb-card details-card' },
    h('summary', {},
      h('span', { class: 'details-card__title' }, h('span', { class: 'pb-card__title settings-card__title' }, t('settings.body'))),
      h('span', { class: 'pb-small pb-muted' }, t('settings.bodyHint'))),
    h('div', { class: 'details-card__body' },
      profileForm({
        initial: ctx.state.profile,
        body: true,
        currentKg: kg,
        today,
        submitLabel: t('common.save'),
        onSubmit: guarded(ctx, (answers) => saveProfile(ctx, { ...ctx.state.profile, ...answers })),
      })));
}

function preferencesCard(ctx) {
  const choice = themeChoice();
  const themeButtons = THEME_CHOICES.map((value) => h('button', {
    type: 'button', 'data-theme-choice': value, 'aria-pressed': String(value === choice),
    onclick: () => {
      applyThemeChoice(value);
      themeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === value)));
      ctx.setHeader?.({});
    },
  }, t(`settings.theme.${value === 'system' ? 'auto' : value}`)));
  const theme = h('div', { class: 'pb-seg setting-seg', role: 'group', 'aria-labelledby': 'settings-theme-label' }, ...themeButtons);

  const reminder = h('button', {
    type: 'button', class: 'pb-switch', role: 'switch', 'aria-checked': 'false', 'aria-labelledby': 'settings-reminder-label',
  });
  ctx.repo.getMeta('reminder').then((on) => reminder.setAttribute('aria-checked', String(Boolean(on)))).catch(() => {});
  reminder.addEventListener('click', guarded(ctx, async () => {
    const next = reminder.getAttribute('aria-checked') !== 'true';
    reminder.disabled = true;
    try {
      const result = await setReminderEnabled({ repo: ctx.repo, enabled: next, lang: getLanguage() });
      reminder.setAttribute('aria-checked', String(result.enabled));
      if (!result.enabled) ctx.toast(t('settings.reminderOff'));
      else if (result.permission === 'unsupported') ctx.toast(t('settings.notifUnsupported'));
      else if (result.permission === 'granted') ctx.toast(t('settings.reminderOn'));
      else ctx.toast(t('settings.notifDenied'), 'error');
    } finally {
      reminder.disabled = false;
    }
  }));

  return h('section', { class: 'pb-card settings-card', 'aria-labelledby': 'settings-preferences' },
    cardHead('settings-preferences', t('settings.preferences')),
    setRow({ label: t('settings.theme'), hint: t('settings.themeHint'), labelId: 'settings-theme-label', control: theme }),
    setRow({ label: t('settings.reminder'), hint: t('settings.reminderHint'), labelId: 'settings-reminder-label', control: reminder }),
    h('p', { class: 'pb-note setting-note' }, t('settings.reminderNote')));
}

function confirmWipe(ctx, trigger) {
  const wipe = guarded(ctx, async () => {
    ctx.closeSheet({ restore: false });
    await ctx.repo.clearAll();
    await ctx.reload();
    ctx.navigate('/');
  });
  ctx.openSheet(h('div', {},
    h('div', { class: 'pb-sheet__head' }, h('div', { class: 'pb-fill' }, h('h2', { class: 'pb-sheet__title' }, t('settings.wipe')))),
    h('p', { class: 'pb-small' }, t('settings.confirmWipe')),
    h('div', { class: 'pb-sheet__actions' },
      h('button', { type: 'button', class: 'pb-btn pb-btn--danger-solid pb-btn--block', onclick: wipe }, t('settings.wipeAction')),
      h('button', { type: 'button', class: 'pb-btn pb-btn--block', 'data-first': '', onclick: () => ctx.closeSheet() }, t('common.cancel')))),
  { trigger });
}

function dataCard(ctx, today) {
  const file = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async (e) => {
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
    },
  });
  return h('section', { class: 'pb-card pb-card--pad settings-card', 'aria-labelledby': 'settings-data' },
    cardHead('settings-data', t('settings.data')),
    h('p', { class: 'pb-note setting-note' }, t('settings.dataHelp')),
    h('div', { class: 'pb-btn-row setting-actions' },
      h('button', { type: 'button', class: 'pb-btn', onclick: guarded(ctx, async () => download(`food-tracking-${today}.json`, JSON.stringify(await ctx.repo.exportData(), null, 2))) }, t('settings.export')),
      h('button', { type: 'button', class: 'pb-btn', onclick: () => file.click() }, t('settings.import')),
      file,
      h('button', { type: 'button', class: 'pb-btn pb-btn--danger', onclick: (e) => confirmWipe(ctx, e.currentTarget) }, icon('trash'), h('span', {}, t('settings.wipe')))));
}

export function renderSettings(root, ctx) {
  const { state } = ctx;
  const today = ctx.today();
  const info = insights(state, today);
  const kg = info.weight ? info.weight.trendKg : state.profile.startWeightKg;
  ctx.setHeader?.({ status: t('settings.status') });

  replace(root,
    h('div', { class: 'view-grid view-grid--even' },
      h('div', { class: 'stack-5' }, targetsCard(ctx, info.plan), goalCard(ctx, kg), bodyCard(ctx, kg, today)),
      h('div', { class: 'stack-5' }, preferencesCard(ctx), dataCard(ctx, today))),
    h('p', { class: 'pb-note settings-foot' }, t('settings.foot')),
    h('p', { class: 'pb-note settings-foot' }, versionLine(version)));
}
