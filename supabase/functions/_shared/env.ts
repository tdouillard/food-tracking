/* Secrets and project settings. Supabase provides SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to every
   function; the Withings and site settings are set with `supabase secrets set` (see README.md in this folder). */
export function env(name: string, fallback = ''): string {
  return Deno.env.get(name) ?? fallback;
}

export function requiredEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const siteUrl = (): string => env('SITE_URL', 'https://food.tdouillard.fr').replace(/\/$/, '');
