/* This app's id on the Hub: the token hook lists it in `app_access` ({"food":"member"}). The helpers are in src/platform/access.js. */
import { hasAppAccess as platformHasAppAccess } from '../platform/access.js';

export const APP_ID = 'food';
export { appAccessOf, decodeJwtPayload } from '../platform/access.js';

export const hasAppAccess = (token, appId = APP_ID) => platformHasAppAccess(token, appId);
