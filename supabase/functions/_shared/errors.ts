/* Turns a thrown error into a JSON response. Details go to the function log, never to the browser. */
import { json } from './cors.ts';
import { HttpError } from './auth.ts';
import { WithingsError } from './withings.ts';

export function errorResponse(req: Request, error: unknown): Response {
  if (error instanceof HttpError) return json(req, { error: error.message }, error.status);
  if (error instanceof WithingsError) {
    console.error('withings', error.status, error.message);
    return json(req, { error: 'withings_unavailable' }, 502);
  }
  console.error(error instanceof Error ? error.message : 'unknown error');
  return json(req, { error: 'server_error' }, 500);
}
