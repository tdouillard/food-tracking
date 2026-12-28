import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseChangelog } from 'hub/kit';
import changelog from '../../CHANGELOG.md?raw';
import { version } from '../../package.json';
import { versionLine } from '../../src/ui/changelog.js';

/* The version line and its "What's new" panel: the numbers come from package.json and CHANGELOG.md, never written here. */
const top = parseChangelog(changelog).find((entry) => entry.numbers);

afterEach(() => {
  document.documentElement.classList.remove('hub-changelog-open');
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
});
