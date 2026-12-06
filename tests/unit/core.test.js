import { describe, expect, it } from 'vitest';
import { addDays, dayKey, daysBetween, isDayKey, lastDays } from '../../src/core/dates.js';
import { ACTIVITY, bmr, maxWeeklyLoss, planFor, tdee } from '../../src/core/goals.js';
import { insights } from '../../src/core/insights.js';
import { bestStreak, badgesFor, dailyMessage, isOnTarget, loggingStreak } from '../../src/core/motivation.js';
import { dayTotals, itemNutrition, kcalByDay, macroSplit, mealNutrition, mealTypeForHour, parseGrams, sumNutrition } from '../../src/core/nutrition.js';
import { etaToGoal, goalProgress, summarize, trendSeries, weeklyRate } from '../../src/core/weight.js';

const food = (grams, kcal, protein = 0, carbs = 0, fat = 0) => ({ name: 'x', grams, per100: { kcal, protein, carbs, fat } });

describe('dates', () => {
  it('formats local day keys and does day arithmetic across month and DST boundaries', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-03-30', '2026-03-28')).toBe(-2);
    expect(lastDays('2026-12-06', 3)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
  });
  it('validates day keys', () => {
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('2026-2-3')).toBe(false);
    expect(isDayKey('2026-12-06')).toBe(true);
  });
});

describe('nutrition', () => {
  it('scales per-100 values by grams and sums a meal', () => {
    expect(itemNutrition(food(150, 200)).kcal).toBe(300);
    const meal = { items: [food(100, 100, 10), food(50, 400, 0, 20, 5)] };
    const total = mealNutrition(meal);
    expect(total.kcal).toBe(300);
    expect(total.protein).toBe(10);
    expect(total.carbs).toBe(10);
    expect(total.fat).toBe(2.5);
  });
  it('ignores negative, missing and non-numeric values', () => {
    expect(itemNutrition({ grams: -5, per100: { kcal: 100 } }).kcal).toBe(0);
    expect(itemNutrition({ grams: 100, per100: { kcal: 'abc' } }).kcal).toBe(0);
    expect(sumNutrition([{ kcal: 10 }, null, { kcal: 'x' }]).kcal).toBe(10);
  });
  it('splits macros by calories', () => {
    expect(macroSplit({ protein: 25, carbs: 25, fat: 11.11 })).toEqual({ protein: 33, carbs: 33, fat: 33 });
    expect(macroSplit({})).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });
  it('parses amounts', () => {
    expect(parseGrams('150')).toBe(150);
    expect(parseGrams('1,5 kg')).toBe(1500);
    expect(parseGrams('25 cl')).toBe(250);
    expect(parseGrams('lots')).toBeNull();
    expect(parseGrams('')).toBeNull();
  });
  it('groups a day by meal type and totals calories per day', () => {
    const meals = [
      { day: '2026-12-06', type: 'lunch', items: [food(100, 100)] },
      { day: '2026-12-06', type: 'lunch', items: [food(100, 50)] },
      { day: '2026-12-05', type: 'dinner', items: [food(100, 700)] },
    ];
    const d = dayTotals(meals, '2026-12-06');
    expect(d.total.kcal).toBe(150);
    expect(d.byType.lunch.meals).toHaveLength(2);
    expect(d.byType.dinner.meals).toHaveLength(0);
    expect(kcalByDay(meals)).toEqual({ '2026-12-06': 150, '2026-12-05': 700 });
    expect(mealTypeForHour(8)).toBe('breakfast');
    expect(mealTypeForHour(20)).toBe('dinner');
  });
});

describe('goals', () => {
  it('computes Mifflin-St Jeor BMR and maintenance', () => {
    expect(bmr({ sex: 'male', weightKg: 80, heightCm: 180, age: 30 })).toBe(1780);
    expect(bmr({ sex: 'female', weightKg: 70, heightCm: 165, age: 40 })).toBeCloseTo(1370.25, 2);
    expect(tdee({ sex: 'male', weightKg: 80, heightCm: 180, age: 30 }, 'moderate')).toBeCloseTo(1780 * ACTIVITY.moderate, 5);
  });
  const profile = { sex: 'male', birthYear: 1996, heightCm: 180, activity: 'moderate', goalWeightKg: 75, weeklyLossKg: 0.5 };
  it('subtracts the deficit for the chosen pace (7700 kcal/kg)', () => {
    const plan = planFor(profile, 80, '2026-12-06');
    expect(plan.maintenance).toBe(2760);
    expect(plan.target).toBe(2210);
    expect(plan.floored).toBe(false);
    expect(plan.weeklyLossKg).toBe(0.5);
    expect(plan.macros.protein).toBe(128);
    expect(plan.macros.carbs * 4 + plan.macros.protein * 4 + plan.macros.fat * 9).toBeLessThanOrEqual(plan.target + 20);
  });
  it('never goes below the safe floor and reports the real pace', () => {
    const plan = planFor({ sex: 'female', birthYear: 1990, heightCm: 155, activity: 'sedentary', goalWeightKg: 45, weeklyLossKg: 1 }, 55, '2026-12-06');
    expect(plan.target).toBe(1200);
    expect(plan.floored).toBe(true);
    expect(plan.weeklyLossKg).toBeLessThan(0.5);
  });
  it('caps the pace at 1% of body weight and goes to maintenance once the goal is reached', () => {
    expect(maxWeeklyLoss(60)).toBe(0.6);
    expect(maxWeeklyLoss(150)).toBe(1);
    expect(planFor({ ...profile, goalWeightKg: 50, weeklyLossKg: 1 }, 60, '2026-12-06').weeklyLossKg).toBe(0.6);
    const done = planFor(profile, 74, '2026-12-06');
    expect(done.weeklyLossKg).toBe(0);
    expect(done.target).toBe(done.maintenance);
  });
});

describe('weight trend', () => {
  const entries = [
    { date: '2026-12-01', kg: 90 },
    { date: '2026-12-02', kg: 91 },
    { date: '2026-12-03', kg: 89 },
    { date: '2026-12-08', kg: 88 },
  ];
  it('smooths daily noise and starts at the first weigh-in', () => {
    const s = trendSeries([...entries].reverse());
    expect(s[0]).toEqual({ date: '2026-12-01', kg: 90, trend: 90 });
    expect(s[1].trend).toBeGreaterThan(90);
    expect(s[1].trend).toBeLessThan(90.2);
    expect(s[3].trend).toBeLessThan(s[2].trend);
  });
  it('estimates the weekly pace from the trend, and refuses to guess with too little data', () => {
    expect(weeklyRate(trendSeries([{ date: '2026-12-01', kg: 90 }]))).toBeNull();
    expect(weeklyRate(trendSeries([{ date: '2026-12-01', kg: 90 }, { date: '2026-12-03', kg: 89 }]))).toBeNull();
    const steady = trendSeries(Array.from({ length: 29 }, (_, i) => ({ date: addDays('2026-11-01', i), kg: 90 - i * 0.1 })));
    const rate = weeklyRate(steady);
    expect(rate).toBeLessThan(-0.3);
    expect(rate).toBeGreaterThan(-0.8);
  });
  it('projects the goal date only when moving toward it', () => {
    expect(etaToGoal({ trendKg: 80, goalKg: 75, ratePerWeek: -0.5, today: '2026-12-06' })).toBe(addDays('2026-12-06', 70));
    expect(etaToGoal({ trendKg: 80, goalKg: 75, ratePerWeek: 0.2, today: '2026-12-06' })).toBeNull();
    expect(etaToGoal({ trendKg: 80, goalKg: 75, ratePerWeek: null, today: '2026-12-06' })).toBeNull();
    expect(etaToGoal({ trendKg: 74, goalKg: 75, ratePerWeek: 0, today: '2026-12-06' })).toBe('2026-12-06');
  });
  it('measures progress toward the goal between 0 and 1', () => {
    expect(goalProgress({ startKg: 90, currentKg: 85, goalKg: 80 })).toBe(0.5);
    expect(goalProgress({ startKg: 90, currentKg: 95, goalKg: 80 })).toBe(0);
    expect(goalProgress({ startKg: 90, currentKg: 70, goalKg: 80 })).toBe(1);
  });
  it('summarizes for the screens', () => {
    expect(summarize([], { goalWeightKg: 80 }, '2026-12-06')).toBeNull();
    const s = summarize(trendSeries(entries), { startWeightKg: 90, goalWeightKg: 80 }, '2026-12-10');
    expect(s.latestKg).toBe(88);
    expect(s.toGoKg).toBeGreaterThan(8);
    expect(s.reached).toBe(false);
  });
});

describe('motivation', () => {
  it('keeps the logging streak alive until the day is over', () => {
    expect(loggingStreak(['2026-12-04', '2026-12-05'], '2026-12-06')).toBe(2);
    expect(loggingStreak(['2026-12-04', '2026-12-05', '2026-12-06'], '2026-12-06')).toBe(3);
    expect(loggingStreak(['2026-12-01', '2026-12-02'], '2026-12-06')).toBe(0);
  });
  it('finds the best streak, ignoring duplicates and order', () => {
    expect(bestStreak(['2026-12-05', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-03'])).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
  it('does not count eating far below the target as on target', () => {
    expect(isOnTarget(2000, 2000)).toBe(true);
    expect(isOnTarget(2100, 2000)).toBe(true);
    expect(isOnTarget(2200, 2000)).toBe(false);
    expect(isOnTarget(900, 2000)).toBe(false);
  });
  it('awards badges from the stats', () => {
    const earned = (stats) => badgesFor(stats).filter((b) => b.earned).map((b) => b.id);
    const base = { daysLogged: 0, bestLoggingStreak: 0, bestOnTargetStreak: 0, weighIns: 0, lostKg: 0, goalReached: false };
    expect(earned(base)).toEqual([]);
    expect(earned({ ...base, daysLogged: 8, bestLoggingStreak: 7, weighIns: 1, lostKg: 3.2 })).toEqual(['first-meal', 'log-3', 'log-7', 'first-weigh', 'lost-1', 'lost-3']);
  });
  it('picks a supportive message for each situation', () => {
    expect(dailyMessage({ kcal: 0, target: 2000, streak: 0, hour: 9 }).key).toMatch(/^msg\.start\./);
    expect(dailyMessage({ kcal: 2500, target: 2000, streak: 1, hour: 20 }).key).toMatch(/^msg\.over\./);
    expect(dailyMessage({ kcal: 1900, target: 2000, streak: 1, hour: 20 })).toMatchObject({ params: { left: 100 } });
    expect(dailyMessage({ kcal: 500, target: 2000, streak: 1, hour: 21 }).key).toBe('msg.eatMore');
    expect(dailyMessage({ kcal: 500, target: 2000, streak: 1, hour: 11 }).key).toMatch(/^msg\.keepGoing\./);
    expect(dailyMessage({ kcal: 500, target: 2000, streak: 7, hour: 11 })).toEqual({ key: 'msg.streak', params: { days: 7 } });
  });
});

describe('insights', () => {
  it('derives the plan from the latest trend and counts the stats', () => {
    const profile = { sex: 'female', birthYear: 1990, heightCm: 165, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75 };
    const meals = [0, 1, 2].map((i) => ({ day: addDays('2026-12-04', i), type: 'lunch', items: [food(100, 1800)] }));
    const weights = [{ date: '2026-12-01', kg: 75 }, { date: '2026-12-06', kg: 74 }];
    const info = insights({ profile, meals, weights }, '2026-12-06');
    expect(info.streak).toBe(3);
    expect(info.stats.daysLogged).toBe(3);
    expect(info.stats.weighIns).toBe(2);
    expect(info.plan.target).toBeGreaterThan(1200);
    expect(info.weight.trendKg).toBeLessThan(75);
  });
});
