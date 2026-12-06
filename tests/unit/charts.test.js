import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../src/core/i18n.js';
import { calorieBars, disposeCharts, mountChart, ring, weightChart } from '../../src/ui/charts.js';

const TODAY = '2026-12-06';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const resize = () => window.dispatchEvent(new Event('resize'));

/* A trend series as insights() gives it: one point per day, oldest first. */
const points = [
  { date: '2026-10-01', kg: 80.2, trend: 80.2 }, // outside a 30-day period, inside 84 days
  { date: '2026-11-20', kg: 77.4, trend: 77.6 },
  { date: '2026-11-25', kg: 77.0, trend: 77.3 },
  { date: '2026-12-01', kg: 76.1, trend: 76.5 },
  { date: TODAY, kg: 75.4, trend: 75.9 },
];

beforeEach(() => {
  document.body.replaceChildren();
  disposeCharts();
  setLanguage('en');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  disposeCharts();
});

describe('ring', () => {
  it('stays the calorie ring Today uses, and turns to "over" past 105%', () => {
    expect(ring({ fraction: 0.5 }).querySelector('.ring-value')).not.toBeNull();
    expect(ring({ fraction: 1.2 }).querySelector('.ring-value.over')).not.toBeNull();
  });
});

describe('weightChart', () => {
  it('draws the raw dots, the trend, the area, the grid and a dashed goal line for the period', async () => {
    const host = weightChart({ points, goalKg: 74, days: 30, today: TODAY, label: 'Weight chart' });
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Weight chart');
    await flush();

    const svg = host.querySelector('svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 220'); // no width measured: the 320 fallback
    expect(host.querySelectorAll('.c-raw')).toHaveLength(4); // 2026-10-01 is outside the 30 days
    expect(host.querySelectorAll('.c-trend')).toHaveLength(1);
    expect(host.querySelectorAll('.c-area')).toHaveLength(1);
    expect(host.querySelectorAll('.c-grid')).toHaveLength(4);
    expect(host.querySelectorAll('.c-goal')).toHaveLength(1);
  });

  it('shows 84 days when asked, and no goal line without a goal', async () => {
    const host = weightChart({ points, days: 84, today: TODAY });
    await flush();
    expect(host.querySelectorAll('.c-raw')).toHaveLength(5);
    expect(host.querySelectorAll('.c-goal')).toHaveLength(0);
  });

  it('sizes to the container: the viewBox takes the measured width, and the height steps down below 420 px', async () => {
    const host = weightChart({ points, goalKg: 74, days: 30, today: TODAY });
    document.body.append(host);
    await flush();
    Object.defineProperty(host, 'clientWidth', { configurable: true, get: () => 500 });
    vi.useFakeTimers();
    resize();
    vi.advanceTimersByTime(80);
    expect(host.querySelector('svg').getAttribute('viewBox')).toBe('0 0 500 260');
  });
});

describe('calorieBars', () => {
  const bars = [
    { day: '2026-11-30', kcal: 2000 }, // on: 100%
    { day: '2026-12-01', kcal: 2100 }, // on: 105%, inclusive
    { day: '2026-12-02', kcal: 0 }, // nothing logged: no bar
    { day: '2026-12-03', kcal: 2500 }, // off: 125%
    { day: '2026-12-04', kcal: 1500 }, // on: 75%, inclusive
    { day: '2026-12-05', kcal: 1000 }, // off: 50%
    { day: '2026-12-06', kcal: 2050 }, // on
  ];

  it('colours each bar by the target range, draws the target line and labels the 7 weekdays', async () => {
    const host = calorieBars({ bars, target: 2000, label: 'Calories' });
    expect(host.getAttribute('role')).toBe('img');
    await flush();
    expect(host.querySelectorAll('.c-bar-on')).toHaveLength(4);
    expect(host.querySelectorAll('.c-bar-off')).toHaveLength(2);
    expect(host.querySelectorAll('.c-target')).toHaveLength(1);
    expect(host.querySelectorAll('text[text-anchor="middle"]')).toHaveLength(7);
  });

  it('labels day numbers every 5 days for 30 bars, and draws a grid every 500 kcal', async () => {
    const thirty = Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, kcal: 1900 + i * 10 }));
    const host = calorieBars({ bars: thirty, target: 2000, label: 'Calories' });
    await flush();
    /* 1,900 to 2,190 kcal: up to 2,100 is within 105% of 2,000, so 21 bars are on target and 9 are above. */
    expect(host.querySelectorAll('.c-bar-on')).toHaveLength(21);
    expect(host.querySelectorAll('.c-bar-off')).toHaveLength(9);
    expect(host.querySelectorAll('text[text-anchor="middle"]')).toHaveLength(6);
    expect(host.querySelectorAll('.c-grid')).toHaveLength(6); // 0 to 2,500 kcal by 500: one line per step
  });
});

describe('mountChart', () => {
  it('draws once on mount, repaints 80 ms after the last resize, and stops when disposed', () => {
    vi.useFakeTimers();
    let width = 500;
    const host = document.createElement('div');
    Object.defineProperty(host, 'clientWidth', { configurable: true, get: () => width });
    document.body.append(host);
    const draw = vi.fn((w) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('data-width', String(w));
      return svg;
    });

    const dispose = mountChart(host, draw);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(host.querySelector('svg').getAttribute('data-width')).toBe('500');

    width = 600;
    resize();
    resize();
    vi.advanceTimersByTime(79);
    expect(draw).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(host.querySelector('svg').getAttribute('data-width')).toBe('600');

    dispose();
    resize();
    vi.advanceTimersByTime(200);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('removes its window listener when the last chart is disposed, and keeps it while one is left', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const host = document.createElement('div');
    document.body.append(host);
    const draw = () => document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    const first = mountChart(host, draw);
    const second = mountChart(document.body.appendChild(document.createElement('div')), draw);
    expect(add.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);

    first();
    expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(0);
    second();
    expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
  });

  it('disposeCharts stops every chart at once (a screen change)', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const draw = vi.fn(() => document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    mountChart(host, draw);
    disposeCharts();
    resize();
    vi.advanceTimersByTime(200);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('a chart whose host has left the page stops drawing on the next resize', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const draw = vi.fn(() => document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    mountChart(host, draw);
    host.remove();
    resize();
    vi.advanceTimersByTime(200);
    expect(draw).toHaveBeenCalledTimes(1);
  });
});
