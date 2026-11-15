import { volumeLoad } from './logger.js';

export const volumeSeries = (exercise) => exercise.sessions.map(volumeLoad);

export function bestVolume(exercise) {
  const series = volumeSeries(exercise);
  return series.length ? Math.max(...series) : 0;
}

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const WEEKLY_MIN = 5;
export const WEEKLY_MAX = 20;
export const PLATEAU_SESSIONS = 3;

// Working sets per body part over the trailing 7 days, most sets first.
export function weeklySets(exercises, now = Date.now()) {
  const totals = new Map();
  for (const exercise of exercises) {
    for (const session of exercise.sessions) {
      const age = now - Date.parse(session.date);
      if (age < 0 || age > WEEK_MS) continue;
      totals.set(exercise.bodyPart, (totals.get(exercise.bodyPart) ?? 0) + session.sets.length);
    }
  }
  return [...totals].map(([bodyPart, sets]) => ({ bodyPart, sets })).sort((a, b) => b.sets - a.sets);
}

// Stalled when the last PLATEAU_SESSIONS sessions never beat the best volume before them.
export function isPlateau(exercise) {
  const series = volumeSeries(exercise);
  if (series.length <= PLATEAU_SESSIONS) return false;
  const recent = series.slice(-PLATEAU_SESSIONS);
  const before = Math.max(...series.slice(0, -PLATEAU_SESSIONS));
  return Math.max(...recent) <= before;
}

// Per body part: working sets in the last 7 days and whole days since it was last trained.
export function muscleSummary(exercises, now = Date.now()) {
  const parts = new Map();
  for (const exercise of exercises) {
    for (const session of exercise.sessions) {
      const at = Date.parse(session.date);
      const part = parts.get(exercise.bodyPart) ?? { bodyPart: exercise.bodyPart, sets: 0, last: -Infinity };
      if (now - at >= 0 && now - at <= WEEK_MS) part.sets += session.sets.length;
      part.last = Math.max(part.last, at);
      parts.set(exercise.bodyPart, part);
    }
  }
  return [...parts.values()]
    .map(({ bodyPart, sets, last }) => ({ bodyPart, sets, daysSince: Math.max(0, Math.floor((now - last) / 86400000)) }))
    .sort((a, b) => a.daysSince - b.daysSince || b.sets - a.sets);
}
