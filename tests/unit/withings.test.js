// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mapMeasureGroups, measureKg, signState, verifyState, localParts } from '../../supabase/functions/_shared/withings-map.js';
import { parseWithingsReturn, syncIsDue, STALE_AFTER_MS } from '../../src/core/withings.js';

const SECRET = 'test-secret-with-enough-length';
const T0 = Date.UTC(2026, 11, 6, 10, 0, 0);

describe('measureKg', () => {
  it('applies the unit exponent', () => {
    expect(measureKg(78500, -3)).toBe(78.5);
    expect(measureKg(785, -1)).toBe(78.5);
    expect(measureKg(79, 0)).toBe(79);
    expect(measureKg(8, 1)).toBe(80);
  });

  it('rounds to 0.1 kg, half up at the boundary', () => {
    expect(measureKg(78450, -3)).toBe(78.5); // 78.45 → 78.5
    expect(measureKg(78449, -3)).toBe(78.4); // 78.449 → 78.4
    expect(measureKg(78451, -3)).toBe(78.5);
    expect(measureKg(7849, -2)).toBe(78.5); // 78.49 → 78.5
  });

  it('rejects non-numeric input', () => {
    expect(measureKg(Number.NaN, -3)).toBeNull();
    expect(measureKg(78500, 1.5)).toBeNull();
  });
});

describe('mapMeasureGroups', () => {
  const group = (overrides = {}) => ({
    grpid: 1001,
    date: Date.UTC(2026, 11, 5, 6, 30) / 1000,
    modified: Date.UTC(2026, 11, 5, 6, 31) / 1000,
    timezone: 'Europe/Paris',
    measures: [
      { value: 78500, type: 1, unit: -3 },
      { value: 14200, type: 8, unit: -3 },
      { value: 35100, type: 76, unit: -3 },
    ],
    ...overrides,
  });

  it('maps a weigh-in with fat and muscle, dated in the group time zone', () => {
    const [record] = mapMeasureGroups([group()]);
    expect(record).toEqual({
      id: 'weight:withings:1001',
      kind: 'weight',
      data: { date: '2026-12-05', kg: 78.5, source: 'withings', time: '07:30', externalId: '1001', fatKg: 14.2, muscleKg: 35.1 },
      updatedAt: new Date(Date.UTC(2026, 11, 5, 6, 31)).toISOString(),
      deleted: false,
    });
  });

  it('omits fat and muscle when absent', () => {
    const [record] = mapMeasureGroups([group({ measures: [{ value: 80000, type: 1, unit: -3 }] })]);
    expect(record.data).toEqual({ date: '2026-12-05', kg: 80, source: 'withings', time: '07:30', externalId: '1001' });
  });

  it('ignores groups without a weight measure', () => {
    const records = mapMeasureGroups([
      group({ grpid: 1, measures: [{ value: 14200, type: 8, unit: -3 }] }),
      group({ grpid: 2 }),
    ]);
    expect(records.map((r) => r.id)).toEqual(['weight:withings:2']);
  });

  it('falls back to the given time zone when the group has none', () => {
    const [record] = mapMeasureGroups([group({ timezone: undefined, date: Date.UTC(2026, 11, 5, 23, 30) / 1000 })], { tz: 'America/New_York' });
    expect(record.data.date).toBe('2026-12-05');
    expect(record.data.time).toBe('18:30');
  });

  it('uses UTC when neither the group nor the caller gives a valid zone', () => {
    const [record] = mapMeasureGroups([group({ timezone: 'Mars/Olympus', date: Date.UTC(2026, 0, 2, 0, 5) / 1000 })], { tz: 'Nope/Nope' });
    expect(record.data).toMatchObject({ date: '2026-01-02', time: '00:05' });
  });

  it('handles empty input', () => {
    expect(mapMeasureGroups(undefined)).toEqual([]);
    expect(mapMeasureGroups([])).toEqual([]);
  });

  it('formats local parts with a 24-hour clock', () => {
    expect(localParts(Date.UTC(2026, 11, 6, 0, 3) / 1000, 'UTC')).toEqual({ date: '2026-12-06', time: '00:03' });
  });
});

describe('signed state', () => {
  it('round-trips the payload', async () => {
    const token = await signState({ uid: 'user-1' }, SECRET, { now: T0 });
    const payload = await verifyState(token, SECRET, { now: T0 + 1000 });
    expect(payload.uid).toBe('user-1');
    expect(payload.exp).toBe(T0 + 10 * 60 * 1000);
  });

  it('rejects a tampered payload', async () => {
    const token = await signState({ uid: 'user-1' }, SECRET, { now: T0 });
    const [body, signature] = token.split('.');
    const forged = btoa(JSON.stringify({ uid: 'user-2', exp: T0 + 600000 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    await expect(verifyState(`${forged}.${signature}`, SECRET, { now: T0 })).rejects.toThrow('invalid state');
    expect(body).toBeTruthy();
  });

  it('rejects a tampered signature and a different secret', async () => {
    const token = await signState({ uid: 'user-1' }, SECRET, { now: T0 });
    const [body, signature] = token.split('.');
    const flipped = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
    await expect(verifyState(`${body}.${flipped}`, SECRET, { now: T0 })).rejects.toThrow('invalid state');
    await expect(verifyState(token, 'another-secret-value', { now: T0 })).rejects.toThrow('invalid state');
  });

  it('expires after 10 minutes', async () => {
    const token = await signState({ uid: 'user-1' }, SECRET, { now: T0 });
    await expect(verifyState(token, SECRET, { now: T0 + 9 * 60 * 1000 })).resolves.toMatchObject({ uid: 'user-1' });
    await expect(verifyState(token, SECRET, { now: T0 + 10 * 60 * 1000 })).rejects.toThrow('state expired');
  });

  it('rejects malformed tokens and a missing secret', async () => {
    await expect(verifyState('', SECRET)).rejects.toThrow('invalid state');
    await expect(verifyState('a.b.c', SECRET)).rejects.toThrow('invalid state');
    await expect(verifyState('abc', SECRET)).rejects.toThrow('invalid state');
    await expect(signState({ uid: 'x' }, '')).rejects.toThrow('STATE_SECRET');
  });
});

describe('app helpers', () => {
  it('reads the Withings result from the hash', () => {
    expect(parseWithingsReturn('#/connections?withings=ok')).toBe('ok');
    expect(parseWithingsReturn('#/connections?withings=error')).toBe('error');
    expect(parseWithingsReturn('#/connections?withings=other')).toBeNull();
    expect(parseWithingsReturn('#/today')).toBeNull();
    expect(parseWithingsReturn('')).toBeNull();
  });

  it('says when a sync is due', () => {
    const now = Date.parse('2026-12-06T10:00:00Z');
    expect(syncIsDue(null, now)).toBe(true);
    expect(syncIsDue('not a date', now)).toBe(true);
    expect(syncIsDue(new Date(now - 1000).toISOString(), now)).toBe(false);
    expect(syncIsDue(new Date(now - STALE_AFTER_MS - 1).toISOString(), now)).toBe(true);
  });
});
