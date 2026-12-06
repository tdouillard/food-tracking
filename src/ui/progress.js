/* Progress: how the last days went, the streaks, and the badges earned so far. */
import { lastDays } from '../core/dates.js';
import { formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { bestStreak, isOnTarget, onTargetDays } from '../core/motivation.js';
import { round } from '../core/nutrition.js';
import { calorieBars } from './charts.js';
import { h, replace } from './dom.js';

function stat(label, value) {
  return h('div', { class: 'stat' }, h('strong', {}, value), h('span', { class: 'muted' }, label));
}

export function renderProgress(root, ctx, query) {
  const today = ctx.today();
  const range = query.range === '30' ? 30 : 7;
  const info = insights(ctx.state, today);
  const target = info.plan.target;

  const days = lastDays(today, range);
  const bars = days.map((day) => {
    const kcal = info.byDay[day] || 0;
    const state = !kcal ? 'none' : isOnTarget(kcal, target) ? 'on' : kcal > target ? 'over' : 'under';
    return { day, kcal, state };
  });
  const logged = bars.filter((b) => b.kcal > 0);
  const average = logged.length ? logged.reduce((s, b) => s + b.kcal, 0) / logged.length : 0;
  const onTarget = bars.filter((b) => b.state === 'on').length;

  const tab = (value, label) => h('a', { class: `tab${range === value ? ' active' : ''}`, href: `#/progress?range=${value}`, 'aria-current': range === value ? 'true' : null }, label);

  const earned = info.badges.filter((b) => b.earned).length;

  replace(root, 
    h('h1', {}, t('nav.progress')),
    h('div', { class: 'tabs' }, tab(7, t('progress.days7')), tab(30, t('progress.days30'))),

    h('section', { class: 'card' },
      calorieBars({ bars, target }),
      h('div', { class: 'legend' },
        h('span', { class: 'key on' }, t('progress.onTarget')), h('span', { class: 'key over' }, t('progress.over')), h('span', { class: 'key under' }, t('progress.under'))),
      h('div', { class: 'stats' },
        stat(t('progress.average'), logged.length ? `${formatNumber(round(average))} kcal` : '–'),
        stat(t('progress.daysOnTarget'), `${onTarget}/${range}`),
        stat(t('progress.daysLogged'), `${logged.length}/${range}`)),
      h('p', { class: 'muted small' }, t('progress.rule', { target: formatNumber(target) }))),

    h('section', { class: 'card' },
      h('h2', {}, t('progress.streaks')),
      h('div', { class: 'stats' },
        stat(t('progress.currentStreak'), t('progress.nDays', { days: info.streak })),
        stat(t('progress.bestStreak'), t('progress.nDays', { days: bestStreak(Object.keys(info.byDay)) })),
        stat(t('progress.bestOnTarget'), t('progress.nDays', { days: bestStreak(onTargetDays(info.byDay, target)) })))),

    h('section', { class: 'card' },
      h('h2', {}, t('progress.badges'), h('span', { class: 'muted' }, ` ${earned}/${info.badges.length}`)),
      h('ul', { class: 'badges' }, ...info.badges.map((b) => h('li', { class: `badge${b.earned ? ' earned' : ''}`, title: t(`badge.${b.id}.hint`) },
        h('span', { class: 'badge-icon', 'aria-hidden': 'true' }, b.icon),
        h('strong', {}, t(`badge.${b.id}`)),
        h('span', { class: 'muted small' }, t(`badge.${b.id}.hint`)))))));
}
