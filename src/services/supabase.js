/* The app's Supabase client: the Hub kit's client (`hub/kit`) on this app's schema and session key. The session is kept in
   localStorage under SESSION_KEY, the same key auth/callback.html writes to (config.js: storageKey). */
import { SupabaseClient as KitClient } from 'hub/kit';

export const SCHEMA = 'food_tracking';
export const SESSION_KEY = 'food-tracking.session';

export class SupabaseClient extends KitClient {
  constructor(options) {
    super({ schema: SCHEMA, storageKey: SESSION_KEY, ...options });
  }
}
