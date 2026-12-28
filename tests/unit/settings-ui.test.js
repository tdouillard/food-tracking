import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planFor } from '../../src/core/goals.js';
import { setLanguage } from '../../src/core/i18n.js';
import { checkReminder, inAppReminderDue, setReminderEnabled } from '../../src/services/reminder.js';
import { createRepository } from '../../src/services/repository.js';
import { renderSettings, themeChoice } from '../../src/ui/settings.js';

/* jsdom has no <dialog>; the settings screen never opens one itself (ctx.openSheet is mocked), so nothing else to shim here. */

const TODAY = '2026-12-06';
const base = { sex: 'female', birthYear: 1990, heightCm: 168, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75 };
const flush = () => new Promise((r) => setTimeout(r, 10));

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()] };
};

/* Mounts the Settings screen with a real repository; `reload` re-reads the data and draws again, as app.js does. */
async function mountSettings({ profile = base, weights = [{ date: TODAY, kg: 75, source: 'manual' }], meals = [] } = {}) {
  const repo = createRepository(memoryKv());
  await repo.saveProfile(profile);
  const ctx = {
    repo,
    state: { profile, meals, weights, mode: null },
    today: () => TODAY,
    toast: vi.fn(),
    navigate: vi.fn(),
    setHeader: vi.fn(),
    openSheet: vi.fn(),
    closeSheet: vi.fn(),
    auth: { signedIn: false, ssoEnabled: true, hubUrl: 'https://hub.example/' },
  };
  const root = document.createElement('div');
  document.body.append(root);
  ctx.rerender = () => renderSettings(root, ctx);
  ctx.reload = async () => {
    ctx.state.profile = await repo.getProfile();
    ctx.state.weights = await repo.listWeights();
    ctx.state.meals = await repo.listMeals();
    /* As in app.js: with no profile left, the app shows the welcome instead of Settings. */
    if (ctx.state.profile) ctx.rerender();
  };
  ctx.rerender();
  await flush();
  return { ctx, repo, root };
}

const change = async (el, value) => {
  el.value = value;
  el.dispatchEvent(new Event('change'));
  await flush();
};

afterEach(() => {
  document.body.replaceChildren();
  setLanguage('en');
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('settings: daily targets', () => {
  it('saves an override, and clears it when the value is the suggestion again', async () => {
    const { ctx, repo, root } = await mountSettings();
    const { suggested } = planFor(base, 75, TODAY);
    expect(root.querySelector('#target-kcal').value).toBe(String(suggested.kcal));

    await change(root.querySelector('#target-kcal'), '2000');
    expect((await repo.getProfile()).targets).toEqual({ kcal: 2000 });
    expect(ctx.toast).toHaveBeenLastCalledWith('Settings saved');
    expect(root.querySelector('#target-kcal').value).toBe('2000');

    await change(root.querySelector('#target-kcal'), String(suggested.kcal));
    expect((await repo.getProfile()).targets).toBeUndefined();
  });

  it('refuses a value of 0 with an inline message and saves nothing', async () => {
    const { ctx, repo, root } = await mountSettings();
    await change(root.querySelector('#target-protein'), '0');
    const error = root.querySelector('#target-protein-error');
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('Enter a number above 0.');
    expect(root.querySelector('#target-protein').getAttribute('aria-invalid')).toBe('true');
    expect(await repo.getProfile()).toEqual(base);
    expect(ctx.toast).not.toHaveBeenCalled();
  });

  it('warns below the safe minimum for the profile, live and after saving, and still keeps the choice', async () => {
    const { repo, root } = await mountSettings();
    const warn = root.querySelector('.pb-alert--warn');
    expect(warn.hidden).toBe(true);

    const kcal = root.querySelector('#target-kcal');
    kcal.value = '1000';
    kcal.dispatchEvent(new Event('input'));
    expect(warn.hidden).toBe(false);
    expect(warn.textContent).toContain('1,200 kcal');

    await change(root.querySelector('#target-kcal'), '1000');
    expect((await repo.getProfile()).targets).toEqual({ kcal: 1000 });
    expect(root.querySelector('.pb-alert--warn').hidden).toBe(false);
  });

  it('reset to suggested clears every override, and is disabled when there is none', async () => {
    const { repo, root } = await mountSettings();
    const reset = () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Reset to suggested');
    expect(reset().disabled).toBe(true);

    await change(root.querySelector('#target-kcal'), '2000');
    await change(root.querySelector('#target-protein'), '150');
    expect((await repo.getProfile()).targets).toEqual({ kcal: 2000, protein: 150 });

    reset().click();
    await flush();
    expect((await repo.getProfile()).targets).toBeUndefined();
    expect(reset().disabled).toBe(true);
  });

  it('shows the target the overrides give, not the suggestion', async () => {
    const { root } = await mountSettings({ profile: { ...base, targets: { kcal: 1800 } } });
    expect(root.querySelector('#target-kcal').value).toBe('1800');
    expect(root.querySelector('#target-kcal').closest('.setting-row').textContent).toMatch(/Suggested [\d,]+ kcal/);
  });
});

describe('settings: weight goal', () => {
  it('saves the goal weight, and offers only the paces the weight allows (1% of body weight)', async () => {
    const { repo, root } = await mountSettings();
    const pace = root.querySelector('#set-pace');
    expect([...pace.options].map((o) => o.value)).toEqual(['0.25', '0.5', '0.75']);
    expect(root.textContent).toContain('Capped at 1% of body weight');

    await change(root.querySelector('#set-goal'), '70');
    expect((await repo.getProfile()).goalWeightKg).toBe(70);

    await change(pace, '0.25');
    expect((await repo.getProfile()).weeklyLossKg).toBe(0.25);
  });

  it('refuses a goal outside 30 to 400 kg', async () => {
    const { repo, root } = await mountSettings();
    await change(root.querySelector('#set-goal'), '5');
    expect(root.querySelector('#set-goal-error').hidden).toBe(false);
    expect((await repo.getProfile()).goalWeightKg).toBe(65);
  });
});

describe('settings: body details', () => {
  it('edits the body in a collapsed card, and keeps the goal, the pace and the targets', async () => {
    const { repo, root } = await mountSettings({ profile: { ...base, targets: { kcal: 2000 } } });
    const details = root.querySelector('details');
    expect(details.open).toBe(false);
    const form = details.querySelector('form');
    const [birthYear] = form.querySelectorAll('input');
    birthYear.value = '1985';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();

    const saved = await repo.getProfile();
    expect(saved).toMatchObject({ birthYear: 1985, goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75, targets: { kcal: 2000 } });
  });
});

describe('settings: preferences', () => {
  it('switches the theme with the segmented control and remembers light or dark', async () => {
    const { root } = await mountSettings();
    const choice = (value) => root.querySelector(`[data-theme-choice="${value}"]`);

    choice('dark').click();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('food-tracking.theme')).toBe('dark');
    expect(choice('dark').getAttribute('aria-pressed')).toBe('true');
    expect(choice('light').getAttribute('aria-pressed')).toBe('false');
    expect(themeChoice()).toBe('dark');

    choice('system').click();
    expect(localStorage.getItem('food-tracking.theme')).toBeNull();
    expect(choice('system').getAttribute('aria-pressed')).toBe('true');
    expect(themeChoice()).toBe('system');
  });

  it('turns the evening reminder on after asking for the permission, and stores it', async () => {
    const notifications = { permission: 'default', requestPermission: vi.fn(async () => 'granted') };
    vi.stubGlobal('Notification', notifications);
    const { ctx, repo, root } = await mountSettings();
    const sw = root.querySelector('[role="switch"]');
    expect(sw.getAttribute('aria-checked')).toBe('false');

    sw.click();
    await flush();
    expect(notifications.requestPermission).toHaveBeenCalledTimes(1);
    expect(await repo.getMeta('reminder')).toBe(true);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(ctx.toast).toHaveBeenLastCalledWith('Reminder on');

    sw.click();
    await flush();
    expect(await repo.getMeta('reminder')).toBe(false);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(ctx.toast).toHaveBeenLastCalledWith('Reminder off');
  });

  it('explains a refused notification permission in a toast, and keeps the in-app reminder on', async () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: vi.fn() });
    const { ctx, repo, root } = await mountSettings();
    root.querySelector('[role="switch"]').click();
    await flush();
    expect(ctx.toast).toHaveBeenLastCalledWith(expect.stringContaining('Notifications are blocked'), 'error');
    expect(await repo.getMeta('reminder')).toBe(true);
  });

  it('says in one line that the notification needs the app installed', async () => {
    const { root } = await mountSettings();
    expect(root.querySelector('.setting-note').textContent).toContain('installed');
  });
});

describe('settings: version', () => {
  it('shows the version of package.json at the bottom of the page, as the line that opens What\'s new', async () => {
    const { root } = await mountSettings();
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf8'));
    const line = root.lastElementChild.querySelector('hub-changelog');
    expect(line).not.toBeNull();
    expect(line.querySelector('.hub-changelog-text').textContent).toContain(`Version ${pkg.version}`);
  });
});

describe('reminder service', () => {
  const day = (hour, minute = 0) => new Date(2026, 11, 6, hour, minute);

  it('schedules the background check (at most every 12 h) when the permission is granted', async () => {
    const register = vi.fn(async () => {});
    const registration = { periodicSync: { register, unregister: vi.fn(async () => {}) } };
    const repo = createRepository(memoryKv());
    const result = await setReminderEnabled({
      repo, enabled: true, lang: 'fr', registration,
      notifications: { permission: 'granted', requestPermission: async () => 'granted' },
    });
    expect(register).toHaveBeenCalledWith('evening-reminder', { minInterval: 12 * 60 * 60 * 1000 });
    expect(result).toEqual({ enabled: true, permission: 'granted', background: true });
  });

  it('does not schedule anything without the permission, and cancels the check when switched off', async () => {
    const register = vi.fn(async () => {});
    const unregister = vi.fn(async () => {});
    const registration = { periodicSync: { register, unregister } };
    const repo = createRepository(memoryKv());
    const refused = await setReminderEnabled({ repo, enabled: true, registration, notifications: { permission: 'denied' } });
    expect(refused).toEqual({ enabled: true, permission: 'denied', background: false });
    expect(register).not.toHaveBeenCalled();

    const off = await setReminderEnabled({ repo, enabled: false, registration, notifications: { permission: 'granted' } });
    expect(unregister).toHaveBeenCalledWith('evening-reminder');
    expect(off.enabled).toBe(false);
    expect(await repo.getMeta('reminder')).toBe(false);
  });

  it('is in-app only where notifications do not exist', async () => {
    const repo = createRepository(memoryKv());
    const result = await setReminderEnabled({ repo, enabled: true, registration: null, notifications: undefined });
    expect(result.permission).toBe('unsupported');
    expect(await repo.getMeta('reminder')).toBe(true);
  });

  it('keeps the worker language in the reminder cache', async () => {
    const put = vi.fn(async () => {});
    vi.stubGlobal('caches', { open: async () => ({ put }) });
    const repo = createRepository(memoryKv());
    await setReminderEnabled({ repo, enabled: true, lang: 'fr', registration: null, notifications: { permission: 'denied' } });
    expect(put).toHaveBeenCalledTimes(1);
    expect(String(put.mock.calls[0][0])).toMatch(/\/reminder-lang$/);
    expect(await put.mock.calls[0][1].text()).toBe('fr');
  });

  it('shows the in-app reminder once a day, after 18:30, when nothing is logged', async () => {
    const repo = createRepository(memoryKv());
    await repo.setMeta('reminder', true);
    const notify = vi.fn();
    const args = { repo, today: TODAY, notify, registration: null, notifications: undefined };

    expect(await checkReminder({ ...args, now: day(9) })).toBe(false);
    expect(await checkReminder({ ...args, now: day(19), meals: [{ day: TODAY }] })).toBe(false);
    expect(await checkReminder({ ...args, now: day(19) })).toBe(true);
    expect(await checkReminder({ ...args, now: day(20) })).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await repo.getMeta('reminder-last')).toBe(TODAY);
  });

  it('does nothing at all when the reminder is off', async () => {
    const repo = createRepository(memoryKv());
    const notify = vi.fn();
    expect(await checkReminder({ repo, today: TODAY, now: day(20), notify, registration: null, notifications: undefined })).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it('computes the in-app due rule on its own', () => {
    const due = { enabled: true, now: day(18, 30), today: TODAY, loggedToday: false, shownDay: null };
    expect(inAppReminderDue(due)).toBe(true);
    expect(inAppReminderDue({ ...due, now: day(18, 29) })).toBe(false);
    expect(inAppReminderDue({ ...due, loggedToday: true })).toBe(false);
    expect(inAppReminderDue({ ...due, shownDay: TODAY })).toBe(false);
    expect(inAppReminderDue({ ...due, enabled: false })).toBe(false);
  });
});

describe('settings: your data', () => {
  it('wipes the device only after the confirmation sheet', async () => {
    const { ctx, repo, root } = await mountSettings();
    await repo.setMeta('reminder', true);
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'Delete data on this device').click();
    expect(ctx.openSheet).toHaveBeenCalledTimes(1);
    const sheet = ctx.openSheet.mock.calls[0][0];
    expect(sheet.querySelector('[data-first]').textContent).toBe('Cancel');
    expect(await repo.getProfile()).not.toBeNull();

    sheet.querySelector('.pb-btn--danger-solid').click();
    await flush();
    expect(await repo.getProfile()).toBeNull();
    expect(await repo.getMeta('reminder')).toBeFalsy();
    expect(ctx.closeSheet).toHaveBeenCalledWith({ restore: false });
    expect(ctx.navigate).toHaveBeenCalledWith('/');
  });

  it('exports the data as a JSON download', async () => {
    const { root } = await mountSettings();
    const createObjectURL = vi.fn(() => 'blob:food');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clicked = [];
    const anchor = globalThis.HTMLAnchorElement.prototype;
    const click = anchor.click;
    anchor.click = function clickRecord() { clicked.push(this.download); };
    try {
      [...root.querySelectorAll('button')].find((b) => b.textContent === 'Export').click();
      await flush();
    } finally {
      anchor.click = click;
    }
    expect(clicked).toEqual([`food-tracking-${TODAY}.json`]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('no longer repeats the account or the language (the Hub and the profile menu own them)', async () => {
    const { root } = await mountSettings();
    expect(root.querySelector('select[name="language"]')).toBeNull();
    expect(root.textContent).not.toContain('Sign in with your account');
    expect(root.textContent).toContain('Your data stays on this device');
  });

  it('renders in French too, with no placeholder left', async () => {
    setLanguage('fr');
    const { root } = await mountSettings();
    expect(root.textContent).toContain('Objectifs quotidiens');
    expect(root.textContent).not.toMatch(/\{\w+\}|undefined|NaN/);
  });
});
