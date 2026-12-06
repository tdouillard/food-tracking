/* Calendar days as local "YYYY-MM-DD" keys. Everything that groups by day uses these, never UTC slices. */

const pad = (n) => String(n).padStart(2, '0');

export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const isDayKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dayKey(parseDay(value)) === value;

export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/* Whole days from `a` to `b` (negative when b is earlier). DST-safe. */
export function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/* The `n` days ending at `today`, oldest first. */
export function lastDays(today, n) {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

export function ageOn(birthYear, today = dayKey()) {
  return Number(today.slice(0, 4)) - Number(birthYear);
}
