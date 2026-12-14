import * as bodyweight from '../modules/bodyweight.js';
import * as program from '../modules/program.js';
import * as protein from '../modules/protein.js';
import * as settings from '../modules/settings.js';
import { MAX_BACKUP_BYTES, buildBackup, parseBackup } from '../modules/backup.js';
import { lineChart } from '../modules/chart.js';
import { journalCsv } from '../modules/csv.js';
import { DEFAULT_SETTINGS, MAX_BODYWEIGHT, MIN_BODYWEIGHT } from '../modules/schema.js';
import { fromKg, toKg } from '../modules/units.js';
import { h } from '../modules/ui.js';
import { refresh } from '../nav.js';
import { openGoalDialog } from './dialogs.js';
import { $, unit, viewTitle } from './shared.js';

const VERSION = '0.5';
let status = '';

const section = (title, ...children) => h('section', { class: 'card' }, h('h2', { class: 'label' }, title), ...children);

function say(message) {
  status = message;
  refresh();
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  if (!program.all().some((exercise) => exercise.sessions.length)) {
    say('Nothing to export yet.');
    return;
  }
  download(new Blob([journalCsv(program.all())], { type: 'text/csv' }), `rep-journal-${protein.localDay()}.csv`);
  say('Journal CSV downloaded.');
}

function logBodyweight(input) {
  const value = toKg(Number(input.value), unit());
  if (!(value >= MIN_BODYWEIGHT && value <= MAX_BODYWEIGHT)) {
    say(`Enter a bodyweight between ${fromKg(MIN_BODYWEIGHT, unit())} and ${fromKg(MAX_BODYWEIGHT, unit())} ${unit()}.`);
    return;
  }
  say(bodyweight.log(Math.round(value * 100) / 100) ? 'Bodyweight logged.' : 'Storage error: data not saved.');
}

function bodyweightSection() {
  const list = bodyweight.all();
  const input = h('input', {
    type: 'number',
    inputmode: 'decimal',
    step: 0.1,
    min: 0,
    placeholder: unit(),
    'aria-label': `Bodyweight in ${unit()}`,
  });
  const change = bodyweight.latestChange(list);
  const latest = list.at(-1);
  return section('BODYWEIGHT',
    latest
      ? h('p', { class: 'muted' },
        `Latest: ${fromKg(latest.kg, unit())} ${unit()}`
        + (change === null ? '' : ` (${change > 0 ? '+' : ''}${fromKg(Math.abs(change), unit()) * Math.sign(change)} ${unit()} since the entry before)`))
      : h('p', { class: 'muted' }, 'Log your weight to see the trend.'),
    list.length > 1
      ? lineChart(list.slice(-30).map((entry) => entry.kg), { width: 320, height: 80, dots: false, label: 'Bodyweight trend' })
      : null,
    h('div', { class: 'card-actions' },
      input,
      h('button', { class: 'btn btn-small', type: 'button', onClick: () => logBodyweight(input) }, 'LOG TODAY'),
      latest
        ? h('button', {
          class: 'btn btn-small btn-ghost',
          type: 'button',
          onClick: () => { bodyweight.remove(latest.date); say('Latest entry deleted.'); },
        }, 'DELETE LATEST')
        : null));
}

function exportBackup() {
  const backup = buildBackup({
    exercises: program.all(),
    settings: settings.get(),
    protein: protein.snapshot(),
    bodyweight: bodyweight.all(),
  });
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = h('a', { href: url, download: `rep-journal-${protein.localDay()}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say('Backup downloaded.');
}

async function importBackup(file) {
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) {
    say('That file is too large to be a backup.');
    return;
  }
  const parsed = parseBackup(await file.text());
  if (!parsed.ok) {
    say(parsed.error);
    return;
  }
  const { exercises, settings: imported, protein: importedProtein, bodyweight: importedBodyweight } = parsed.data;
  if (!confirm(`Replace all current data with ${exercises.length} exercise(s) from this backup?`)) return;
  program.replaceAll(exercises);
  protein.replace(importedProtein);
  bodyweight.replace(importedBodyweight);
  status = 'Backup restored.';
  settings.set(imported);
}

function resetAll() {
  if (!confirm('Erase all exercises, entries and settings from this device?')) return;
  program.replaceAll([]);
  protein.replace(null);
  bodyweight.replace([]);
  status = 'All data erased.';
  settings.set(DEFAULT_SETTINGS);
}

export function render() {
  const { goal } = settings.get();
  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    class: 'sr-only',
    id: 'import-file',
    tabindex: -1,
    onChange: (event) => importBackup(event.target.files[0]),
  });

  $('#tab-more').replaceChildren(
    viewTitle('MORE'),
    section('GOAL',
      h('p', { class: 'hero-goal' }, goal || 'No goal set.'),
      h('button', { class: 'btn btn-ghost btn-small', type: 'button', onClick: openGoalDialog }, goal ? 'EDIT GOAL' : 'SET GOAL')),
    section('ON THIS DEVICE',
      h('p', { class: 'muted', id: 'offline-state', role: 'status' }, document.body.dataset.offline || 'Checking offline access…'),
      !matchMedia('(display-mode: standalone)').matches && !navigator.standalone
        ? h('p', { class: 'muted' }, 'On iPhone, open in Safari, tap Share and choose Add to Home Screen. In Chrome, look for Install app in the menu. Export a backup first, as the installed app may have separate storage.')
        : null),
    section('HOW IT WORKS',
      h('ol', { class: 'steps' },
        h('li', {}, h('strong', {}, 'Pick one weight. '), 'Choose a load where you fail somewhere between 8 and 30 reps.'),
        h('li', {}, h('strong', {}, 'Do 1-5 sets. '), 'Take each set to failure at that same weight. Three is the default.'),
        h('li', {}, h('strong', {}, 'Log every set. '), 'Beat last session\'s volume (weight x total reps) to set a new record.'),
        h('li', {}, h('strong', {}, 'Eat. '), 'Aim for 135 to 170 g of protein a day. Tap +25 at the top as you go.'))),
    bodyweightSection(),
    section('YOUR DATA',
      h('p', { class: 'muted' }, 'Everything lives on this device only. Export a backup before clearing your browser data or switching phones.'),
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn btn-small', type: 'button', onClick: exportBackup }, 'EXPORT BACKUP'),
        h('button', { class: 'btn btn-small btn-ghost', type: 'button', onClick: exportCsv }, 'EXPORT CSV'),
        h('button', { class: 'btn btn-small btn-ghost', type: 'button', onClick: () => fileInput.click() }, 'IMPORT BACKUP'),
        h('button', { class: 'btn btn-small btn-danger', type: 'button', onClick: resetAll }, 'ERASE ALL')),
      fileInput,
      h('p', { class: 'status', role: 'status' }, status)),
    h('p', { class: 'muted about' }, `Rep Journal v${VERSION}. No account or tracking. Workout records stay on this device.`));
}
