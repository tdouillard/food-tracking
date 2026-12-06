/* The app's Supabase client: the platform client (src/platform/client.js) with the app's translations for its error messages. */
import { t } from '../core/i18n.js';
import { ApiError, SupabaseClient as PlatformClient, profileHeaders } from '../platform/client.js';

export { ApiError, profileHeaders };

export class SupabaseClient extends PlatformClient {
  constructor(options) {
    super({ translate: t, ...options });
  }
}
