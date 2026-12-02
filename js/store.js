// Data layer: everything lives in localStorage on this device.
// Weights are always stored in kg; the UI converts to lbs when that unit is chosen.

const KEY = 'gymtracker.v1';
const LB_PER_KG = 2.2046226218;

export const MUSCLES = [
  'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps',
  'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core', 'Cardio',
];

// Day keys follow JS Date.getDay(): 0 = Sunday ... 6 = Saturday.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function seedExercises() {
  const list = [
    ['Bench Press', 'Chest'], ['Incline Dumbbell Press', 'Chest'], ['Overhead Press', 'Shoulders'],
    ['Lateral Raise', 'Shoulders'], ['Triceps Pushdown', 'Triceps'],
    ['Deadlift', 'Back'], ['Pull-up', 'Back'], ['Barbell Row', 'Back'], ['Face Pull', 'Shoulders'],
    ['Biceps Curl', 'Biceps'],
    ['Squat', 'Quads'], ['Romanian Deadlift', 'Hamstrings'], ['Leg Press', 'Quads'],
    ['Hip Thrust', 'Glutes'], ['Calf Raise', 'Calves'], ['Plank', 'Core'],
    ['Treadmill', 'Cardio', 'cardio'], ['Cycling', 'Cardio', 'cardio'],
  ];
  return list.map(([name, muscle, type]) => ({ id: uid(), name, muscle, type: type || 'strength' }));
}

function seedSchedule(exercises) {
  const id = (n) => exercises.find((e) => e.name === n).id;
  const item = (n, sets = 3, reps = '8-10') => ({ exId: id(n), sets, reps });
  return {
    1: { title: 'Push', items: [item('Bench Press', 4, '6-8'), item('Overhead Press'), item('Incline Dumbbell Press'), item('Lateral Raise', 3, '12-15'), item('Triceps Pushdown', 3, '10-12')] },
    2: { title: 'Pull', items: [item('Deadlift', 3, '5'), item('Pull-up'), item('Barbell Row'), item('Face Pull', 3, '12-15'), item('Biceps Curl', 3, '10-12')] },
    3: { title: 'Legs', items: [item('Squat', 4, '6-8'), item('Romanian Deadlift'), item('Leg Press', 3, '10-12'), item('Calf Raise', 3, '12-15')] },
    4: { title: 'Rest', items: [] },
    5: { title: 'Upper', items: [item('Bench Press'), item('Barbell Row'), item('Overhead Press'), item('Pull-up')] },
    6: { title: 'Lower + cardio', items: [item('Squat'), item('Hip Thrust'), item('Plank', 3, '45s'), item('Treadmill', 1, '20 min')] },
    0: { title: 'Rest', items: [] },
  };
}

function freshState() {
  const exercises = seedExercises();
  return {
    version: 1,
    settings: { unit: 'kg' },
    exercises,
    schedule: seedSchedule(exercises),
    workouts: [],
    activeId: null,
  };
}

let state;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? JSON.parse(raw) : freshState();
  } catch {
    state = freshState();
  }
  normalize(state);
  return state;
}

function normalize(s) {
  s.settings ||= { unit: 'kg' };
  s.exercises ||= [];
  s.schedule ||= {};
  for (const d of WEEK_ORDER) s.schedule[d] ||= { title: 'Rest', items: [] };
  s.workouts ||= [];
  if (s.activeId && !s.workouts.find((w) => w.id === s.activeId)) s.activeId = null;
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    console.error('Save failed', e);
    return false;
  }
}

export const get = () => state;

export function replaceAll(next) {
  if (!next || !Array.isArray(next.exercises) || !Array.isArray(next.workouts)) {
    throw new Error('This file does not look like a Gym Tracker backup.');
  }
  normalize(next);
  state = next;
  save();
}

export function resetAll() {
  state = freshState();
  save();
}

// ---------- units ----------
export const unit = () => state.settings.unit;
export function toDisplay(kg) {
  if (kg === '' || kg == null || isNaN(kg)) return '';
  const v = unit() === 'lb' ? kg * LB_PER_KG : Number(kg);
  return Math.round(v * 10) / 10;
}
export function fromDisplay(v) {
  if (v === '' || v == null || isNaN(v)) return '';
  const n = Number(v);
  return unit() === 'lb' ? n / LB_PER_KG : n;
}
export const fmtW = (kg) => {
  const v = toDisplay(kg);
  return v === '' ? '—' : `${v}`;
};

// ---------- lookups ----------
export const exById = (id) => state.exercises.find((e) => e.id === id);
export const exName = (id) => exById(id)?.name || 'Deleted exercise';

export const todayISO = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const parseISO = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

// ---------- workouts ----------
export const isCardio = (exId) => exById(exId)?.type === 'cardio';

export function lastEntryFor(exId, beforeWorkoutId) {
  const sorted = finishedWorkouts().filter((w) => w.id !== beforeWorkoutId);
  for (const w of sorted) {
    const e = w.entries.find((x) => x.exId === exId && doneSets(x).length + (x.cardio?.minutes ? 1 : 0) > 0);
    if (e) return { workout: w, entry: e };
  }
  return null;
}

/** Workouts that count for stats, newest first. Includes the active one. */
export function finishedWorkouts() {
  return [...state.workouts].sort((a, b) => (b.date + (b.startedAt || '')).localeCompare(a.date + (a.startedAt || '')));
}

const parseReps = (r) => {
  const n = parseInt(String(r ?? '').match(/\d+/)?.[0] ?? '', 10);
  return isNaN(n) ? '' : n;
};

export function newEntry(exId, plan) {
  const cardio = isCardio(exId);
  const last = lastEntryFor(exId);
  const n = cardio ? 0 : Math.max(1, Number(plan?.sets) || 3);
  const lastSets = last ? last.entry.sets.filter((s) => s.done) : [];
  const sets = [];
  for (let i = 0; i < n; i++) {
    const prev = lastSets[i] || lastSets[lastSets.length - 1];
    sets.push({
      reps: prev?.reps ?? parseReps(plan?.reps),
      weight: prev?.weight ?? '',
      done: false,
    });
  }
  return {
    exId,
    target: plan ? { sets: plan.sets, reps: plan.reps } : null,
    sets,
    cardio: cardio ? { minutes: last?.entry.cardio?.minutes ?? parseReps(plan?.reps), distance: '', done: false } : null,
    notes: '',
    done: false,
  };
}

export function startWorkout(dayKey) {
  const day = dayKey == null ? null : state.schedule[dayKey];
  const w = {
    id: uid(),
    date: todayISO(),
    startedAt: new Date().toISOString(),
    finishedAt: null,
    title: day ? day.title : 'Workout',
    notes: '',
    entries: day ? day.items.filter((i) => exById(i.exId)).map((i) => newEntry(i.exId, i)) : [],
  };
  state.workouts.push(w);
  state.activeId = w.id;
  save();
  return w;
}

export const workoutById = (id) => state.workouts.find((w) => w.id === id);

export function deleteWorkout(id) {
  state.workouts = state.workouts.filter((w) => w.id !== id);
  if (state.activeId === id) state.activeId = null;
  save();
}

// ---------- stats helpers ----------
export const doneSets = (entry) =>
  (entry.sets || []).filter((s) => s.done && Number(s.reps) > 0);

export const e1rm = (kg, reps) => (reps > 0 && kg > 0 ? kg * (1 + Math.min(reps, 12) / 30) : 0);

export function entryVolume(entry) {
  return doneSets(entry).reduce((t, s) => t + (Number(s.weight) || 0) * Number(s.reps), 0);
}

export function workoutVolume(w) {
  return w.entries.reduce((t, e) => t + entryVolume(e), 0);
}

export function workoutDoneSets(w) {
  return w.entries.reduce((t, e) => t + doneSets(e).length + (e.cardio?.done ? 1 : 0), 0);
}

/** Best values for an exercise across all workouts, optionally excluding one workout. */
export function bests(exId, excludeId, beforeKey) {
  const out = { weight: 0, weightReps: 0, weightDate: null, e1rm: 0, e1rmDate: null, reps: 0, minutes: 0, minutesDate: null, sessions: 0 };
  for (const w of state.workouts) {
    if (w.id === excludeId) continue;
    if (beforeKey && sortKey(w) >= beforeKey) continue;
    for (const e of w.entries) {
      if (e.exId !== exId) continue;
      let counted = false;
      for (const s of doneSets(e)) {
        counted = true;
        const kg = Number(s.weight) || 0;
        const r = Number(s.reps);
        if (kg > out.weight || (kg === out.weight && r > out.weightReps)) {
          out.weight = kg; out.weightReps = r; out.weightDate = w.date;
        }
        const one = e1rm(kg, r);
        if (one > out.e1rm) { out.e1rm = one; out.e1rmDate = w.date; }
        if (r > out.reps) out.reps = r;
      }
      if (e.cardio?.done && Number(e.cardio.minutes) > 0) {
        counted = true;
        if (Number(e.cardio.minutes) > out.minutes) { out.minutes = Number(e.cardio.minutes); out.minutesDate = w.date; }
      }
      if (counted) out.sessions++;
    }
  }
  return out;
}

const sortKey = (w) => w.date + (w.startedAt || '');

/** Is this set a new heaviest weight (or same weight, more reps) compared with every earlier workout? */
export function isSetPR(workout, exId, set) {
  if (!set.done || !(Number(set.reps) > 0) || !(Number(set.weight) > 0)) return false;
  // Compare only with workouts logged before this one, so old sessions keep the PRs they earned at the time.
  const b = bests(exId, workout.id, sortKey(workout));
  if (b.sessions === 0) return false; // first time doing it is not a PR yet
  const kg = Number(set.weight);
  return kg > b.weight + 1e-9 || (Math.abs(kg - b.weight) < 1e-9 && Number(set.reps) > b.weightReps);
}
