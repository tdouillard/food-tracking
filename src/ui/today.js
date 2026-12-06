/* Today: the one screen to open every day. How much is left, what to say to the user, the latest weigh-in, and the meals of the day,
   each food on its own line. `#/?add=1&type=..&day=..` (the old add links) opens the add sheet here, once. */
import { addDays, daysBetween, isDayKey } from '../core/dates.js';
import { formatDate, formatNumber, t } from '../core/i18n.js';
import { insights } from '../core/insights.js';
import { dailyMessage } from '../core/motivation.js';
import { MEAL_TYPES, dayTotals, itemNutrition, round } from '../core/nutrition.js';
import { h, replace, svg } from './dom.js';
import { icon } from './icons.js';

const RING_RADIUS = 58;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const kcalText = (value) => formatNumber(round(value));
const shown = (value, digits) => formatNumber(round(value, digits), digits);

/* The calorie ring: how much of the target is eaten. Past the target it turns to the "over" colour. */
function calorieRing(eaten, target) {
  const fraction = target ? Math.min(1, eaten / target) : 0;
  const left = Math.round(target - eaten);
  const over = left < 0;
  return h('div', { class: `ring${over ? ' is-over' : ''}`, role: 'img', 'aria-label': `${formatNumber(Math.abs(left))} ${t(over ? 'today.over' : 'today.left')}` },
    svg('svg', { viewBox: '0 0 148 148', 'aria-hidden': 'true' },
      svg('circle', { class: 'ring__track', cx: 74, cy: 74, r: RING_RADIUS }),
      svg('circle', { class: 'ring__bar', cx: 74, cy: 74, r: RING_RADIUS, 'stroke-dasharray': RING_LENGTH, 'stroke-dashoffset': RING_LENGTH * (1 - fraction) })),
    h('div', { class: 'ring__center' },
      h('div', {}, h('b', {}, formatNumber(Math.abs(left))), h('span', {}, t(over ? 'today.over' : 'today.left')))));
}

/* One macro: grams eaten against the target, with a meter that turns warm past 105%. */
function macroMeter(label, value, target) {
  const over = target > 0 && value > target * 1.05;
  const fill = h('i');
  fill.style.transform = `scaleX(${target ? Math.min(1, value / target) : 0})`;
  const eaten = `${kcalText(value)} / ${formatNumber(target)} ${t('add.unit')}`;
  return h('div', {},
    h('div', { class: 'macro__head' }, h('span', {}, label), h('span', {}, eaten)),
    h('div', { class: `pb-meter${over ? ' is-over' : ''}`, role: 'img', 'aria-label': t('today.meterAria', { label, value: kcalText(value), target: formatNumber(target) }) }, fill));
}

const stat = (value, label) => h('div', { class: 'today-stat' }, h('b', {}, value), h('span', {}, label));

/* Day switcher: the previous day, the day's name and date, and the next day (not past today). */
function dayBar(day, today, goTo) {
  const isToday = day === today;
  return h('div', { class: 'daybar' },
    h('button', { type: 'button', class: 'pb-btn pb-btn--icon pb-btn--round', 'aria-label': t('today.prev'), onclick: () => goTo(addDays(day, -1)) }, icon('chevleft')),
    h('div', { class: 'daybar__label' },
      isToday ? t('today.today') : formatDate(day, { weekday: 'long' }),
      h('small', {}, formatDate(day, { day: 'numeric', month: 'long', year: 'numeric' }))),
    h('button', { type: 'button', class: 'pb-btn pb-btn--icon pb-btn--round', 'aria-label': t('today.next'), disabled: isToday, onclick: () => goTo(addDays(day, 1)) }, icon('chev')));
}

/* The latest weigh-in, linking to the Weight screen; the source says whether Withings sent it. */
function weighInRow(last, today) {
  const link = (name, meta) => h('div', { class: 'pb-list' },
    h('a', { class: 'pb-row-btn', href: '#/weight' },
      h('span', { class: 'pb-devicon' }, icon('scale')),
      h('span', { class: 'pb-row-btn__main' }, h('span', { class: 'pb-row-btn__name' }, name), h('span', { class: 'pb-row-btn__meta' }, meta)),
      icon('chev', 'pb-chev')));
  if (!last) return link(t('weight.log'), t('weight.none'));
  const when = last.date === today ? t('today.whenToday') : formatDate(last.date, { day: 'numeric', month: 'short' });
  return link(t('today.latestWeigh', { kg: formatNumber(last.kg, 1) }), last.source === 'withings' ? t('today.syncedWithings', { when }) : t('today.manualWeigh'));
}

/* Removes one food. Undo puts the meal back as it was. */
async function removeEntry(ctx, meal, index, item) {
  try {
    const before = await ctx.repo.removeMealItem(meal.id, index);
    if (!before) return;
    await ctx.reload();
    document.querySelector(`[data-add="${meal.type}"]`)?.focus({ preventScroll: true });
    ctx.toast(t('today.removed', { name: item.name }), 'info', {
      undo: async () => {
        try {
          await ctx.repo.restoreMeal(before);
          await ctx.reload();
        } catch (e) {
          ctx.toast(e.message, 'error');
        }
      },
    });
  } catch (e) {
    ctx.toast(e.message, 'error');
  }
}

/* One food of a meal: name and amount, its macros, its calories, and a button to remove it. */
function entryRow(ctx, meal, item, index) {
  const n = itemNutrition(item);
  const amount = item.portion ? t('log.portion') : `${formatNumber(round(item.grams, 1))} ${t('add.unit')}`;
  const macros = t('today.entryMacros', { protein: shown(n.protein, 1), carbs: shown(n.carbs, 1), fat: shown(n.fat, 1) });
  return h('div', { class: 'entry' },
    h('div', { class: 'entry__main' },
      h('b', {}, item.brand ? `${item.name} · ${item.brand}` : item.name),
      h('span', {}, `${amount} · ${macros}`)),
    h('span', { class: 'entry__kcal' }, `${kcalText(n.kcal)} kcal`),
    h('button', {
      type: 'button',
      class: 'pb-btn pb-btn--icon pb-btn--sm pb-btn--ghost',
      'aria-label': t('today.removeEntry', { name: item.name }),
      onclick: () => removeEntry(ctx, meal, index, item),
    }, icon('trash')));
}

/* One meal of the day: its foods (each item of each meal), its calories, and the Add button for that meal. */
function mealCard(ctx, type, day, section) {
  const name = t(`meal.${type}`);
  const items = section.meals.flatMap((meal) => meal.items.map((item, index) => ({ meal, item, index })));
  const count = items.length;
  return h('section', { class: 'pb-card meal', 'aria-labelledby': `meal-${type}` },
    h('div', { class: 'meal__head' },
      h('h2', { id: `meal-${type}` }, name, count ? h('small', {}, count === 1 ? t('today.item') : t('today.items', { count })) : null),
      count ? h('span', { class: 'meal__kcal' }, `${kcalText(section.total.kcal)} kcal`) : null,
      h('button', {
        type: 'button',
        class: 'pb-btn pb-btn--sm',
        'data-add': type,
        'aria-label': t('today.addTo', { meal: name }),
        onclick: (e) => ctx.openAdd({ type, day, trigger: e.currentTarget }),
      }, icon('plus'), h('span', {}, t('today.add')))),
    count
      ? items.map(({ meal, item, index }) => entryRow(ctx, meal, item, index))
      : h('p', { class: 'meal__empty' }, t('today.emptyMeal')));
}

export function renderToday(root, ctx, query) {
  const { state } = ctx;
  const today = ctx.today();
  const day = isDayKey(query.day) ? query.day : today;
  const isToday = day === today;
  const info = insights(state, today);
  const { total, byType } = dayTotals(state.meals, day);
  const { target, macros } = info.plan;
  const last = state.weights[state.weights.length - 1] ?? null;
  const needsWeighIn = isToday && (!last || daysBetween(last.date, today) >= 7);
  const message = dailyMessage({ kcal: total.kcal, target, streak: info.streak, hour: new Date().getHours(), variant: daysBetween('2020-01-01', day) });
  const goTo = (d) => ctx.navigate(d === today ? '/' : `/?day=${d}`);

  replace(root,
    dayBar(day, today, goTo),
    h('div', { class: 'view-grid today-grid' },
      h('div', { class: 'col-side stack-5' },
        h('div', { class: 'pb-card coach' },
          h('p', {}, t(message.key, { ...message.params, left: formatNumber(message.params.left ?? 0), days: info.streak })),
          info.streak > 0 ? h('span', { class: 'pb-tag pb-tag--accent' }, t('today.streak', { days: info.streak })) : null),
        h('section', { class: 'pb-card summary' },
          calorieRing(total.kcal, target),
          h('div', { class: 'macros' },
            h('div', { class: 'pb-row pb-between' }, stat(kcalText(total.kcal), t('today.eaten')), stat(formatNumber(target), t('today.target'))),
            macroMeter(t('nutrient.protein'), total.protein, macros.protein),
            macroMeter(t('nutrient.carbs'), total.carbs, macros.carbs),
            macroMeter(t('nutrient.fat'), total.fat, macros.fat),
            info.plan.floored ? h('p', { class: 'pb-note' }, t('today.floored')) : null)),
        needsWeighIn
          ? h('div', { class: 'pb-alert pb-alert--info nudge' }, icon('scale'), h('span', {}, t('today.weighIn')),
            h('a', { class: 'pb-btn pb-btn--sm', href: '#/weight' }, t('weight.log')))
          : null,
        weighInRow(last, today)),
      h('div', { class: 'col-meals stack-5' },
        ...MEAL_TYPES.map((type) => mealCard(ctx, type, day, byType[type])))));

  /* The old add links: open the sheet once, then drop `add` and `type` from the address (the day stays). */
  if (query.add) {
    const keep = new URLSearchParams();
    if (isDayKey(query.day)) keep.set('day', query.day);
    window.history.replaceState(null, '', `#/${keep.toString() ? `?${keep}` : ''}`);
    ctx.openAdd({ type: query.type, day: isDayKey(query.day) ? query.day : undefined });
  }
}
