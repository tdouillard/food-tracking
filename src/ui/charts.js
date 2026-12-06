/* Hand-drawn SVG charts (no chart library). All of them scale with their container through the viewBox. */
import { svg } from './dom.js';
import { daysBetween } from '../core/dates.js';
import { formatDate, formatNumber } from '../core/i18n.js';

/* Calorie ring: `fraction` of the target eaten. Turns to the "over" colour past 100%. */
export function ring({ fraction, size = 140, stroke = 12 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const shown = Math.min(Math.max(fraction, 0), 1);
  return svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'ring', role: 'img', 'aria-hidden': 'true' },
    svg('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-track', 'stroke-width': stroke, fill: 'none' }),
    svg('circle', {
      cx: size / 2, cy: size / 2, r, class: fraction > 1.05 ? 'ring-value over' : 'ring-value', 'stroke-width': stroke, fill: 'none',
      'stroke-linecap': 'round', 'stroke-dasharray': `${c * shown} ${c}`, transform: `rotate(-90 ${size / 2} ${size / 2})`,
    }));
}

/* Weigh-ins as dots, the trend as a line, the goal as a dashed line. points: [{ date, kg, trend }] oldest first. */
export function weightChart({ points, goalKg }) {
  const W = 320;
  const H = 170;
  const pad = { l: 34, r: 8, t: 10, b: 22 };
  const values = points.flatMap((p) => [p.kg, p.trend]).concat(goalKg ? [goalKg] : []);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  const first = points[0].date;
  const span = Math.max(1, daysBetween(first, points[points.length - 1].date));
  const x = (date) => pad.l + ((W - pad.l - pad.r) * daysBetween(first, date)) / span;
  const y = (kg) => pad.t + ((H - pad.t - pad.b) * (max - kg)) / (max - min);
  const label = (text, props) => svg('text', { class: 'axis', ...props }, text);

  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' },
    label(formatNumber(max), { x: pad.l - 4, y: pad.t + 4, 'text-anchor': 'end' }),
    label(formatNumber(min), { x: pad.l - 4, y: H - pad.b, 'text-anchor': 'end' }),
    label(formatDate(first), { x: pad.l, y: H - 6 }),
    points.length > 1 ? label(formatDate(points[points.length - 1].date), { x: W - pad.r, y: H - 6, 'text-anchor': 'end' }) : null,
    goalKg >= min && goalKg <= max ? svg('line', { x1: pad.l, x2: W - pad.r, y1: y(goalKg), y2: y(goalKg), class: 'goal-line' }) : null,
    svg('polyline', { class: 'trend-line', fill: 'none', points: points.map((p) => `${x(p.date)},${y(p.trend)}`).join(' ') }),
    ...points.map((p) => svg('circle', { cx: x(p.date), cy: y(p.kg), r: 2.5, class: 'dot' })));
}

/* One bar per day against the target line. bars: [{ day, kcal, state }] with state 'on' | 'over' | 'under' | 'none'. */
export function calorieBars({ bars, target }) {
  const W = 320;
  const H = 150;
  const pad = { l: 4, r: 4, t: 10, b: 20 };
  const max = Math.max(target * 1.3, ...bars.map((b) => b.kcal));
  const slot = (W - pad.l - pad.r) / bars.length;
  const width = Math.max(2, slot * 0.7);
  const y = (kcal) => pad.t + ((H - pad.t - pad.b) * (max - kcal)) / max;
  const every = bars.length > 14 ? 7 : 1;

  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' },
    ...bars.map((b, i) => svg('rect', {
      x: pad.l + i * slot + (slot - width) / 2, y: y(b.kcal), width, height: Math.max(0, H - pad.b - y(b.kcal)), rx: 2, class: `bar ${b.state}`,
    })),
    svg('line', { x1: 0, x2: W, y1: y(target), y2: y(target), class: 'goal-line' }),
    ...bars.map((b, i) => (i % every === 0 || i === bars.length - 1
      ? svg('text', { class: 'axis', x: pad.l + i * slot + slot / 2, y: H - 6, 'text-anchor': 'middle' }, formatDate(b.day, bars.length > 14 ? { day: 'numeric', month: 'numeric' } : { weekday: 'narrow' }))
      : null)));
}
