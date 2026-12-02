import * as S from './store.js';
import { lineChart, hBarChart, columnChart, heatmap, hideTip } from './charts.js';

const $view = document.getElementById('view');
const $title = document.getElementById('view-title');

// ---------- tiny DOM helper ----------
function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k in n && k !== 'list') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2600);
}

const commit = () => { if (!S.save()) toast('Could not save. Storage may be full.'); };
const unitLabel = () => (S.unit() === 'lb' ? 'lb' : 'kg');
const fmtDate = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => S.parseISO(iso).toLocaleDateString(undefined, opts);
const fmtVol = (kg) => {
  const v = S.unit() === 'lb' ? kg * 2.2046226218 : kg;
  return v >= 10000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v).toLocaleString()}`;
};
const setsText = (entry) => S.doneSets(entry).map((s) => `${S.fmtW(s.weight)}×${s.reps}`).join(' · ');
const activeExercises = () => S.get().exercises.filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));

function exercisePicker(onPick, { placeholder = '+ Add exercise', allowNew = true } = {}) {
  const sel = h('select', { class: 'picker', 'aria-label': placeholder },
    h('option', { value: '' }, placeholder),
    ...S.MUSCLES.map((m) => {
      const list = activeExercises().filter((e) => e.muscle === m);
      return list.length ? h('optgroup', { label: m }, list.map((e) => h('option', { value: e.id }, e.name))) : null;
    }),
    allowNew ? h('option', { value: '__new' }, '+ New exercise…') : null,
  );
  sel.addEventListener('change', () => {
    let id = sel.value;
    sel.value = '';
    if (!id) return;
    if (id === '__new') {
      const ex = promptNewExercise();
      if (!ex) return;
      id = ex.id;
    }
    onPick(id);
  });
  return sel;
}

function promptNewExercise() {
  const name = (prompt('Exercise name') || '').trim();
  if (!name) return null;
  const muscleIn = (prompt(`Muscle group (${S.MUSCLES.join(', ')})`, 'Chest') || '').trim().toLowerCase();
  const muscle = S.MUSCLES.find((m) => m.toLowerCase() === muscleIn) || 'Core';
  const ex = { id: S.uid(), name, muscle, type: muscle === 'Cardio' ? 'cardio' : 'strength' };
  S.get().exercises.push(ex);
  commit();
  return ex;
}

// ---------- routing ----------
const TITLES = { today: 'Today', schedule: 'Schedule', history: 'History', progress: 'Progress', settings: 'Settings' };

function route() {
  hideTip();
  const [tab, arg] = (location.hash.slice(1) || 'today').split('/');
  const name = TITLES[tab] ? tab : 'today';
  document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
  document.getElementById('unit-badge').textContent = unitLabel();
  $title.textContent = TITLES[name];
  $view.replaceChildren();
  ({ today: renderToday, schedule: renderSchedule, history: renderHistory, progress: renderProgress, settings: renderSettings })[name](arg);
}

function rerender() {
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  if (location.hash === `#${b.dataset.tab}`) route();
  else location.hash = b.dataset.tab;
  window.scrollTo(0, 0);
}));
window.addEventListener('hashchange', route);

// ======================================================================
// TODAY
// ======================================================================
function renderToday() {
  const st = S.get();
  if (st.activeId) {
    renderLogger(S.workoutById(st.activeId), true);
    return;
  }
  const now = new Date();
  const key = now.getDay();
  const day = st.schedule[key];
  const doneToday = st.workouts.filter((w) => w.date === S.todayISO() && w.finishedAt);

  $view.append(h('p', { class: 'muted' }, now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })));

  for (const w of doneToday) {
    $view.append(h('a', { class: 'card done-card', href: `#history/${w.id}` },
      h('strong', null, `✅ ${w.title} done`),
      h('span', { class: 'muted' }, ` · ${S.workoutDoneSets(w)} sets · ${fmtVol(S.workoutVolume(w))} ${unitLabel()} volume`)));
  }

  const items = day.items.filter((i) => S.exById(i.exId));
  const card = h('section', { class: 'card' },
    h('div', { class: 'row space' },
      h('h2', null, day.title || 'Rest'),
      h('a', { href: '#schedule', class: 'link' }, 'Edit')));
  if (!items.length) {
    card.append(h('p', { class: 'muted' }, 'Rest day on your schedule. Recover well, or start a workout below anyway.'));
  } else {
    const ul = h('ul', { class: 'plan' });
    for (const it of items) {
      const last = S.lastEntryFor(it.exId);
      ul.append(h('li', null,
        h('div', { class: 'row space' },
          h('span', null, S.exName(it.exId)),
          h('span', { class: 'muted small' }, S.isCardio(it.exId) ? it.reps : `${it.sets} × ${it.reps}`)),
        last ? h('div', { class: 'muted small' }, `Last (${fmtDate(last.workout.date)}): ${S.isCardio(it.exId) ? `${last.entry.cardio?.minutes} min` : setsText(last.entry)}`) : null));
    }
    card.append(ul);
    card.append(h('button', { class: 'btn primary block', onclick: () => { S.startWorkout(key); rerender(); } }, `Start ${day.title}`));
  }
  $view.append(card);

  // start another day / empty
  const daySel = h('select', { 'aria-label': 'Choose a day' },
    S.WEEK_ORDER.map((d) => h('option', { value: d, selected: d === key }, `${S.DAY_NAMES[d].slice(0, 3)} · ${st.schedule[d].title}`)));
  $view.append(h('section', { class: 'card' },
    h('h3', null, 'Train something else'),
    h('div', { class: 'row gap' }, daySel,
      h('button', { class: 'btn', onclick: () => { S.startWorkout(Number(daySel.value)); rerender(); } }, 'Start')),
    h('button', { class: 'btn ghost block', onclick: () => { S.startWorkout(null); rerender(); } }, 'Start an empty workout')));
}

// ======================================================================
// WORKOUT LOGGER (used for the active workout and for editing history)
// ======================================================================
function renderLogger(w, active) {
  if (!w) { location.hash = 'history'; return; }
  $title.textContent = active ? 'Workout' : 'Edit workout';

  const head = h('section', { class: 'card' },
    h('label', { class: 'field' }, h('span', null, 'Workout'),
      h('input', { value: w.title, oninput: (e) => { w.title = e.target.value; commit(); } })),
    h('label', { class: 'field' }, h('span', null, 'Date'),
      h('input', { type: 'date', value: w.date, onchange: (e) => { if (e.target.value) { w.date = e.target.value; commit(); } } })),
  );
  if (active) {
    const timer = h('span', { class: 'timer' });
    const tick = () => {
      if (!timer.isConnected) return clearInterval(iv);
      const s = Math.floor((Date.now() - new Date(w.startedAt)) / 1000);
      timer.textContent = `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    const iv = setInterval(tick, 1000);
    tick();
    const total = w.entries.length, done = w.entries.filter((e) => e.done).length;
    head.prepend(h('div', { class: 'row space' },
      h('span', { class: 'muted' }, `${done} of ${total} exercises done`), timer));
  }
  $view.append(head);

  w.entries.forEach((entry, i) => $view.append(entryCard(w, entry, i)));

  $view.append(h('div', { class: 'card' }, exercisePicker((id) => {
    w.entries.push(S.newEntry(id, null));
    commit();
    rerender();
  })));

  $view.append(h('section', { class: 'card' },
    h('label', { class: 'field' }, h('span', null, 'Workout notes'),
      h('textarea', { rows: 3, placeholder: 'How did it feel? Sleep, energy, anything to change next time…', value: w.notes || '', oninput: (e) => { w.notes = e.target.value; commit(); } }))));

  const actions = h('div', { class: 'actions' });
  if (active) {
    actions.append(
      h('button', { class: 'btn primary block', onclick: () => finishWorkout(w) }, 'Finish workout'),
      h('button', { class: 'btn danger-ghost block', onclick: () => {
        if (confirm('Discard this workout? Nothing from it will be saved.')) { S.deleteWorkout(w.id); rerender(); }
      } }, 'Discard workout'));
  } else {
    actions.append(
      h('a', { class: 'btn primary block', href: '#history' }, 'Done'),
      h('button', { class: 'btn danger-ghost block', onclick: () => {
        if (confirm('Delete this workout from your history?')) { S.deleteWorkout(w.id); location.hash = 'history'; }
      } }, 'Delete workout'));
  }
  $view.append(actions);
}

function finishWorkout(w) {
  const prs = w.entries.filter((e) => bestSetIndex(w, e) >= 0).length;
  const sets = S.workoutDoneSets(w);
  if (!sets && !confirm('No sets are ticked yet. Finish anyway?')) return;
  w.finishedAt = new Date().toISOString();
  w.entries.forEach((e) => {
    if (!e.cardio) e.sets = e.sets.filter((s) => s.done || e.done);
  });
  S.get().activeId = null;
  commit();
  toast(`Workout saved: ${sets} sets${prs ? `, ${prs} new PR${prs > 1 ? 's' : ''} 🏆` : ''}`);
  rerender();
  window.scrollTo(0, 0);
}

/** Index of the set in this entry that is a new PR (only the best one), or -1. */
function bestSetIndex(w, entry) {
  let bi = -1;
  entry.sets.forEach((s, i) => {
    if (!S.isSetPR(w, entry.exId, s)) return;
    if (bi < 0) { bi = i; return; }
    const b = entry.sets[bi];
    if (Number(s.weight) > Number(b.weight) || (Number(s.weight) === Number(b.weight) && Number(s.reps) > Number(b.reps))) bi = i;
  });
  return bi;
}

function entryCard(w, entry, idx) {
  const ex = S.exById(entry.exId);
  const cardio = !!entry.cardio;
  const last = S.lastEntryFor(entry.exId, w.id);
  const best = S.bests(entry.exId, w.id);
  const prIdx = cardio ? -1 : bestSetIndex(w, entry);

  const updateDone = () => {
    if (cardio) entry.done = !!entry.cardio.done;
    else entry.done = entry.sets.length > 0 && entry.sets.every((s) => s.done);
  };

  const card = h('section', { class: `card entry${entry.done ? ' is-done' : ''}` });
  const check = h('button', {
    class: `check big${entry.done ? ' on' : ''}`, 'aria-label': entry.done ? 'Mark exercise not done' : 'Mark exercise done',
    onclick: () => {
      const v = !entry.done;
      if (cardio) entry.cardio.done = v;
      else entry.sets.forEach((s) => { if (v ? Number(s.reps) > 0 : true) s.done = v; });
      updateDone();
      commit();
      rerender();
    },
  }, '✓');

  const menu = h('div', { class: 'mini-actions' },
    h('button', { class: 'icon-btn', 'aria-label': 'Move up', disabled: idx === 0, onclick: () => { w.entries.splice(idx - 1, 0, w.entries.splice(idx, 1)[0]); commit(); rerender(); } }, '↑'),
    h('button', { class: 'icon-btn', 'aria-label': 'Move down', disabled: idx === w.entries.length - 1, onclick: () => { w.entries.splice(idx + 1, 0, w.entries.splice(idx, 1)[0]); commit(); rerender(); } }, '↓'),
    h('button', { class: 'icon-btn', 'aria-label': 'Remove exercise', onclick: () => {
      if (confirm(`Remove ${S.exName(entry.exId)} from this workout?`)) { w.entries.splice(idx, 1); commit(); rerender(); }
    } }, '✕'));

  card.append(h('div', { class: 'entry-head' }, check,
    h('div', { class: 'grow' },
      h('div', { class: 'ex-name' }, ex?.name || 'Deleted exercise'),
      h('div', { class: 'muted small' }, [ex?.muscle, entry.target ? (cardio ? `Target ${entry.target.reps}` : `Target ${entry.target.sets} × ${entry.target.reps}`) : null].filter(Boolean).join(' · '))),
    menu));

  const hints = [];
  if (last) hints.push(`Last ${fmtDate(last.workout.date)}: ${cardio ? `${last.entry.cardio?.minutes} min${last.entry.cardio?.distance ? `, ${last.entry.cardio.distance} km` : ''}` : setsText(last.entry)}`);
  if (!cardio && best.weight > 0) hints.push(`PR ${S.fmtW(best.weight)} ${unitLabel()} × ${best.weightReps}`);
  if (cardio && best.minutes > 0) hints.push(`Longest ${best.minutes} min`);
  if (hints.length) card.append(h('div', { class: 'hint' }, hints.join('  ·  ')));

  if (cardio) {
    const c = entry.cardio;
    card.append(h('div', { class: 'cardio-row' },
      h('label', { class: 'field compact' }, h('span', null, 'Minutes'),
        h('input', { type: 'number', inputmode: 'decimal', min: 0, value: c.minutes ?? '', oninput: (e) => { c.minutes = e.target.value === '' ? '' : Number(e.target.value); commit(); } })),
      h('label', { class: 'field compact' }, h('span', null, 'Distance (km)'),
        h('input', { type: 'number', inputmode: 'decimal', min: 0, step: '0.1', value: c.distance ?? '', oninput: (e) => { c.distance = e.target.value === '' ? '' : Number(e.target.value); commit(); } })),
      h('button', { class: `check${c.done ? ' on' : ''}`, 'aria-label': 'Done', onclick: () => { c.done = !c.done; updateDone(); commit(); rerender(); } }, '✓')));
  } else {
    const table = h('div', { class: 'sets' },
      h('div', { class: 'set-row head' }, h('span', null, 'Set'), h('span', null, unitLabel()), h('span', null, 'Reps'), h('span', null, 'Done')));
    entry.sets.forEach((s, si) => {
      table.append(h('div', { class: `set-row${s.done ? ' on' : ''}` },
        h('span', { class: 'set-no' }, si === prIdx ? h('span', { class: 'pr', title: 'New personal record' }, '🏆') : `${si + 1}`),
        h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', 'aria-label': `Set ${si + 1} weight`, placeholder: '0', value: S.toDisplay(s.weight),
          oninput: (e) => { s.weight = S.fromDisplay(e.target.value); commit(); },
          onchange: () => { if (s.done) rerender(); } }),
        h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, 'aria-label': `Set ${si + 1} reps`, placeholder: '0', value: s.reps ?? '',
          oninput: (e) => { s.reps = e.target.value === '' ? '' : Number(e.target.value); commit(); },
          onchange: () => { if (s.done) rerender(); } }),
        h('button', { class: `check${s.done ? ' on' : ''}`, 'aria-label': `Set ${si + 1} done`, onclick: () => {
          if (!s.done && !(Number(s.reps) > 0)) { toast('Enter reps first'); return; }
          s.done = !s.done; updateDone(); commit(); rerender();
        } }, '✓')));
    });
    card.append(table);
    card.append(h('div', { class: 'row gap' },
      h('button', { class: 'btn small', onclick: () => {
        const prev = entry.sets[entry.sets.length - 1];
        entry.sets.push({ reps: prev?.reps ?? '', weight: prev?.weight ?? '', done: false });
        updateDone(); commit(); rerender();
      } }, '+ Add set'),
      entry.sets.length ? h('button', { class: 'btn small ghost', onclick: () => { entry.sets.pop(); updateDone(); commit(); rerender(); } }, '− Remove set') : null));
  }

  const notes = h('textarea', { rows: 2, placeholder: 'Notes (form, pain, equipment, seat height…)', value: entry.notes || '', oninput: (e) => { entry.notes = e.target.value; commit(); } });
  if (entry.notes) card.append(notes);
  else card.append(h('button', { class: 'link small', onclick: (e) => { e.target.replaceWith(notes); notes.focus(); } }, '+ Add note'));
  return card;
}

// ======================================================================
// SCHEDULE
// ======================================================================
function renderSchedule() {
  const st = S.get();
  const todayKey = new Date().getDay();
  $view.append(h('p', { class: 'muted' }, 'Your weekly plan. Starting a workout copies that day’s exercises and fills in the weights you used last time.'));

  for (const d of S.WEEK_ORDER) {
    const day = st.schedule[d];
    const card = h('section', { class: `card${d === todayKey ? ' today' : ''}` },
      h('div', { class: 'row space' },
        h('h3', null, S.DAY_NAMES[d], d === todayKey ? h('span', { class: 'chip' }, 'Today') : null)),
      h('label', { class: 'field' }, h('span', null, 'Name'),
        h('input', { value: day.title, placeholder: 'e.g. Push, Legs, Rest', oninput: (e) => { day.title = e.target.value; commit(); } })));
    if (day.items.length) {
      const list = h('div', { class: 'sched-list' },
        h('div', { class: 'sched-row head' }, h('span', null, 'Exercise'), h('span', null, 'Sets'), h('span', null, 'Reps / time'), h('span')));
      day.items.forEach((it, i) => {
        list.append(h('div', { class: 'sched-row' },
          h('span', { class: 'ex-name small-name' }, S.exName(it.exId)),
          h('input', { type: 'number', inputmode: 'numeric', min: 1, 'aria-label': 'Sets', value: it.sets, oninput: (e) => { it.sets = Number(e.target.value) || 1; commit(); } }),
          h('input', { 'aria-label': 'Reps', value: it.reps, oninput: (e) => { it.reps = e.target.value; commit(); } }),
          h('div', { class: 'mini-actions' },
            h('button', { class: 'icon-btn', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { day.items.splice(i - 1, 0, day.items.splice(i, 1)[0]); commit(); rerender(); } }, '↑'),
            h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { day.items.splice(i, 1); commit(); rerender(); } }, '✕'))));
      });
      card.append(list);
    } else {
      card.append(h('p', { class: 'muted small' }, 'No exercises (rest day).'));
    }
    card.append(exercisePicker((id) => {
      day.items.push({ exId: id, sets: S.isCardio(id) ? 1 : 3, reps: S.isCardio(id) ? '20 min' : '8-10' });
      if (/^rest$/i.test(day.title)) day.title = '';
      commit();
      rerender();
    }));
    $view.append(card);
  }

  // exercise library
  const lib = h('section', { class: 'card' }, h('h3', null, 'Exercise library'),
    h('p', { class: 'muted small' }, 'Rename exercises or change their muscle group. The muscle group drives the weekly volume chart.'));
  for (const ex of activeExercises()) {
    lib.append(h('div', { class: 'lib-row' },
      h('input', { value: ex.name, 'aria-label': 'Exercise name', oninput: (e) => { ex.name = e.target.value; commit(); } }),
      h('select', { 'aria-label': 'Muscle group', onchange: (e) => { ex.muscle = e.target.value; ex.type = e.target.value === 'Cardio' ? 'cardio' : 'strength'; commit(); } },
        S.MUSCLES.map((m) => h('option', { value: m, selected: m === ex.muscle }, m))),
      h('button', { class: 'icon-btn', 'aria-label': `Archive ${ex.name}`, onclick: () => {
        if (!confirm(`Remove ${ex.name} from the library? Past workouts keep their records.`)) return;
        ex.archived = true;
        for (const d of Object.values(st.schedule)) d.items = d.items.filter((i) => i.exId !== ex.id);
        commit(); rerender();
      } }, '✕')));
  }
  lib.append(h('button', { class: 'btn small', onclick: () => { if (promptNewExercise()) rerender(); } }, '+ New exercise'));
  $view.append(lib);
}

// ======================================================================
// HISTORY
// ======================================================================
function renderHistory(id) {
  if (id) { renderLogger(S.workoutById(id), false); return; }
  const list = S.finishedWorkouts().filter((w) => w.finishedAt);
  if (!list.length) {
    $view.append(h('div', { class: 'card empty-state' }, h('p', null, 'No workouts logged yet.'), h('a', { class: 'btn primary', href: '#today' }, 'Go to today’s workout')));
    return;
  }
  let month = '';
  for (const w of list) {
    const m = S.parseISO(w.date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (m !== month) { month = m; $view.append(h('h3', { class: 'section-label' }, m)); }
    const prs = w.entries.filter((e) => !e.cardio && bestSetIndex(w, e) >= 0).length;
    const mins = w.finishedAt && w.startedAt ? Math.round((new Date(w.finishedAt) - new Date(w.startedAt)) / 60000) : null;
    $view.append(h('a', { class: 'card hist', href: `#history/${w.id}` },
      h('div', { class: 'row space' },
        h('strong', null, w.title || 'Workout'),
        h('span', { class: 'muted small' }, fmtDate(w.date))),
      h('div', { class: 'muted small' },
        [`${w.entries.length} exercises`, `${S.workoutDoneSets(w)} sets`, `${fmtVol(S.workoutVolume(w))} ${unitLabel()}`, mins && mins < 600 ? `${mins} min` : null].filter(Boolean).join(' · '),
        prs ? h('span', { class: 'chip' }, `🏆 ${prs} PR${prs > 1 ? 's' : ''}`) : null),
      h('div', { class: 'small ex-list' }, w.entries.map((e) => S.exName(e.exId)).join(', ')),
      w.notes ? h('div', { class: 'small note' }, `“${w.notes}”`) : null));
  }
}

// ======================================================================
// PROGRESS
// ======================================================================
const DAY = 86400000;
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const counted = (w) => S.workoutDoneSets(w) > 0;

let progressState = { exId: null, metric: 'e1rm', muscleMetric: 'sets' };

function renderProgress() {
  const st = S.get();
  const ws = st.workouts.filter(counted);
  if (!ws.length) {
    $view.append(h('div', { class: 'card empty-state' },
      h('p', null, 'Charts appear once you’ve logged a workout.'),
      h('p', { class: 'muted small' }, 'Want to see how it looks first? Load demo data in Settings.'),
      h('a', { class: 'btn primary', href: '#today' }, 'Log a workout')));
    return;
  }
  const now = new Date();
  const thisMon = mondayOf(now);

  // ---- stat tiles
  const weekKey = (iso) => S.todayISO(mondayOf(S.parseISO(iso)));
  const weeks = new Set(ws.map((w) => weekKey(w.date)));
  let streak = 0;
  for (let m = new Date(thisMon); ; m.setDate(m.getDate() - 7)) {
    if (weeks.has(S.todayISO(m))) streak++;
    else if (S.todayISO(m) === S.todayISO(thisMon)) continue; // current week may not have started yet
    else break;
  }
  const thisWeek = ws.filter((w) => w.date >= S.todayISO(thisMon)).length;
  const last28 = ws.filter((w) => S.parseISO(w.date) > new Date(now - 28 * DAY)).length;
  $view.append(h('div', { class: 'tiles' },
    tile(thisWeek, 'workouts this week'),
    tile(`${(last28 / 4).toFixed(1)}`, 'per week (last 4 wks)'),
    tile(streak, `week streak`),
    tile(ws.length, 'total workouts')));

  // ---- consistency heatmap
  const byDay = new Map();
  for (const w of ws) {
    const prev = byDay.get(w.date) || { sets: 0, titles: [] };
    prev.sets += S.workoutDoneSets(w);
    prev.titles.push(w.title || 'Workout');
    byDay.set(w.date, prev);
  }
  const cells = new Map();
  for (const [iso, v] of byDay) cells.set(iso, { level: v.sets >= 20 ? 3 : v.sets >= 10 ? 2 : 1, tip: `<b>${v.titles.join(', ')}</b> · ${v.sets} sets` });
  const W = 16;
  const start = new Date(thisMon); start.setDate(start.getDate() - (W - 1) * 7);
  $view.append(section('Consistency', 'Last 16 weeks. Darker means more sets that day.',
    heatmap(cells, start, W, S.todayISO),
    h('div', { class: 'legend' }, 'Less', [0, 1, 2, 3].map((l) => h('span', { class: `sw hc l${l}` })), 'More')));

  // ---- exercise progression
  const usedIds = [...new Set(ws.flatMap((w) => w.entries.filter((e) => S.doneSets(e).length || e.cardio?.done).map((e) => e.exId)))].filter((id) => S.exById(id));
  if (!progressState.exId || !usedIds.includes(progressState.exId)) {
    // default: most frequently logged
    const freq = {};
    ws.forEach((w) => w.entries.forEach((e) => { if (S.doneSets(e).length) freq[e.exId] = (freq[e.exId] || 0) + 1; }));
    progressState.exId = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] || usedIds[0];
  }
  if (progressState.exId) {
    const exId = progressState.exId;
    const cardio = S.isCardio(exId);
    const sel = h('select', { 'aria-label': 'Exercise', onchange: (e) => { progressState.exId = e.target.value; rerender(); } },
      usedIds.map((id) => S.exById(id)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => h('option', { value: e.id, selected: e.id === exId }, e.name)));
    const metrics = cardio ? [['minutes', 'Minutes']] : [['e1rm', 'Est. 1RM'], ['top', 'Heaviest set'], ['volume', 'Volume']];
    if (!metrics.find((m) => m[0] === progressState.metric)) progressState.metric = metrics[0][0];
    const seg = h('div', { class: 'seg', role: 'group' }, metrics.map(([k, label]) =>
      h('button', { 'aria-pressed': String(progressState.metric === k), onclick: () => { progressState.metric = k; rerender(); } }, label)));

    const pts = [];
    let runBest = 0;
    for (const w of [...ws].sort((a, b) => a.date.localeCompare(b.date))) {
      for (const e of w.entries.filter((x) => x.exId === exId)) {
        const ds = S.doneSets(e);
        let y = 0, detail = '';
        if (progressState.metric === 'minutes') { if (!e.cardio?.done) continue; y = Number(e.cardio.minutes) || 0; detail = `${y} min${e.cardio.distance ? ` · ${e.cardio.distance} km` : ''}`; }
        else if (!ds.length) continue;
        else if (progressState.metric === 'e1rm') { y = Math.max(...ds.map((s) => S.e1rm(Number(s.weight) || 0, Number(s.reps)))); y = S.toDisplay(y); detail = setsText(e); }
        else if (progressState.metric === 'top') { y = S.toDisplay(Math.max(...ds.map((s) => Number(s.weight) || 0))); detail = setsText(e); }
        else { y = Math.round(S.toDisplay(S.entryVolume(e)) || 0); detail = setsText(e); }
        const isPR = y > runBest && pts.length > 0;
        runBest = Math.max(runBest, y);
        const u = progressState.metric === 'minutes' ? ' min' : ` ${unitLabel()}`;
        pts.push({ x: fmtDate(w.date, { day: 'numeric', month: 'short' }), y, highlight: isPR,
          tip: `${fmtDate(w.date)}<br><b>${y}${u}</b>${isPR ? ' 🏆' : ''}<br><span class="muted">${detail}</span>` });
      }
    }
    const b = S.bests(exId);
    const delta = pts.length > 1 ? pts[pts.length - 1].y - pts[0].y : 0;
    const summary = cardio
      ? `Longest: ${b.minutes} min · ${b.sessions} sessions`
      : `Best: ${S.fmtW(b.weight)} ${unitLabel()} × ${b.weightReps} · Est. 1RM ${S.fmtW(b.e1rm)} ${unitLabel()} · ${b.sessions} sessions`;
    $view.append(section('Exercise progress',
      progressState.metric === 'e1rm' ? 'Estimated one-rep max from your best set each session (Epley formula). Filled dots are new bests.' : 'Filled dots are new bests.',
      h('div', { class: 'row gap wrap' }, sel, seg),
      lineChart(pts, { unit: progressState.metric === 'minutes' ? ' min' : ` ${unitLabel()}` }),
      h('p', { class: 'small' }, summary,
        pts.length > 1 ? h('span', { class: `trend ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}` }, ` ${delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} ${Math.abs(Math.round(delta * 10) / 10)} since first log`) : null)));
  }

  // ---- muscle groups
  const since = (days) => ws.filter((w) => S.parseISO(w.date) > new Date(now - days * DAY));
  const tally = (list) => {
    const out = {};
    for (const w of list) for (const e of w.entries) {
      const m = S.exById(e.exId)?.muscle;
      if (!m || m === 'Cardio') continue;
      out[m] ||= { sets: 0, volume: 0 };
      out[m].sets += S.doneSets(e).length;
      out[m].volume += S.entryVolume(e);
    }
    return out;
  };
  const cur = tally(since(7));
  const prev = tally(since(35).filter((w) => S.parseISO(w.date) <= new Date(now - 7 * DAY)));
  const mm = progressState.muscleMetric;
  const rows = S.MUSCLES.filter((m) => m !== 'Cardio' && (cur[m] || prev[m])).map((m) => {
    const v = cur[m]?.[mm] || 0, r = (prev[m]?.[mm] || 0) / 4;
    return { label: m, value: mm === 'volume' ? S.toDisplay(v) : v, ref: mm === 'volume' ? S.toDisplay(r) : Math.round(r * 10) / 10 };
  }).sort((a, b) => b.value - a.value);
  const mseg = h('div', { class: 'seg', role: 'group' }, [['sets', 'Sets'], ['volume', `Volume (${unitLabel()})`]].map(([k, label]) =>
    h('button', { 'aria-pressed': String(mm === k), onclick: () => { progressState.muscleMetric = k; rerender(); } }, label)));
  const weakest = rows.filter((r) => r.ref > 0 && r.value < r.ref * 0.6).map((r) => r.label);
  $view.append(section('Weekly volume by muscle', 'Last 7 days. The thin line marks your average week over the 4 weeks before that.',
    mseg,
    hBarChart(rows, { refLabel: '4-week avg', valueFmt: (v) => (mm === 'volume' ? fmtShort(v) : `${v}`) }),
    h('div', { class: 'legend' }, h('span', { class: 'sw bar-sw' }), 'Last 7 days', h('span', { class: 'sw ref-sw' }), 'Previous 4-week average'),
    weakest.length ? h('p', { class: 'small callout' }, `Lower than usual this week: ${weakest.join(', ')}.`) : null));

  // ---- weekly total volume
  const cols = [];
  for (let i = 11; i >= 0; i--) {
    const m = new Date(thisMon); m.setDate(m.getDate() - i * 7);
    const from = S.todayISO(m);
    const toD = new Date(m); toD.setDate(toD.getDate() + 7);
    const to = S.todayISO(toD);
    const inWeek = ws.filter((w) => w.date >= from && w.date < to);
    const vol = inWeek.reduce((t, w) => t + S.workoutVolume(w), 0);
    cols.push({ label: m.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), value: S.toDisplay(vol) || 0, current: i === 0,
      tip: `Week of ${m.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}<br><b>${fmtVol(vol)} ${unitLabel()}</b><br>${inWeek.length} workout${inWeek.length === 1 ? '' : 's'}` });
  }
  $view.append(section('Total weekly volume', `Weight × reps across all exercises, per week (${unitLabel()}). The last bar is this week so far.`, columnChart(cols)));

  // ---- PR table
  const prRows = usedIds.map((id) => ({ id, ex: S.exById(id), b: S.bests(id) })).sort((a, b) => a.ex.name.localeCompare(b.ex.name));
  const table = h('table', { class: 'pr-table' },
    h('thead', null, h('tr', null, h('th', null, 'Exercise'), h('th', null, `Best (${unitLabel()})`), h('th', null, 'Est. 1RM'), h('th', null, 'Date'))),
    h('tbody', null, prRows.map(({ ex, b }) => h('tr', null,
      h('td', null, ex.name),
      h('td', null, ex.type === 'cardio' ? `${b.minutes} min` : b.weight ? `${S.fmtW(b.weight)} × ${b.weightReps}` : `${b.reps} reps`),
      h('td', null, ex.type === 'cardio' || !b.e1rm ? '—' : S.fmtW(b.e1rm)),
      h('td', { class: 'muted' }, (ex.type === 'cardio' ? b.minutesDate : b.weightDate) ? fmtDate(ex.type === 'cardio' ? b.minutesDate : b.weightDate, { day: 'numeric', month: 'short' }) : '—')))));
  $view.append(section('Personal records', 'Heaviest set for each exercise (ties go to more reps).', h('div', { class: 'table-wrap' }, table)));
}

const fmtShort = (v) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`);
const tile = (v, label) => h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, `${v}`), h('div', { class: 'tile-l' }, label));
const section = (title, sub, ...kids) => h('section', { class: 'card' }, h('h3', null, title), sub ? h('p', { class: 'muted small' }, sub) : null, ...kids);

// ======================================================================
// SETTINGS
// ======================================================================
function renderSettings() {
  const st = S.get();
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Weight unit' }, [['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']].map(([k, label]) =>
    h('button', { 'aria-pressed': String(st.settings.unit === k), onclick: () => { st.settings.unit = k; commit(); rerender(); } }, label)));
  $view.append(section('Weight unit', 'Switching converts how everything is shown. Your logged data is not changed.', seg));

  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!confirm('Replace all data on this device with this backup?')) return;
      S.replaceAll(data);
      toast('Backup restored');
      rerender();
    } catch (err) {
      alert(`Could not import: ${err.message}`);
    }
  } });
  $view.append(section('Backup', 'Your data is stored only in this browser on this phone. Export a backup now and then, especially before clearing browser data or switching phones.',
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn', onclick: exportData }, 'Export backup'),
      h('button', { class: 'btn ghost', onclick: () => fileIn.click() }, 'Import backup'), fileIn),
    h('p', { class: 'muted small' }, `${st.workouts.length} workouts · ${st.exercises.filter((e) => !e.archived).length} exercises stored.`)));

  $view.append(section('Install on your phone', null,
    h('p', { class: 'small' }, h('b', null, 'iPhone (Safari): '), 'tap Share, then “Add to Home Screen”.'),
    h('p', { class: 'small' }, h('b', null, 'Android (Chrome): '), 'tap ⋮, then “Install app” or “Add to Home screen”.'),
    h('p', { class: 'muted small' }, 'Once installed it opens full screen and works offline.')));

  $view.append(section('Demo and reset', null,
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn ghost', onclick: () => {
        if (!confirm('Replace everything with 10 weeks of made-up demo workouts? Export a backup first if you have real data.')) return;
        loadDemo(); toast('Demo data loaded'); location.hash = 'progress';
      } }, 'Load demo data'),
      h('button', { class: 'btn danger-ghost', onclick: () => {
        if (!confirm('Delete ALL workouts and reset the schedule? This cannot be undone.')) return;
        S.resetAll(); toast('Everything reset'); rerender();
      } }, 'Reset everything'))));
}

function exportData() {
  const blob = new Blob([JSON.stringify(S.get(), null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `gym-tracker-backup-${S.todayISO()}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function loadDemo() {
  S.resetAll();
  const st = S.get();
  const start = mondayOf(new Date());
  start.setDate(start.getDate() - 7 * 10);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const base = {};
  st.exercises.forEach((e) => { base[e.id] = { Chest: 55, Back: 60, Shoulders: 30, Biceps: 12, Triceps: 20, Quads: 80, Hamstrings: 60, Glutes: 70, Calves: 50, Core: 0 }[e.muscle] ?? 20; });
  for (let day = new Date(start); day < new Date(); day.setDate(day.getDate() + 1)) {
    const key = day.getDay();
    const plan = st.schedule[key];
    if (!plan.items.length || rnd() < 0.15) continue;
    const weeksIn = Math.floor((day - start) / (7 * DAY));
    const w = { id: S.uid(), date: S.todayISO(day), startedAt: new Date(day.getTime() + 18 * 3600000).toISOString(), finishedAt: new Date(day.getTime() + 19.1 * 3600000).toISOString(), title: plan.title, notes: '', entries: [] };
    for (const it of plan.items) {
      if (S.isCardio(it.exId)) {
        w.entries.push({ exId: it.exId, target: { sets: it.sets, reps: it.reps }, sets: [], cardio: { minutes: 15 + Math.round(rnd() * 15), distance: '', done: true }, notes: '', done: true });
        continue;
      }
      const ex = S.exById(it.exId);
      const lag = ex.muscle === 'Hamstrings' || ex.muscle === 'Calves' ? 0.3 : 1; // a deliberately "weak" area
      const kg = base[it.exId] ? Math.round((base[it.exId] * (1 + 0.012 * weeksIn * lag) + (rnd() - 0.5) * 2) * 2) / 2 : 0;
      const reps = parseInt(it.reps, 10) || 10;
      const n = ex.muscle === 'Hamstrings' && weeksIn > 7 ? 1 : Number(it.sets);
      const sets = Array.from({ length: n }, (_, i) => ({ weight: kg, reps: Math.max(1, reps + (i === n - 1 ? -1 : 0) + Math.round((rnd() - 0.5) * 2)), done: true }));
      w.entries.push({ exId: it.exId, target: { sets: it.sets, reps: it.reps }, sets, cardio: null, notes: '', done: true });
    }
    st.workouts.push(w);
  }
  S.save();
}

// ---------- boot ----------
S.load();
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
