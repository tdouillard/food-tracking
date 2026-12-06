import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../src/core/i18n.js';
import { createRepository } from '../../src/services/repository.js';
import { openAddSheet } from '../../src/ui/add.js';
import { h } from '../../src/ui/dom.js';
import { closeSheet, createSheet, openSheet } from '../../src/ui/sheet.js';
import { renderToday } from '../../src/ui/today.js';
import { createToastRegion, toast as showToast } from '../../src/ui/toast.js';

/* jsdom has no <dialog> behaviour: give it the few methods the sheet uses (real browsers have them). */
const dialogProto = Object.getPrototypeOf(document.createElement('dialog'));
if (!dialogProto.show) {
  Object.defineProperty(dialogProto, 'open', { configurable: true, get() { return this.hasAttribute('open'); } });
  dialogProto.show = function show() { this.setAttribute('open', ''); };
  dialogProto.showModal = function showModal() { this.setAttribute('open', ''); };
  dialogProto.close = function close() { this.removeAttribute('open'); };
}

const TODAY = '2026-12-06';
const profile = { sex: 'female', birthYear: 1990, heightCm: 168, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75 };
const rice = { name: 'Rice <b>bold</b>', brand: 'Acme', grams: 150, per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 } };
const apple = { name: 'Apple', brand: '', grams: 100, per100: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 } };
const soup = { name: 'Soup', brand: '', grams: 100, portion: true, per100: { kcal: 250, protein: 5, carbs: 30, fat: 9 } };
const muesli = { name: 'Muesli, no added sugar', brand: 'Acme', servingGrams: 45, per100: { kcal: 362, protein: 10, carbs: 62, fat: 6.5 } };

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()] };
};

const submit = (form) => form.dispatchEvent(new Event('submit', { cancelable: true }));
const typeInto = (el, value) => { el.value = value; el.dispatchEvent(new Event('input')); };
const tabButton = (label) => [...document.querySelectorAll('.add-sheet .pb-seg button')].find((b) => b.textContent === label);
const sheetOpen = () => document.querySelector('dialog').hasAttribute('open');
const withoutAdd = (query) => {
  const rest = { ...query };
  delete rest.add;
  delete rest.type;
  return rest;
};

/* The real pieces, wired as the app wires them: sheet, toasts, repository and add-food sheet. Only OpenFoodFacts is a mock. */
async function setup({ query = {}, meals = [], weights = [], search, byBarcode, today = TODAY } = {}) {
  document.body.replaceChildren();
  const page = h('section', { class: 'pb-view' });
  document.body.append(page);
  const { dialog, scrim } = createSheet();
  document.body.append(scrim, dialog, createToastRegion());

  const repo = createRepository(memoryKv());
  for (const meal of meals) await repo.saveMeal(meal);
  for (const w of weights) await repo.saveWeight(w.date, w.kg);

  let currentQuery = query;
  const ctx = {
    repo,
    state: { profile, meals: [], weights: [] },
    today: () => today,
    navigate: vi.fn(),
    off: { search: search ?? vi.fn(async () => []), byBarcode: byBarcode ?? vi.fn(async () => null) },
    toast(message, kind = 'info', options = {}) { showToast(message, { kind, ...options }); },
    openSheet: (node, options) => openSheet(node, options),
    closeSheet: (options) => closeSheet(options),
    openAdd: (options) => openAddSheet(ctx, options),
    async reload() {
      ctx.state.meals = await repo.listMeals();
      ctx.state.weights = await repo.listWeights();
      draw();
    },
  };
  function draw() {
    renderToday(page, ctx, currentQuery);
    currentQuery = withoutAdd(currentQuery); // the address is cleared once the sheet has opened
  }
  ctx.state.meals = await repo.listMeals();
  ctx.state.weights = await repo.listWeights();
  draw();
  return { ctx, repo, page, draw, dialog };
}

/* Opens the add sheet, searches `text` and picks the first result. */
async function searchAndPick(text = 'mues') {
  document.querySelector('button[data-add="lunch"]').click();
  typeInto(document.querySelector('.add-sheet input[type="search"]'), text);
  await vi.waitFor(() => expect(document.querySelector('.add-results .pb-row-btn')).not.toBeNull());
  document.querySelector('.add-results .pb-row-btn').click();
}

beforeEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, '', '#/');
  setLanguage('en');
});

describe('today', () => {
  it('shows the calorie ring, four meals and each food on its own line, as text', async () => {
    const { page } = await setup({ meals: [{ day: TODAY, type: 'lunch', items: [rice, apple] }] });
    expect(page.querySelectorAll('.meal')).toHaveLength(4);
    expect(page.querySelectorAll('.entry')).toHaveLength(2);
    expect(page.querySelector('.ring .ring__bar')).not.toBeNull();
    expect(page.querySelectorAll('.pb-meter')).toHaveLength(3);
    expect([...page.querySelectorAll('.entry__main b')].map((b) => b.textContent)).toEqual(['Rice <b>bold</b> · Acme', 'Apple']);
    expect(page.querySelector('.entry__main b b')).toBeNull();
    expect(page.querySelector('.meal .meal__kcal').textContent).toBe('247 kcal');
    expect(page.querySelector('.pb-tag--accent').textContent).toBe('1-day streak');
    expect(page.textContent).not.toMatch(/\bnull\b|undefined|NaN|\{\w+\}/);
  });

  it('turns the ring warm and says "over" past the target', async () => {
    const feast = { name: 'Feast', brand: '', grams: 1000, per100: { kcal: 600, protein: 1, carbs: 1, fat: 1 } };
    const { page } = await setup({ meals: [{ day: TODAY, type: 'dinner', items: [feast] }] });
    expect(page.querySelector('.ring').classList.contains('is-over')).toBe(true);
    expect(page.querySelector('.ring').textContent).toContain('kcal over');
    expect(page.querySelector('.pb-meter.is-over')).toBeNull(); // the macros are not over
  });

  it('a past day shows its own meals and lets you move forward; today cannot go further', async () => {
    const { page } = await setup({ meals: [{ day: '2026-12-05', type: 'dinner', items: [soup] }], query: { day: '2026-12-05' } });
    expect(page.textContent).toContain('Soup');
    expect(page.querySelector('.daybar button:last-child').disabled).toBe(false);
    const today = await setup({});
    expect(today.page.querySelector('.daybar button:last-child').disabled).toBe(true);
  });

  it('nudges for a weigh-in after a week without one, and links the latest weigh-in to Weight', async () => {
    const stale = await setup({ weights: [{ date: '2026-11-20', kg: 75 }] });
    expect(stale.page.querySelector('.nudge')).not.toBeNull();
    const fresh = await setup({ weights: [{ date: '2026-11-20', kg: 75 }, { date: TODAY, kg: 73.4 }] });
    expect(fresh.page.querySelector('.nudge')).toBeNull();
    const row = fresh.page.querySelector('a.pb-row-btn');
    expect(row.getAttribute('href')).toBe('#/weight');
    expect(row.textContent).toContain('73.4 kg');
    expect(row.textContent).toContain('Entered manually');
  });

  it('says when the weigh-in came from Withings', async () => {
    const { page, ctx, draw } = await setup({});
    ctx.state.weights = [{ date: TODAY, kg: 73.4, source: 'withings' }];
    draw();
    expect(page.querySelector('a.pb-row-btn').textContent).toContain('Synced from Withings · today');
  });

  it('removes one food with no confirm, and Undo puts the meal back as it was', async () => {
    window.confirm = vi.fn(() => true);
    const { page, repo } = await setup({ meals: [{ day: TODAY, type: 'lunch', items: [rice, apple] }] });
    page.querySelector('button[aria-label="Remove Apple"]').click();
    await vi.waitFor(() => expect(page.querySelectorAll('.entry')).toHaveLength(1));
    expect(window.confirm).not.toHaveBeenCalled();
    const [after] = await repo.listMeals();
    expect(after.items.map((i) => i.name)).toEqual(['Rice <b>bold</b>']);
    expect(document.querySelector('.pb-toast').textContent).toContain('Removed Apple');

    document.querySelector('.pb-toast button').click();
    await vi.waitFor(() => expect(page.querySelectorAll('.entry')).toHaveLength(2));
    const [restored] = await repo.listMeals();
    expect(restored.items.map((i) => i.name)).toEqual(['Rice <b>bold</b>', 'Apple']);
  });

  it('the meal Add button opens the sheet for that meal and day', async () => {
    const { page } = await setup({});
    page.querySelector('button[data-add="dinner"]').click();
    expect(sheetOpen()).toBe(true);
    expect(document.querySelector('.add-sheet').textContent).toContain('to Dinner');
  });

  it('the old ?add=1 link opens the sheet once and clears the address', async () => {
    const { page, ctx } = await setup({ query: { add: '1', type: 'lunch' } });
    expect(sheetOpen()).toBe(true);
    expect(document.querySelector('.add-sheet').textContent).toContain('to Lunch');
    expect(window.location.hash).toBe('#/');
    closeSheet({ restore: false });
    await ctx.reload();
    expect(sheetOpen()).toBe(false);
    expect(page.querySelector('.meal')).not.toBeNull();
  });

  it('renders in French too', async () => {
    setLanguage('fr');
    const { page } = await setup({ meals: [{ day: TODAY, type: 'lunch', items: [rice] }] });
    expect(page.textContent).not.toMatch(/\{\w+\}|undefined|NaN|\bnull\b/);
    page.querySelector('button[data-add="lunch"]').click();
    expect(document.querySelector('.add-sheet').textContent).not.toMatch(/\{\w+\}|undefined|NaN|\bnull\b/);
  });
});

describe('add food', () => {
  it('Recent lists the foods eaten before, and a tap goes to the amount step; Back keeps the list', async () => {
    const { page } = await setup({ meals: [{ day: TODAY, type: 'lunch', items: [rice] }] });
    page.querySelector('button[data-add="dinner"]').click();
    expect(tabButton('Recent').getAttribute('aria-pressed')).toBe('true');
    const row = document.querySelector('.add-sheet .pb-row-btn');
    expect(row.textContent).toContain('Rice <b>bold</b>');
    row.click();
    expect(document.querySelector('#add-grams').value).toBe('100');
    document.querySelector('.add-sheet .pb-sheet__head button').click();
    expect(document.querySelectorAll('.add-sheet .pb-row-btn')).toHaveLength(1);
  });

  it('Quick: refuses an empty name and bad calories, then saves one entry on Dinner', async () => {
    const { page, repo } = await setup({});
    page.querySelector('button[data-add="dinner"]').click();
    tabButton('Quick').click();

    submit(document.querySelector('.add-quick'));
    const nameError = document.querySelector('#add-q-name-err');
    expect(nameError.hidden).toBe(false);
    expect(nameError.textContent).toContain('Give it a name');
    expect(document.querySelector('#add-q-name').getAttribute('aria-invalid')).toBe('true');

    typeInto(document.querySelector('#add-q-name'), 'Apple');
    typeInto(document.querySelector('#add-q-kcal'), '6000');
    submit(document.querySelector('.add-quick'));
    expect(document.querySelector('#add-q-kcal-err').textContent).toContain('between 1 and 4,999');
    expect(await repo.listMeals()).toHaveLength(0);

    typeInto(document.querySelector('#add-q-kcal'), '80');
    submit(document.querySelector('.add-quick'));
    await vi.waitFor(async () => expect(await repo.listMeals()).toHaveLength(1));
    const [meal] = await repo.listMeals();
    expect(meal).toMatchObject({ day: TODAY, type: 'dinner' });
    expect(meal.items[0]).toMatchObject({ name: 'Apple', portion: true, per100: { kcal: 80 } });
    expect(sheetOpen()).toBe(false);
    expect(document.querySelector('.pb-toast').textContent).toContain('Added Apple · 80 kcal to Dinner');
    expect(page.querySelector('.entry__kcal').textContent).toBe('80 kcal');
  });

  it('Search (debounced) finds a product, and committing it saves its calories for the amount', async () => {
    const search = vi.fn(async () => [muesli]);
    const { repo } = await setup({ search });
    await searchAndPick('mues');
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('mues', expect.objectContaining({ signal: expect.any(globalThis.AbortSignal) }));

    expect(document.querySelector('.add-sheet h2').textContent).toContain('Muesli, no added sugar');
    const commit = document.querySelector('.add-detail button[type="submit"]');
    expect(commit.textContent).toBe('Add 362 kcal to Lunch');
    submit(document.querySelector('.add-detail'));

    await vi.waitFor(async () => expect(await repo.listMeals()).toHaveLength(1));
    const [meal] = await repo.listMeals();
    expect(meal).toMatchObject({ type: 'lunch', day: TODAY });
    expect(meal.items[0]).toMatchObject({ name: 'Muesli, no added sugar', brand: 'Acme', grams: 100 });
    expect(document.querySelector('.pb-toast').textContent).toContain('Added Muesli, no added sugar · 362 kcal to Lunch');
    expect(document.querySelector('button[data-add="lunch"]')).not.toBeNull();
  });

  it('Search: Back from the amount keeps the typed query and its results', async () => {
    const search = vi.fn(async () => [muesli]);
    await setup({ search });
    await searchAndPick('mues');
    document.querySelector('.add-sheet .pb-sheet__head button').click();
    expect(document.querySelector('.add-sheet input[type="search"]').value).toBe('mues');
    expect(document.querySelectorAll('.add-results .pb-row-btn')).toHaveLength(1);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('Search: an empty result offers the quick entry, and a failed search says so', async () => {
    const search = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('down'));
    await setup({ search });
    document.querySelector('button[data-add="lunch"]').click();
    const input = document.querySelector('.add-sheet input[type="search"]');
    typeInto(input, 'zzz');
    await vi.waitFor(() => expect(document.querySelector('.add-results .pb-empty')).not.toBeNull());
    expect(document.querySelector('.add-results .pb-empty').textContent).toContain('No match');
    typeInto(document.querySelector('.add-sheet input[type="search"]'), 'zzzz');
    await vi.waitFor(() => expect(document.querySelector('.add-results .err')).not.toBeNull());
    expect(document.querySelector('.add-results .err').textContent).toContain('not reachable');
  });

  it('Barcode: validates 8 to 13 digits before looking up, then reports an unknown product', async () => {
    const byBarcode = vi.fn(async () => null);
    await setup({ byBarcode });
    document.querySelector('button[data-add="lunch"]').click();
    tabButton('Barcode').click();

    typeInto(document.querySelector('#add-barcode'), '123');
    submit(document.querySelector('.add-barcode'));
    expect(document.querySelector('#add-barcode-err').textContent).toContain('8 to 13 digits');
    expect(document.querySelector('#add-barcode').getAttribute('aria-invalid')).toBe('true');
    expect(byBarcode).not.toHaveBeenCalled();

    typeInto(document.querySelector('#add-barcode'), '3017620422003');
    submit(document.querySelector('.add-barcode'));
    await vi.waitFor(() => expect(document.querySelector('.add-results').textContent).toContain('No product with this barcode'));
    expect(byBarcode).toHaveBeenCalledWith('3017620422003', expect.objectContaining({ signal: expect.any(globalThis.AbortSignal) }));
  });

  it('Barcode: a found product goes to the amount step', async () => {
    const byBarcode = vi.fn(async () => muesli);
    await setup({ byBarcode });
    document.querySelector('button[data-add="lunch"]').click();
    tabButton('Barcode').click();
    typeInto(document.querySelector('#add-barcode'), '3017620422003');
    submit(document.querySelector('.add-barcode'));
    await vi.waitFor(() => expect(document.querySelector('.add-detail')).not.toBeNull());
    expect(document.querySelector('.add-sheet h2').textContent).toContain('Muesli, no added sugar');
  });

  it('the amount: 0 and too large are refused, a valid amount updates the calories', async () => {
    await setup({ search: vi.fn(async () => [muesli]) });
    await searchAndPick('mues');
    const grams = () => document.querySelector('#add-grams');
    const error = () => document.querySelector('#add-grams-err');
    const commit = () => document.querySelector('.add-detail button[type="submit"]');

    typeInto(grams(), '0');
    expect(error().hidden).toBe(false);
    expect(error().textContent).toContain('above 0 g');
    expect(commit().disabled).toBe(true);

    typeInto(grams(), '12000');
    expect(error().hidden).toBe(false);
    expect(commit().disabled).toBe(true);

    typeInto(grams(), '150');
    expect(error().hidden).toBe(true);
    expect(commit().disabled).toBe(false);
    expect(commit().textContent).toBe('Add 543 kcal to Lunch');
    expect(document.querySelector('.macro-chips b').textContent).toBe('543');
  });

  it('the amount step: the stepper moves 10 g and the portion is the serving size when known', async () => {
    await setup({ search: vi.fn(async () => [muesli]) });
    await searchAndPick('mues');
    document.querySelector('button[aria-label="More, 10 grams"]').click();
    expect(document.querySelector('#add-grams').value).toBe('110');
    const portion = [...document.querySelectorAll('.add-detail .pb-seg button')].find((b) => b.textContent === '1 portion');
    expect(portion).toBeDefined();
    portion.click();
    expect(document.querySelector('#add-grams').value).toBe('45');
    expect(portion.getAttribute('aria-pressed')).toBe('true');
  });

  it('closing the sheet with its X saves nothing', async () => {
    const { repo } = await setup({});
    document.querySelector('button[data-add="lunch"]').click();
    document.querySelector('.sheet-close').click();
    expect(sheetOpen()).toBe(false);
    expect(await repo.listMeals()).toHaveLength(0);
  });
});
