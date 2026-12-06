/* First launch: a few questions, then a daily calorie target and a first weigh-in. */
import { t } from '../core/i18n.js';
import { h, replace } from './dom.js';
import { profileForm } from './profile-form.js';

export function renderWelcome(root, ctx) {
  replace(root, 
    h('section', { class: 'card hero' },
      h('h1', {}, `🍎 ${t('welcome.title')}`),
      h('p', {}, t('welcome.intro'))),
    h('section', { class: 'card' },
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
      })),
    ctx.auth.signedIn ? null : h('p', { class: 'muted small center' }, t('welcome.local')));
}
