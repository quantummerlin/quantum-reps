export const DEFAULT_SETS = 3;
export const MIN_SETS = 1;
export const MAX_SETS = 5;
// Reps left in the tank after the last set; '' means not recorded.
export const EFFORTS = ['', '0', '1', '2', '3'];
export const MIN_REPS = 8;
export const MAX_REPS = 30;
export const MAX_ENTRY = 99;
export const MAX_WEIGHT = 1000;
export const MAX_NOTE = 200;

export const ADVICE_TEXT = {
  heavy: 'Too heavy: drop the weight next time.',
  light: 'Strong set. Move up a weight next time.',
  ok: '',
};

export function volumeLoad(session) {
  return session.weight * session.sets.reduce((sum, reps) => sum + reps, 0);
}

export function validateSession(session) {
  const { weight, sets } = session;
  if (!Number.isFinite(weight) || weight <= 0 || weight > MAX_WEIGHT) {
    return `Enter a weight above 0 (max ${MAX_WEIGHT} kg).`;
  }
  const valid = Array.isArray(sets)
    && sets.length >= MIN_SETS && sets.length <= MAX_SETS
    && sets.every((reps) => Number.isInteger(reps) && reps >= 1 && reps <= MAX_ENTRY);
  return valid ? null : `Enter reps for every set (${MIN_SETS}-${MAX_SETS} sets, 1-${MAX_ENTRY} reps each).`;
}

// Double progression: add reps until the last set tops the range, then add weight.
// Returns { kind, reps } where kind is 'lighter' | 'heavier' | 'reps'.
export function nextTarget(session) {
  const advice = weightAdvice(session.sets);
  const total = session.sets.reduce((sum, reps) => sum + reps, 0);
  if (advice === 'heavy') return { kind: 'lighter', reps: MIN_REPS };
  if (advice === 'light') return { kind: 'heavier', reps: MIN_REPS };
  return { kind: 'reps', reps: total + 1 };
}

export function weightAdvice(sets) {
  if (sets[0] < MIN_REPS) return 'heavy';
  if (sets[sets.length - 1] >= MAX_REPS) return 'light';
  return 'ok';
}
