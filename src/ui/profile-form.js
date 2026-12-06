/* The profile form. Welcome uses it whole (sex, year of birth, height, starting weight, goal, activity, pace). Settings uses it in
   `body` mode: no weight, goal or pace there, those have their own rows, so only the body details are edited here. Either way
   the daily target the answers lead to shows live, so the user sees what each choice costs. */
import { dayKey } from '../core/dates.js';
import { PACES, maxWeeklyLoss, planFor } from '../core/goals.js';
import { formatNumber, t } from '../core/i18n.js';
import { h, replace } from './dom.js';

const ACTIVITIES = ['sedentary', 'light', 'moderate', 'active'];

export function validateProfile(p, { withWeight, today = dayKey() }) {
  const year = Number(today.slice(0, 4));
  if (!(p.birthYear >= year - 110 && p.birthYear <= year - 14)) return 'profile.errAge';
  if (!(p.heightCm >= 120 && p.heightCm <= 230)) return 'profile.errHeight';
  if (withWeight && !(p.startWeightKg >= 30 && p.startWeightKg <= 400)) return 'profile.errWeight';
  if (!(p.goalWeightKg >= 30 && p.goalWeightKg <= 400)) return 'profile.errGoal';
  if (withWeight && p.goalWeightKg >= p.startWeightKg) return 'profile.errGoalAbove';
  return null;
}

/* initial: the existing profile (or {}). currentKg: the weight used for the live preview when the form has no weight field.
   onSubmit(answers) gets only the answers this form asks (in `body` mode: no goal and no pace), so the caller merges them. */
export function profileForm({ initial = {}, withWeight = false, body = false, currentKg, submitLabel, onSubmit, today = dayKey() }) {
  const field = (label, control) => h('label', { class: 'pb-field' }, h('span', { class: 'pb-label' }, label), control);
  const num = (value, props) => h('input', { class: 'pb-input', type: 'number', inputmode: 'decimal', required: true, value: value ?? '', ...props });

  const sex = h('select', { class: 'pb-select', value: initial.sex || 'female' }, h('option', { value: 'female' }, t('profile.female')), h('option', { value: 'male' }, t('profile.male')));
  const birthYear = num(initial.birthYear, { min: '1900', max: '2100', step: '1', placeholder: '1990' });
  const height = num(initial.heightCm, { min: '120', max: '230', step: '1', placeholder: '170' });
  const weight = withWeight ? num(initial.startWeightKg, { min: '30', max: '400', step: '0.1', placeholder: '80' }) : null;
  const goal = body ? null : num(initial.goalWeightKg, { min: '30', max: '400', step: '0.1', placeholder: '70' });
  const activity = h('select', { class: 'pb-select', value: initial.activity || 'light' }, ...ACTIVITIES.map((a) => h('option', { value: a }, t(`profile.activity.${a}`))));
  const pace = body ? null : h('select', { class: 'pb-select', value: String(initial.weeklyLossKg ?? 0.5) }, ...PACES.map((p) => h('option', { value: String(p) }, t('profile.pace', { kg: formatNumber(p, 2) }))));

  const preview = h('div', { class: 'form-preview', 'aria-live': 'polite' });
  const error = h('p', { class: 'setting-error', role: 'alert', hidden: true });

  /* Only the fields this form has: a spread of `undefined` would overwrite what the profile already holds. */
  const read = () => {
    const answers = { sex: sex.value, birthYear: Number(birthYear.value), heightCm: Number(height.value), activity: activity.value };
    if (weight) answers.startWeightKg = Number(weight.value);
    answers.goalWeightKg = goal ? Number(goal.value) : initial.goalWeightKg;
    if (pace) answers.weeklyLossKg = Number(pace.value);
    return answers;
  };

  function drawPreview() {
    const answers = read();
    const kg = withWeight ? answers.startWeightKg : currentKg;
    const profile = { ...initial, ...answers };
    if (!(kg > 0) || validateProfile({ ...profile, startWeightKg: kg }, { withWeight: false, today })) {
      replace(preview, h('span', { class: 'pb-muted' }, t('profile.previewEmpty')));
      return;
    }
    const plan = planFor(profile, kg, today);
    replace(preview,
      h('strong', { class: 'form-preview__target' }, t('profile.previewTarget', { kcal: formatNumber(plan.target) })),
      h('span', { class: 'pb-small pb-muted' }, t('profile.previewDetail', { maintenance: formatNumber(plan.maintenance), kg: formatNumber(plan.weeklyLossKg, 2), max: formatNumber(maxWeeklyLoss(kg), 2) })),
      plan.floored ? h('span', { class: 'pb-alert pb-alert--warn' }, t('profile.previewFloored')) : null);
  }

  const form = h('form', { class: 'form', oninput: drawPreview, onchange: drawPreview, onsubmit: async (e) => {
    e.preventDefault();
    const answers = read();
    const problem = validateProfile({ ...initial, ...answers }, { withWeight, today });
    error.hidden = !problem;
    if (problem) {
      error.textContent = t(problem);
      return;
    }
    await onSubmit(answers);
  } },
  h('div', { class: 'pb-grid form-grid' },
    field(t('profile.sex'), sex), field(t('profile.birthYear'), birthYear), field(t('profile.height'), height),
    weight ? field(t('profile.weight'), weight) : null, goal ? field(t('profile.goal'), goal) : null),
  field(t('profile.activity'), activity),
  pace ? field(t('profile.paceLabel'), pace) : null,
  preview, error,
  h('p', { class: 'pb-small pb-muted' }, t('profile.safety')),
  h('button', { class: 'pb-btn pb-btn--primary pb-btn--block', type: 'submit' }, submitLabel));

  drawPreview();
  return form;
}
