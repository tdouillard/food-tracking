import { afterEach, describe, expect, it, vi } from 'vitest';
import { changelogSections, parseChangelog } from 'hub/kit';
import changelog from '../../CHANGELOG.md?raw';
import changelogFr from '../../CHANGELOG.fr.md?raw';
import { version } from '../../package.json';
import { loadChangelog, versionLine } from '../../src/ui/changelog.js';

/* The version line and its "What's new" panel: the numbers and the texts come from package.json and the changelog files,
   never written here. */
const top = parseChangelog(changelog).find((entry) => entry.numbers);
const topFr = parseChangelog(changelogFr).find((entry) => entry.numbers);
const itemsOf = (entry) => changelogSections(entry).flatMap((section) => section.items);

afterEach(() => {
  document.documentElement.classList.remove('hub-changelog-open');
  document.documentElement.lang = '';
  document.body.replaceChildren();
  localStorage.clear();
});

describe('version line (<hub-changelog>)', () => {
  it('shows the version of package.json on the line', () => {
    const line = versionLine(version);
    document.body.append(line);
    expect(line.querySelector('.hub-changelog-text').textContent).toContain(version);
  });

  it('opens the panel with the top entry of the real CHANGELOG.md, and closes it with Escape', async () => {
    const line = versionLine(version);
    document.body.append(line);
    line.querySelector('.hub-changelog-line').click();

    await vi.waitFor(() => expect(document.querySelector('.hub-changelog-version')).not.toBeNull());
    const heading = document.querySelector('.hub-changelog-version .hub-changelog-heading');
    expect(top).toBeDefined();
    expect(heading.textContent).toContain(top.version);
    expect(document.querySelector('.hub-changelog-panel').getAttribute('role')).toBe('dialog');

    document.querySelector('.hub-changelog-close').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.hub-changelog-panel')).toBeNull();
    expect(document.activeElement).toBe(line.querySelector('.hub-changelog-line'));
  });

  it('shows the English entries, in a list marked lang="en", when the page is in English', async () => {
    document.documentElement.lang = 'en';
    const line = versionLine(version);
    document.body.append(line);
    line.querySelector('.hub-changelog-line').click();

    await vi.waitFor(() => expect(document.querySelector('.hub-changelog-items')).not.toBeNull());
    const lists = [...document.querySelector('.hub-changelog-version').querySelectorAll('.hub-changelog-items')];
    expect(lists.length).toBeGreaterThan(0);
    expect(lists.every((list) => list.getAttribute('lang') === 'en')).toBe(true);
    const shown = lists.flatMap((list) => [...list.querySelectorAll('li')].map((item) => item.textContent));
    expect(shown).toEqual(itemsOf(top));
  });

  it('shows the translated top entry, in a list marked lang="fr", when the page is in French', async () => {
    document.documentElement.lang = 'fr';
    const line = versionLine(version);
    document.body.append(line);
    line.querySelector('.hub-changelog-line').click();

    await vi.waitFor(() => {
      const list = document.querySelector('.hub-changelog-items');
      expect(list?.getAttribute('lang')).toBe('fr');
    });
    expect(topFr).toBeDefined();
    const heading = document.querySelector('.hub-changelog-version .hub-changelog-heading');
    expect(heading.textContent).toContain(topFr.version);
    const lists = [...document.querySelector('.hub-changelog-version').querySelectorAll('.hub-changelog-items')];
    expect(lists.every((list) => list.getAttribute('lang') === 'fr')).toBe(true);
    const shown = lists.flatMap((list) => [...list.querySelectorAll('li')].map((item) => item.textContent));
    expect(shown).toEqual(itemsOf(topFr));
    expect(shown).not.toEqual(itemsOf(top));
  });
});

describe('changelog loader', () => {
  it('loads the file of each language: CHANGELOG.md for English, CHANGELOG.fr.md for French', async () => {
    expect(await loadChangelog('en')).toBe(changelog);
    expect(await loadChangelog('fr')).toBe(changelogFr);
  });
});
