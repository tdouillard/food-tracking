import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatNumber, setLanguage } from '../../src/core/i18n.js';
import { insights } from '../../src/core/insights.js';
import { createRepository } from '../../src/services/repository.js';
import { disposeCharts } from '../../src/ui/charts.js';
import { buildShell } from '../../src/ui/shell.js';
import { closeSheet, openSheet } from '../../src/ui/sheet.js';
import { toast } from '../../src/ui/toast.js';
import { renderWeight } from '../../src/ui/weight.js';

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
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

/* Weigh-ins as the repository lists them (oldest first). Four are imported from Withings, four entered by hand. */
const fixture = () => [
  { date: '2026-10-01', kg: 80.2, source: 'manual', time: '' },
  { date: '2026-11-20', kg: 77.4, source: 'withings', time: '07:10', externalId: 'w-1' },
  { date: '2026-11-25', kg: 77.0, source: 'manual', time: '' },
  { date: '2026-12-01', kg: 76.1, source: 'withings', time: '07:05', externalId: 'w-2' },
  { date: '2026-12-02', kg: 75.9, source: 'manual', time: '' },
  { date: '2026-12-03', kg: 75.8, source: 'withings', time: '07:20', externalId: 'w-3' },
  { date: '2026-12-04', kg: 75.5, source: 'manual', time: '' },
  { date: TODAY, kg: 75.4, source: 'withings', time: '07:42', externalId: 'w-4' },
];

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()] };
};

/* The app's reload reads the state back from the repository. */
function makeCtx({ weights = fixture(), signedIn = true, connected = true, repo = createRepository(memoryKv()) } = {}) {
  const headers = [];
  const ctx = {
    repo,
    headers,
    state: { profile, meals: [], weights: [...weights], mode: 'sync', connections: { withings: { connected } } },
    auth: { signedIn },
    today: () => TODAY,
    setHeader: (next) => headers.push(next),
    toast: (message, kind = 'info', options = {}) => toast(message, { kind, ...options }),
    openSheet: (node, options) => openSheet(node, options),
    closeSheet: (options) => closeSheet(options),
    navigate: vi.fn(),
    reload: async () => { ctx.state.weights = await repo.listWeights(); },
  };
  return ctx;
}

function mount(ctx, query = {}) {
  const root = document.createElement('section');
  root.className = 'pb-view';
  document.body.append(root);
  renderWeight(root, ctx, query);
  return root;
}

const rows = (root) => [...root.querySelectorAll('.entry')];
const statValues = (root) => [...root.querySelectorAll('.pb-stat__val')].map((el) => el.textContent);

beforeEach(() => {
  document.body.replaceChildren();
  disposeCharts();
  setLanguage('en');
  /* The shell provides the sheet and the toast region, as in the app. */
  document.body.append(...buildShell({ onAdd: () => {} }).overlays);
});

describe('weight screen: the numbers', () => {
  it('shows the trend, the change since the start, the pace and the goal date', () => {
    const ctx = makeCtx();
    const root = mount(ctx);
    const info = insights(ctx.state, TODAY);
    const values = statValues(root);
    expect(values).toHaveLength(4);
    expect(values[0]).toBe(`${formatNumber(info.weight.trendKg, 1)}kg`);

    const since = Math.round((info.weight.trendKg - profile.startWeightKg) * 10) / 10;
    expect(values[1]).toBe(`${since < 0 ? '−' : since > 0 ? '+' : ''}${formatNumber(Math.abs(since), 1)}kg`);

    expect(info.weight.ratePerWeek).toBeLessThan(0);
    expect(values[2]).toBe(`−${formatNumber(Math.abs(info.weight.ratePerWeek), 2)}kg/week`);
    expect(values[3]).toMatch(/\d{4}/); // the goal date, with its year

    expect([...root.querySelectorAll('.pb-stat__cap')].map((el) => el.textContent)).toContain('Goal 65 kg');
    expect(ctx.headers.at(-1).status).toMatch(/^Trend \d+\.\d kg · −\d\.\d+ kg\/week$/);
  });

  it('marks the goal as reached once the trend is at it, with the reached message', () => {
    const weights = [
      { date: '2026-11-01', kg: 66, source: 'manual', time: '' },
      { date: TODAY, kg: 64.8, source: 'withings', time: '07:00', externalId: 'x' },
    ];
    const root = mount(makeCtx({ weights }));
    expect(statValues(root)[3]).toBe('Reached');
    expect(root.querySelector('.pb-alert--ok').textContent).toContain('You reached your goal weight');
  });

  it('shows dashes and the first-weigh-in prompt when there is no weigh-in yet', () => {
    const ctx = makeCtx({ weights: [] });
    const root = mount(ctx);
    expect(statValues(root)).toEqual(['–', '–', '–', '–']);
    expect(rows(root)).toHaveLength(0);
    expect(root.textContent).toContain('Log your first weigh-in to see your trend.');
    expect(root.textContent).toContain('No weigh-ins yet.');
    expect(ctx.headers.at(-1).status).toBe('');
  });
});

describe('weight screen: the list', () => {
  it('lists the newest six with a source tag each, and a button to delete each one', () => {
    const root = mount(makeCtx());
    expect(rows(root)).toHaveLength(6);
    expect(root.querySelectorAll('.pb-tag--accent')).toHaveLength(3);
    expect(root.querySelectorAll('.pb-tag--flat')).toHaveLength(3);
    expect(root.querySelector('.pb-tag--accent').textContent).toBe('Withings');
    expect(root.querySelector('.pb-tag--flat').textContent).toBe('Manual');
    expect(rows(root)[0].querySelector('button').getAttribute('aria-label')).toMatch(/^Delete weigh-in of /);
    expect(rows(root)[0].textContent).toContain(`${formatNumber(75.4, 1)} kg`);
  });

  it('"Show all" reveals every weigh-in, then "Show fewer" folds them back', () => {
    const root = mount(makeCtx());
    root.querySelector('[data-role="show-all"]').click();
    expect(rows(root)).toHaveLength(8);
    expect(root.querySelector('[data-role="show-all"]').textContent).toBe('Show fewer');
    expect(document.activeElement).toBe(root.querySelector('[data-role="show-all"]'));
    root.querySelector('[data-role="show-all"]').click();
    expect(rows(root)).toHaveLength(6);
  });

  it('the info alert asks to sign in when signed out, and to connect Withings when not connected', () => {
    const signedOut = makeCtx({ signedIn: false });
    const offRoot = mount(signedOut);
    expect(offRoot.querySelector('.pb-alert').textContent).toContain('Sign in to sync weight automatically.');
    offRoot.querySelector('.pb-alert button').click();
    expect(signedOut.navigate).toHaveBeenCalledWith('/connections');

    const noScale = makeCtx({ connected: false });
    const noRoot = mount(noScale);
    expect(noRoot.querySelector('.pb-alert').textContent).toContain('Withings is not connected.');
    noRoot.querySelector('.pb-alert button').click();
    expect(noScale.navigate).toHaveBeenCalledWith('/connections');
  });

  it('no alert when signed in with Withings connected', () => {
    expect(mount(makeCtx()).querySelector('.pb-alert')).toBeNull();
  });
});

describe('weight screen: the chart', () => {
  it('switches between 30 days and 12 weeks, redrawing the chart and keeping focus on the choice', async () => {
    const root = mount(makeCtx());
    await flush();
    expect(root.querySelector('.chart-host').getAttribute('aria-label')).toContain('30 days');
    expect(root.querySelectorAll('.c-raw')).toHaveLength(7); // 2026-10-01 is older than 30 days
    expect(root.querySelector('[data-range="30"]').getAttribute('aria-pressed')).toBe('true');

    root.querySelector('[data-range="84"]').click();
    await flush();
    expect(root.querySelector('.chart-host').getAttribute('aria-label')).toContain('12 weeks');
    expect(root.querySelectorAll('.c-raw')).toHaveLength(8);
    expect(root.querySelector('[data-range="84"]').getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(root.querySelector('[data-range="84"]'));
  });

  it('the range can also come from the address (?range=84)', async () => {
    const root = mount(makeCtx(), { range: '84' });
    await flush();
    expect(root.querySelector('[data-range="84"]').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('.c-raw')).toHaveLength(8);
  });
});

describe('weight screen: add a weigh-in', () => {
  it('prefills the latest weight, validates, saves on Enter, and gives the focus back to Add', async () => {
    const repo = createRepository(memoryKv());
    const ctx = makeCtx({ repo });
    const root = mount(ctx);
    const add = root.querySelector('[data-role="add-weigh"]');
    add.click();

    const dialog = document.querySelector('#sheet');
    expect(dialog.hasAttribute('open')).toBe(true);
    const kg = document.querySelector('#wkg');
    const date = document.querySelector('#wdate');
    expect(kg.value).toBe('75.4');
    expect(document.activeElement).toBe(kg);
    expect(date.max).toBe(TODAY);
    expect(date.value).toBe(TODAY);
    const form = dialog.querySelector('form');

    kg.value = '12';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    const error = document.querySelector('#wkg-e');
    expect(error.hidden).toBe(false);
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain('between 25 and 400 kg');
    expect(kg.getAttribute('aria-invalid')).toBe('true');
    expect(dialog.hasAttribute('open')).toBe(true);

    kg.value = '85,4'; // a French keyboard's comma is fine
    date.value = '2026-12-31';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(document.querySelector('#wdate-e').textContent).toContain('up to today');

    date.value = TODAY;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect((await repo.listWeights()).find((w) => w.date === TODAY)).toMatchObject({ kg: 85.4, source: 'manual' });
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(document.querySelector('.pb-toast').textContent).toContain('Saved 85.4 kg');
    expect(document.activeElement).toBe(root.querySelector('[data-role="add-weigh"]'));
  });
});

describe('weight screen: delete and undo', () => {
  it('deletes a manual weigh-in by its day, and Undo puts it back', async () => {
    const repo = createRepository(memoryKv());
    for (const entry of fixture().filter((e) => e.source === 'manual')) await repo.saveWeight(entry.date, entry.kg);
    const ctx = makeCtx({ repo, weights: await repo.listWeights() });
    const root = mount(ctx);
    const manual = rows(root).find((el) => el.querySelector('.pb-tag--flat'));
    manual.querySelector('button').click();
    await flush();

    expect((await repo.listWeights()).map((w) => w.date)).not.toContain('2026-12-04');
    expect(document.querySelector('.pb-toast').textContent).toContain('Weigh-in deleted');

    document.querySelector('.pb-toast button').click();
    await flush();
    expect((await repo.listWeights()).map((w) => w.date)).toContain('2026-12-04');
  });

  it('deletes an imported weigh-in by its Withings id', async () => {
    const repo = createRepository(memoryKv());
    const deleteWeight = vi.spyOn(repo, 'deleteWeight').mockResolvedValue(undefined);
    const root = mount(makeCtx({ repo }));
    rows(root).find((el) => el.querySelector('.pb-tag--accent')).querySelector('button').click();
    await flush();
    expect(deleteWeight).toHaveBeenCalledWith('withings:w-4');
  });
});

describe('weight screen: languages', () => {
  it('renders in French with no untranslated key or placeholder', () => {
    setLanguage('fr');
    const root = mount(makeCtx());
    expect(root.textContent).not.toMatch(/weight\.|progress\.|\{\w+\}|undefined|NaN|null/);
    expect(root.textContent).toContain('Courbe de poids');
    expect(mount(makeCtx({ weights: [] })).textContent).toContain('Aucune pesée pour l’instant.');
  });
});
