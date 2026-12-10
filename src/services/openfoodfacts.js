/* OpenFoodFacts client. Products come back as food items' source: { code, name, brand, imageUrl, servingGrams, per100 }.
   The data is crowd-sourced, so every number is sanitised, and nothing from it is ever put in the page as HTML. */
import { parseGrams } from '../core/nutrition.js';

const BASE = 'https://world.openfoodfacts.org';
const SEARCH = 'https://search.openfoodfacts.org';
const FIELDS = 'code,product_name,brands,image_front_small_url,serving_size,serving_quantity,nutriments';

/* `brands` is a comma-separated string on the product API and a list of tags ("xx:Casino") on the search one. */
const firstBrand = (brands) => String(Array.isArray(brands) ? brands[0] : String(brands || '').split(',')[0] || '').replace(/^[a-z]{2}:/, '').trim();

const n = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
const round1 = (v) => Math.round(v * 10) / 10;

export function normalizeProduct(product) {
  const raw = product?.nutriments || {};
  /* Some products (pasta boxes, powders...) only list the values "as prepared": same keys with `_prepared` before `_100g`.
     Used only when the plain per-100g values are missing. */
  const hasPlain = ['energy-kcal_100g', 'energy_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'].some((k) => raw[k] !== undefined);
  const nu = hasPlain ? raw : Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.replace('_prepared_100g', '_100g'), v]));
  /* Some products only list kilojoules. */
  const kcal = nu['energy-kcal_100g'] !== undefined ? n(nu['energy-kcal_100g']) : n(nu.energy_100g) / 4.184;
  const salt = nu.salt_100g !== undefined ? n(nu.salt_100g) : n(nu.sodium_100g) * 2.5;
  const name = String(product?.product_name || '').trim();
  return {
    code: String(product?.code || ''),
    name: name || 'Unknown product',
    brand: firstBrand(product?.brands),
    imageUrl: /^https:\/\//.test(product?.image_front_small_url || '') ? product.image_front_small_url : '',
    servingGrams: n(product?.serving_quantity) || parseGrams(product?.serving_size) || 0,
    per100: {
      kcal: Math.round(kcal),
      protein: round1(n(nu.proteins_100g)),
      carbs: round1(n(nu.carbohydrates_100g)),
      fat: round1(n(nu.fat_100g)),
      sugars: round1(n(nu.sugars_100g)),
      fiber: round1(n(nu.fiber_100g)),
      salt: round1(salt),
    },
  };
}

/* Products with no calories at all are mostly incomplete entries: not worth showing in a calorie tracker. */
const usable = (p) => p.name !== 'Unknown product' && p.per100.kcal > 0;

export function createOpenFoodFacts({ fetchFn = (...a) => globalThis.fetch(...a), lang = 'en' } = {}) {
  async function getJson(url, signal) {
    const res = await fetchFn(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`OpenFoodFacts ${res.status}`);
    return res.json();
  }

  return {
    /* Full-text search: the official search service first (fast, made for search-as-you-type), the older CGI search as a
       fallback when it is down. Only an error from both is reported. */
    async search(query, { signal, pageSize = 20 } = {}) {
      const text = String(query || '').trim();
      if (text.length < 2) return [];
      try {
        const params = new URLSearchParams({ q: text, page_size: String(pageSize), langs: lang, fields: FIELDS });
        const data = await getJson(`${SEARCH}/search?${params}`, signal);
        /* The search index sometimes returns a hit without any nutriments although the product has some: complete those
           (a few at most) from the product API, so they are not dropped as "no calories". */
        let missing = 0;
        const hits = await Promise.all((data.hits || []).map(async (hit) => {
          if (hit?.nutriments || !hit?.code || missing >= 5) return hit;
          missing += 1;
          try {
            const full = await getJson(`${BASE}/api/v2/product/${encodeURIComponent(hit.code)}.json?fields=nutriments`, signal);
            return { ...hit, nutriments: full?.product?.nutriments };
          } catch {
            if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
            return hit;
          }
        }));
        return hits.map(normalizeProduct).filter(usable);
      } catch (e) {
        if (signal?.aborted) throw e;
        const params = new URLSearchParams({ search_terms: text, search_simple: '1', action: 'process', json: '1', page_size: String(pageSize), fields: FIELDS, lc: lang });
        const data = await getJson(`${BASE}/cgi/search.pl?${params}`, signal);
        return (data.products || []).map(normalizeProduct).filter(usable);
      }
    },

    /* null when the barcode is unknown. */
    async byBarcode(code, { signal } = {}) {
      const digits = String(code || '').replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 14) return null;
      const data = await getJson(`${BASE}/api/v2/product/${digits}.json?fields=${FIELDS}`, signal);
      if (data.status === 0 || !data.product) return null;
      const product = normalizeProduct({ ...data.product, code: data.product.code || digits });
      return usable(product) ? product : null;
    },
  };
}
