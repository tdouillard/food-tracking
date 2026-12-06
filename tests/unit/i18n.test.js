import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectLanguage, setLanguage, t } from '../../src/core/i18n.js';
import { BADGES } from '../../src/core/motivation.js';
import { en } from '../../src/i18n/en.js';
import { fr } from '../../src/i18n/fr.js';

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : [];
});

describe('translations', () => {
  it('has the same keys in English and French, with the same placeholders', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const key of Object.keys(en)) expect(placeholders(fr[key]), key).toBe(placeholders(en[key]));
  });

  it('defines every key used in the source (literal keys, message variants and badges)', () => {
    const used = new Set();
    for (const file of files('src').filter((f) => !f.includes('i18n'))) {
      const source = readFileSync(file, 'utf8');
      for (const m of source.matchAll(/\bt\('([\w.-]+)'/g)) used.add(m[1]);
    }
    for (const b of BADGES) { used.add(`badge.${b.id}`); used.add(`badge.${b.id}.hint`); }
    for (const [prefix, count] of [['msg.start', 3], ['msg.good', 3], ['msg.over', 2], ['msg.keepGoing', 2]]) for (let i = 1; i <= count; i++) used.add(`${prefix}.${i}`);
    for (const key of ['msg.eatMore', 'msg.streak', 'meal.breakfast', 'meal.lunch', 'meal.dinner', 'meal.snack']) used.add(key);
    for (const key of used) expect(en[key], key).toBeTypeOf('string');
  });

  it('detects the language and falls back to English', () => {
    expect(detectLanguage(null, 'fr-FR')).toBe('fr');
    expect(detectLanguage('en', 'fr-FR')).toBe('en');
    expect(detectLanguage('xx', 'de-DE')).toBe('en');
  });

  it('fills placeholders and falls back to the key', () => {
    setLanguage('fr');
    expect(t('today.streak', { days: 3 })).toBe('série de 3 jours');
    expect(t('does.not.exist')).toBe('does.not.exist');
    setLanguage('en');
    expect(t('today.streak', { days: 3 })).toBe('3-day streak');
    expect(t('today.streak')).toBe('{days}-day streak');
  });
});
