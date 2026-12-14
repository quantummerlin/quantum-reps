import * as program from '../modules/program.js';
import * as settings from '../modules/settings.js';
import {
  ADVICE_TEXT, MAX_ENTRY, MAX_NOTE, MAX_REPS, MIN_REPS,
  DEFAULT_SETS, EFFORTS, MAX_SETS, MIN_SETS, nextTarget, validateSession, weightAdvice,
} from '../modules/logger.js';
import { dayLabel, groupByDay, journalEntries, recentExercises } from '../modules/journal.js';
import { TREND_ICON, TREND_LABEL, TREND_MESSAGE, evaluate } from '../modules/progress.js';
import { WEEKLY_MAX, WEEKLY_MIN, muscleSummary } from '../modules/stats.js';
import { fromKg, toKg } from '../modules/units.js';
import { h, icon } from '../modules/ui.js';
import { refresh } from '../nav.js';
import { openGoalDialog } from './dialogs.js';
import { $, badge, formatTime, mount, unit, viewTitle, weightText } from './shared.js';

const PAGE = 30;
const blank = () => ({ name: '', weightKg: null, weightTouched: false, sets: Array(DEFAULT_SETS).fill(''), note: '', effort: '' });

// The draft is the single source of truth for every input, so re-renders never lose typing.
let draft = blank();
let result = null;
let error = '';
let limit = PAGE;
const els = { reps: [] };

const matched = () => program.findByName(draft.name);

const currentSession = () => ({
  date: new Date().toISOString(),
  weight: draft.weightKg ?? 0,
  sets: draft.sets.map(Number),
  note: draft.note.trim().slice(0, MAX_NOTE),
  effort: draft.effort,
});

function targetText(last) {
  const target = nextTarget(last);
  if (target.kind === 'lighter') return 'Target: drop the weight and reach 8+ reps on set 1.';
  if (target.kind === 'heavier') return 'Target: add weight and start back near 8 reps.';
  return `Target: beat ${last.sets.reduce((sum, reps) => sum + reps, 0)} total reps at ${weightText(last.weight)}.`;
}

function dismissResult() {
  error = '';
  if (els.error) els.error.textContent = '';
  if (!result) return;
  result = null;
  $('#result')?.remove();
}

function updatePreview() {
  const session = currentSession();
  if (validateSession(session)) {
    const entered = draft.sets.filter((value) => value !== '').length;
    els.preview.textContent = entered ? `${entered} of ${draft.sets.length} sets entered` : 'Enter reps for every set.';
    els.preview.className = 'preview is-hint';
    els.advice.textContent = '';
    return;
  }
  els.preview.className = 'preview';
  els.preview.textContent = 'Ready to log this workout.';
  els.advice.textContent = ADVICE_TEXT[weightAdvice(session.sets)];
}

// Called when the typed name changes: pulls in the exercise's last weight and result.
function refreshContext() {
  const exercise = matched();
  if (exercise && !draft.weightTouched) {
    draft.weightKg = exercise.weight;
    els.weight.value = fromKg(exercise.weight, unit());
  }
  const last = exercise?.sessions.at(-1);
  els.last.textContent = last
    ? `Last time: ${weightText(last.weight)} x ${last.sets.join(' / ')}. ${targetText(last)}${last.note ? ` Note: ${last.note}` : ''}`
    : '';
  updatePreview();
}

function pick(exercise) {
  draft = { ...blank(), name: exercise.name, weightKg: exercise.weight };
  dismissResult();
  render();
  els.reps[0].focus();
}

// Used by the rep calculator; the journal renders when the tab opens.
export function prefillWeight(kg) {
  draft.weightKg = kg;
  draft.weightTouched = true;
  dismissResult();
}

/* Form */

function weightControl() {
  const step = unit() === 'lb' ? 5 : 2.5;
  const input = h('input', {
    type: 'number',
    inputmode: 'decimal',
    min: 0,
    step,
    value: draft.weightKg ? fromKg(draft.weightKg, unit()) : '',
    placeholder: '0',
    'aria-label': `Weight in ${unit()}`,
  });
  const apply = () => {
    const number = Number(input.value);
    draft.weightTouched = true;
    draft.weightKg = input.value !== '' && Number.isFinite(number) && number > 0 ? toKg(number, unit()) : null;
    dismissResult();
    updatePreview();
  };
  input.addEventListener('input', apply);
  const bump = (delta) => () => {
    const next = Math.max(0, Math.round(((Number(input.value) || 0) + delta) * 10) / 10);
    input.value = next || '';
    apply();
  };
  els.weight = input;
  return h('div', { class: 'set-row' },
    h('span', { class: 'set-badge set-w' }, unit().toUpperCase()),
    h('button', { class: 'btn btn-ghost step-btn', type: 'button', 'aria-label': 'Decrease weight', onClick: bump(-step) }, '-'),
    input,
    h('button', { class: 'btn btn-ghost step-btn', type: 'button', 'aria-label': 'Increase weight', onClick: bump(step) }, '+'));
}

function repStepper(index) {
  const input = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 1,
    max: MAX_ENTRY,
    step: 1,
    placeholder: '0',
    value: draft.sets[index],
    'aria-label': `Set ${index + 1} reps`,
    onInput: (event) => {
      draft.sets[index] = event.target.value;
      dismissResult();
      updatePreview();
    },
  });
  const bump = (delta) => () => {
    const next = Math.min(MAX_ENTRY, Math.max(0, (Number(input.value) || 0) + delta));
    input.value = next || '';
    draft.sets[index] = input.value;
    dismissResult();
    updatePreview();
  };
  els.reps[index] = input;
  return h('div', { class: 'set-row' },
    h('span', { class: `set-badge set-${Math.min(index + 1, 3)}` }, `S${index + 1}`),
    h('button', { class: 'btn btn-ghost step-btn', type: 'button', 'aria-label': `Set ${index + 1} minus one`, onClick: bump(-1) }, '-'),
    input,
    h('button', { class: 'btn btn-ghost step-btn', type: 'button', 'aria-label': `Set ${index + 1} plus one`, onClick: bump(1) }, '+'));
}

function save(event) {
  event.preventDefault();
  const name = draft.name.trim();
  const session = currentSession();
  const problem = !name ? 'Enter an exercise name.' : validateSession(session);
  if (problem) {
    error = problem;
    render();
    return;
  }
  let exercise = program.findByName(name);
  if (!exercise) {
    const added = program.add({ name, weight: session.weight });
    if (!added.ok) {
      error = added.error;
      render();
      return;
    }
    exercise = added.exercise;
  }
  const trend = evaluate(exercise.sessions, session);
  const saved = program.logSession(exercise.id, session);
  if (!saved) {
    error = 'Could not save this set of reps. Free up device storage and try again.';
    result = null;
    render();
    return;
  }
  error = '';
  result = { name: exercise.name, trend, session, advice: weightAdvice(session.sets) };
  draft = blank();
  render();
  $('#result')?.scrollIntoView?.({ block: 'start' });
}

const REST_OPTIONS = [60, 120, 180];
const rest = { end: 0, timer: null, el: h('span', { class: 'muted', role: 'status' }) };

function stopRest() {
  clearInterval(rest.timer);
  rest.timer = null;
}

function tickRest() {
  const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0) {
    stopRest();
    rest.el.textContent = 'Rest over. Go.';
    navigator.vibrate?.(200);
    return;
  }
  rest.el.textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

function startRest(seconds) {
  stopRest();
  rest.end = Date.now() + seconds * 1000;
  tickRest();
  rest.timer = setInterval(tickRest, 250);
}

function restControls() {
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Rest timer' },
    ...REST_OPTIONS.map((seconds) => h('button', {
      class: 'chip',
      type: 'button',
      onClick: () => startRest(seconds),
    }, `REST ${seconds / 60}:00`)),
    rest.el);
}

function setCountControls() {
  const change = (delta) => () => {
    const next = draft.sets.length + delta;
    if (next < MIN_SETS || next > MAX_SETS) return;
    draft.sets = delta > 0 ? [...draft.sets, ''] : draft.sets.slice(0, next);
    dismissResult();
    render();
  };
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Number of sets' },
    h('button', { class: 'chip', type: 'button', disabled: draft.sets.length <= MIN_SETS, onClick: change(-1) }, '- SET'),
    h('button', { class: 'chip', type: 'button', disabled: draft.sets.length >= MAX_SETS, onClick: change(1) }, '+ SET'),
    h('label', { class: 'effort' },
      h('span', { class: 'muted' }, 'Reps left '),
      h('select', { 'aria-label': 'Reps left in reserve', onChange: (event) => { draft.effort = event.target.value; } },
        ...EFFORTS.map((value) => h('option', { value, selected: value === draft.effort }, value === '' ? '-' : value)))));
}

function logForm() {
  const exercises = program.all();
  els.last = h('p', { class: 'muted last-line' });
  els.preview = h('p', { class: 'preview' });
  els.advice = h('p', { class: 'advice' });
  els.error = h('p', { class: 'error', role: 'alert' }, error);

  const name = h('input', {
    name: 'exercise',
    type: 'text',
    list: 'exercise-names',
    maxlength: 40,
    autocomplete: 'off',
    autocapitalize: 'words',
    placeholder: 'e.g. Dumbbell press',
    value: draft.name,
    onInput: (event) => {
      draft.name = event.target.value;
      dismissResult();
      refreshContext();
    },
  });

  return h('form', { class: 'card log-form', novalidate: true, onSubmit: save },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Exercise'), name),
    h('datalist', { id: 'exercise-names' }, ...exercises.map((exercise) => h('option', { value: exercise.name }))),
    exercises.length
      ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Recent exercises' },
        ...recentExercises(exercises, 6).map((exercise) => h('button', {
          class: 'chip',
          type: 'button',
          'aria-pressed': String(exercise.name.toLowerCase() === draft.name.trim().toLowerCase()),
          onClick: () => pick(exercise),
        }, exercise.name)))
      : null,
    h('p', { class: 'muted' }, `Same weight, each set to failure. Aim for ${MIN_REPS}-${MAX_REPS} reps.`),
    h('div', { class: 'sets' }, weightControl(), ...draft.sets.map((_, index) => repStepper(index))),
    setCountControls(),
    restControls(),
    h('label', { class: 'field' },
      h('span', { class: 'field-label' }, 'Note (optional)'),
      h('input', {
        type: 'text',
        maxlength: MAX_NOTE,
        autocomplete: 'off',
        placeholder: 'Warm-up, how you felt, technique...',
        value: draft.note,
        onInput: (event) => { draft.note = event.target.value; },
      })),
    h('div', { class: 'msgs' }, els.preview, els.advice, els.error),
    h('button', { class: 'btn btn-big', type: 'submit' }, 'LOG IT'),
    els.last);
}

/* Result and journal */

function resultCard() {
  const { name, trend, session, advice } = result;
  return h('section', { id: 'result', class: `card result result-${trend}`, role: 'status' },
    h('div', { class: 'result-top' }, badge(trend, 28), h('span', { class: 'ex-name' }, name)),
    h('p', { class: 'muted' }, TREND_MESSAGE[trend]),
    h('p', { class: 'muted' }, `${weightText(session.weight)} x ${session.sets.join(' / ')}`),
    ADVICE_TEXT[advice] ? h('p', { class: 'advice' }, ADVICE_TEXT[advice]) : null);
}

function entryRow({ exercise, index, session, trend }) {
  return h('li', { class: 'entry' },
    h('span', { class: `entry-trend badge-${trend}`, title: TREND_LABEL[trend] },
      icon(TREND_ICON[trend], 20),
      h('span', { class: 'sr-only' }, TREND_LABEL[trend])),
    h('div', { class: 'entry-main' },
      h('p', { class: 'entry-name' }, exercise.name),
      h('p', { class: 'entry-sets' }, `${weightText(session.weight)} x ${session.sets.join(' / ')}${session.effort ? ` (${session.effort} left)` : ''}`),
      session.note ? h('p', { class: 'muted' }, session.note) : null),
    h('time', { class: 'entry-time', datetime: session.date }, formatTime(session.date)),
    h('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': `Delete ${exercise.name} entry`,
      onClick: () => {
        if (!confirm(`Delete this ${exercise.name} entry?`)) return;
        program.removeSession(exercise.id, index);
        refresh();
      },
    }, icon('delete', 16)));
}

function weeklyCard() {
  const rows = muscleSummary(program.all()).filter((row) => row.bodyPart !== 'OTHER');
  if (!rows.length) return null;
  const status = (sets) => (sets < WEEKLY_MIN ? 'low' : sets > WEEKLY_MAX ? 'high' : 'in range');
  const ago = (days) => (days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
  return h('section', { class: 'card' },
    h('h2', { class: 'label' }, `SETS THIS WEEK (TARGET ${WEEKLY_MIN}-${WEEKLY_MAX})`),
    h('ul', { class: 'entries' }, ...rows.map(({ bodyPart, sets, daysSince }) => h('li', { class: 'entry' },
      h('div', { class: 'entry-main' },
        h('p', { class: 'entry-name' }, bodyPart),
        h('p', { class: 'muted' }, `Last trained ${ago(daysSince)}`)),
      h('span', { class: 'muted' }, `${sets} sets, ${status(sets)}`)))));
}

function journal() {
  const entries = journalEntries(program.all());
  if (!entries.length) {
    return h('section', { class: 'card welcome' },
      h('h2', {}, 'Log your first lift'),
      h('p', {}, 'Pick an exercise or type your own. Enter one weight and the reps for each set, then tap Log it.'),
      !program.all().length ? h('div', { class: 'starters' },
        ...['Bench press', 'Squat', 'Row'].map((label) => h('button', {
          type: 'button', class: 'chip',
          onClick: () => {
            const field = $('.log-form [name=exercise]');
            field.value = label;
            field.dispatchEvent(new Event('input'));
            $('.log-form input[type=number]').focus();
          },
        }, label))) : null);
  }
  return h('section', { class: 'journal' },
    weeklyCard(),
    ...groupByDay(entries.slice(0, limit)).flatMap((group) => [
      h('h2', { class: 'day-head' }, dayLabel(group.day)),
      h('ul', { class: 'entries card' }, ...group.entries.map(entryRow)),
    ]),
    entries.length > limit
      ? h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => { limit += PAGE; render(); } }, 'SHOW MORE')
      : null);
}

export function render() {
  const goal = settings.get().goal;
  const heading = viewTitle('JOURNAL');
  if (program.all().some((exercise) => exercise.sessions.length)) {
    heading.append(h('button', { class: 'btn btn-small', type: 'button', onClick: () => {
      $('.log-form [name=exercise]').focus({ preventScroll: true });
      $('.log-form').scrollIntoView({ block: 'start' });
    } }, '+ Log exercise'));
  }
  mount($('#tab-log'),
    heading,
    goal
      ? h('button', { class: 'goal-line', type: 'button', onClick: openGoalDialog },
        h('span', { class: 'label' }, 'GOAL'),
        h('span', {}, goal))
      : null,
    journal(),
    result ? resultCard() : null,
    logForm());
  refreshContext();
}
