/* Hand-drawn SVG charts (no chart library). Each chart is drawn at the width of its container: the host is measured,
   the SVG gets that width as its viewBox, and it is drawn again when the window is resized or the screen changes. */
import { addDays, daysBetween } from '../core/dates.js';
import { formatDate, formatNumber } from '../core/i18n.js';
import { isOnTarget } from '../core/motivation.js';
import { h, svg } from './dom.js';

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

/* ---- mounting: every chart on screen is in one registry, with one window listener shared by all of them ---- */
const FALLBACK_WIDTH = 320;
const RESIZE_DELAY = 80;
const live = new Set(); // { host, draw }
let listening = false;
let timer = null;

const width = (host) => Math.max(240, Math.floor(host.clientWidth || FALLBACK_WIDTH));

function paint(chart) {
  if (!live.has(chart)) return;
  chart.host.replaceChildren(chart.draw(width(chart.host)));
}

function repaintAll() {
  timer = null;
  for (const chart of [...live]) {
    /* A chart whose host left the page (its screen was replaced) stops listening. */
    if (chart.host.isConnected) paint(chart);
    else live.delete(chart);
  }
  if (!live.size) stopListening();
}

function onResize() {
  clearTimeout(timer);
  timer = setTimeout(repaintAll, RESIZE_DELAY);
}

function startListening() {
  if (listening) return;
  window.addEventListener('resize', onResize);
  listening = true;
}

function stopListening() {
  if (!listening) return;
  window.removeEventListener('resize', onResize);
  listening = false;
  clearTimeout(timer);
  timer = null;
}

/* Draws `draw(width)` (an SVG element) into `host` and keeps it in step with the window. Returns the dispose function that
   removes the chart (and the listener, once no chart is left). A host that is not on the page yet is drawn in a microtask,
   once the screen has put it there (the synchronous render is still running), so its width is the real one. */
export function mountChart(host, draw) {
  const chart = { host, draw };
  live.add(chart);
  startListening();
  if (host.isConnected) paint(chart);
  else Promise.resolve().then(() => paint(chart));
  return () => {
    live.delete(chart);
    if (!live.size) stopListening();
  };
}

/* Disposes every chart: called at the start of each render of a screen that has charts. */
export function disposeCharts() {
  live.clear();
  stopListening();
}

const chartHost = (label) => h('div', { class: 'chart-host', role: 'img', 'aria-label': label });
const heightFor = (w) => (w < 420 ? 220 : 260);
/* Plot area: left for the y labels, bottom for the x labels. */
const plotArea = (w, height) => ({ L: 44, R: 10, T: 12, pw: w - 54, ph: height - 40 });

/* Weigh-ins as dots, the trend as a line over a soft area, the goal as a dashed line.
   points: [{ date, kg, trend }] oldest first, one per day (the trend series). `today` ends the period of `days` days. */
export function weightChart({ points, goalKg, days = 30, today, label }) {
  const host = chartHost(label);
  const from = addDays(today, -days + 1);
  const shown = points.filter((p) => p.date >= from && p.date <= today);
  const values = shown.flatMap((p) => [p.kg, p.trend]);
  if (goalKg) values.push(goalKg);
  if (!values.length) values.push(70);
  mountChart(host, (w) => {
    const H = heightFor(w);
    const { L, T, pw, ph } = plotArea(w, H);
    const R = 10;
    const lo = Math.floor(Math.min(...values) - 0.3);
    let hi = Math.ceil(Math.max(...values) + 0.3);
    if (hi - lo < 3) hi = lo + 3;
    const X = (date) => L + (daysBetween(from, date) / (days - 1)) * pw;
    const Y = (v) => T + ph - ((v - lo) / (hi - lo)) * ph;
    const line = shown.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.trend).toFixed(1)}`).join('');

    const grid = [0, 1, 2, 3].flatMap((i) => {
      const v = lo + ((hi - lo) * i) / 3;
      return [
        svg('line', { class: 'c-grid', x1: L, x2: w - R, y1: Y(v), y2: Y(v) }),
        svg('text', { class: 'c-axis', x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, formatNumber(v, 1)),
      ];
    });
    const ticks = [0, 1, 2, 3].map((i) => {
      const day = addDays(from, Math.round(((days - 1) * i) / 3));
      return svg('text', { class: 'c-axis', x: Math.min(w - 22, Math.max(L + 12, X(day))), y: H - 6, 'text-anchor': 'middle' },
        formatDate(day, { day: 'numeric', month: 'short' }));
    });
    const goal = goalKg ? [svg('line', { class: 'c-goal', x1: L, x2: w - R, y1: Y(goalKg), y2: Y(goalKg) })] : [];
    const area = shown.length
      ? [svg('path', { class: 'c-area', d: `${line}L${X(shown[shown.length - 1].date).toFixed(1)},${T + ph}L${X(shown[0].date).toFixed(1)},${T + ph}Z` })]
      : [];
    const raw = shown.map((p) => svg('circle', { class: 'c-raw', cx: X(p.date).toFixed(1), cy: Y(p.kg).toFixed(1), r: 3.5 }));
    const trend = shown.length ? [svg('path', { class: 'c-trend', d: line, fill: 'none' })] : [];

    return svg('svg', { viewBox: `0 0 ${w} ${H}`, width: w, height: H, 'aria-hidden': 'true' }, grid, ticks, goal, area, raw, trend);
  });
  return host;
}

/* One bar per day against the target. Bars within 75–105% of the target are `c-bar-on`, the others `c-bar-off`.
   bars: [{ day, kcal }] oldest first. The x labels are weekdays for 7 days, day numbers every 5 days for 30. */
export function calorieBars({ bars, target, label }) {
  const host = chartHost(label);
  mountChart(host, (w) => {
    const H = heightFor(w);
    const { L, T, pw, ph } = plotArea(w, H);
    const R = 10;
    const n = bars.length || 1;
    const hi = Math.max(500, Math.ceil(Math.max(target * 1.25, ...bars.map((b) => b.kcal)) / 500) * 500);
    const Y = (v) => T + ph - (v / hi) * ph;
    const slot = pw / n;
    const bw = Math.max(6, slot * (n > 10 ? 0.62 : 0.55));

    const grid = [];
    for (let v = 0; v <= hi; v += 500) {
      grid.push(svg('line', { class: 'c-grid', x1: L, x2: w - R, y1: Y(v), y2: Y(v) }));
      grid.push(svg('text', { class: 'c-axis', x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, formatNumber(v)));
    }
    const bodies = [];
    const ticks = [];
    bars.forEach((b, i) => {
      const x = L + slot * i + (slot - bw) / 2;
      if (b.kcal) {
        bodies.push(svg('rect', {
          class: isOnTarget(b.kcal, target) ? 'c-bar-on' : 'c-bar-off',
          x, y: Y(b.kcal), width: bw, height: Math.max(2, T + ph - Y(b.kcal)), rx: 4,
        }));
      }
      if (bars.length === 7 || i % 5 === 0) {
        ticks.push(svg('text', { class: 'c-axis', x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' },
          formatDate(b.day, bars.length === 7 ? { weekday: 'short' } : { day: 'numeric' })));
      }
    });
    const goal = svg('line', { class: 'c-target', x1: L, x2: w - R, y1: Y(target), y2: Y(target) });
    return svg('svg', { viewBox: `0 0 ${w} ${H}`, width: w, height: H, 'aria-hidden': 'true' }, grid, bodies, ticks, goal);
  });
  return host;
}
