/* Translations: English and French, flat keys, `{name}` placeholders. Missing keys fall back to English, then to the key. */
import { en } from '../i18n/en.js';
import { fr } from '../i18n/fr.js';

export const LANGUAGES = { en, fr };
export const LANG_KEY = 'food-tracking.lang';

let dictionary = en;
let current = 'en';

export function detectLanguage(stored, navigatorLang = '') {
  if (stored && LANGUAGES[stored]) return stored;
  const short = String(navigatorLang).slice(0, 2).toLowerCase();
  return LANGUAGES[short] ? short : 'en';
}

export function setLanguage(lang) {
  current = LANGUAGES[lang] ? lang : 'en';
  dictionary = LANGUAGES[current];
  return current;
}

export const getLanguage = () => current;

export function t(key, params = {}) {
  const text = dictionary[key] ?? en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => (params[name] ?? `{${name}}`));
}

/* Starts in the saved language, else the browser's. */
export function initLanguage(storage = globalThis.localStorage, navigatorLang = globalThis.navigator?.language) {
  let stored = null;
  try { stored = storage?.getItem(LANG_KEY); } catch { /* storage may be blocked */ }
  return setLanguage(detectLanguage(stored, navigatorLang));
}

export function saveLanguage(lang, storage = globalThis.localStorage) {
  setLanguage(lang);
  try { storage?.setItem(LANG_KEY, current); } catch { /* ignore */ }
}

/* Number and date formatting follow the language. */
export const formatNumber = (value, digits = 0) => new Intl.NumberFormat(current, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
export const formatDate = (key, options = { day: 'numeric', month: 'short' }) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(current, options).format(new Date(y, m - 1, d));
};
