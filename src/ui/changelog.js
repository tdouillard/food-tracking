/* The version line of the settings page and its "What's new" panel: <hub-changelog> from the Hub kit (kit-v0.4.1). The panel
   reads CHANGELOG.md, imported as text in a chunk of its own that is loaded only when the panel opens. Only this element of the
   kit is used. Its texts come in English and French from the kit, and its language is the page's <html lang>. */
import { HubChangelog } from 'hub/kit';

/* The key of the "seen" memory of the panel (localStorage hub.changelog.<id>): the repository name. */
export const CHANGELOG_APP_ID = 'food-tracking';

export function defineChangelogElement() {
  const registry = globalThis.customElements;
  if (!registry.get('hub-changelog')) registry.define('hub-changelog', HubChangelog);
}

/* A <hub-changelog> showing `version`. The element is not in the page until it is added to a node. */
export function versionLine(version) {
  defineChangelogElement();
  const line = document.createElement('hub-changelog');
  line.setAttribute('version', version);
  line.setAttribute('app-id', CHANGELOG_APP_ID);
  line.load = () => import('../../CHANGELOG.md?raw').then((m) => m.default);
  return line;
}
