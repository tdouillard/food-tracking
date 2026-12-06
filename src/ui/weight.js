/* Weight: log a weigh-in, see the trend (not the noise), and when the goal will be reached at the current pace. */
import { isDayKey } from '../core/dates.js';
import { formatDate, formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { weightChart } from './charts.js';
import { h, replace } from './dom.js';

const kg = (value, digits = 1) => `${formatNumber(value, digits)} kg`;

function stat(label, value) {
  return h('div', { class: 'stat' }, h('strong', {}, value), h('span', { class: 'muted' }, label));
}

export function renderWeight(root, ctx) {
  const { state } = ctx;
  const today = ctx.today();
  const info = insights(state, today);
  const w = info.weight;

  const input = h('input', { type: 'number', step: '0.1', min: '25', max: '400', inputmode: 'decimal', required: true, 'aria-label': t('weight.kg'), value: state.weights.length ? state.weights[state.weights.length - 1].kg : state.profile.startWeightKg });
  const date = h('input', { type: 'date', max: today, value: today, 'aria-label': t('weight.date') });

  const form = h('form', { class: 'card', onsubmit: async (e) => {
    e.preventDefault();
    try {
      await ctx.repo.saveWeight(isDayKey(date.value) ? date.value : today, input.value);
      await ctx.reload();
      ctx.toast(t('weight.saved'));
    } catch {
      ctx.toast(t('weight.invalid'), 'error');
    }
  } },
  h('h2', {}, t('weight.log')),
  h('div', { class: 'row' }, input, h('span', { class: 'muted' }, 'kg'), date, h('button', { class: 'btn', type: 'submit' }, t('common.save'))));

  const reachedMessage = w?.reached ? h('section', { class: 'card coach' }, h('p', { class: 'coach-text' }, `🎉 ${t('weight.reached')}`)) : null;

  const summary = w
    ? h('section', { class: 'card' },
      h('div', { class: 'progress-head' },
        h('strong', {}, t('weight.progress', { pct: Math.round(w.progress * 100) })),
        h('span', { class: 'muted' }, `${kg(w.startKg)} → ${kg(w.goalKg)}`)),
      h('div', { class: 'bar-track big' }, h('div', { class: 'bar-fill', style: `width:${Math.round(w.progress * 100)}%` })),
      h('div', { class: 'stats' },
        stat(t('weight.trend'), kg(w.trendKg)),
        stat(t('weight.lost'), kg(Math.max(0, w.lostKg))),
        stat(t('weight.toGo'), kg(w.toGoKg)),
        stat(t('weight.pace'), w.ratePerWeek === null ? '–' : `${formatNumber(w.ratePerWeek, 2)} kg/${t('weight.week')}`),
        stat(t('weight.eta'), w.eta && !w.reached ? formatDate(w.eta, { day: 'numeric', month: 'short', year: 'numeric' }) : '–')),
      h('p', { class: 'muted small' }, t('weight.trendHelp')))
    : h('section', { class: 'card' }, h('p', { class: 'muted empty' }, t('weight.none')));

  const chart = info.series.length ? h('section', { class: 'card' }, h('h2', {}, t('weight.chart')), weightChart({ points: info.series.slice(-90), goalKg: state.profile.goalWeightKg })) : null;

  const history = state.weights.length
    ? h('section', { class: 'card' }, h('h2', {}, t('weight.history')),
      h('ul', { class: 'list' }, ...[...state.weights].reverse().slice(0, 30).map((entry) => h('li', { class: 'row' },
        h('span', { class: 'grow' }, formatDate(entry.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })),
        h('strong', {}, kg(entry.kg)),
        h('button', { class: 'link-btn danger', 'aria-label': t('common.remove'), onclick: async () => {
          if (!window.confirm(t('weight.confirmDelete'))) return;
          await ctx.repo.deleteWeight(entry.date);
          await ctx.reload();
        } }, '✕')))))
    : null;

  replace(root, h('h1', {}, t('nav.weight')), reachedMessage, form, summary, chart, history);
}
