import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../src/core/i18n.js';
import { createRepository } from '../../src/services/repository.js';
import { renderGuest } from '../../src/ui/guest.js';
import { renderWelcome } from '../../src/ui/welcome.js';

const TODAY = '2026-12-06';
const flush = () => new Promise((r) => setTimeout(r, 10));

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()] };
};

function makeCtx({ signedIn = false, ssoEnabled = true } = {}) {
  const repo = createRepository(memoryKv());
  const ctx = {
    repo,
    state: { profile: null, meals: [], weights: [], mode: null },
    today: () => TODAY,
    toast: vi.fn(),
    navigate: vi.fn(),
    auth: { signedIn, hasAccess: signedIn, ssoEnabled, hubUrl: 'https://hub.example/', signIn: vi.fn(async () => {}), signOut: vi.fn(async () => {}) },
    reload: vi.fn(async () => {}),
  };
  return ctx;
}

const mount = (view, ctx) => {
  const root = document.createElement('div');
  document.body.append(root);
  view(root, ctx);
  return root;
};

/* Fills the onboarding form: the answers a new user gives. */
function fillOnboarding(root, { birthYear = '1990', height = '170', weight = '80', goal = '70' } = {}) {
  const form = root.querySelector('form');
  const [birth, heightInput, weightInput, goalInput] = form.querySelectorAll('input');
  birth.value = birthYear;
  heightInput.value = height;
  weightInput.value = weight;
  goalInput.value = goal;
  form.dispatchEvent(new Event('input'));
  return form;
}

afterEach(() => {
  document.body.replaceChildren();
  setLanguage('en');
});

describe('welcome: onboarding', () => {
  it('asks the profile questions, with the daily target shown live', () => {
    const root = mount(renderWelcome, makeCtx());
    expect(root.querySelector('h1').textContent).toContain('Let’s get you to your goal');
    expect(root.querySelector('.form-preview').textContent).toContain('Fill in the form');

    fillOnboarding(root);
    expect(root.querySelector('.form-preview').textContent).toContain('Daily target:');
    expect(root.querySelector('.form-preview').textContent).toContain('kcal');
  });

  it('saves the profile and the first weigh-in, reloads, and goes to Today', async () => {
    const ctx = makeCtx();
    const root = mount(renderWelcome, ctx);
    fillOnboarding(root);
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();

    expect(await ctx.repo.getProfile()).toMatchObject({ sex: 'female', birthYear: 1990, heightCm: 170, startWeightKg: 80, goalWeightKg: 70 });
    expect(await ctx.repo.listWeights()).toEqual([expect.objectContaining({ date: TODAY, kg: 80, source: 'manual' })]);
    expect(ctx.reload).toHaveBeenCalled();
    expect(ctx.navigate).toHaveBeenCalledWith('/');
  });

  it('refuses a goal above the starting weight, inline, and saves nothing', async () => {
    const ctx = makeCtx();
    const root = mount(renderWelcome, ctx);
    fillOnboarding(root, { weight: '70', goal: '80' });
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    const error = root.querySelector('.setting-error');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('Your goal must be below your current weight.');
    expect(await ctx.repo.getProfile()).toBeNull();
    expect(ctx.navigate).not.toHaveBeenCalled();
  });

  it('a local-only user is told the data stays on this device; a signed-in user is not', () => {
    expect(mount(renderWelcome, makeCtx({ signedIn: false })).textContent).toContain('Your data stays on this device');
    expect(mount(renderWelcome, makeCtx({ signedIn: true })).textContent).not.toContain('Your data stays on this device');
  });
});

describe('welcome: guest card (first launch, no choice yet)', () => {
  it('offers the Hub sign-in and the device-only choice', async () => {
    const ctx = makeCtx();
    const root = mount(renderGuest, ctx);
    expect(root.textContent).toContain('Eat well, simply');
    [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Sign in with Hub')).click();
    await flush();
    expect(ctx.auth.signIn).toHaveBeenCalledTimes(1);
  });

  it('shows the Hub sign-in only when the app is configured for it', () => {
    const root = mount(renderGuest, makeCtx({ ssoEnabled: false }));
    expect(root.textContent).not.toContain('Sign in with Hub');
    expect([...root.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Continue on this device only']);
  });

  it('"this device only" stores the local mode and moves on to the onboarding', async () => {
    const ctx = makeCtx();
    const root = mount(renderGuest, ctx);
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'Continue on this device only').click();
    await flush();
    expect(await ctx.repo.getMeta('mode')).toBe('local');
    expect(ctx.reload).toHaveBeenCalled();
  });

  it('a failed sign-in is an error toast', async () => {
    const ctx = makeCtx();
    ctx.auth.signIn = vi.fn(async () => { throw new Error('offline'); });
    const root = mount(renderGuest, ctx);
    [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Sign in with Hub')).click();
    await flush();
    expect(ctx.toast).toHaveBeenCalledWith('offline', 'error');
  });
});
