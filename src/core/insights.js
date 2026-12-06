/* Everything the screens need, derived from the recorded data in one place (so Today and Progress cannot disagree). */
import { planFor } from './goals.js';
import { bestStreak, badgesFor, loggingStreak, onTargetDays } from './motivation.js';
import { kcalByDay } from './nutrition.js';
import { summarize, trendSeries } from './weight.js';

/* data: { profile, meals, weights } → { series, weight, plan, byDay, streak, stats, badges }. `weight` is null before the first weigh-in. */
export function insights({ profile, meals, weights }, today) {
  const series = trendSeries(weights);
  const weight = summarize(series, profile, today);
  const plan = planFor(profile, weight ? weight.trendKg : profile.startWeightKg, today);
  const byDay = kcalByDay(meals);
  const loggedDays = Object.keys(byDay);
  const onDays = onTargetDays(byDay, plan.target);
  const stats = {
    daysLogged: loggedDays.length,
    bestLoggingStreak: bestStreak(loggedDays),
    bestOnTargetStreak: bestStreak(onDays),
    weighIns: weights.length,
    lostKg: weight ? Math.max(0, weight.lostKg) : 0,
    goalReached: Boolean(weight?.reached),
  };
  return { series, weight, plan, byDay, streak: loggingStreak(loggedDays, today), stats, badges: badgesFor(stats) };
}
