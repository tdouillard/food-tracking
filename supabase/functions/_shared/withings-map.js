/* Pure helpers for the Withings connection: no I/O, no Deno APIs, so Vitest can import this file as-is.
   - mapMeasureGroups: Withings measure groups → Food Tracking weight records.
   - signState / verifyState: the OAuth `state` that ties the Withings callback to the signed-in user (HMAC-SHA256). */

export const WEIGHT_TYPE = 1;
export const FAT_MASS_TYPE = 8;
export const MUSCLE_MASS_TYPE = 76;
export const STATE_TTL_MS = 10 * 60 * 1000;

/* Withings sends value and unit: the real value is value * 10^unit. Returns kg rounded to 0.1, or null. */
export function measureKg(value, unit) {
  const v = Number(value);
  const u = Number(unit);
  if (!Number.isFinite(v) || !Number.isInteger(u)) return null;
  /* Work in tenths of a kilogram: an integer multiplication, or a division by a power of ten (exact enough to round
     correctly at the .5 boundary), then round half up. */
  const tenths = u >= -1 ? v * 10 ** (u + 1) : v / 10 ** (-u - 1);
  return Math.round(tenths) / 10;
}

function validZone(zone) {
  if (typeof zone !== 'string' || !zone) return null;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

/* Local calendar date and time of a unix timestamp (seconds) in a time zone. */
export function localParts(seconds, zone) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(seconds * 1000)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const findType = (measures, type) => measures.find((m) => m?.type === type);

/* One record per measure group that has a weight. `tz` is the fallback zone when the group carries none. */
export function mapMeasureGroups(groups, { tz = 'UTC' } = {}) {
  const records = [];
  for (const group of groups || []) {
    const measures = Array.isArray(group?.measures) ? group.measures : [];
    const weight = findType(measures, WEIGHT_TYPE);
    if (!weight) continue;
    const kg = measureKg(weight.value, weight.unit);
    if (kg === null) continue;

    const zone = validZone(group.timezone) || validZone(tz) || 'UTC';
    const { date, time } = localParts(Number(group.date), zone);
    const fat = findType(measures, FAT_MASS_TYPE);
    const muscle = findType(measures, MUSCLE_MASS_TYPE);
    const fatKg = fat ? measureKg(fat.value, fat.unit) : null;
    const muscleKg = muscle ? measureKg(muscle.value, muscle.unit) : null;
    const stamp = Number(group.modified || group.created || group.date);

    records.push({
      id: `weight:withings:${group.grpid}`,
      kind: 'weight',
      data: {
        date,
        kg,
        source: 'withings',
        time,
        externalId: String(group.grpid),
        ...(fatKg !== null ? { fatKg } : {}),
        ...(muscleKg !== null ? { muscleKg } : {}),
      },
      updatedAt: new Date(stamp * 1000).toISOString(),
      deleted: false,
    });
  }
  return records;
}

/* ---- signed OAuth state ---- */

const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/* Returns `<payload>.<signature>` (both base64url). `exp` (epoch ms) is set to now + 10 minutes. */
export async function signState(payload, secret, { now = Date.now(), ttlMs = STATE_TTL_MS } = {}) {
  if (!secret) throw new Error('STATE_SECRET is not set');
  const body = toBase64Url(encoder.encode(JSON.stringify({ ...payload, exp: now + ttlMs })));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/* Throws when the token is malformed, tampered with, signed with another secret, or expired. Returns the payload. */
export async function verifyState(token, secret, { now = Date.now() } = {}) {
  if (!secret) throw new Error('STATE_SECRET is not set');
  const [body, signature, extra] = String(token ?? '').split('.');
  if (!body || !signature || extra !== undefined) throw new Error('invalid state');
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(signature), encoder.encode(body));
  if (!valid) throw new Error('invalid state');
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
  } catch {
    throw new Error('invalid state');
  }
  if (!payload || typeof payload.exp !== 'number') throw new Error('invalid state');
  if (payload.exp <= now) throw new Error('state expired');
  return payload;
}
