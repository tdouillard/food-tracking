import { describe, expect, it } from 'vitest';
import { createOpenFoodFacts, normalizeProduct } from '../../src/services/openfoodfacts.js';

const reply = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body });

describe('OpenFoodFacts', () => {
  it('normalizes a product, falling back to kJ and sodium', () => {
    const p = normalizeProduct({
      code: '123', product_name: ' Muesli ', brands: 'Brand A, Brand B', serving_size: '40 g', image_front_small_url: 'https://img/x.jpg',
      nutriments: { energy_100g: 1500, proteins_100g: '9.46', carbohydrates_100g: 60, fat_100g: 6, sugars_100g: 20, fiber_100g: 8, sodium_100g: 0.2 },
    });
    expect(p).toMatchObject({ code: '123', name: 'Muesli', brand: 'Brand A', servingGrams: 40, imageUrl: 'https://img/x.jpg' });
    expect(p.per100).toEqual({ kcal: 359, protein: 9.5, carbs: 60, fat: 6, sugars: 20, fiber: 8, salt: 0.5 });
  });

  it('keeps untrusted fields harmless', () => {
    const p = normalizeProduct({ product_name: '<img src=x onerror=alert(1)>', image_front_small_url: 'javascript:alert(1)', nutriments: { 'energy-kcal_100g': -5, proteins_100g: 'abc' } });
    expect(p.imageUrl).toBe('');
    expect(p.per100.kcal).toBe(0);
    expect(p.per100.protein).toBe(0);
  });

  it('searches, drops products without calories and short queries never hit the network', async () => {
    let calls = 0;
    const off = createOpenFoodFacts({ fetchFn: async (...a) => { calls += 1; return reply({ hits: [
      { code: '1', product_name: 'Apple', nutriments: { 'energy-kcal_100g': 52 } },
      { code: '2', product_name: 'Empty entry', nutriments: {} },
      { code: '3', nutriments: { 'energy-kcal_100g': 10 } },
    ] })(...a); } });
    expect(await off.search('a')).toEqual([]);
    expect(calls).toBe(0);
    const found = await off.search('apple');
    expect(found.map((p) => p.name)).toEqual(['Apple']);
  });

  it('uses the search service (brand tags cleaned) and falls back to the CGI search when it is down', async () => {
    const urls = [];
    const down = createOpenFoodFacts({ fetchFn: async (u) => {
      urls.push(u);
      return u.startsWith('https://search.') ? { ok: false, status: 503 } : { ok: true, json: async () => ({ products: [{ code: '1', product_name: 'Banana', nutriments: { 'energy-kcal_100g': 89 } }] }) };
    } });
    expect((await down.search('banana')).map((p) => p.name)).toEqual(['Banana']);
    expect(urls).toHaveLength(2);

    const up = createOpenFoodFacts({ fetchFn: async (u) => { urls.push(u); return { ok: true, json: async () => ({ hits: [{ code: '2', product_name: 'Nature', brands: ['xx:Casino'], nutriments: { 'energy-kcal_100g': 42 } }] }) }; } });
    const [hit] = await up.search('yaourt');
    expect(hit).toMatchObject({ name: 'Nature', brand: 'Casino' });
    expect(urls.at(-1)).toContain('https://search.openfoodfacts.org/search?q=yaourt');
  });

  it('uses the "as prepared" values when a product has no plain per-100g ones', () => {
    const p = normalizeProduct({ code: '3242272250050', product_name: 'Pastabox', nutriments: { 'energy-kcal_prepared_100g': 165, proteins_prepared_100g: 6.7, carbohydrates_prepared_100g: 19, fat_prepared_100g: 6.2 } });
    expect(p.per100).toMatchObject({ kcal: 165, protein: 6.7, carbs: 19, fat: 6.2 });
  });

  it('completes a search hit that came back without nutriments from the product API', async () => {
    const urls = [];
    const off = createOpenFoodFacts({ fetchFn: async (u) => {
      urls.push(u);
      return { ok: true, json: async () => (u.startsWith('https://search.')
        ? { hits: [{ code: '3242272250050', product_name: 'Sodebo pastabox', brands: ['xx:Sodebo'], serving_quantity: 280 }] }
        : { product: { nutriments: { 'energy-kcal_prepared_100g': 165 } } }) };
    } });
    const [hit] = await off.search('3242272250050');
    expect(hit).toMatchObject({ name: 'Sodebo pastabox', brand: 'Sodebo', servingGrams: 280 });
    expect(hit.per100.kcal).toBe(165);
    expect(urls.at(-1)).toContain('/api/v2/product/3242272250050.json');
  });

  it('does not fall back after the request was cancelled', async () => {
    const ctrl = new AbortController();
    let calls = 0;
    const off = createOpenFoodFacts({ fetchFn: async () => { calls += 1; ctrl.abort(); throw new DOMException('aborted', 'AbortError'); } });
    await expect(off.search('banana', { signal: ctrl.signal })).rejects.toThrow();
    expect(calls).toBe(1);
  });

  it('looks up a barcode and answers null when unknown or malformed', async () => {
    const urls = [];
    const off = createOpenFoodFacts({ fetchFn: async (u) => { urls.push(u); return u.includes('00000000') ? { ok: true, json: async () => ({ status: 0 }) } : { ok: true, json: async () => ({ status: 1, product: { product_name: 'Yoghurt', nutriments: { 'energy-kcal_100g': 60 } } }) }; } });
    expect((await off.byBarcode('3017620422003')).name).toBe('Yoghurt');
    expect(urls[0]).toContain('/api/v2/product/3017620422003.json');
    expect(await off.byBarcode('00000000')).toBeNull();
    expect(await off.byBarcode('12')).toBeNull();
  });

  it('throws on a failing service so the screen can say so', async () => {
    await expect(createOpenFoodFacts({ fetchFn: reply({}, false) }).search('apple')).rejects.toThrow();
  });
});
