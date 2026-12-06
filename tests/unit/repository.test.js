import { describe, expect, it } from 'vitest';
import { createRepository, legacyMealToMeal } from '../../src/services/repository.js';
import { createSync } from '../../src/services/sync.js';

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()], m };
};
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 6, 10, 0, tick++)).toISOString();
const repoWith = (kv = memoryKv(), extra = {}) => createRepository(kv, { now: clock, ...extra });
const meal = { day: '2026-12-06', type: 'lunch', items: [{ name: 'Rice', grams: 150, per100: { kcal: 130 } }] };

describe('repository', () => {
  it('saves, lists and deletes meals with a tombstone', async () => {
    const kv = memoryKv();
    const repo = repoWith(kv);
    const saved = await repo.saveMeal(meal);
    expect((await repo.listMeals()).map((m) => m.id)).toEqual([saved.id]);
    await repo.deleteMeal(saved.id);
    expect(await repo.listMeals()).toEqual([]);
    expect(kv.m.get(`meal:${saved.id}`).deleted).toBe(true);
  });

  it('rejects invalid meals and weights', async () => {
    const repo = repoWith();
    await expect(repo.saveMeal({ ...meal, items: [] })).rejects.toThrow();
    await expect(repo.saveMeal({ ...meal, day: 'tomorrow' })).rejects.toThrow();
    await expect(repo.saveMeal({ ...meal, type: 'brunch' })).rejects.toThrow();
    await expect(repo.saveMeal({ ...meal, items: [{ name: 'x', grams: 0, per100: {} }] })).rejects.toThrow();
    await expect(repo.saveWeight('2026-12-06', 5)).rejects.toThrow();
    await expect(repo.saveWeight('nope', 70)).rejects.toThrow();
  });

  it('keeps one weigh-in per day, rounded to 0.1 kg', async () => {
    const repo = repoWith();
    await repo.saveWeight('2026-12-06', 80.04);
    await repo.saveWeight('2026-12-06', 79.96);
    await repo.saveWeight('2026-12-05', 81);
    expect(await repo.listWeights()).toEqual([{ date: '2026-12-05', kg: 81, source: 'manual' }, { date: '2026-12-06', kg: 80, source: 'manual' }]);
  });

  it('removes one food from a meal, drops the meal with its last food, and restores it', async () => {
    const repo = repoWith();
    const item = (name) => ({ name, grams: 100, per100: { kcal: 100 } });
    const meal = await repo.saveMeal({ day: '2026-12-06', type: 'lunch', items: [item('a'), item('b')] });
    const before = await repo.removeMealItem(meal.id, 0);
    expect((await repo.listMeals())[0].items.map((i) => i.name)).toEqual(['b']);
    await repo.removeMealItem(meal.id, 0);
    expect(await repo.listMeals()).toEqual([]);
    await repo.restoreMeal(before);
    expect((await repo.listMeals())[0].items).toHaveLength(2);
  });

  it('keeps one trend value per day: manual beats an imported weigh-in', async () => {
    const { dailyWeights } = await import('../../src/core/weight.js');
    const days = dailyWeights([
      { date: '2026-12-06', kg: 80, source: 'withings', time: '07:00' },
      { date: '2026-12-06', kg: 81, source: 'manual' },
      { date: '2026-12-05', kg: 82, source: 'withings', time: '09:00' },
      { date: '2026-12-05', kg: 83, source: 'withings', time: '07:00' },
    ]);
    expect(days.find((d) => d.date === '2026-12-06').kg).toBe(81);
    expect(days.find((d) => d.date === '2026-12-05').kg).toBe(83);
  });

  it('merges remote records by newest updatedAt and never re-notifies', async () => {
    const changes = [];
    const repo = repoWith(memoryKv(), { onChange: (r) => changes.push(r) });
    await repo.saveWeight('2026-12-06', 80);
    changes.length = 0;
    const local = (await repo.all())[0];
    const older = { ...local, data: { date: '2026-12-06', kg: 99 }, updatedAt: '2000-01-01T00:00:00.000Z' };
    const newer = { ...local, data: { date: '2026-12-06', kg: 70 }, updatedAt: '2999-01-01T00:00:00.000Z' };
    expect(await repo.applyRemote([older])).toBe(0);
    expect(await repo.applyRemote([newer, { id: 'bogus:1', updatedAt: 'x' }, null])).toBe(1);
    expect((await repo.listWeights())[0].kg).toBe(70);
    expect(changes).toEqual([]);
  });

  it('round-trips an export and imports the previous version’s format', async () => {
    const a = repoWith();
    await a.saveMeal(meal);
    await a.saveWeight('2026-12-06', 80);
    const b = repoWith();
    expect(await b.importData(await a.exportData())).toBe(2);
    expect(await b.listMeals()).toHaveLength(1);

    const legacy = { version: '1.0', meals: [{ id: 'meal_1', name: 'Lunch', timestamp: '2026-12-01T12:30:00', products: [{ name: 'Pasta', quantity: '200g', nutrition: { energy: 350, proteins: 12, carbohydrates: 70, fat: 2 } }] }] };
    const c = repoWith();
    expect(await c.importData(legacy)).toBe(1);
    const [m] = await c.listMeals();
    expect(m).toMatchObject({ day: '2026-12-01', type: 'lunch' });
    expect(m.items[0]).toMatchObject({ name: 'Pasta', grams: 200, per100: { kcal: 350, protein: 12 } });
    await expect(c.importData({ nope: 1 })).rejects.toThrow('Invalid data format');
  });

  it('migrates legacy meal_ keys once and removes them', async () => {
    const kv = memoryKv();
    kv.m.set('meal_abc', { id: 'meal_abc', timestamp: '2026-11-30T08:00:00', products: [{ name: 'Oats', quantity: '50g', nutrition: { energy: 370 } }] });
    kv.m.set('meal_broken', { id: 'meal_broken', timestamp: 'garbage', products: [] });
    const repo = repoWith(kv);
    expect(await repo.migrateLegacy()).toBe(1);
    expect(await repo.migrateLegacy()).toBe(0);
    expect(kv.m.has('meal_abc')).toBe(false);
    expect(kv.m.has('meal_broken')).toBe(true);
    expect((await repo.listMeals())[0]).toMatchObject({ day: '2026-11-30', type: 'breakfast' });
    expect(legacyMealToMeal({ timestamp: '2026-11-30T20:00:00', products: [] }).type).toBe('dinner');
  });

  it('wipes records and sync markers only', async () => {
    const kv = memoryKv();
    const repo = repoWith(kv);
    await repo.saveWeight('2026-12-06', 80);
    await repo.setMeta('sync.at', 'x');
    kv.m.set('other', 1);
    await repo.clearAll();
    expect([...kv.m.keys()]).toEqual(['other']);
  });
});

describe('sync', () => {
  const makeClient = (remoteRows = []) => {
    const calls = [];
    return {
      calls,
      user: { id: 'u1' },
      async rest(path, opts = {}) {
        calls.push({ path, ...opts });
        if (!opts.method) return remoteRows;
        return null;
      },
    };
  };
  const auth = (hasAccess = true) => ({ hasAccess });

  it('does nothing without access to the app', async () => {
    const client = makeClient();
    const sync = createSync({ repo: repoWith(), client, auth: auth(false) });
    expect(await sync.sync()).toMatchObject({ skipped: true });
    expect(client.calls).toEqual([]);
  });

  it('pulls newer records, then pushes only what is local and new', async () => {
    const repo = repoWith();
    await repo.saveWeight('2026-12-05', 81);
    const row = { id: 'weight:2026-12-06', kind: 'weight', data: { date: '2026-12-06', kg: 80 }, updated_at: '2026-12-06T09:00:00+00:00', deleted: false };
    const client = makeClient([row]);
    const sync = createSync({ repo, client, auth: auth(), now: clock });

    expect(await sync.sync()).toEqual({ skipped: false, pulled: 1, pushed: 1 });
    expect((await repo.listWeights()).map((w) => w.date)).toEqual(['2026-12-05', '2026-12-06']);
    const push = client.calls.find((c) => c.method === 'POST');
    expect(push.path).toBe('/records?on_conflict=user_id,id');
    expect(push.headers.Prefer).toContain('merge-duplicates');
    expect(push.body).toHaveLength(1);
    expect(push.body[0]).toMatchObject({ user_id: 'u1', id: 'weight:2026-12-05', kind: 'weight' });

    /* Second run: asks only for what changed after the last pulled record, and has nothing to send. */
    client.calls.length = 0;
    expect(await sync.sync()).toMatchObject({ pulled: 0, pushed: 0 });
    expect(client.calls[0].path).toContain('updated_at=gt.2026-12-06T09%3A00%3A00.000Z');
    expect(client.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('propagates deletions and runs one sync at a time', async () => {
    const repo = repoWith();
    const saved = await repo.saveMeal(meal);
    const client = makeClient();
    const sync = createSync({ repo, client, auth: auth(), now: clock });
    const [a, b] = [sync.sync(), sync.sync()];
    expect(a).toBe(b);
    await a;
    await repo.deleteMeal(saved.id);
    client.calls.length = 0;
    await sync.sync();
    expect(client.calls.find((c) => c.method === 'POST').body[0]).toMatchObject({ id: `meal:${saved.id}`, deleted: true });
  });
});
