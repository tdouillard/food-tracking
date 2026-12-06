/* Weight trend. Day-to-day weight bounces by a kilo or more (water, salt, digestion), so the app shows an exponentially
   smoothed trend line next to the raw weigh-ins and builds its numbers (lost so far, pace, goal date) on the trend. */
import { addDays, daysBetween } from './dates.js';

/* One value per day for the trend: a manual weigh-in wins, otherwise the first one of the morning (earliest time). */
export function dailyWeights(entries) {
  const byDay = new Map();
  for (const e of entries) {
    const cur = byDay.get(e.date);
    const better = !cur
      || (e.source !== 'withings' && cur.source === 'withings')
      || (e.source === cur.source && (e.time || '') < (cur.time || ''));
    if (better) byDay.set(e.date, e);
  }
  return [...byDay.values()];
}

/* entries: [{ date, kg }] in any order → sorted [{ date, kg, trend }]. The first trend value is the first weigh-in. */
export function trendSeries(rawEntries, alpha = 0.1) {
  const entries = dailyWeights(rawEntries);
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  let trend = null;
  let previous = null;
  return sorted.map((entry) => {
    if (trend === null) trend = entry.kg;
    else {
      /* Longer gaps weigh the new measure more, as a smoothing that is blind to the gap would lag after a break. */
      const gap = Math.max(1, daysBetween(previous, entry.date));
      const a = 1 - (1 - alpha) ** gap;
      trend = trend + a * (entry.kg - trend);
    }
    previous = entry.date;
    return { date: entry.date, kg: entry.kg, trend: Math.round(trend * 100) / 100 };
  });
}

/* kg per week (negative = losing) from a least-squares line through the trend of the last `days` days.
   null until there are at least 2 points spread over `minSpan` days. */
export function weeklyRate(series, { days = 28, minSpan = 6 } = {}) {
  if (series.length < 2) return null;
  const end = series[series.length - 1].date;
  const recent = series.filter((p) => daysBetween(p.date, end) < days);
  if (recent.length < 2 || daysBetween(recent[0].date, end) < minSpan) return null;
  const xs = recent.map((p) => daysBetween(recent[0].date, p.date));
  const ys = recent.map((p) => p.trend);
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  if (!den) return null;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / den;
  return Math.round(slope * 7 * 100) / 100;
}

/* Day the trend reaches the goal at the current pace, or null when not moving toward it. */
export function etaToGoal({ trendKg, goalKg, ratePerWeek, today }) {
  if (trendKg <= goalKg) return today;
  if (ratePerWeek === null || ratePerWeek >= -0.01) return null;
  const weeks = (trendKg - goalKg) / -ratePerWeek;
  if (weeks > 520) return null;
  return addDays(today, Math.ceil(weeks * 7));
}

/* 0..1 share of the way from the start weight to the goal. */
export function goalProgress({ startKg, currentKg, goalKg }) {
  if (startKg <= goalKg) return currentKg <= goalKg ? 1 : 0;
  return Math.min(1, Math.max(0, (startKg - currentKg) / (startKg - goalKg)));
}

/* Everything the weight screens show, from the series and the profile. */
export function summarize(series, profile, today) {
  if (!series.length) return null;
  const last = series[series.length - 1];
  const startKg = profile.startWeightKg ?? series[0].kg;
  const rate = weeklyRate(series);
  const lostKg = Math.round((startKg - last.trend) * 10) / 10;
  return {
    startKg,
    latestKg: last.kg,
    trendKg: last.trend,
    goalKg: profile.goalWeightKg,
    lostKg,
    lostPct: startKg ? Math.round((lostKg / startKg) * 1000) / 10 : 0,
    toGoKg: Math.max(0, Math.round((last.trend - profile.goalWeightKg) * 10) / 10),
    ratePerWeek: rate,
    progress: goalProgress({ startKg, currentKg: last.trend, goalKg: profile.goalWeightKg }),
    eta: etaToGoal({ trendKg: last.trend, goalKg: profile.goalWeightKg, ratePerWeek: rate, today }),
    reached: last.trend <= profile.goalWeightKg,
  };
}
