/* Add food: search OpenFoodFacts (or paste a barcode), re-use a recent food in one tap, or type a quick entry.
   Foods pile up in a draft that is saved as one meal. */
import { isDayKey } from '../core/dates.js';
import { formatNumber, t } from '../core/i18n.js';
import { MEAL_TYPES, itemNutrition, mealTypeForHour, parseGrams, round, sumNutrition } from '../core/nutrition.js';
import { h, replace } from './dom.js';

/* Foods eaten before, newest first, one per name+brand, with the last amount. */
export function recentFoods(meals, limit = 12) {
  const seen = new Map();
  for (const meal of meals) {
    for (const item of meal.items) {
      const key = `${item.name}|${item.brand}`.toLowerCase();
      if (!seen.has(key)) seen.set(key, item);
      if (seen.size >= limit) return [...seen.values()];
    }
  }
  return [...seen.values()];
}

export function renderLog(root, ctx, query) {
  const day = isDayKey(query.day) ? query.day : ctx.today();
  const draft = [];
  let type = MEAL_TYPES.includes(query.type) ? query.type : mealTypeForHour(new Date().getHours());
  let searchTimer = null;
  let searchAbort = null;

  const kcalOf = (item) => formatNumber(round(itemNutrition(item).kcal));

  /* ---- containers updated in place so the search box keeps focus ---- */
  const picker = h('div', {});
  const results = h('div', { class: 'results' });
  const draftBox = h('section', { class: 'card' });
  const recentsBox = h('section', { class: 'card' });

  function addToDraft(item) {
    draft.push(item);
    replace(picker);
    drawDraft();
  }

  /* Amount step: grams for a product, with the calories updating as you type. */
  function pick(product, defaultGrams) {
    const grams = h('input', { type: 'number', min: '1', step: '1', inputmode: 'decimal', value: defaultGrams || product.servingGrams || 100, 'aria-label': t('log.grams') });
    const preview = h('strong', {});
    const refresh = () => { preview.textContent = `${kcalOf({ grams: Number(grams.value), per100: product.per100 })} kcal`; };
    grams.addEventListener('input', refresh);
    refresh();
    replace(picker, h('section', { class: 'card pick' },
      h('h2', {}, product.name),
      product.brand ? h('p', { class: 'muted' }, product.brand) : null,
      h('p', { class: 'muted' }, t('log.per100', { kcal: formatNumber(round(product.per100.kcal)), protein: formatNumber(round(product.per100.protein)), carbs: formatNumber(round(product.per100.carbs)), fat: formatNumber(round(product.per100.fat)) })),
      h('label', { class: 'field' }, t('log.grams'), grams),
      h('div', { class: 'row' }, preview,
        h('button', { class: 'btn', onclick: () => {
          const g = parseGrams(grams.value);
          if (!g) return ctx.toast(t('log.badAmount'), 'error');
          addToDraft({ name: product.name, brand: product.brand || '', grams: g, per100: product.per100 });
        } }, t('log.addToMeal')),
        h('button', { class: 'btn ghost', onclick: () => replace(picker) }, t('common.cancel')))));
    picker.scrollIntoView?.({ block: 'nearest' });
  }

  /* ---- draft ---- */
  function drawDraft() {
    const total = sumNutrition(draft.map(itemNutrition));
    replace(draftBox,
      h('h2', {}, t('log.yourMeal')),
      draft.length
        ? h('ul', { class: 'list' }, ...draft.map((item, i) => h('li', { class: 'row' },
          h('span', { class: 'grow' }, item.name, h('span', { class: 'muted' }, item.portion ? ` · ${t('log.portion')}` : ` · ${formatNumber(round(item.grams, 1))} g`)),
          h('span', { class: 'kcal' }, `${kcalOf(item)} kcal`),
          h('button', { class: 'link-btn danger', 'aria-label': t('common.remove'), onclick: () => { draft.splice(i, 1); drawDraft(); } }, '✕'))))
        : h('p', { class: 'muted empty' }, t('log.empty')),
      h('div', { class: 'row total' }, h('strong', { class: 'grow' }, t('log.total')), h('strong', {}, `${formatNumber(round(total.kcal))} kcal`)),
      h('button', { class: 'btn block', disabled: !draft.length, onclick: save }, t('log.save')));
  }

  async function save() {
    try {
      await ctx.repo.saveMeal({ day, type, items: draft });
      await ctx.reload();
      ctx.toast(t('log.saved'));
      ctx.navigate(day === ctx.today() ? '/' : `/?day=${day}`);
    } catch (e) {
      ctx.toast(e.message, 'error');
    }
  }

  /* ---- search ---- */
  const search = h('input', {
    type: 'search', class: 'search', placeholder: t('log.searchPlaceholder'), 'aria-label': t('log.search'), autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 400); },
    onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(); } },
  });

  async function runSearch() {
    const text = search.value.trim();
    searchAbort?.abort();
    if (text.length < 2) return replace(results);
    searchAbort = new AbortController();
    const { signal } = searchAbort;
    replace(results, h('p', { class: 'muted' }, t('log.searching')));
    try {
      const barcode = /^\d{8,14}$/.test(text);
      const found = barcode ? [await ctx.off.byBarcode(text, { signal })].filter(Boolean) : await ctx.off.search(text, { signal });
      if (signal.aborted) return;
      replace(results, found.length
        ? h('ul', { class: 'list pickable' }, ...found.map((p) => h('li', {},
          h('button', { class: 'row product', onclick: () => pick(p) },
            p.imageUrl ? h('img', { src: p.imageUrl, alt: '', loading: 'lazy', width: 40, height: 40 }) : h('span', { class: 'img-ph' }, '🍽️'),
            h('span', { class: 'grow' }, p.name, p.brand ? h('span', { class: 'muted' }, ` · ${p.brand}`) : null),
            h('span', { class: 'muted' }, `${formatNumber(p.per100.kcal)} kcal/100 g`)))))
        : h('p', { class: 'muted' }, t('log.noResults')));
    } catch (e) {
      if (signal.aborted) return;
      replace(results, h('p', { class: 'notice' }, t('log.searchFailed')));
    }
  }

  /* ---- recents ---- */
  const recents = recentFoods(ctx.state.meals);
  replace(recentsBox,
    h('h2', {}, t('log.recent')),
    recents.length
      ? h('ul', { class: 'list pickable' }, ...recents.map((item) => h('li', {},
        h('button', { class: 'row product', onclick: () => (item.portion ? addToDraft({ ...item }) : pick({ name: item.name, brand: item.brand, per100: item.per100, servingGrams: 0 }, item.grams)) },
          h('span', { class: 'grow' }, item.name, item.brand ? h('span', { class: 'muted' }, ` · ${item.brand}`) : null),
          h('span', { class: 'muted' }, `${kcalOf(item)} kcal`)))))
      : h('p', { class: 'muted empty' }, t('log.noRecent')));

  /* ---- quick entry ---- */
  const quick = {
    name: h('input', { type: 'text', maxlength: 100, placeholder: t('log.quickName'), 'aria-label': t('log.quickName') }),
    kcal: h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'kcal', 'aria-label': 'kcal' }),
  };
  const quickForm = h('form', { class: 'card', onsubmit: (e) => {
    e.preventDefault();
    const kcal = Number(quick.kcal.value);
    const name = quick.name.value.trim() || t('log.quickDefault');
    if (!(kcal > 0)) return ctx.toast(t('log.badAmount'), 'error');
    addToDraft({ name, brand: '', grams: 100, portion: true, per100: { kcal, protein: 0, carbs: 0, fat: 0, sugars: 0, fiber: 0, salt: 0 } });
    quick.name.value = '';
    quick.kcal.value = '';
  } },
  h('h2', {}, t('log.quick')),
  h('div', { class: 'row' }, quick.name, quick.kcal, h('button', { class: 'btn small', type: 'submit' }, t('common.add'))));

  const typeSelect = h('select', { 'aria-label': t('log.mealType'), value: type, onchange: (e) => { type = e.target.value; } },
    ...MEAL_TYPES.map((m) => h('option', { value: m }, t(`meal.${m}`))));

  drawDraft();
  replace(root, 
    h('h1', {}, t('log.title')),
    h('div', { class: 'row' }, typeSelect, h('span', { class: 'muted' }, day)),
    h('section', { class: 'card' }, search, results),
    picker, draftBox, recentsBox, quickForm);
}
