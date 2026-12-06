/* Weight: the trend (not the noise), the chart of weigh-ins and trend, the list of weigh-ins (to correct one) and the sheet to
   add one. The range and the list length stay on the screen: changing them redraws the screen in place, so focus stays put. */
import { isDayKey } from '../core/dates.js';
import { formatDate, formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { disposeCharts, weightChart } from './charts.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

const DASH = '–';
const MIN_KG = 25;
const MAX_KG = 400;
const PREVIEW = 6;

const kg = (value, digits = 1) => `${formatNumber(value, digits)} kg`;
/* A signed number with a true minus sign: −0.45, +1.2. Zero has no sign. */
const signed = (value, digits) => `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatNumber(Math.abs(value), digits)}`;
const period = (days) => t(days === 30 ? 'weight.range30' : 'weight.range84');
const parseKg = (text) => {
  const clean = String(text).trim().replace(',', '.');
  return clean === '' ? NaN : Number(clean);
};
const validKg = (value) => value >= MIN_KG && value <= MAX_KG;

/* Newest first. The repository already sorts by day and time; this keeps the list right whatever the order. */
const newestFirst = (weights) => [...weights].sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));
const isImported = (entry) => entry.source === 'withings';
/* What the repository deletes a weigh-in by: the day for a manual one, `withings:<id>` for an imported one. */
const deleteKey = (entry) => (isImported(entry) ? `withings:${entry.externalId}` : entry.date);

function stat(caption, value, unit) {
  return h('div', { class: 'pb-card pb-stat' },
    h('span', { class: 'pb-stat__cap' }, caption),
    h('span', { class: 'pb-stat__val' }, value, unit ? h('small', {}, unit) : null));
}

/* A field error, read by screen readers through role="alert" and linked to its input by aria-invalid. */
function setError(field, message, text) {
  message.hidden = !text;
  message.textContent = text || '';
  if (text) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');
}

export function renderWeight(root, ctx, query = {}) {
  let range = Number(query.range) === 84 ? 84 : 30;
  let showAll = false;

  async function remove(entry) {
    try {
      await ctx.repo.deleteWeight(deleteKey(entry));
    } catch {
      ctx.toast(t('weight.deleteFailed'), 'error');
      return;
    }
    await ctx.reload();
    ctx.toast(t('weight.deleted'), 'info', { undo: () => restore(entry) });
    document.querySelector('[data-role="add-weigh"]')?.focus();
  }

  async function restore(entry) {
    try {
      await ctx.repo.restoreWeight(entry);
    } catch {
      ctx.toast(t('weight.undoFailed'), 'error');
      return;
    }
    await ctx.reload();
  }

  function row(entry) {
    const imported = isImported(entry);
    const when = formatDate(entry.date, { weekday: 'short', day: 'numeric', month: 'short' }) + (entry.time ? ` · ${entry.time}` : '');
    return h('div', { class: 'entry' },
      h('div', { class: 'entry__main' }, h('b', {}, kg(entry.kg)), h('span', {}, when)),
      h('span', { class: `pb-tag ${imported ? 'pb-tag--accent' : 'pb-tag--flat'}` }, imported ? t('weight.sourceWithings') : t('weight.sourceManual')),
      h('button', {
        type: 'button',
        class: 'pb-btn pb-btn--icon pb-btn--sm pb-btn--ghost',
        'aria-label': t('weight.deleteOf', { date: formatDate(entry.date, { day: 'numeric', month: 'short' }) }),
        onclick: () => remove(entry),
      }, icon('trash')));
  }

  /* The sheet to add a weigh-in: prefilled with the latest one, Enter saves, focus goes back to the Add button. */
  function openWeighIn(trigger) {
    const today = ctx.today();
    const latest = insights(ctx.state, today).weight?.latestKg ?? ctx.state.profile.startWeightKg;
    const kgInput = h('input', {
      class: 'pb-input', id: 'wkg', inputmode: 'decimal', autocomplete: 'off', value: formatNumber(latest, 1),
      'aria-describedby': 'wkg-e', 'data-first': true,
    });
    const kgError = h('p', { class: 'err', id: 'wkg-e', role: 'alert', hidden: true });
    const dateInput = h('input', { class: 'pb-input', id: 'wdate', type: 'date', max: today, value: today, 'aria-describedby': 'wdate-e' });
    const dateError = h('p', { class: 'err', id: 'wdate-e', role: 'alert', hidden: true });

    async function save() {
      const value = parseKg(kgInput.value);
      const day = dateInput.value;
      const dayOk = isDayKey(day) && day <= today;
      setError(kgInput, kgError, validKg(value) ? '' : t('weight.invalid'));
      setError(dateInput, dateError, dayOk ? '' : t('weight.dateInvalid'));
      if (!validKg(value)) {
        kgInput.focus();
        return;
      }
      if (!dayOk) {
        dateInput.focus();
        return;
      }
      try {
        await ctx.repo.saveWeight(day, value);
      } catch {
        ctx.toast(t('weight.saveFailed'), 'error');
        return;
      }
      /* The Add button is replaced by the reload, so focus goes to the new one afterwards. */
      ctx.closeSheet({ restore: false });
      await ctx.reload();
      ctx.toast(t('weight.savedKg', { kg: formatNumber(value, 1) }));
      document.querySelector('[data-role="add-weigh"]')?.focus();
    }

    const form = h('form', { class: 'stack-5', novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } },
      h('div', {}, h('label', { class: 'pb-label', for: 'wkg' }, t('weight.kg')), kgInput, kgError),
      h('div', {}, h('label', { class: 'pb-label', for: 'wdate' }, t('weight.date')), dateInput, dateError),
      h('div', { class: 'pb-sheet__actions' },
        h('button', { type: 'submit', class: 'pb-btn pb-btn--primary pb-btn--block pb-btn--lg' }, icon('check'), t('weight.saveWeighIn'))));
    const head = h('div', { class: 'pb-sheet__head' },
      h('div', { class: 'pb-fill' }, h('h2', { class: 'pb-sheet__title' }, t('weight.addTitle'), h('small', {}, t('weight.manualSub')))));
    ctx.openSheet(h('div', {}, head, form), { trigger });
  }

  const paint = (focusSelector) => {
    disposeCharts();
    const today = ctx.today();
    const info = insights(ctx.state, today);
    const w = info.weight;
    const { profile, weights } = ctx.state;
    const goal = profile.goalWeightKg;
    const rate = w ? w.ratePerWeek : null;
    const signedIn = Boolean(ctx.auth?.signedIn);
    const connected = Boolean(ctx.state.connections?.withings?.connected);

    ctx.setHeader({
      status: w
        ? (rate === null
          ? t('weight.statusTrend', { trend: formatNumber(w.trendKg, 1) })
          : t('weight.status', { trend: formatNumber(w.trendKg, 1), pace: signed(rate, 2), week: t('weight.week') }))
        : '',
    });

    const notice = signedIn && connected ? null : h('div', { class: 'pb-alert pb-alert--info' },
      icon('info'),
      h('span', {}, signedIn ? t('weight.alertNoWithings') : t('weight.alertSignedOut')),
      h('button', { type: 'button', class: 'pb-btn pb-btn--sm', onclick: () => ctx.navigate('/connections') },
        signedIn ? t('weight.connect') : t('weight.seeOptions')));

    const since = w ? Math.round((w.trendKg - w.startKg) * 10) / 10 : null;
    const goalValue = !w ? DASH : w.reached ? t('weight.reachedShort') : w.eta ? formatDate(w.eta, { month: 'short', year: 'numeric' }) : DASH;
    const stats = h('div', { class: 'pb-grid pb-stats stat-strip' },
      stat(t('weight.trend'), w ? formatNumber(w.trendKg, 1) : DASH, w ? 'kg' : null),
      stat(t('weight.statSince'), since === null ? DASH : signed(since, 1), since === null ? null : 'kg'),
      stat(t('weight.pace'), rate === null ? DASH : signed(rate, 2), rate === null ? null : `kg/${t('weight.week')}`),
      stat(t('weight.statGoal', { kg: formatNumber(goal, 1) }), goalValue, null));

    /* The goal bar: how far the trend has come from the start weight toward the goal. */
    const pct = w ? Math.round(w.progress * 100) : 0;
    const progressCard = w ? h('section', { class: 'pb-card pb-card--pad' },
      h('div', { class: 'pb-chart-head' }, h('strong', {}, t('weight.progress', { pct })), h('span', { class: 'pb-note' }, `${kg(w.startKg)} → ${kg(goal)}`)),
      h('div', { class: 'pb-meter', role: 'img', 'aria-label': t('weight.progress', { pct }) }, h('i', { style: `transform:scaleX(${w.progress})` })),
      w.reached ? h('div', { class: 'pb-alert pb-alert--ok', role: 'status' }, icon('check'), h('span', {}, t('weight.reached'))) : null) : null;

    const rangeButton = (days) => h('button', {
      type: 'button',
      'data-range': String(days),
      'aria-pressed': String(range === days),
      onclick: () => { range = days; paint(`[data-range="${days}"]`); },
    }, t(days === 30 ? 'weight.range30' : 'weight.range84'));
    const chartCard = h('section', { class: 'pb-card pb-card--pad', 'aria-labelledby': 'wc-t' },
      h('div', { class: 'pb-chart-head' },
        h('h2', { class: 'pb-card__title', id: 'wc-t' }, t('weight.trendTitle')),
        h('div', { class: 'pb-seg', role: 'group', 'aria-label': t('weight.range') }, rangeButton(30), rangeButton(84))),
      w
        ? weightChart({
          points: info.series, goalKg: goal, days: range, today,
          label: t('weight.chartLabel', { period: period(range), trend: formatNumber(w.trendKg, 1), count: weights.length }),
        })
        : h('p', { class: 'pb-note weight-empty' }, t('weight.none')),
      w ? h('div', { class: 'legend' },
        h('span', {}, h('i', { class: 'l-raw' }), t('weight.legendRaw')),
        h('span', {}, h('i', { class: 'l-tr' }), t('weight.trend')),
        h('span', {}, h('i', { class: 'l-goal' }), t('weight.legendGoal', { kg: formatNumber(goal, 1) }))) : null,
      w ? h('p', { class: 'pb-note chart-note' }, t('weight.trendHelp')) : null);

    const list = newestFirst(weights);
    const shown = showAll ? list : list.slice(0, PREVIEW);
    const weighInsCard = h('section', { class: 'pb-card', 'aria-labelledby': 'wl-t' },
      h('div', { class: 'pb-card__head' },
        h('h2', { class: 'pb-card__title', id: 'wl-t' }, t('weight.weighIns')),
        h('span', { class: 'pb-fill' }),
        h('button', {
          type: 'button', class: 'pb-btn pb-btn--primary pb-btn--sm', 'data-role': 'add-weigh',
          onclick: (e) => openWeighIn(e.currentTarget),
        }, icon('plus'), h('span', {}, t('common.add')))),
      list.length ? shown.map(row) : h('p', { class: 'pb-note weight-empty' }, t('weight.noneList')),
      list.length > PREVIEW
        ? h('div', { class: 'weight-more' }, h('button', {
          type: 'button', class: 'pb-btn pb-btn--ghost pb-btn--block', 'data-role': 'show-all',
          onclick: () => { showAll = !showAll; paint('[data-role="show-all"]'); },
        }, showAll ? t('weight.showFewer') : t('weight.showAll', { count: list.length })))
        : null);

    replace(root, h('div', { class: 'stack-5' },
      notice,
      stats,
      progressCard,
      h('div', { class: 'view-grid view-grid--2' }, chartCard, weighInsCard)));

    if (focusSelector) root.querySelector(focusSelector)?.focus({ preventScroll: true });
  };

  paint();
}
