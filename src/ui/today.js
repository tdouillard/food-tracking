/* Today: the one screen to open every day. How much is left, what to say to the user, and the meals of the day. */
import { addDays, daysBetween, isDayKey } from '../core/dates.js';
import { formatDate, formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { dailyMessage } from '../core/motivation.js';
import { MEAL_TYPES, dayTotals, itemNutrition, mealNutrition, round } from '../core/nutrition.js';
import { ring } from './charts.js';
import { h, replace } from './dom.js';

function macroBar(label, value, target) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return h('div', { class: 'macro' },
    h('div', { class: 'macro-head' }, h('span', {}, label), h('span', { class: 'muted' }, `${formatNumber(round(value))} / ${formatNumber(target)} g`)),
    h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${pct}%` })));
}

function itemRow(item) {
  const amount = item.portion ? t('log.portion') : `${formatNumber(round(item.grams, 1))} g`;
  return h('li', { class: 'row' },
    h('span', { class: 'grow' }, item.name, item.brand ? h('span', { class: 'muted' }, ` · ${item.brand}`) : null, h('span', { class: 'muted' }, ` · ${amount}`)),
    h('span', { class: 'kcal' }, `${formatNumber(round(itemNutrition(item).kcal))} kcal`));
}

export function renderToday(root, ctx, query) {
  const { state } = ctx;
  const today = ctx.today();
  const day = isDayKey(query.day) ? query.day : today;
  const info = insights(state, today);
  const { total, byType } = dayTotals(state.meals, day);
  const target = info.plan.target;
  const left = Math.round(target - total.kcal);
  const isToday = day === today;

  const lastWeighIn = state.weights.length ? state.weights[state.weights.length - 1].date : null;
  const needsWeighIn = isToday && (!lastWeighIn || daysBetween(lastWeighIn, today) >= 7);
  const message = dailyMessage({ kcal: total.kcal, target, streak: info.streak, hour: new Date().getHours(), variant: daysBetween('2020-01-01', day) });

  const dayLabel = isToday ? t('today.today') : formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const goTo = (d) => ctx.navigate(d === today ? '/' : `/?day=${d}`);

  replace(root, 
    h('div', { class: 'day-nav' },
      h('button', { class: 'icon-btn', 'aria-label': t('today.prev'), onclick: () => goTo(addDays(day, -1)) }, '‹'),
      h('h1', {}, dayLabel),
      h('button', { class: 'icon-btn', 'aria-label': t('today.next'), disabled: isToday, onclick: () => goTo(addDays(day, 1)) }, '›')),

    h('section', { class: 'card coach' },
      h('p', { class: 'coach-text' }, t(message.key, { ...message.params, left: formatNumber(message.params.left ?? 0), days: info.streak })),
      info.streak > 0 ? h('span', { class: 'chip' }, `🔥 ${t('today.streak', { days: info.streak })}`) : null),

    h('section', { class: 'card summary' },
      h('div', { class: 'ring-wrap' },
        ring({ fraction: target ? total.kcal / target : 0 }),
        h('div', { class: 'ring-center' },
          h('strong', {}, formatNumber(Math.abs(left))),
          h('span', { class: 'muted' }, left >= 0 ? t('today.left') : t('today.over')))),
      h('div', { class: 'summary-side' },
        h('div', { class: 'stat' }, h('strong', {}, formatNumber(round(total.kcal))), h('span', { class: 'muted' }, t('today.eaten'))),
        h('div', { class: 'stat' }, h('strong', {}, formatNumber(target)), h('span', { class: 'muted' }, t('today.target'))))),

    h('section', { class: 'card' },
      macroBar(t('nutrient.protein'), total.protein, info.plan.macros.protein),
      macroBar(t('nutrient.carbs'), total.carbs, info.plan.macros.carbs),
      macroBar(t('nutrient.fat'), total.fat, info.plan.macros.fat),
      info.plan.floored ? h('p', { class: 'notice' }, t('today.floored')) : null),

    needsWeighIn ? h('a', { class: 'card nudge', href: '#/weight' }, `⚖️ ${t('today.weighIn')}`) : null,

    ...MEAL_TYPES.map((type) => {
      const section = byType[type];
      return h('section', { class: 'card meal' },
        h('div', { class: 'meal-head' },
          h('h2', {}, t(`meal.${type}`)),
          h('span', { class: 'muted' }, section.meals.length ? `${formatNumber(round(section.total.kcal))} kcal` : ''),
          h('a', { class: 'btn small', href: `#/log?type=${type}&day=${day}` }, `+ ${t('today.add')}`)),
        section.meals.length
          ? h('ul', { class: 'list' }, ...section.meals.map((meal) => h('li', { class: 'meal-entry' },
            h('ul', { class: 'list' }, ...meal.items.map(itemRow)),
            h('button', {
              class: 'link-btn danger',
              onclick: async () => {
                if (!window.confirm(t('today.confirmDelete', { kcal: formatNumber(round(mealNutrition(meal).kcal)) }))) return;
                await ctx.repo.deleteMeal(meal.id);
                await ctx.reload();
              },
            }, t('today.delete')))))
          : h('p', { class: 'muted empty' }, t('today.nothing')));
    }));
}
