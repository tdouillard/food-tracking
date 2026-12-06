/* Local data store. Everything the user records is a record { id, kind, data, updatedAt, deleted } in a key-value store
   (IndexedDB in the browser, a Map in tests): `meal:<id>`, `weight:<YYYY-MM-DD>` and `profile:me`.
   Deleting leaves a tombstone (deleted: true) so the deletion reaches the other devices; the newest `updatedAt` wins on merge. */
import { dayKey, isDayKey } from '../core/dates.js';
import { MEAL_TYPES, mealTypeForHour, parseGrams } from '../core/nutrition.js';

const KINDS = ['meal', 'weight', 'profile'];
const isRecordKey = (key) => typeof key === 'string' && KINDS.some((k) => key.startsWith(k + ':'));
const META_PREFIX = 'meta:';
const nowIso = () => new Date().toISOString();

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ---- validation ---- */

function cleanItem(item) {
  const grams = Number(item?.grams);
  if (!item?.name || !(grams > 0)) throw new Error('Invalid food item');
  const per100 = {};
  for (const [k, v] of Object.entries(item.per100 || {})) per100[k] = Math.max(0, Number(v) || 0);
  /* `portion`: a custom entry typed as one serving (grams is then just 100, the per100 values are the whole portion). */
  return { name: String(item.name).slice(0, 200), brand: item.brand ? String(item.brand).slice(0, 120) : '', grams, per100, ...(item.portion ? { portion: true } : {}) };
}

function cleanMeal(meal) {
  if (!isDayKey(meal?.day)) throw new Error('Invalid day');
  if (!MEAL_TYPES.includes(meal.type)) throw new Error('Invalid meal type');
  if (!Array.isArray(meal.items) || !meal.items.length) throw new Error('A meal needs at least one food');
  return {
    id: meal.id || newId(),
    day: meal.day,
    type: meal.type,
    ts: meal.ts || nowIso(),
    items: meal.items.map(cleanItem),
  };
}

/* ---- legacy (v1) data: `meal_<id>` keys holding { name, timestamp, products: [{ name, quantity, nutrition (per 100 g) }] } ---- */

export function legacyMealToMeal(old) {
  const date = new Date(old.timestamp);
  const items = (old.products || []).map((p) => ({
    name: p.name || old.name || 'Food',
    brand: p.brand || '',
    grams: parseGrams(p.quantity) || 100,
    per100: {
      kcal: p.nutrition?.energy || 0, protein: p.nutrition?.proteins || 0, carbs: p.nutrition?.carbohydrates || 0,
      fat: p.nutrition?.fat || 0, sugars: p.nutrition?.sugars || 0, fiber: p.nutrition?.fiber || 0, salt: p.nutrition?.salt || 0,
    },
  }));
  return { id: String(old.id || newId()).replace(/^meal_/, ''), day: dayKey(date), type: mealTypeForHour(date.getHours()), ts: date.toISOString(), items };
}

export function createRepository(kv, { now = nowIso, onChange = () => {} } = {}) {
  const read = async (id) => (await kv.get(id)) || null;

  async function put(record, { notify = true } = {}) {
    await kv.set(record.id, record);
    if (notify) onChange(record);
    return record;
  }

  async function listKind(kind) {
    const keys = (await kv.keys()).filter((k) => typeof k === 'string' && k.startsWith(kind + ':'));
    const records = await Promise.all(keys.map(read));
    return records.filter((r) => r && !r.deleted);
  }

  async function tombstone(id) {
    const existing = await read(id);
    if (!existing || existing.deleted) return;
    await put({ ...existing, data: {}, deleted: true, updatedAt: now() });
  }

  const repo = {
    /* ---- meals ---- */
    async listMeals() {
      return (await listKind('meal')).map((r) => r.data).sort((a, b) => b.ts.localeCompare(a.ts));
    },
    async saveMeal(meal) {
      const data = cleanMeal(meal);
      await put({ id: `meal:${data.id}`, kind: 'meal', data, updatedAt: now(), deleted: false });
      return data;
    },
    deleteMeal: (id) => tombstone(`meal:${id}`),
    /* Removes one food (by index) from a meal; the whole meal when it was the last food. Returns the meal as it was, for Undo. */
    async removeMealItem(id, index) {
      const record = await read(`meal:${id}`);
      if (!record || record.deleted) return null;
      const before = record.data;
      const items = before.items.filter((_, i) => i !== index);
      if (items.length === before.items.length) return null;
      if (!items.length) await tombstone(`meal:${id}`);
      else await put({ ...record, data: { ...before, items }, updatedAt: now() });
      return before;
    },
    /* Puts a meal back exactly as it was (Undo of a delete). */
    async restoreMeal(meal) {
      const data = cleanMeal(meal);
      await put({ id: `meal:${data.id}`, kind: 'meal', data, updatedAt: now(), deleted: false });
      return data;
    },

    /* ---- weight: one manual weigh-in per day (`weight:<date>`), imported ones are `weight:withings:<id>` ---- */
    async listWeights() {
      return (await listKind('weight')).map((r) => ({ source: 'manual', ...r.data })).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
    },
    async saveWeight(date, kg) {
      const value = Math.round(Number(kg) * 10) / 10;
      if (!isDayKey(date)) throw new Error('Invalid day');
      if (!(value >= 25 && value <= 400)) throw new Error('Invalid weight');
      await put({ id: `weight:${date}`, kind: 'weight', data: { date, kg: value, source: 'manual' }, updatedAt: now(), deleted: false });
      return { date, kg: value, source: 'manual' };
    },
    /* Deletes a weigh-in by its record id's suffix: a day (manual) or `withings:<id>` (imported). */
    deleteWeight: (key) => tombstone(`weight:${key}`),
    async restoreWeight(entry) {
      const id = entry.source === 'withings' && entry.externalId ? `weight:withings:${entry.externalId}` : `weight:${entry.date}`;
      await put({ id, kind: 'weight', data: entry, updatedAt: now(), deleted: false });
      return entry;
    },

    /* ---- profile ---- */
    async getProfile() {
      const record = await read('profile:me');
      return record && !record.deleted ? record.data : null;
    },
    async saveProfile(profile) {
      await put({ id: 'profile:me', kind: 'profile', data: profile, updatedAt: now(), deleted: false });
      return profile;
    },

    /* ---- sync and backup ---- */
    async all() {
      const keys = (await kv.keys()).filter(isRecordKey);
      return (await Promise.all(keys.map(read))).filter(Boolean);
    },
    async changedSince(iso) {
      return (await repo.all()).filter((r) => !iso || r.updatedAt > iso);
    },
    /* Merges records from elsewhere (another device, a backup): the newer `updatedAt` wins. Returns how many were applied. */
    async applyRemote(records) {
      let applied = 0;
      for (const record of records) {
        if (!record?.id || !isRecordKey(record.id) || !record.updatedAt) continue;
        const local = await read(record.id);
        if (local && local.updatedAt >= record.updatedAt) continue;
        await put({ id: record.id, kind: record.kind, data: record.data, updatedAt: record.updatedAt, deleted: Boolean(record.deleted) }, { notify: false });
        applied += 1;
      }
      return applied;
    },

    async exportData() {
      return { app: 'food-tracking', version: 2, exportedAt: now(), records: (await repo.all()).filter((r) => !r.deleted) };
    },
    /* Accepts a v2 export or the v1 one ({ meals: [...] }). Returns the number of records merged. */
    async importData(data) {
      if (data?.app === 'food-tracking' && Array.isArray(data.records)) {
        const applied = await repo.applyRemote(data.records);
        data.records.length && onChange(null);
        return applied;
      }
      if (Array.isArray(data?.meals)) {
        let count = 0;
        for (const old of data.meals) {
          try {
            const meal = legacyMealToMeal(old);
            await put({ id: `meal:${meal.id}`, kind: 'meal', data: cleanMeal(meal), updatedAt: old.updatedAt || old.timestamp || now(), deleted: false }, { notify: false });
            count += 1;
          } catch { /* skip a meal that cannot be read */ }
        }
        count && onChange(null);
        return count;
      }
      throw new Error('Invalid data format');
    },

    /* Moves v1 meals (`meal_<id>` keys) into records, then removes them. Safe to run on every start. */
    async migrateLegacy() {
      const keys = (await kv.keys()).filter((k) => typeof k === 'string' && k.startsWith('meal_'));
      let moved = 0;
      for (const key of keys) {
        const old = await kv.get(key);
        try {
          const meal = cleanMeal(legacyMealToMeal({ ...old, id: old?.id || key }));
          if (!(await read(`meal:${meal.id}`))) {
            await put({ id: `meal:${meal.id}`, kind: 'meal', data: meal, updatedAt: old.updatedAt || old.timestamp || now(), deleted: false }, { notify: false });
            moved += 1;
          }
          await kv.del(key);
        } catch { /* leave an unreadable legacy entry untouched */ }
      }
      return moved;
    },

    /* Small values that never sync (last sync times). */
    getMeta: (name) => kv.get(META_PREFIX + name),
    setMeta: (name, value) => kv.set(META_PREFIX + name, value),

    /* Wipes everything on this device (records and sync markers). The account's remote copy is not touched. */
    async clearAll() {
      const keys = (await kv.keys()).filter((k) => isRecordKey(k) || (typeof k === 'string' && k.startsWith(META_PREFIX)));
      await Promise.all(keys.map((k) => kv.del(k)));
    },
  };
  return repo;
}
