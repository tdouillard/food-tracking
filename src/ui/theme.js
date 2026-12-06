/* Theme: Pebble's data-theme on <html>, remembered under one key. initAppTheme() runs before the first render (no flash). */
import { getTheme, initTheme, toggleTheme } from 'shared-style-lib/pebble';

export const THEME_KEY = 'food-tracking.theme';

export const initAppTheme = () => initTheme({ storageKey: THEME_KEY, fallback: 'system' });
export const toggleAppTheme = () => toggleTheme({ storageKey: THEME_KEY });
export { getTheme };
