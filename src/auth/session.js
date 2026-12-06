/* Re-export with this app's id: the sign-in state lives in the platform kit (src/platform/auth.js). */
import { createAuth as createPlatformAuth } from '../platform/auth.js';
import { APP_ID } from './access.js';

export function createAuth(client, options = {}) {
  return createPlatformAuth(client, { appId: APP_ID, ...options });
}
