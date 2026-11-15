import { volumeLoad } from './logger.js';
import { journalEntries } from './journal.js';

const HEADER = ['date', 'exercise', 'body_part', 'weight_kg', 'sets', 'reps', 'total_reps', 'volume_kg', 'reps_left', 'note'];

// Spreadsheet apps run cells starting with these characters as formulas.
const cell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Oldest first, one row per logged session.
export function journalCsv(exercises) {
  const rows = journalEntries(exercises).reverse().map(({ exercise, session }) => [
    session.date,
    exercise.name,
    exercise.bodyPart,
    session.weight,
    session.sets.length,
    session.sets.join(' / '),
    session.sets.reduce((sum, reps) => sum + reps, 0),
    volumeLoad(session),
    session.effort ?? '',
    session.note ?? '',
  ]);
  return [HEADER, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}
