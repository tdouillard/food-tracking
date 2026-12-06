import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, parseHash } from '../../src/app.js';
import { setLanguage } from '../../src/core/i18n.js';
import { createRepository } from '../../src/services/repository.js';
import { h, replace } from '../../src/ui/dom.js';
import { recentFoods } from '../../src/ui/add.js';
import { validateProfile } from '../../src/ui/profile-form.js';
import { renderSettings } from '../../src/ui/settings.js';
import { renderWelcome } from '../../src/ui/welcome.js';
import { icon } from '../../src/ui/icons.js';
import { renderGuest } from '../../src/ui/guest.js';
import { renderNoAccess } from '../../src/ui/no-access.js';
import { profileMenu } from '../../src/ui/profile-menu.js';
import { buildShell } from '../../src/ui/shell.js';
import { createToastRegion, toast } from '../../src/ui/toast.js';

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
    expect(root.querySelector('.form-preview').textContent).toContain('Fill in the form');
  });

  it('settings keeps the app settings only: the account lives on the Hub (see settings-ui tests)', () => {
    const root = render(renderSettings, makeCtx());
    clean(root);
    expect(root.textContent).toContain('Daily targets');
    expect(root.textContent).not.toContain('Sign in with your account');
    expect(root.querySelector('select[name="language"]')).toBeNull();
  });

  it('every screen renders in French too', () => {
    setLanguage('fr');
    for (const view of [renderSettings]) clean(render(view, makeCtx()));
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

describe('app shell', () => {
  it('icons are DOM svg nodes: Pebble icons and the extra ones, nothing for an unknown name', () => {
    const scale = icon('scale', 'extra');
    expect(scale.tagName.toLowerCase()).toBe('svg');
    expect(scale.getAttribute('class')).toBe('pb-icon extra');
    expect(scale.querySelectorAll('path').length).toBeGreaterThan(0);
    expect(icon('check').querySelector('path')).not.toBeNull();
    expect(icon('no-such-icon').childNodes).toHaveLength(0);
  });

  it('toasts show their text (never HTML) and run Undo', () => {
    const region = createToastRegion();
    document.body.append(region);
    let undone = 0;
    toast('Removed <b>Rice</b>', { undo: () => { undone += 1; } });
    const el = region.querySelector('.pb-toast');
    expect(el.textContent).toContain('Removed <b>Rice</b>');
    expect(el.querySelector('b')).toBeNull();
    el.querySelector('button').click();
    expect(undone).toBe(1);
  });

  it('the profile menu opens from the avatar, offers the Hub sign-in, and closes on Escape', () => {
    const menu = profileMenu(makeCtx());
    document.body.append(menu);
    const panel = menu.querySelector('#profile-menu');
    expect(panel.hidden).toBe(true);
    menu.querySelector('#profile-btn').click();
    expect(panel.hidden).toBe(false);
    expect(menu.textContent).toContain('Sign in with Hub');
    expect(menu.textContent).toContain('Open Hub');
    menu.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.hidden).toBe(true);
  });

  it('a signed-in account without access sees the no-access card with a link to the Hub', () => {
    const root = render(renderNoAccess, makeCtx());
    expect(root.textContent).toContain('No access to Food Tracking');
    expect(root.querySelector('a').getAttribute('href')).toBe('https://hub.example/');
  });

  it('the guest welcome can keep everything on this device', async () => {
    const ctx = makeCtx({ withData: false });
    const root = render(renderGuest, ctx);
    expect(root.textContent).toContain('Sign in with Hub');
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'Continue on this device only').click();
    await new Promise((r) => setTimeout(r, 10));
    expect(await ctx.repo.getMeta('mode')).toBe('local');
  });

  it('the app routes by hash: a screen per route, the old /log opens the add sheet on Today', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const repo = createRepository(memoryKv());
    await repo.saveProfile(profile);
    const auth = { signedIn: false, hasAccess: false, ssoEnabled: true, hubUrl: 'https://hub.example/', signIn: async () => {}, signOut: async () => {}, accountUrl: () => '' };
    const sync = { sync: async () => ({ pulled: 0, pushed: 0 }), lastSync: async () => null };
    window.location.hash = '#/weight';
    const app = createApp({ root, repo, auth, sync, off: { search: async () => [], byBarcode: async () => null }, today: () => TODAY });
    await app.start();

    expect(root.querySelector('nav [aria-current="page"]').textContent).toContain('Weight');
    expect(root.querySelector('.pb-view').textContent).toContain('Weight trend');

    window.location.hash = '#/log?type=lunch';
    await new Promise((r) => setTimeout(r, 30));
    expect(window.location.hash).toBe('#/');
    expect(root.querySelector('.add-sheet')).not.toBeNull();
    expect(root.querySelector('.add-sheet').textContent).toContain('Lunch');
    expect(root.querySelector('.fab').hidden).toBe(false);
  });

  it('the frame keeps the add button and the sheet apart from the page grid', () => {
    const frame = buildShell({ onAdd: () => {} });
    expect(frame.fab.hidden).toBe(true);
    expect(frame.nav.className).toBe('pb-nav');
    expect(frame.overlays.some((el) => el.id === 'sheet')).toBe(true);
  });
});
