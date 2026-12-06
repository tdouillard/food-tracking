/* Nutrition maths. A food item is { name, brand?, grams, per100: { kcal, protein, carbs, fat, sugars, fiber, salt } }:
   the values per 100 g/ml never change, only `grams` does. A meal is { day, type, items: [...] }. */

export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'sugars', 'fiber', 'salt'];
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];

export const emptyNutrition = () => Object.fromEntries(NUTRIENTS.map((n) => [n, 0]));

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export function itemNutrition(item) {
  const factor = num(item?.grams) / 100;
  return Object.fromEntries(NUTRIENTS.map((n) => [n, num(item?.per100?.[n]) * factor]));
}

export function sumNutrition(list) {
  const total = emptyNutrition();
  for (const part of list) for (const n of NUTRIENTS) total[n] += num(part?.[n]);
  return total;
}

export const mealNutrition = (meal) => sumNutrition((meal?.items || []).map(itemNutrition));

/* Share of calories from each macro (protein and carbs 4 kcal/g, fat 9 kcal/g), in whole percent. */
export function macroSplit(n) {
  const p = num(n.protein) * 4;
  const c = num(n.carbs) * 4;
  const f = num(n.fat) * 9;
  const total = p + c + f;
  if (!total) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: Math.round((p / total) * 100), carbs: Math.round((c / total) * 100), fat: Math.round((f / total) * 100) };
}

/* "150", "150g", "1.5 kg", "250 ml", "2 oz" → grams (ml counts as g). Unparseable → null. */
export function parseGrams(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(g|kg|ml|cl|dl|l|oz|lb)?$/);
  if (!m) return null;
  const factor = { g: 1, kg: 1000, ml: 1, cl: 10, dl: 100, l: 1000, oz: 28.35, lb: 453.59 }[m[2] || 'g'];
  return Number(m[1]) * factor;
}

export const round = (value, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(num(value) * f) / f;
};

/* Meals of one day, grouped by type, with their totals. */
export function dayTotals(meals, day) {
  const mine = meals.filter((m) => m.day === day);
  return {
    meals: mine,
    total: sumNutrition(mine.map(mealNutrition)),
    byType: Object.fromEntries(MEAL_TYPES.map((type) => {
      const list = mine.filter((m) => m.type === type);
      return [type, { meals: list, total: sumNutrition(list.map(mealNutrition)) }];
    })),
  };
}

/* Calories per logged day: { 'YYYY-MM-DD': kcal }. */
export function kcalByDay(meals) {
  const out = {};
  for (const meal of meals) out[meal.day] = (out[meal.day] || 0) + mealNutrition(meal).kcal;
  return out;
}

/* Meal type suggested by the hour of the day. */
export function mealTypeForHour(hour) {
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}
