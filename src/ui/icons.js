/* Icons: Pebble's outline set plus the seven this app needs. Built as DOM nodes, never from innerHTML of data: the path strings
   below are static constants, parsed once per icon in an SVG document. */
import { ICONS } from 'shared-style-lib/pebble';

const SVG_NS = 'http://www.w3.org/2000/svg';

/* Missing from Pebble's set. Same grid as the rest: 24x24, 1.75 stroke, round caps. Kept apart so they can be upstreamed. */
export const EXTRA_ICONS = {
  scale: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="M5 7L2 14a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-2 4-2 4s-2-1-2-4c-2 2-5 5-5 10a7 7 0 0 0 7 7z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  minus: '<path d="M5 12h14"/>',
};

/* Every icon this app can show, by name. Pebble's ICONS first, then the extras (EXTRA_ICONS). */
export const ICON_PATHS = { ...ICONS, ...EXTRA_ICONS };

/* An outline icon as a DOM <svg class="pb-icon …">. Unknown names give an empty icon. */
export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `pb-icon${cls ? ` ${cls}` : ''}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const paths = ICON_PATHS[name];
  if (paths) {
    const parsed = new globalThis.DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${paths}</svg>`, 'image/svg+xml');
    for (const node of [...parsed.documentElement.childNodes]) svg.append(document.importNode(node, true));
  }
  return svg;
}
