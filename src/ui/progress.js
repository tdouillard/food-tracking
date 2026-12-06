/* Progress: the calories of the last days against the target, the logging streak, and the badges earned so far.
   The range is kept on the screen: changing it redraws the screen in place, so focus stays put. */
import { lastDays } from '../core/dates.js';
import { formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { isOnTarget } from '../core/motivation.js';
import { mealNutrition, round } from '../core/nutrition.js';
import { calorieBars, disposeCharts } from './charts.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

const DASH = '–';

function stat(caption, value, unit) {
  return h('div', { class: 'pb-card pb-stat' },
    h('span', { class: 'pb-stat__cap' }, caption),
    h('span', { class: 'pb-stat__val' }, value, unit ? h('small', {}, unit) : null));
}

const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);

export function renderProgress(root, ctx, query = {}) {
  let range = Number(query.range) === 30 ? 30 : 7;

  const paint = (focusSelector) => {
    disposeCharts();
    const today = ctx.today();
    const info = insights(ctx.state, today);
    const target = info.plan.target;

    const bars = lastDays(today, range).map((day) => ({ day, kcal: info.byDay[day] || 0 }));
    const logged = bars.filter((b) => b.kcal > 0);
    const onTarget = logged.filter((b) => isOnTarget(b.kcal, target)).length;
    const proteinByDay = {};
    for (const meal of ctx.state.meals) proteinByDay[meal.day] = (proteinByDay[meal.day] || 0) + mealNutrition(meal).protein;
    const averageKcal = mean(logged.map((b) => b.kcal));
    const averageProtein = mean(logged.map((b) => proteinByDay[b.day] || 0));
    const hasLogs = logged.length > 0;
    const earned = info.badges.filter((b) => b.earned).length;

    ctx.setHeader({ status: t('progress.lastDays', { days: range }) });

    const stats = h('div', { class: 'pb-grid pb-stats stat-strip' },
      stat(t('progress.average'), hasLogs ? formatNumber(round(averageKcal)) : DASH, hasLogs ? 'kcal' : null),
      stat(t('progress.onTarget'), String(onTarget), t('progress.ofDays', { days: range })),
      stat(t('progress.loggingStreak'), String(info.streak), t('progress.unitDays')),
      stat(t('progress.avgProtein'), hasLogs ? formatNumber(round(averageProtein)) : DASH, hasLogs ? 'g' : null));

    const rangeButton = (days) => h('button', {
      type: 'button',
      'data-range': String(days),
      'aria-pressed': String(range === days),
      onclick: () => { range = days; paint(`[data-range="${days}"]`); },
    }, t(days === 7 ? 'progress.days7' : 'progress.days30'));
    const chartCard = h('section', { class: 'pb-card pb-card--pad', 'aria-labelledby': 'pc-t' },
      h('div', { class: 'pb-chart-head' },
        h('h2', { class: 'pb-card__title', id: 'pc-t' }, t('progress.caloriesPerDay')),
        h('div', { class: 'pb-seg', role: 'group', 'aria-label': t('progress.range') }, rangeButton(7), rangeButton(30))),
      calorieBars({
        bars, target,
        label: t('progress.chartLabel', { days: range, target: formatNumber(target), on: onTarget }),
      }),
      h('div', { class: 'legend' },
        h('span', {}, h('i', { class: 'l-on' }), t('progress.onTarget')),
        h('span', {}, h('i', { class: 'l-off' }), t('progress.outside')),
        h('span', {}, h('i', { class: 'l-goal' }), t('progress.targetLegend', { kcal: formatNumber(target) }))),
      h('p', { class: 'pb-note chart-note' }, t('progress.rule', { target: formatNumber(target) })));

    const badgeItem = (badge) => h('div', { class: `badge-item${badge.earned ? '' : ' is-locked'}` },
      h('span', { class: 'pb-devicon', 'aria-hidden': 'true' }, icon(badge.earned ? 'flame' : 'clock')),
      h('div', {},
        h('b', {}, t(`badge.${badge.id}`)),
        h('span', { class: 'sub' }, badge.earned ? t('progress.earned') : t('progress.locked', { how: t(`badge.${badge.id}.hint`) }))));
    const badgesCard = h('section', { 'aria-labelledby': 'bd-t' },
      h('div', { class: 'pb-chart-head' },
        h('h2', { class: 'pb-card__title', id: 'bd-t' }, t('progress.badges')),
        h('span', { class: 'pb-note' }, t('progress.badgesEarned', { earned, total: info.badges.length }))),
      h('div', { class: 'pb-grid badge-grid' }, ...info.badges.map(badgeItem)));

    replace(root, h('div', { class: 'stack-5' }, stats, chartCard, badgesCard));

    if (focusSelector) root.querySelector(focusSelector)?.focus({ preventScroll: true });
  };

  paint();
}
