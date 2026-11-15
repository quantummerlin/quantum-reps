import { load, save } from './storage.js';
import { sanitizeBodyweight } from './schema.js';
import { localDay } from './dates.js';

let entries = sanitizeBodyweight(load('bodyweight', []));

const persist = () => save('bodyweight', entries);

export const all = () => entries;

// Logging again on the same day replaces that day's entry.
export function log(kg, day = localDay()) {
  entries = sanitizeBodyweight([...entries, { date: day, kg }]);
  return persist();
}

export function remove(day) {
  entries = entries.filter((entry) => entry.date !== day);
  return persist();
}

export function replace(list) {
  entries = sanitizeBodyweight(list);
  return persist();
}

// Change in kg between the newest entry and the one before it, or null with fewer than two.
export function latestChange(list = entries) {
  if (list.length < 2) return null;
  return Math.round((list[list.length - 1].kg - list[list.length - 2].kg) * 10) / 10;
}
