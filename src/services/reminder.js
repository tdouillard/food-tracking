/* Evening reminder at 18:30. Two ways to be reminded; the in-app one always works:
   - a notification from the service worker, scheduled with Periodic Background Sync where the browser offers it (an installed
     app, with the notification permission). The browser decides when it runs, so it can be late or never happen;
   - an in-app message the first time the app opens after 18:30 on a day with nothing logged yet (once per day). */
import { getLanguage, t } from '../core/i18n.js';

export const REMINDER_TAG = 'evening-reminder';
export const REMINDER_MINUTES = 18 * 60 + 30;
export const REMINDER_INTERVAL_MS = 12 * 60 * 60 * 1000;
/* Same name as CACHE in public/sw.js: the worker reads the language from this cache (it cannot read the app's storage). */
export const REMINDER_CACHE = 'food-tracking-v3';
export const REMINDER_LANG_PATH = 'reminder-lang';

export const isPastReminderTime = (date) => date.getHours() * 60 + date.getMinutes() >= REMINDER_MINUTES;

/* The in-app reminder is due: on, after 18:30, nothing logged today, and not shown yet today. */
export function inAppReminderDue({ enabled, now, today, loggedToday, shownDay }) {
  return Boolean(enabled) && isPastReminderTime(now) && !loggedToday && shownDay !== today;
}

async function currentRegistration() {
  try {
    return (await globalThis.navigator?.serviceWorker?.getRegistration?.()) ?? null;
  } catch {
    return null;
  }
}

/* Asks the browser to check in the background about once a day. Returns false where it is not offered. */
async function registerPeriodic(registration) {
  if (!registration?.periodicSync?.register) return false;
  try {
    await registration.periodicSync.register(REMINDER_TAG, { minInterval: REMINDER_INTERVAL_MS });
    return true;
  } catch {
    return false;
  }
}

async function storeLanguage(lang) {
  try {
    const cache = await globalThis.caches.open(REMINDER_CACHE);
    await cache.put(new URL(REMINDER_LANG_PATH, globalThis.document.baseURI), new globalThis.Response(lang === 'fr' ? 'fr' : 'en'));
  } catch {
    /* No Cache API here: the notification falls back to English. */
  }
}

/* Switches the reminder on or off (saved as the meta `reminder`). Switching on asks for the notification permission.
   Returns { enabled, permission: 'granted' | 'denied' | 'default' | 'unsupported', background } where `background` is true when
   the browser will also check in the background. */
export async function setReminderEnabled({ repo, enabled, lang = 'en', notifications = globalThis.Notification, registration }) {
  const reg = registration === undefined ? await currentRegistration() : registration;
  await repo.setMeta('reminder', Boolean(enabled));
  let permission = notifications ? notifications.permission : 'unsupported';

  if (!enabled) {
    try { await reg?.periodicSync?.unregister?.(REMINDER_TAG); } catch { /* it was not registered */ }
    return { enabled: false, permission, background: false };
  }
  if (notifications && permission === 'default') {
    try { permission = await notifications.requestPermission(); } catch { /* stays 'default' */ }
  }
  const background = permission === 'granted' ? await registerPeriodic(reg) : false;
  await storeLanguage(lang);
  return { enabled: true, permission, background };
}

/* Runs on start and each time the app comes back to the front: keeps the worker's language and its background check in step,
   and shows the in-app reminder when it is due. `notify(message)` shows it. Returns true when it was shown. */
export async function checkReminder({ repo, meals = [], today, now = new Date(), notify, registration, notifications = globalThis.Notification }) {
  if (!(await repo.getMeta('reminder'))) return false;
  const reg = registration === undefined ? await currentRegistration() : registration;
  if (notifications?.permission === 'granted') await registerPeriodic(reg);
  await storeLanguage(getLanguage());

  const loggedToday = meals.some((meal) => meal.day === today);
  const shownDay = await repo.getMeta('reminder-last');
  if (!inAppReminderDue({ enabled: true, now, today, loggedToday, shownDay })) return false;
  await repo.setMeta('reminder-last', today);
  notify?.(t('reminder.inApp'));
  return true;
}
