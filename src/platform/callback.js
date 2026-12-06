/* The Hub sign-in return (auth/callback.html), as pure logic: checks the state, exchanges the code and says where to go.
   Every failure comes back as a message with a link; nothing is sent to the server before the state check.
   Vendored platform code: the translator is passed in. */
import { DEFAULT_HUB_URL, finishSignIn, redirectUriFor } from './oauth.js';

/* Returns { redirect } on success, or { title, text, link: { href, label } } for the page to show. */
export async function completeSignIn({ client, params, storage, origin, base = '/', hubUrl = DEFAULT_HUB_URL, t }) {
  const result = await finishSignIn({ params, client, storage, redirectUri: redirectUriFor(origin, base), base });
  if (result.ok) return { redirect: result.returnTo };
  if (result.reason === 'denied') return { title: t('sso.deniedTitle'), text: t('sso.denied'), link: { href: hubUrl, label: t('sso.backToHub') } };
  if (result.reason === 'state') return { title: t('sso.failedTitle'), text: t('sso.stateError'), link: { href: base, label: t('sso.backToApp') } };
  return { title: t('sso.failedTitle'), text: t('sso.error', { message: result.message || '' }), link: { href: base, label: t('sso.backToApp') } };
}
