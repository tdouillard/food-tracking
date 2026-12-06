/* The Edge Functions are Deno code that is not run by the unit tests: a named import that points at a missing export only
   shows up as BOOT_ERROR once deployed. This test checks every relative named import against the exports of its target. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../supabase/functions');

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|js)$/.test(entry.name) ? [path] : [];
  });
}

const files = sources(ROOT);
const exportsOf = (file) => {
  const text = readFileSync(file, 'utf8');
  const names = new Set([...text.matchAll(/export\s+(?:async\s+)?(?:function|const|class|let|type|interface)\s+(\w+)/g)].map((m) => m[1]));
  for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) m[1].split(',').forEach((n) => names.add(n.trim().split(/\s+as\s+/).pop()));
  return names;
};

describe('edge function imports', () => {
  it('finds the function sources', () => {
    expect(files.length).toBeGreaterThan(8);
  });

  it.each(files)('%s: every named import exists in its module', (file) => {
    const text = readFileSync(file, 'utf8');
    const problems = [];
    for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]+)\}\s*from\s*'(\.[^']+)'/g)) {
      const target = resolve(dirname(file), m[2]);
      const available = exportsOf(target);
      for (const raw of m[1].split(',')) {
        const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
        if (name && !available.has(name)) problems.push(`${name} from ${m[2]}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
