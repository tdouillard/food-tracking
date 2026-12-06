import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../src/core/i18n.js';
import { disposeCharts } from '../../src/ui/charts.js';
import { renderProgress } from '../../src/ui/progress.js';

const TODAY = '2026-12-06';
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
/* A custom 2,000 kcal target, so the on-target range is 1,500 to 2,100 kcal. */
const profile = { sex: 'female', birthYear: 1990, heightCm: 168, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75, targets: { kcal: 2000 } };

/* One 100 g item per day: calories, and protein at a tenth of the calories. */
const meal = (day, kcal) => ({
  id: `m-${day}`, day, type: 'lunch', ts: `${day}T12:00:00Z`,
  items: [{ name: 'Food', brand: '', grams: 100, per100: { kcal, protein: kcal / 10, carbs: 0, fat: 0 } }],
});

/* Logged days in the last week: 11-30 500 kcal (off), 12-01 1800 (on), 12-02 nothing, 12-03 1000 (off),
   12-04 2600 (off), 12-05 2100 (on, 105%), 12-06 2000 (on). */
const meals = [
  meal('2026-11-30', 500),
  meal('2026-12-01', 1800),
  meal('2026-12-03', 1000),
  meal('2026-12-04', 2600),
  meal('2026-12-05', 2100),
  meal('2026-12-06', 2000),
];

function makeCtx({ meals: list = meals, weights = [] } = {}) {
  const headers = [];
  return {
    headers,
    state: { profile, meals: list, weights, mode: 'sync' },
    today: () => TODAY,
    setHeader: (next) => headers.push(next),
  };
}

function mount(ctx, query = {}) {
  const root = document.createElement('section');
  root.className = 'pb-view';
  document.body.append(root);
  renderProgress(root, ctx, query);
  return root;
}

const statValues = (root) => [...root.querySelectorAll('.pb-stat__val')].map((el) => el.textContent);
const countInText = (host, anchor) => host.querySelectorAll(`text[text-anchor="${anchor}"]`).length;

beforeEach(() => {
  document.body.replaceChildren();
  disposeCharts();
  setLanguage('en');
});

describe('progress screen: the numbers', () => {
  it('shows the daily average, the days on target, the logging streak and the protein average', () => {
    const ctx = makeCtx();
    const root = mount(ctx);
    expect(statValues(root)).toEqual(['1,667kcal', '3of 7 days', '4days', '167g']);
    expect(ctx.headers.at(-1)).toEqual({ status: 'Last 7 days' });
    expect([...root.querySelectorAll('.pb-stat__cap')].map((el) => el.textContent))
      .toEqual(['Daily average', 'On target', 'Logging streak', 'Avg protein']);
  });

  it('shows dashes when nothing is logged in the period', () => {
    const root = mount(makeCtx({ meals: [] }));
    expect(statValues(root)).toEqual(['–', '0of 7 days', '0days', '–']);
    expect(root.querySelectorAll('.c-bar-on, .c-bar-off')).toHaveLength(0);
  });
});

describe('progress screen: calories per day', () => {
  it('colours a day on target when it is 75% to 105% of the target, and the rest off target', async () => {
    const root = mount(makeCtx());
    await flush();
    expect(root.querySelectorAll('.c-bar-on')).toHaveLength(3);
    expect(root.querySelectorAll('.c-bar-off')).toHaveLength(3); // the day with nothing logged has no bar
    expect(root.querySelectorAll('.c-target')).toHaveLength(1);
    expect(countInText(root, 'middle')).toBe(7); // a weekday under each bar
  });

  it('switches to 30 days, keeping focus on the choice, with a day number every five days', async () => {
    const ctx = makeCtx();
    const root = mount(ctx);
    await flush();
    root.querySelector('[data-range="30"]').click();
    await flush();
    expect(root.querySelector('[data-range="30"]').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-range="7"]').getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(root.querySelector('[data-range="30"]'));
    expect(ctx.headers.at(-1)).toEqual({ status: 'Last 30 days' });
    expect(countInText(root, 'middle')).toBe(6); // 30 bars: labels on days 1, 6, 11, 16, 21 and 26
    expect(statValues(root)[1]).toBe('3of 30 days');
  });

  it('the range can come from the address (?range=30)', async () => {
    const root = mount(makeCtx(), { range: '30' });
    await flush();
    expect(root.querySelector('[data-range="30"]').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('progress screen: badges', () => {
  it('lists the 14 badges, earned ones plainly and the others locked with what they need', () => {
    const root = mount(makeCtx());
    expect(root.querySelectorAll('.badge-item')).toHaveLength(14);
    expect(root.querySelectorAll('.badge-item:not(.is-locked)')).toHaveLength(2); // first step, warming up
    expect(root.querySelectorAll('.badge-item.is-locked')).toHaveLength(12);
    expect(root.textContent).toContain('2 of 14 earned');

    const items = [...root.querySelectorAll('.badge-item')];
    const first = items.find((el) => el.querySelector('b').textContent === 'First step');
    expect(first.querySelector('.sub').textContent).toBe('Earned');
    const weekly = items.find((el) => el.querySelector('b').textContent === 'One week');
    expect(weekly.querySelector('.sub').textContent).toBe('Locked · Log 7 days in a row');
  });

  it('the weigh-in and goal badges come with weigh-ins', () => {
    const root = mount(makeCtx({ weights: [{ date: TODAY, kg: 64, source: 'manual', time: '' }] }));
    const names = [...root.querySelectorAll('.badge-item:not(.is-locked) b')].map((el) => el.textContent);
    expect(names).toEqual(expect.arrayContaining(['First step', 'Warming up', 'On the scale', 'Goal reached']));
  });
});

describe('progress screen: languages', () => {
  it('renders in French with no untranslated key or placeholder', () => {
    setLanguage('fr');
    const root = mount(makeCtx());
    expect(root.textContent).not.toMatch(/progress\.|badge\.|\{\w+\}|undefined|NaN|null/);
    expect(root.textContent).toContain('Calories par jour');
    expect(root.textContent).toContain('Verrouillé · Note 7 jours d’affilée');
  });
});
