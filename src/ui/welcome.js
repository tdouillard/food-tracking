/* First launch once the choice is made (signed in without a profile, or "this device only"): a short welcome, then the profile
   questions, the daily calorie target they lead to (live), and the first weigh-in. Strings: welcome.* and the welcome keys of en.js. */
import { t } from '../core/i18n.js';
import { h, replace } from './dom.js';
import { profileForm } from './profile-form.js';

export function renderWelcome(root, ctx) {
  replace(root,
    h('section', { class: 'pb-card pb-card--pad onboarding' },
      h('h1', { class: 'welcome-title' }, `🍎 ${t('welcome.title')}`),
      h('p', { class: 'pb-muted' }, t('welcome.intro')),
      h('h2', { class: 'pb-card__title settings-card__title' }, t('welcome.formTitle')),
      h('p', { class: 'pb-small pb-muted' }, t('welcome.formHint')),
      profileForm({
        withWeight: true,
        submitLabel: t('welcome.start'),
        today: ctx.today(),
        onSubmit: async (profile) => {
          await ctx.repo.saveProfile(profile);
          await ctx.repo.saveWeight(ctx.today(), profile.startWeightKg);
          await ctx.reload();
          ctx.navigate('/');
        },
      }),
      ctx.auth.signedIn ? null : h('p', { class: 'pb-note' }, t('welcome.local'))));
}
