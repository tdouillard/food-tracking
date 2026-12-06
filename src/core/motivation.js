/* What keeps the user going: streaks, badges and one coaching message a day.
   Design rules: reward consistency (logging, weighing) before outcomes, never reward eating too little, and answer a bad day
   with perspective, not guilt. */
import { addDays, daysBetween } from './dates.js';

/* A day counts as "on target" when it was logged and landed from 75% to 105% of the target. Starving is not a win. */
export const ON_TARGET_RANGE = [0.75, 1.05];

export const isOnTarget = (kcal, target) => Boolean(target) && kcal >= target * ON_TARGET_RANGE[0] && kcal <= target * ON_TARGET_RANGE[1];

/* Consecutive days ending today (or yesterday when today has nothing yet, so the streak survives until the day is over). */
function streakEndingAt(days, today) {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export const loggingStreak = (loggedDays, today) => streakEndingAt(loggedDays, today);

export function bestStreak(days) {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  sorted.forEach((day, i) => {
    run = i > 0 && daysBetween(sorted[i - 1], day) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export const onTargetDays = (kcalByDay, target) => Object.keys(kcalByDay).filter((day) => isOnTarget(kcalByDay[day], target));

export const BADGES = [
  { id: 'first-meal', icon: '🍽️', test: (s) => s.daysLogged >= 1 },
  { id: 'log-3', icon: '🔥', test: (s) => s.bestLoggingStreak >= 3 },
  { id: 'log-7', icon: '📅', test: (s) => s.bestLoggingStreak >= 7 },
  { id: 'log-14', icon: '💪', test: (s) => s.bestLoggingStreak >= 14 },
  { id: 'log-30', icon: '🏅', test: (s) => s.bestLoggingStreak >= 30 },
  { id: 'target-3', icon: '🎯', test: (s) => s.bestOnTargetStreak >= 3 },
  { id: 'target-7', icon: '🏹', test: (s) => s.bestOnTargetStreak >= 7 },
  { id: 'first-weigh', icon: '⚖️', test: (s) => s.weighIns >= 1 },
  { id: 'weigh-10', icon: '📈', test: (s) => s.weighIns >= 10 },
  { id: 'lost-1', icon: '⭐', test: (s) => s.lostKg >= 1 },
  { id: 'lost-3', icon: '🌟', test: (s) => s.lostKg >= 3 },
  { id: 'lost-5', icon: '✨', test: (s) => s.lostKg >= 5 },
  { id: 'lost-10', icon: '🏆', test: (s) => s.lostKg >= 10 },
  { id: 'goal', icon: '🎉', test: (s) => s.goalReached },
];

/* stats: { daysLogged, bestLoggingStreak, bestOnTargetStreak, weighIns, lostKg, goalReached } → [{ id, icon, earned }] */
export const badgesFor = (stats) => BADGES.map(({ id, icon, test }) => ({ id, icon, earned: Boolean(test(stats)) }));

const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];

/* One message for the Today screen: { key, params } for the translations. `variant` (e.g. the day number) rotates the wording. */
export function dailyMessage({ kcal, target, streak, hour, variant = 0 }) {
  const rotate = (key, count) => `${key}.${(Math.abs(variant) % count) + 1}`;
  if (STREAK_MILESTONES.includes(streak) && kcal > 0) return { key: 'msg.streak', params: { days: streak } };
  if (!kcal) return { key: rotate('msg.start', 3), params: {} };
  const ratio = kcal / target;
  if (ratio > ON_TARGET_RANGE[1]) return { key: rotate('msg.over', 2), params: {} };
  if (ratio >= ON_TARGET_RANGE[0]) return { key: rotate('msg.good', 3), params: { left: Math.max(0, Math.round(target - kcal)) } };
  if (hour >= 19) return { key: 'msg.eatMore', params: {} };
  return { key: rotate('msg.keepGoing', 2), params: { left: Math.round(target - kcal) } };
}
