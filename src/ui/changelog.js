/* The version line of the settings page and its "What's new" panel: <hub-changelog> from the Hub kit (kit-v0.5.0). The panel
   reads CHANGELOG.md, and CHANGELOG.fr.md when the app is in French. Each file is imported as text in a chunk of its own, loaded
   only when the panel opens. The texts and the language come from the page's <html lang>, which app.js sets to the app's language. */
import { HubChangelog } from 'hub/kit';

/* The key of the "seen" memory of the panel (localStorage hub.changelog.<id>): the repository name. */
export const CHANGELOG_APP_ID = 'food-tracking';

/* The languages that have a CHANGELOG.<lang>.md. English is the source and is always there. */
export const CHANGELOG_LANGS = 'fr';

/* The changelog of each language, as text: one explicit import per file, so each one is a chunk of its own. */
const FILES = {
  en: () => import('../../CHANGELOG.md?raw'),
  fr: () => import('../../CHANGELOG.fr.md?raw'),
};

/* The Markdown of the changelog in `lang` (the element asks for 'en' and for the languages of CHANGELOG_LANGS). */
export const loadChangelog = (lang) => (FILES[lang] ?? FILES.en)().then((m) => m.default);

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
  line.setAttribute('langs', CHANGELOG_LANGS);
  line.load = loadChangelog;
  return line;
}
