import { beforeEach, describe, expect, it } from 'vitest';
import { parseHash } from '../../src/app.js';
import { setLanguage } from '../../src/core/i18n.js';
import { createRepository } from '../../src/services/repository.js';
import { h, replace } from '../../src/ui/dom.js';
import { recentFoods, renderLog } from '../../src/ui/log.js';
import { validateProfile } from '../../src/ui/profile-form.js';
import { renderProgress } from '../../src/ui/progress.js';
import { renderSettings } from '../../src/ui/settings.js';
import { renderToday } from '../../src/ui/today.js';
import { renderWeight } from '../../src/ui/weight.js';
import { renderWelcome } from '../../src/ui/welcome.js';

const TODAY = '2026-12-06';
const profile = { sex: 'female', birthYear: 1990, heightCm: 168, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75 };
const rice = { name: 'Rice <b>bold</b>', brand: 'Acme', grams: 150, per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 } };

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()] };
};

function makeCtx({ withData = true } = {}) {
  const repo = createRepository(memoryKv());
  const toasts = [];
  const nav = [];
  const ctx = {
    repo,
    state: { profile: withData ? profile : null, meals: [], weights: [] },
    today: () => TODAY,
    toast: (m, k) => toasts.push([m, k]),
    navigate: (p) => nav.push(p),
    rerender: () => {},
    reload: async () => {},
    off: { search: async () => [], byBarcode: async () => null },
    auth: { signedIn: false, ssoEnabled: true, hubUrl: 'https://hub.example/', signIn: async () => {}, signOut: async () => {} },
    sync: { lastSync: async () => null },
    syncNow: async () => ({ pulled: 0, pushed: 0 }),
    toasts, nav,
  };
  if (withData) {
    ctx.state.meals = [
      { id: 'a', day: TODAY, type: 'lunch', ts: `${TODAY}T12:00:00Z`, items: [rice] },
      { id: 'b', day: '2026-12-05', type: 'dinner', ts: '2026-12-05T19:00:00Z', items: [{ name: 'Soup', brand: '', grams: 100, portion: true, per100: { kcal: 250 } }] },
    ];
    ctx.state.weights = [{ date: '2026-11-20', kg: 75 }, { date: '2026-12-01', kg: 74 }, { date: TODAY, kg: 73.4 }];
  }
  return ctx;
}

const render = (view, ctx, query = {}) => {
  const root = document.createElement('div');
  document.body.append(root);
  view(root, ctx, query);
  return root;
};

beforeEach(() => {
  document.body.replaceChildren();
  setLanguage('en');
});

describe('dom helper', () => {
  it('skips empty children, never prints null, and escapes text', () => {
    const el = h('p', {}, 'a', null, undefined, false, ['b', null], '<script>x</script>');
    expect(el.textContent).toBe('ab<script>x</script>');
    expect(el.querySelector('script')).toBeNull();
    const root = document.createElement('div');
    replace(root, h('i', {}), null, 'x');
    expect(root.textContent).toBe('x');
  });
  it('sets select values after the options exist', () => {
    const s = h('select', { value: 'b' }, h('option', { value: 'a' }, 'A'), h('option', { value: 'b' }, 'B'));
    expect(s.value).toBe('b');
  });
});

describe('screens render without placeholders and with escaped content', () => {
  const clean = (root) => {
    expect(root.textContent).not.toMatch(/\bnull\b|undefined|NaN|\{\w+\}/);
    expect(root.querySelector('b')).toBeNull();
  };

  it('welcome', () => {
    const root = render(renderWelcome, makeCtx({ withData: false }));
    clean(root);
    expect(root.querySelector('.preview').textContent).toContain('Fill in the form');
  });

  it('today shows the target, the eaten calories and the meal with its content as text', () => {
    const root = render(renderToday, makeCtx());
    clean(root);
    expect(root.querySelector('.ring-center strong').textContent).toMatch(/\d/);
    expect(root.textContent).toContain('Rice <b>bold</b>');
    expect(root.textContent).toContain('195 kcal');
    expect(root.querySelectorAll('.meal')).toHaveLength(4);
    expect(root.querySelector('.day-nav button:last-child').disabled).toBe(true);
  });

  it('today on a past day shows that day and lets you move forward', () => {
    const root = render(renderToday, makeCtx(), { day: '2026-12-05' });
    clean(root);
    expect(root.textContent).toContain('Soup');
    expect(root.querySelector('.day-nav button:last-child').disabled).toBe(false);
  });

  it('today nudges for a weigh-in after a week without one', () => {
    const ctx = makeCtx();
    ctx.state.weights = [{ date: '2026-11-20', kg: 75 }];
    expect(render(renderToday, ctx).querySelector('.nudge')).not.toBeNull();
    expect(render(renderToday, makeCtx()).querySelector('.nudge')).toBeNull();
  });

  it('weight shows trend, pace and history', () => {
    const root = render(renderWeight, makeCtx());
    clean(root);
    expect(root.querySelector('svg.chart')).not.toBeNull();
    expect(root.textContent).toContain('Goal date');
    expect(root.querySelectorAll('.list .row')).toHaveLength(3);
  });

  it('weight with no data asks for the first weigh-in', () => {
    const ctx = makeCtx();
    ctx.state.weights = [];
    const root = render(renderWeight, ctx);
    clean(root);
    expect(root.textContent).toContain('Log your first weigh-in');
  });

  it('progress shows 7 and 30 days, streaks and badges', () => {
    const root = render(renderProgress, makeCtx());
    clean(root);
    expect(root.querySelectorAll('.chart .bar')).toHaveLength(7);
    expect(root.querySelectorAll('.badge').length).toBeGreaterThan(10);
    expect(root.querySelectorAll('.badge.earned').length).toBeGreaterThan(0);
    expect(render(renderProgress, makeCtx(), { range: '30' }).querySelectorAll('.chart .bar')).toHaveLength(30);
  });

  it('log lists recent foods and saves a quick entry as a meal', async () => {
    const ctx = makeCtx();
    const root = render(renderLog, ctx, { type: 'snack', day: TODAY });
    clean(root);
    expect(root.textContent).toContain('Rice <b>bold</b>');
    expect(root.querySelector('select').value).toBe('snack');

    const [name, kcal] = root.querySelectorAll('form input');
    name.value = 'Apple';
    kcal.value = '80';
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(root.textContent).toContain('80 kcal');

    const save = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Save meal');
    expect(save.disabled).toBe(false);
    save.click();
    await new Promise((r) => setTimeout(r, 10));
    const [saved] = await ctx.repo.listMeals();
    expect(saved).toMatchObject({ day: TODAY, type: 'snack' });
    expect(saved.items[0]).toMatchObject({ name: 'Apple', portion: true });
    expect(ctx.nav).toEqual(['/']);
  });

  it('log refuses to save an empty meal', () => {
    const root = render(renderLog, makeCtx());
    expect([...root.querySelectorAll('button')].find((b) => b.textContent === 'Save meal').disabled).toBe(true);
  });

  it('settings offers the Hub sign-in when configured, and says so when not', () => {
    const root = render(renderSettings, makeCtx());
    clean(root);
    expect(root.textContent).toContain('Sign in with your account');
    const ctx = makeCtx();
    ctx.auth.ssoEnabled = false;
    expect(render(renderSettings, ctx).textContent).toContain('not configured');
  });

  it('settings explains a missing app access and hides the sync button', () => {
    const ctx = makeCtx();
    Object.assign(ctx.auth, { signedIn: true, hasAccess: false, displayName: 'Ana' });
    const root = render(renderSettings, ctx);
    expect(root.textContent).toContain('Signed in as Ana');
    expect(root.textContent).toContain('no access to Food Tracking');
    expect(root.textContent).not.toContain('Sync now');
  });

  it('every screen renders in French too', () => {
    setLanguage('fr');
    for (const view of [renderToday, renderWeight, renderProgress, renderLog, renderSettings]) clean(render(view, makeCtx()));
  });
});

describe('helpers', () => {
  it('recentFoods dedupes by name and brand, newest first', () => {
    const meals = [
      { items: [{ name: 'A', brand: '', grams: 10 }, { name: 'B', brand: 'x', grams: 20 }] },
      { items: [{ name: 'a', brand: '', grams: 99 }, { name: 'C', brand: '', grams: 5 }] },
    ];
    expect(recentFoods(meals).map((i) => `${i.name}:${i.grams}`)).toEqual(['A:10', 'B:20', 'C:5']);
    expect(recentFoods(meals, 2)).toHaveLength(2);
  });

  it('validates the profile', () => {
    const ok = { birthYear: 1990, heightCm: 170, startWeightKg: 80, goalWeightKg: 70 };
    expect(validateProfile(ok, { withWeight: true, today: TODAY })).toBeNull();
    expect(validateProfile({ ...ok, birthYear: 2020 }, { withWeight: true, today: TODAY })).toBe('profile.errAge');
    expect(validateProfile({ ...ok, heightCm: 20 }, { withWeight: true, today: TODAY })).toBe('profile.errHeight');
    expect(validateProfile({ ...ok, goalWeightKg: 85 }, { withWeight: true, today: TODAY })).toBe('profile.errGoalAbove');
    expect(validateProfile({ ...ok, goalWeightKg: 85 }, { withWeight: false, today: TODAY })).toBeNull();
  });

  it('parses hash routes and falls back to Today', () => {
    expect(parseHash('#/log?type=lunch&day=2026-12-06')).toEqual({ path: '/log', query: { type: 'lunch', day: '2026-12-06' } });
    expect(parseHash('#/nope')).toEqual({ path: '/', query: {} });
    expect(parseHash('')).toEqual({ path: '/', query: {} });
  });
});
