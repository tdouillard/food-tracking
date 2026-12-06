/* Add food: the sheet that puts one food into a meal of a day. Find it among the recent foods, in Open Food Facts (by name or
   by barcode), or type it as a quick entry; then set the amount and the meal. Each food is saved as its own one-item meal.
   Product names come from a database anyone can edit: they only ever go in as text. */
import { isDayKey } from '../core/dates.js';
import { formatDate, formatNumber, t } from '../core/i18n.js';
import { MEAL_TYPES, itemNutrition, mealTypeForHour, round } from '../core/nutrition.js';
import { h, replace } from './dom.js';
import { icon } from './icons.js';

const SEARCH_DELAY_MS = 400;
const MAX_GRAMS = 10000;
const TABS = [['recent', 'add.tabRecent'], ['search', 'add.tabSearch'], ['barcode', 'add.tabBarcode'], ['quick', 'add.tabQuick']];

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

const kcalText = (value) => formatNumber(round(value));
const shown = (value, digits) => formatNumber(round(value, digits), digits);
const gramsOk = (g) => Number.isFinite(g) && g > 0 && g < MAX_GRAMS;
/* "12,5" → 12.5. Anything unreadable gives NaN or 0, which gramsOk refuses. */
const readNumber = (text) => Number(String(text).trim().replace(',', '.'));
const hueOf = (text) => [...text].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;

/* A product as a row: initials on a coloured tile, the name, and the calories per 100 g. */
function productRow(product, onPick) {
  const per100 = t('add.per100', { kcal: kcalText(product.per100?.kcal) });
  const tile = h('span', { class: 'pb-appicon', 'aria-hidden': 'true' }, [...product.name.trim()].slice(0, 2).join('').toUpperCase());
  tile.style.setProperty('--h', String(hueOf(product.name)));
  return h('button', { type: 'button', class: 'pb-row-btn pb-row-btn--compact', onclick: () => onPick(product) },
    tile,
    h('span', { class: 'pb-row-btn__main' },
      h('span', { class: 'pb-row-btn__name' }, product.name),
      h('span', { class: 'pb-row-btn__meta' }, product.brand ? `${product.brand} · ${per100}` : per100)),
    icon('chev', 'pb-chev'));
}

/* Opens the sheet for one day and one meal type (`type` defaults to the time of day). `trigger` gets the focus back on close. */
export function openAddSheet(ctx, { type, day, trigger } = {}) {
  const today = ctx.today();
  const targetDay = isDayKey(day) ? day : today;
  let mealType = MEAL_TYPES.includes(type) ? type : mealTypeForHour(new Date().getHours());
  const s = {
    view: 'list', // 'list' | 'detail'
    tab: recentFoods(ctx.state.meals).length ? 'recent' : 'search',
    query: '',
    search: { status: 'idle', items: [] },
    barcode: { value: '', status: 'idle', error: '' },
    quick: { name: '', kcal: '', protein: '', errors: {} },
    product: null,
    grams: 100,
    portion: false,
    abort: null,
    timer: null,
  };
  let saving = false;
  let resultsBox = null; // the search results, updated in place so the search box keeps its focus
  let detail = null; // the detail step's controls, updated in place

  const head = h('div', { class: 'pb-sheet__head' });
  const tabs = h('div', { class: 'pb-seg', role: 'group', 'aria-label': t('add.tabs') });
  const panel = h('div', { class: 'add-panel' });
  const root = h('div', { class: 'add-sheet' }, head, tabs, panel);

  const mealName = () => t(`meal.${mealType}`);
  const whenText = () => (targetDay === today ? t('today.whenToday') : formatDate(targetDay, { day: 'numeric', month: 'short' }));

  /* Cancels a pending search or barcode lookup. */
  function stopSearch() {
    clearTimeout(s.timer);
    s.abort?.abort();
    s.abort = null;
    if (s.search.status === 'loading') s.search = { status: 'idle', items: [] };
  }

  function drawHead() {
    if (s.view === 'detail') {
      head.replaceChildren(
        h('button', { type: 'button', class: 'pb-close', 'aria-label': t('add.back'), onclick: () => showList() }, icon('chevleft')),
        h('div', { class: 'pb-fill' },
          h('h2', { class: 'pb-sheet__title', 'data-first': '', tabindex: '-1' }, s.product.name,
            h('small', {}, t('add.per100', { kcal: kcalText(s.product.per100?.kcal) })))));
      return;
    }
    head.replaceChildren(h('div', { class: 'pb-fill' },
      h('h2', { class: 'pb-sheet__title', 'data-first': '', tabindex: '-1' }, t('add.title'),
        h('small', {}, t('add.sheetSub', { meal: mealName(), when: whenText() })))));
  }

  function drawTabs() {
    tabs.hidden = s.view !== 'list';
    replace(tabs, ...TABS.map(([tab, key]) => h('button', {
      type: 'button',
      'aria-pressed': String(s.tab === tab),
      onclick: () => setTab(tab),
    }, t(key))));
  }

  function drawPanel() {
    if (s.view === 'detail') return replace(panel, detailPanel());
    const builders = { recent: recentPanel, search: searchPanel, barcode: barcodePanel, quick: quickPanel };
    replace(panel, builders[s.tab]());
  }

  function showList() {
    stopSearch();
    s.view = 'list';
    detail = null;
    drawHead();
    drawTabs();
    drawPanel();
  }

  function showDetail(product) {
    stopSearch();
    s.view = 'detail';
    s.product = product;
    s.grams = 100;
    s.portion = false;
    s.barcode.status = 'idle';
    drawHead();
    drawTabs();
    drawPanel();
    head.querySelector('[data-first]')?.focus({ preventScroll: true });
  }

  function setTab(tab) {
    stopSearch();
    s.tab = tab;
    drawTabs();
    drawPanel();
    if (tab !== 'recent') panel.querySelector('input')?.focus({ preventScroll: true });
  }

  /* ---- recent foods ---- */
  function recentPanel() {
    const items = recentFoods(ctx.state.meals);
    if (!items.length) return h('p', { class: 'pb-note' }, t('log.noRecent'));
    return h('div', { class: 'pb-list pick-list' }, ...items.map((item) => productRow({
      name: item.name, brand: item.brand || '', per100: item.per100, servingGrams: 0,
    }, showDetail)));
  }

  /* ---- search by name ---- */
  function searchPanel() {
    const input = h('input', {
      type: 'search',
      class: 'pb-input',
      value: s.query,
      placeholder: t('add.searchPlaceholder'),
      'aria-label': t('add.searchLabel'),
      autocomplete: 'off',
      enterkeyhint: 'search',
      oninput: (e) => onSearchInput(e.currentTarget.value),
    });
    resultsBox = h('div', { class: 'add-results', 'aria-live': 'polite' });
    drawResults();
    return h('div', {},
      h('form', { class: 'pb-search', role: 'search', onsubmit: (e) => { e.preventDefault(); clearTimeout(s.timer); runSearch(); } },
        icon('search'), input),
      resultsBox);
  }

  function onSearchInput(value) {
    s.query = value;
    clearTimeout(s.timer);
    if (value.trim().length < 2) {
      stopSearch();
      s.search = { status: 'idle', items: [] };
      return drawResults();
    }
    s.timer = setTimeout(runSearch, SEARCH_DELAY_MS);
  }

  async function runSearch() {
    const text = s.query.trim();
    s.abort?.abort();
    if (text.length < 2) {
      s.search = { status: 'idle', items: [] };
      return drawResults();
    }
    const controller = new AbortController();
    s.abort = controller;
    s.search = { status: 'loading', items: [] };
    drawResults();
    try {
      const items = await ctx.off.search(text, { signal: controller.signal });
      if (controller.signal.aborted) return;
      s.search = { status: items.length ? 'done' : 'empty', items };
    } catch {
      if (controller.signal.aborted) return;
      s.search = { status: 'error', items: [] };
    }
    drawResults();
  }

  function drawResults() {
    if (!resultsBox) return;
    const { status, items } = s.search;
    let body;
    if (status === 'loading') {
      body = h('div', { class: 'pb-stack' }, h('p', { class: 'pb-note' }, t('log.searching')), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }));
    } else if (status === 'done') {
      body = h('div', { class: 'pb-list pick-list' }, ...items.map((item) => productRow(item, showDetail)));
    } else if (status === 'empty') {
      body = h('div', { class: 'pb-card pb-empty' }, h('p', {}, t('add.noResults')),
        h('div', { class: 'pb-cluster pb-center' }, h('button', { type: 'button', class: 'pb-btn', onclick: () => setTab('quick') }, t('log.quick'))));
    } else if (status === 'error') {
      body = h('p', { class: 'err', role: 'alert' }, t('log.searchFailed'));
    } else {
      body = h('p', { class: 'pb-note' }, t('add.searchHint'));
    }
    replace(resultsBox, body);
  }

  /* ---- barcode ---- */
  function barcodePanel() {
    const busy = s.barcode.status === 'loading';
    return h('form', { class: 'add-barcode', onsubmit: (e) => { e.preventDefault(); lookupBarcode(); } },
      h('label', { class: 'pb-label', for: 'add-barcode' }, t('add.barcodeLabel')),
      h('div', { class: 'pb-input-row' },
        h('input', {
          class: 'pb-input',
          id: 'add-barcode',
          inputmode: 'numeric',
          autocomplete: 'off',
          value: s.barcode.value,
          'aria-describedby': 'add-barcode-err',
          'aria-invalid': s.barcode.error ? 'true' : null,
          oninput: (e) => { s.barcode.value = e.currentTarget.value; },
        }),
        h('button', { type: 'submit', class: 'pb-btn pb-btn--primary', disabled: busy },
          busy ? h('span', { class: 'pb-spinner', 'aria-hidden': 'true' }) : null, t('add.lookup'))),
      h('p', { class: 'err', id: 'add-barcode-err', role: 'alert', hidden: !s.barcode.error }, s.barcode.error),
      barcodeStatus());
  }

  function barcodeStatus() {
    const { status } = s.barcode;
    if (status === 'loading') {
      return h('div', { class: 'pb-stack add-results', 'aria-live': 'polite' }, h('p', { class: 'pb-note' }, t('add.lookingUp')),
        h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }));
    }
    if (status === 'missing') return h('p', { class: 'pb-note add-results' }, t('add.barcodeNotFound'));
    if (status === 'error') return h('p', { class: 'err add-results', role: 'alert' }, t('log.searchFailed'));
    return h('p', { class: 'pb-note add-results' }, t('add.barcodeHint'));
  }

  async function lookupBarcode() {
    const code = s.barcode.value.trim();
    if (!/^\d{8,13}$/.test(code)) {
      s.barcode.error = t('add.barcodeError');
      s.barcode.status = 'idle';
      drawPanel();
      panel.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    stopSearch();
    const controller = new AbortController();
    s.abort = controller;
    s.barcode.error = '';
    s.barcode.status = 'loading';
    drawPanel();
    panel.querySelector('input')?.focus({ preventScroll: true });
    try {
      const product = await ctx.off.byBarcode(code, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (product) return showDetail(product);
      s.barcode.status = 'missing';
    } catch {
      if (controller.signal.aborted) return;
      s.barcode.status = 'error';
    }
    drawPanel();
  }

  /* ---- quick entry: a food typed by hand, as one serving ---- */
  function quickField(key, label, props) {
    const error = s.quick.errors[key];
    return h('div', {},
      h('label', { class: 'pb-label', for: `add-q-${key}` }, label),
      h('input', {
        class: 'pb-input',
        id: `add-q-${key}`,
        value: s.quick[key],
        'aria-describedby': `add-q-${key}-err`,
        'aria-invalid': error ? 'true' : null,
        oninput: (e) => { s.quick[key] = e.currentTarget.value; },
        ...props,
      }),
      h('p', { class: 'err', id: `add-q-${key}-err`, role: 'alert', hidden: !error }, error));
  }

  function quickPanel() {
    return h('form', { class: 'add-quick', onsubmit: (e) => { e.preventDefault(); submitQuick(); } },
      quickField('name', t('add.quickNameLabel'), { maxlength: 60, autocomplete: 'off' }),
      h('div', { class: 'add-quick-grid' },
        quickField('kcal', t('add.quickKcalLabel'), { inputmode: 'numeric' }),
        quickField('protein', t('add.quickProteinLabel'), { inputmode: 'decimal' })),
      h('button', { type: 'submit', class: 'pb-btn pb-btn--primary pb-btn--block' }, icon('plus'), t('add.quickSubmit')));
  }

  function submitQuick() {
    const name = s.quick.name.trim();
    const kcal = readNumber(s.quick.kcal);
    const protein = String(s.quick.protein).trim() === '' ? 0 : readNumber(s.quick.protein);
    const errors = {};
    if (!name) errors.name = t('add.quickNameError');
    if (!(kcal >= 1 && kcal < 5000)) errors.kcal = t('add.quickKcalError');
    if (!(protein >= 0 && protein < 1000)) errors.protein = t('add.quickProteinError');
    s.quick.errors = errors;
    if (Object.keys(errors).length) {
      drawPanel();
      panel.querySelector('[aria-invalid="true"]')?.focus({ preventScroll: true });
      return;
    }
    saveItem({
      name,
      brand: '',
      grams: 100,
      portion: true,
      per100: { kcal: Math.round(kcal), protein: round(protein, 1), carbs: 0, fat: 0, sugars: 0, fiber: 0, salt: 0 },
    });
  }

  /* ---- detail: the amount and the meal ---- */
  function detailPanel() {
    const p = s.product;
    const hasPortion = p.servingGrams > 0;
    const qty = [];
    const amount = (label, grams, portion) => {
      const el = h('button', { type: 'button', onclick: () => setAmount(grams, portion) }, label);
      qty.push({ el, grams, portion });
      return el;
    };
    const gramsInput = h('input', {
      class: 'pb-input',
      id: 'add-grams',
      inputmode: 'decimal',
      'aria-label': t('add.gramsLabel'),
      'aria-describedby': 'add-grams-err',
      oninput: (e) => setTypedGrams(e.currentTarget.value),
    });
    const gramsError = h('p', { class: 'err', id: 'add-grams-err', role: 'alert', hidden: true });
    const chipEls = { kcal: h('b'), protein: h('b'), carbs: h('b'), fat: h('b') };
    const choices = MEAL_TYPES.map((m) => ({
      m,
      el: h('button', { type: 'button', class: 'pb-choice', onclick: () => setMeal(m) }, h('span', { class: 'pb-choice__n' }, t(`meal.${m}`))),
    }));
    const commitLabel = h('span', {});
    const commit = h('button', { type: 'submit', class: 'pb-btn pb-btn--primary pb-btn--block pb-btn--lg' }, icon('check'), commitLabel);
    detail = { qty, gramsInput, gramsError, chipEls, choices, commitLabel, commit };
    refreshDetail();

    return h('form', { class: 'add-detail', onsubmit: (e) => { e.preventDefault(); commitDetail(); } },
      h('div', { class: 'pb-sheet__section' },
        h('span', { class: 'pb-label', id: 'add-qty-l' }, t('add.quantity')),
        h('div', { class: 'pb-seg', role: 'group', 'aria-labelledby': 'add-qty-l' },
          amount(t('add.grams', { g: 50 }), 50, false),
          amount(t('add.grams', { g: 100 }), 100, false),
          hasPortion ? amount(t('log.portion'), p.servingGrams, true) : null),
        h('div', { class: 'qty' },
          h('button', { type: 'button', class: 'pb-btn pb-btn--icon', 'aria-label': t('add.less'), onclick: () => step(-10) }, icon('minus')),
          gramsInput,
          h('span', { class: 'pb-note' }, t('add.unit')),
          h('button', { type: 'button', class: 'pb-btn pb-btn--icon', 'aria-label': t('add.more'), onclick: () => step(10) }, icon('plus'))),
        gramsError,
        hasPortion ? h('p', { class: 'pb-note' }, t('add.portionHint', { g: p.servingGrams })) : null),
      h('div', { class: 'pb-sheet__section pb-grid macro-chips' },
        h('div', {}, chipEls.kcal, h('span', {}, t('add.chipKcal'))),
        h('div', {}, chipEls.protein, h('span', {}, t('add.chipProtein'))),
        h('div', {}, chipEls.carbs, h('span', {}, t('add.chipCarbs'))),
        h('div', {}, chipEls.fat, h('span', {}, t('add.chipFat')))),
      h('div', { class: 'pb-sheet__section' },
        h('span', { class: 'pb-label', id: 'add-meal-l' }, t('add.addTo')),
        h('div', { class: 'pb-choices', role: 'group', 'aria-labelledby': 'add-meal-l' }, ...choices.map((c) => c.el))),
      h('div', { class: 'pb-sheet__actions' }, commit));
  }

  function refreshDetail() {
    if (!detail) return;
    const { qty, gramsInput, gramsError, chipEls, choices, commitLabel, commit } = detail;
    const valid = gramsOk(s.grams);
    const n = valid ? itemNutrition({ grams: s.grams, per100: s.product.per100 }) : null;
    for (const b of qty) b.el.setAttribute('aria-pressed', String(b.portion ? s.portion : !s.portion && s.grams === b.grams));
    if (document.activeElement !== gramsInput) gramsInput.value = Number.isFinite(s.grams) ? String(round(s.grams, 1)) : '';
    gramsInput.setAttribute('aria-invalid', String(!valid));
    gramsError.hidden = valid;
    gramsError.textContent = valid ? '' : t('add.gramsError');
    chipEls.kcal.textContent = n ? shown(n.kcal, 0) : '–';
    chipEls.protein.textContent = n ? shown(n.protein, 1) : '–';
    chipEls.carbs.textContent = n ? shown(n.carbs, 1) : '–';
    chipEls.fat.textContent = n ? shown(n.fat, 1) : '–';
    for (const c of choices) c.el.setAttribute('aria-pressed', String(c.m === mealType));
    commitLabel.textContent = valid ? t('add.commit', { kcal: shown(n.kcal, 0), meal: mealName() }) : t('add.commitInvalid');
    commit.disabled = !valid;
  }

  function setAmount(grams, portion) {
    s.grams = grams;
    s.portion = portion;
    refreshDetail();
  }

  function setTypedGrams(text) {
    s.grams = readNumber(text);
    s.portion = false;
    refreshDetail();
  }

  function step(delta) {
    const base = Number.isFinite(s.grams) ? s.grams : 0;
    s.grams = Math.max(0, base + delta);
    s.portion = false;
    refreshDetail();
  }

  function setMeal(m) {
    mealType = m;
    refreshDetail();
  }

  function commitDetail() {
    if (!gramsOk(s.grams)) {
      refreshDetail();
      detail?.gramsInput.focus({ preventScroll: true });
      return;
    }
    const p = s.product;
    saveItem({ name: p.name, brand: p.brand || '', grams: s.grams, per100: p.per100, ...(s.portion ? { portion: true } : {}) });
  }

  /* Saves the food as one meal, closes the sheet, shows it on the page and says so. */
  async function saveItem(item) {
    if (saving) return;
    saving = true;
    try {
      await ctx.repo.saveMeal({ day: targetDay, type: mealType, items: [item] });
      ctx.closeSheet({ restore: false });
      await ctx.reload();
      ctx.toast(t('add.added', { name: item.name, kcal: kcalText(itemNutrition(item).kcal), meal: mealName() }));
      document.querySelector(`[data-add="${mealType}"]`)?.focus({ preventScroll: true });
    } catch (e) {
      ctx.toast(e.message, 'error');
    } finally {
      saving = false;
    }
  }

  showList();
  ctx.openSheet(root, { trigger, onClose: stopSearch });
}
