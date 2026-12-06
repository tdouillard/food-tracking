/* Preferences (language, theme) kept in localStorage under the keys the app gives. Cookie mirroring is the kit's job later.
   Vendored platform code: nothing app-specific here. */
export function createPrefs({ storage = globalThis.localStorage, langKey, themeKey } = {}) {
  const read = (key) => {
    try { return storage?.getItem(key) ?? null; } catch { return null; }
  };
  const write = (key, value) => {
    try { storage?.setItem(key, value); } catch { /* storage may be blocked */ }
  };
  return {
    getLang: () => read(langKey),
    setLang: (lang) => write(langKey, lang),
    getTheme: () => read(themeKey),
    setTheme: (theme) => write(themeKey, theme),
  };
}
