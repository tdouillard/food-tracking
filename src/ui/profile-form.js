/* The profile form, used by the welcome screen (with the starting weight) and by Settings (without). It shows the daily
   target the answers lead to, live, so the user sees what each choice costs. */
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

/* initial: existing profile or {}. currentKg: weight used for the live preview when the form has no weight field. */
export function profileForm({ initial = {}, withWeight, currentKg, submitLabel, onSubmit, today = dayKey() }) {
  const field = (label, control) => h('label', { class: 'field' }, label, control);
  const num = (value, props) => h('input', { type: 'number', inputmode: 'decimal', required: true, value: value ?? '', ...props });

  const sex = h('select', { value: initial.sex || 'female' }, h('option', { value: 'female' }, t('profile.female')), h('option', { value: 'male' }, t('profile.male')));
  const birthYear = num(initial.birthYear, { min: '1900', max: '2100', step: '1', placeholder: '1990' });
  const height = num(initial.heightCm, { min: '120', max: '230', step: '1', placeholder: '170' });
  const weight = withWeight ? num(initial.startWeightKg, { min: '30', max: '400', step: '0.1', placeholder: '80' }) : null;
  const goal = num(initial.goalWeightKg, { min: '30', max: '400', step: '0.1', placeholder: '70' });
  const activity = h('select', { value: initial.activity || 'light' }, ...ACTIVITIES.map((a) => h('option', { value: a }, t(`profile.activity.${a}`))));
  const pace = h('select', { value: String(initial.weeklyLossKg ?? 0.5) }, ...PACES.map((p) => h('option', { value: String(p) }, t('profile.pace', { kg: formatNumber(p, 2) }))));

  const preview = h('div', { class: 'preview', 'aria-live': 'polite' });
  const error = h('p', { class: 'notice', role: 'alert', hidden: true });

  const read = () => ({
    sex: sex.value,
    birthYear: Number(birthYear.value),
    heightCm: Number(height.value),
    ...(withWeight ? { startWeightKg: Number(weight.value) } : { startWeightKg: initial.startWeightKg }),
    goalWeightKg: Number(goal.value),
    activity: activity.value,
    weeklyLossKg: Number(pace.value),
  });

  function drawPreview() {
    const p = read();
    const kg = withWeight ? p.startWeightKg : currentKg;
    if (validateProfile({ ...p, startWeightKg: kg }, { withWeight: false, today }) || !(kg > 0)) {
      replace(preview, h('span', { class: 'muted' }, t('profile.previewEmpty')));
      return;
    }
    const plan = planFor(p, kg, today);
    replace(preview, 
      h('strong', {}, t('profile.previewTarget', { kcal: formatNumber(plan.target) })),
      h('span', { class: 'muted' }, t('profile.previewDetail', { maintenance: formatNumber(plan.maintenance), kg: formatNumber(plan.weeklyLossKg, 2), max: formatNumber(maxWeeklyLoss(kg), 2) })),
      plan.floored ? h('span', { class: 'notice' }, t('profile.previewFloored')) : null);
  }

  const form = h('form', { class: 'form', oninput: drawPreview, onchange: drawPreview, onsubmit: async (e) => {
    e.preventDefault();
    const p = read();
    const problem = validateProfile(p, { withWeight, today });
    error.hidden = Boolean(!problem);
    if (problem) {
      error.textContent = t(problem);
      return;
    }
    await onSubmit(p);
  } },
  h('div', { class: 'grid' }, field(t('profile.sex'), sex), field(t('profile.birthYear'), birthYear), field(t('profile.height'), height),
    weight ? field(t('profile.weight'), weight) : null, field(t('profile.goal'), goal)),
  field(t('profile.activity'), activity),
  field(t('profile.paceLabel'), pace),
  preview, error,
  h('p', { class: 'muted small' }, t('profile.safety')),
  h('button', { class: 'btn block', type: 'submit' }, submitLabel));

  drawPreview();
  return form;
}
