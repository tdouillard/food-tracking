/* Daily calorie and macro targets for a weight-loss goal.
   BMR: Mifflin-St Jeor. Maintenance (TDEE) = BMR x activity. One kilo of body fat ≈ 7700 kcal.
   The plan never goes below a safe floor and never asks for more than 1% of body weight (max 1 kg) per week. */
import { ageOn } from './dates.js';

export const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };
export const KCAL_PER_KG = 7700;
export const MIN_KCAL = { male: 1500, female: 1200 };
export const PACES = [0.25, 0.5, 0.75, 1];

export function bmr({ sex, weightKg, heightCm, age }) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export const tdee = (input, activity) => bmr(input) * (ACTIVITY[activity] ?? ACTIVITY.sedentary);

export const maxWeeklyLoss = (weightKg) => Math.min(1, Math.round(weightKg * 0.01 * 100) / 100);

export const bmi = (weightKg, heightCm) => weightKg / (heightCm / 100) ** 2;

const roundTo10 = (n) => Math.round(n / 10) * 10;

/* The plan for `weightKg` today. Maintenance when there is nothing to lose (goal reached) or the pace is 0. */
export function planFor(profile, weightKg, today) {
  const sex = profile.sex === 'male' ? 'male' : 'female';
  const maintenance = tdee({ sex, weightKg, heightCm: profile.heightCm, age: ageOn(profile.birthYear, today) }, profile.activity);
  const wantsLoss = weightKg > profile.goalWeightKg;
  const weeklyLossKg = wantsLoss ? Math.min(Math.max(profile.weeklyLossKg ?? 0.5, 0), maxWeeklyLoss(weightKg)) : 0;
  const wanted = maintenance - (weeklyLossKg * KCAL_PER_KG) / 7;
  const floor = MIN_KCAL[sex];
  const floored = wanted < floor;
  const target = roundTo10(Math.max(wanted, floor));

  const protein = Math.min(Math.round(1.6 * weightKg), Math.round((target * 0.35) / 4));
  const fat = Math.round((target * 0.25) / 9);
  const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));

  /* The user may override the suggested targets in Settings (`profile.targets`: { kcal, protein, carbs, fat }, any subset). */
  const own = profile.targets || {};
  const pick = (value, fallback) => (Number(value) > 0 ? Math.round(Number(value)) : fallback);
  const suggested = { kcal: target, protein, carbs, fat };
  const finalTarget = pick(own.kcal, target);

  return {
    suggested,
    custom: Boolean(own.kcal || own.protein || own.carbs || own.fat),
    maintenance: roundTo10(maintenance),
    target: finalTarget,
    deficit: roundTo10(maintenance) - target,
    weeklyLossKg: floored ? Math.round(((maintenance - target) * 7 / KCAL_PER_KG) * 100) / 100 : weeklyLossKg,
    floored,
    macros: { protein: pick(own.protein, protein), carbs: pick(own.carbs, carbs), fat: pick(own.fat, fat) },
  };
}
