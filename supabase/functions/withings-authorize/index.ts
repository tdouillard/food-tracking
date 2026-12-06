// POST → { url }: the Withings consent page, with a signed `state` that names the signed-in user (10 minutes).
import { json, preflight } from '../_shared/cors.ts';
import { requireFoodUser } from '../_shared/auth.ts';
import { errorResponse } from '../_shared/errors.ts';
import { requiredEnv } from '../_shared/env.ts';
import { authorizeUrl } from '../_shared/withings.ts';

import { signState } from '../_shared/withings-map.js';

Deno.serve(async (req) => {
  const preflightResponse = preflight(req);
  if (preflightResponse) return preflightResponse;
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405);
  try {
    const userId = await requireFoodUser(req);
    const state = await signState({ uid: userId }, requiredEnv('STATE_SECRET'));
    return json(req, { url: authorizeUrl(state) });
  } catch (e) {
    return errorResponse(req, e);
  }
});
