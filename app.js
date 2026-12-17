'use strict';
/* Forma — personal training log. All data lives on this device (localStorage). */

const KEY = 'forma.v1';
let _idx = null, _ex = null; // caches (see indexes)
const APP_VERSION = '1.21';
const DAY_TYPES = ['upper', 'lower', 'cali', 'full', 'cardio', 'light'];
const SEG_LABEL = { upper: 'Upper', lower: 'Lower', cali: 'Cali', full: 'Full', cardio: 'Cardio', light: 'Light' };
const REGIONS = ['upper', 'lower', 'core', 'cardio', 'mobility'];
const ROLES = ['warmup', 'primary', 'auxiliary', 'skill', 'power', 'prehab', 'conditioning', 'mobility'];
const METRICS = { reps: 'Reps', sec: 'Seconds', min: 'Minutes', rounds: 'Rounds', intervals: 'Intervals (rounds × work / rest)', done: 'Done ✓' };
const LABEL = {
  upper: 'Upper', lower: 'Lower', cali: 'Calisthenics', full: 'Full body', cardio: 'Cardio', light: 'Light',
  core: 'Core', mobility: 'Mobility', warmup: 'Warm-up', primary: 'Primary', auxiliary: 'Auxiliary',
  skill: 'Skill', power: 'Power', prehab: 'Prehab', conditioning: 'Conditioning'
};
const LIFT_TYPES = ['upper', 'lower', 'cali', 'full'];

/* Workouts are built from blocks. Block formats:
   primary = one main lift alone · pair = main lift + auxiliary · aux = a few auxiliaries */
const FMT_LABEL = { skill: 'Skill work (do first)', primary: 'Primary', pair: 'Primary + auxiliary', aux: 'Auxiliaries' };
const FMT_ORDER = ['skill', 'primary', 'pair', 'aux'];
const BLOCKS = {
  upper: [{ fmt: 'skill', n: 1 }, { fmt: 'pair' }, { fmt: 'pair' }, { fmt: 'aux', n: 2 }],
  lower: [{ fmt: 'primary' }, { fmt: 'pair' }, { fmt: 'aux', n: 3 }],
  cali: [{ fmt: 'skill', n: 2 }, { fmt: 'pair' }, { fmt: 'pair' }, { fmt: 'aux', n: 2 }],
  full: [{ fmt: 'skill', n: 1 }, { fmt: 'pair' }, { fmt: 'pair' }, { fmt: 'aux', n: 2 }],
  cardio: [{ fmt: 'aux', n: 1, pool: 'conditioning', label: 'Conditioning' }, { fmt: 'aux', n: 2, pool: 'coremob', label: 'Core & mobility' }],
  light: [{ fmt: 'aux', n: 4, pool: 'mobility', label: 'Mobility' }, { fmt: 'aux', n: 1, pool: 'core', label: 'Core' }]
};
/* Focus within a day: push/pull for upper, knee/hip-dominant for lower */
const FOCUS = { upper: ['both', 'push', 'pull'], cali: ['both', 'push', 'pull'], lower: ['both', 'knee', 'hip'] };
const FOCUS_LABEL = { both: 'Both', push: 'Push', pull: 'Pull', knee: 'Squat / lunge', hip: 'Hinge' };
const PUSH_P = ['horizontal push', 'vertical push', 'dip', 'planche', 'handstand'];
const PULL_P = ['horizontal pull', 'vertical pull', 'front lever', 'grip', 'rings', 'olympic'];
const KNEE_P = ['squat', 'lunge', 'jump', 'lower leg'];
const HIP_P = ['hinge', 'knee flexion', 'hip stability'];
function sideOf(e) {
  const p = e.pattern || '';
  if (e.region === 'upper') {
    if (PUSH_P.includes(p)) return 'push';
    if (PULL_P.includes(p)) return 'pull';
    if (p === 'arms') return /tricep/i.test(e.name) ? 'push' : 'pull';
  }
  if (e.region === 'lower') {
    if (KNEE_P.includes(p)) return 'knee';
    if (HIP_P.includes(p)) return 'hip';
  }
  return 'other';
}
const OPP = { push: 'pull', pull: 'push', knee: 'hip', hip: 'knee' };

/* ---------------- storage ---------------- */
let db = load();
function fresh() {
  const s = JSON.parse(JSON.stringify(window.SEED));
  return { seedVersion: s.seedVersion, exercises: s.exercises, sessions: s.sessions, goals: s.goals,
    settings: { unit: 'kg', lastBackup: null, warmOrder: s.warmOrder || {} }, plan: null };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return fresh();
}
/* Bring older saved data (or an older backup) up to the current exercise bank and goals, keeping the user's edits. */
function migrate(d) {
  d.settings = d.settings || { unit: 'kg' }; d.goals = d.goals || []; d.exercises = d.exercises || []; d.sessions = d.sessions || [];
  const S = window.SEED; const from = d.seedVersion || 1;
  if (from >= S.seedVersion) return d;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const have = new Set(d.exercises.map((e) => e.id));
  S.exercises.forEach((e) => { if (!have.has(e.id)) d.exercises.push(clone(e)); });
  if (from < 2) {
    const ex = (id) => d.exercises.find((e) => e.id === id);
    const seedEx = (id) => S.exercises.find((e) => e.id === id);
    ['bike_sprints', 'run_sprints'].forEach((id) => { const e = ex(id); if (e) e.dayTypes = [...new Set([...(e.dayTypes || []), ...seedEx(id).dayTypes])]; });
    const n = ex('norwegian_4x4'); if (n && n.name === 'Norwegian 4x4') { n.name = seedEx('norwegian_4x4').name; n.note = seedEx('norwegian_4x4').note; n.pattern = 'running'; }
    d.goals = d.goals.filter((g) => g.id !== 'g_skill');
    const rename = { g_4x4: ['Norwegian 4x4', 'Norwegian 4x4 (run)'], g_sprint: ['Sprints', 'Sprints (any day)'], g_run: ['Running', 'Running (incl. 4x4)'] };
    d.goals.forEach((g) => { if (rename[g.id] && g.name === rename[g.id][0]) g.name = rename[g.id][1]; });
    const run = d.goals.find((g) => g.id === 'g_run'); if (run && !run.exIds.includes('norwegian_4x4')) run.exIds.push('norwegian_4x4');
    const gh = new Set(d.goals.map((g) => g.id));
    S.goals.forEach((g) => { if (!gh.has(g.id)) d.goals.push(clone(g)); });
  }
  if (from < 9) {
    // Norwegian 4x4: choose running / assault bike / row / bike each time; past ones were runs
    const n4 = d.exercises.find((x) => x.id === 'norwegian_4x4');
    if (n4 && !(n4.kinds || []).length) n4.kinds = ['Running', 'Assault bike', 'Row', 'Bike'];
    if (n4 && n4.name === 'Norwegian 4x4 (run)') n4.name = 'Norwegian 4x4';
    if (n4 && n4.note === 'Counts toward the running goal.') n4.note = '';
    d.sessions.forEach((ss) => (ss.entries || []).forEach((en) => { if (en.exId === 'norwegian_4x4' && !en.kind) en.kind = 'Running'; }));
  }
  if (from < 8) {
    const n4 = d.exercises.find((x) => x.id === 'norwegian_4x4'); if (n4) { n4.rateOn = true; n4.rateUnit = n4.rateUnit || 'km/h'; }
  }
  if (from < 7) {
    const iv = { bike_sprints: [{ work: 's', rest: 's' }, { r: 4, work: 20, rest: 60 }], run_sprints: [{ work: 's', rest: 's' }, { r: 4, work: 20, rest: 60 }],
      norwegian_4x4: [{ work: 'min', rest: 'min' }, { r: 4, work: 4, rest: 3 }] };
    Object.entries(iv).forEach(([id, [units, def]]) => { const e = d.exercises.find((x) => x.id === id); if (e) { e.metric = 'intervals'; e.intervalUnits = units; e.intervalDefault = def; } });
    ['bike_sprints', 'run_sprints'].forEach((id) => { const e = d.exercises.find((x) => x.id === id); if (e && /20 s on \/ 1 min rest/.test(e.note || '')) e.note = ''; });
    const n4 = d.exercises.find((x) => x.id === 'norwegian_4x4'); if (n4 && /^Running: 4 × 4 min hard/.test(n4.note || '')) n4.note = 'Counts toward the running goal.';
  }
  if (from < 6) {
    // cardio logged as just "done" (incl. exercises the user created) → minutes
    d.exercises.forEach((e) => { if (e.region === 'cardio' && e.metric === 'done' && !(e.warmupFor || []).length && e.role !== 'warmup') e.metric = 'min'; });
  }
  if (from < 5) {
    ['run', 'incline_walk', 'norwegian_4x4'].forEach((id) => { const e = d.exercises.find((x) => x.id === id); if (e && e.metric === 'done') e.metric = 'min'; });
  }
  if (from < 4) {
    const sl = d.exercises.find((e) => e.id === 'backward_sled'); if (sl) sl.warmWeight = true;
    const sp = d.exercises.find((e) => e.id === 'sled_push'); if (sp) sp.weighted = true;
  }
  if (from < 3) {
    const exv = (id) => d.exercises.find((e) => e.id === id);
    ['ext_rot_warm', 'wall_press', 'tricep_warmup', 'bicep_warmup', 'backward_sled', 'hip_90_90', 'fire_hydrant',
      'hip_flexor_stretch', 'wgs', 'ankle_mobility', 'floor_angels', 'wrist_prep', 'ext_rot_floor'].forEach((id) => {
      const e = exv(id); const se = S.exercises.find((x) => x.id === id); if (!e || !se) return;
      ['name', 'pl', 'role', 'metric', 'note', 'warmSets', 'warmDefault', 'warmVariants'].forEach((k) => { if (se[k] !== undefined) e[k] = clone(se[k]); });
    });
    // the user's warm-up lists replace the old defaults for these day types
    Object.entries(S.warmOrder || {}).forEach(([t, list]) => d.exercises.forEach((e) => {
      const w = new Set(e.warmupFor || []); if (list.includes(e.id)) w.add(t); else w.delete(t); e.warmupFor = [...w];
    }));
    d.settings.warmOrder = Object.assign({}, d.settings.warmOrder, clone(S.warmOrder || {}));
  }
  d.seedVersion = S.seedVersion; d.plan = null;
  return d;
}
function save() {
  invalidate();
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save — storage is full'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (!localStorage.getItem(KEY)) save();
// After an app update, rebuild today's suggestion so it follows the new rules
if (db.settings.appVersion !== APP_VERSION) { db.settings.appVersion = APP_VERSION; db.plan = null; save(); }
/* A workout still "in progress" from an earlier day is saved and closed (unlogged exercises dropped). */
function closeOldWorkouts() {
  const ref = today(); let n = 0;
  db.sessions.forEach((s) => {
    if (!s.inProgress || s.date >= ref) return;
    s.entries = s.entries.filter((e) => entryHasData(e) || e.note); s.inProgress = false; n++;
  });
  if (!n) return 0;
  db.sessions = db.sessions.filter((s) => s.inProgress || s.entries.length || s.notes);
  save(); return n;
}

/* ---------------- dates ---------------- */
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
function weekStart(s) { const d = parseD(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDate(d); }
const fmtDate = (s, o) => parseD(s).toLocaleDateString('en-GB', o || { weekday: 'short', day: 'numeric', month: 'short' });
function ago(n) { if (n == null) return 'never'; if (n <= 0) return 'today'; if (n === 1) return 'yesterday'; return `${n} d ago`; }

/* ---------------- indexes ---------------- */

function invalidate() { _idx = null; _ex = null; }
function exMap() { if (!_ex) { _ex = {}; db.exercises.forEach((e) => { _ex[e.id] = e; }); } return _ex; }
const getEx = (id) => exMap()[id] || { id, name: id, region: 'core', role: 'auxiliary', metric: 'reps', dayTypes: [], warmupFor: [] };
function entryHasData(e) { return !!e.done || (e.sets || []).some((s) => hasIv(s) || hasRate(s)) || (e.warmChecks || []).some(Boolean) || !!e.reps || (e.sets || []).some((s) => s.done || s.r != null || (s.w != null && s.w !== '')) || !!e.raw; }
const isEasyWork = (ex) => ['warmup', 'prehab', 'mobility'].includes(ex.role); // can be ticked off without logging sets
/* history per exercise, newest first: [{date, sid, e}] */
function idx() {
  if (_idx) return _idx;
  const m = {};
  [...db.sessions].sort((a, b) => b.date.localeCompare(a.date)).forEach((s) => s.entries.forEach((e) => {
    if (entryHasData(e)) (m[e.exId] = m[e.exId] || []).push({ date: s.date, sid: s.id, e, s });
  }));
  return (_idx = m);
}
const hist = (id) => idx()[id] || [];
function daysSince(id, ref) { const h = hist(id); return h.length ? daysBetween(h[0].date, ref || today()) : null; }

/* Suggestion score = how much of a staple it is for this day type + how overdue it is vs its usual gap.
   Staples (done in most recent sessions of this type) rank high; long-neglected exercises get a boost. */
let SCORE_W = { staple: 0.8, overdue: 0.2 }; // tuned by backtest against the workout log
function rotationScore(id, ref, type) {
  const h = hist(id); if (!h.length) return -1;
  const ds = daysBetween(h[0].date, ref);
  let staple = 0;
  if (type) {
    const recentOfType = [...db.sessions].filter((s) => s.type === type && s.date < ref && !s.inProgress)
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    if (recentOfType.length) staple = recentOfType.filter((s) => s.entries.some((e) => e.exId === id && entryHasData(e))).length / recentOfType.length;
  }
  const recent = h.filter((x) => daysBetween(x.date, ref) <= 90);
  let overdue;
  if (recent.length >= 2) {
    const gaps = []; for (let i = 0; i < recent.length - 1; i++) gaps.push(daysBetween(recent[i + 1].date, recent[i].date));
    const avg = Math.max(2, gaps.reduce((a, b) => a + b, 0) / gaps.length);
    overdue = Math.min(ds / avg, 2) / 2;
  } else overdue = Math.min(ds, 60) / 60 * 0.5;
  return SCORE_W.staple * staple + SCORE_W.overdue * overdue;
}

/* ---------------- formatting ---------------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toKg = (w, u) => (u === 'lb' ? w * 0.45359237 : w);
function convert(w, u, to) { if (w == null || !u || u === to) return w; return to === 'lb' ? w / 0.45359237 : toKg(w, u); }
const round1 = (x) => Math.round(x * 10) / 10;
const ivU = (u) => (u === 'min' ? ' min' : 's');
const hasRate = (s) => s.v != null && s.v !== '';
const rateTxt = (s) => (hasRate(s) ? ` @ ${s.v}${s.vu ? ' ' + s.vu : ''}` : '');
const rateUnitOf = (ex) => ex.rateUnit || (ex.region === 'cardio' ? 'km/h' : '');
const hasIv = (s) => (s.work != null && s.work !== '') || (s.rest != null && s.rest !== '');
function fmtSet(s, metric) { const t = fmtSet0(s, metric); return t === '—' && hasRate(s) ? rateTxt(s).slice(3) : t + rateTxt(s); }
function fmtSet0(s, metric) {
  if (s.done) return '✓';
  if (metric === 'intervals') {
    if (!hasIv(s)) return s.r != null && s.r !== '' ? `${s.r} rounds` : '—';
    const n = s.r != null && s.r !== '' ? `${s.r} × ` : '';
    return `${n}${s.work != null && s.work !== '' ? s.work + ivU(s.wu) : '?'}${s.rest != null && s.rest !== '' ? ` / ${s.rest}${ivU(s.ru)} rest` : ''}`;
  }
  const r = s.r == null || s.r === '' ? '' : (metric === 'sec' ? `${s.r}s` : `${s.r}`);
  const hasW = s.w != null && s.w !== '' && Number(s.w) > 0;
  if (metric === 'rounds' && !hasW) return `${s.r} rounds`;
  if (metric === 'min' && !hasW) return r ? `${s.r} min` : '—';
  if (hasW && metric === 'rounds') return `${s.w}${s.u ? ' ' + s.u : ''}${r ? ` × ${r} rounds` : ''}`;
  if (hasW) return `${s.w}${s.u ? ' ' + s.u : ''}${r ? ' × ' + r : ''}`;
  return r || '—';
}
function fmtEntry(e, metric) {
  if (e.warmChecks) {
    const c = e.warmChecks.filter(Boolean).length;
    return `${c}/${e.warmChecks.length} set${e.warmChecks.length === 1 ? '' : 's'}${e.w ? ` · ${e.w} ${e.u || db.settings.unit}` : ''}${e.reps ? ` · ${e.reps}` : ''}${e.variant ? ` · ${e.variant}` : ''}`;
  }
  const sets = (e.sets || []).filter((s) => s.done || s.r != null || (s.w != null && s.w !== '') || hasIv(s) || hasRate(s));
  if (!sets.length) return e.raw || (e.done ? `✓ done${e.w ? ` · ${e.w} ${e.u || db.settings.unit}` : ''}` : '');
  const parts = []; let prev = null, count = 0;
  const flush = () => { if (prev != null) parts.push(count > 1 ? `${prev} (×${count})` : prev); };
  sets.forEach((s) => { const f = fmtSet(s, metric); if (f === prev) count++; else { flush(); prev = f; count = 1; } });
  flush();
  return (e.kind ? `${e.kind} · ` : '') + parts.join(', ');
}
function topWeight(e) {
  let best = null;
  (e.sets || []).forEach((s) => { const w = Number(s.w); if (w > 0) { const kg = toKg(w, s.u || db.settings.unit); if (!best || kg > best.kg) best = { kg, s }; } });
  return best;
}
function lastLine(id) {
  const h = hist(id); if (!h.length) return 'Never logged';
  const ex = getEx(id);
  return `Last: ${fmtEntry(h[0].e, ex.metric)} · ${ago(daysBetween(h[0].date, today()))}`;
}

/* ---------------- goals & reminders ---------------- */
function goalStatus(g, ref) {
  ref = ref || today(); const ws = weekStart(ref); const dates = new Set(); let last = null;
  db.sessions.forEach((s) => {
    if (!s.entries.some((e) => g.exIds.includes(e.exId) && entryHasData(e))) return;
    if (s.date >= ws && s.date <= ref) dates.add(s.date);
    if (!last || s.date > last) last = s.date;
  });
  return { count: dates.size, target: g.target || 1, met: dates.size >= (g.target || 1), last, days: last ? daysBetween(last, ref) : null };
}
function overdueList(ref) {
  ref = ref || today();
  return db.exercises.filter((e) => e.active !== false && e.remindDays)
    .map((e) => ({ e, ds: daysSince(e.id, ref) }))
    .filter((x) => x.ds == null || x.ds > x.e.remindDays)
    .filter((x) => x.ds != null) // never-logged ones don't nag
    .sort((a, b) => b.ds / b.e.remindDays - a.ds / a.e.remindDays);
}

/* ---------------- suggestion engine ---------------- */
function suggestType() {
  const ref = today();
  const past = db.sessions.filter((s) => s.date < ref && !s.inProgress).sort((a, b) => b.date.localeCompare(a.date));
  const [a, b] = past;
  if (a && b && LIFT_TYPES.includes(a.type) && LIFT_TYPES.includes(b.type) &&
      daysBetween(b.date, a.date) <= 1 && daysBetween(a.date, ref) <= 1) {
    return { type: 'cardio', why: 'You lifted the last two days — cardio or rest.' };
  }
  const lastLift = past.find((s) => LIFT_TYPES.includes(s.type));
  if (!lastLift) return { type: 'upper', why: '' };
  const t = ['upper', 'cali'].includes(lastLift.type) ? 'lower' : 'upper';
  return { type: t, why: `Last lifting day: ${LABEL[lastLift.type].toLowerCase()} (${ago(daysBetween(lastLift.date, ref))}).` };
}
function fitsDay(ex, type) {
  if (ex.active === false) return false;
  const d = ex.dayTypes || [];
  if (type === 'full') return ['upper', 'lower', 'core'].includes(ex.region) || d.includes('full');
  if (type === 'cardio') return ['cardio', 'core', 'mobility'].includes(ex.region) || d.includes('cardio');
  if (type === 'light') return true; // suggestions still come from the mobility / core pools
  return d.includes(type);
}
/* Exercises that are due: unmet weekly goals + overdue reminders. Returns {exId: reason}. */
/* Goals & reminders can be switched off (More → Goals & reminders). Data is kept; nothing is shown or pushed. */
const remindersOn = () => db.settings.reminders === true;
function dueMap(type, ref) {
  if (!remindersOn()) return {};
  const m = {};
  db.goals.filter((g) => g.active !== false).forEach((g) => {
    const st = goalStatus(g, ref); if (st.met) return;
    // promote only the best-fitting exercise per goal, so a broad goal doesn't flood the plan
    const cands = g.exIds.map(getEx).filter((e) => e.active !== false && (!type || fitsDay(e, type)));
    if (!cands.length) return;
    cands.sort((a, b) => rotationScore(b.id, ref, type) - rotationScore(a.id, ref, type));
    if (!m[cands[0].id]) m[cands[0].id] = `Weekly goal: ${g.name} · ${st.count}/${st.target} this week`;
  });
  overdueList(ref).forEach(({ e, ds }) => { if (!type || fitsDay(e, type)) m[e.id] = `${ds} days since last (every ${e.remindDays} d)`; });
  return m;
}
const REGION_OF = { upper: ['upper'], lower: ['lower'], cali: ['upper', 'lower'], full: ['upper', 'lower'], cardio: [], light: [] };
const isCali = (e) => (e.tags || []).includes('calisthenics');
/* Ranked candidates. kind: primary | aux | conditioning | coremob | mobility | core. side: push/pull/knee/hip/core/any */
function candidates(plan, kind, side, ref) {
  const due = dueMap(plan.type, ref);
  const regs = REGION_OF[plan.type] || [];
  const ok = (e) => {
    if (!fitsDay(e, plan.type) || (plan.skip || []).includes(e.id) || (plan.avoid || []).includes(e.pattern)) return false;
    if (plan.caliOnly && !isCali(e)) return false;
    switch (kind) {
      case 'primary': return (e.role === 'primary' || (e.role === 'power' && e.pattern === 'olympic')) && regs.includes(e.region);
      case 'aux': return ['auxiliary', 'skill'].concat(plan.type === 'lower' ? ['power'] : []).includes(e.role) && (regs.includes(e.region) || e.region === 'core');
      case 'skill': return e.role === 'skill' && (regs.includes(e.region) || e.region === 'core');
      case 'pairaux': return e.role === 'auxiliary' && regs.includes(e.region);
      case 'conditioning': return e.role === 'conditioning';
      case 'coremob': return (e.region === 'core' && e.role === 'auxiliary') || e.role === 'mobility';
      case 'mobility': return e.role === 'mobility';
      case 'core': return e.region === 'core' && ['auxiliary', 'prehab'].includes(e.role);
    }
    return false;
  };
  const sideOk = (e) => !side || side === 'any' || (side === 'core' ? e.region === 'core' : sideOf(e) === side);
  return db.exercises.filter((e) => ok(e) && sideOk(e))
    .map((e) => ({ e, sc: rotationScore(e.id, ref, plan.type) + (due[e.id] ? 100 : 0) }))
    .sort((a, b) => b.sc - a.sc).map((x) => ({ e: x.e, sc: x.sc, reason: due[x.e.id] || '' }));
}
/* Pick the best candidate. Repeating a movement pattern is allowed but mildly penalised (variety as a tie-breaker). */
function pickOne(plan, kind, sides, used, usedPatterns, ref, opt) {
  opt = opt || {};
  for (const side of sides) {
    const c = candidates(plan, kind, side, ref).filter((x) => !used.has(x.e.id))
      .map((x) => ({ ...x, adj: x.sc > 0 && opt.diverse !== false && usedPatterns.has(x.e.pattern) ? x.sc * 0.75 : x.sc }))
      .sort((a, b) => b.adj - a.adj)[0];
    if (c) {
      used.add(c.e.id); if (opt.track !== false) usedPatterns.add(c.e.pattern);
      return { exId: c.e.id, kind: kind === 'primary' ? 'primary' : 'aux', reason: c.reason };
    }
  }
  return null;
}
function sideOrder(plan, ref) {
  const opts = ['upper', 'cali'].includes(plan.type) ? ['pull', 'push'] : plan.type === 'lower' ? ['knee', 'hip'] : null;
  if (!opts) return ['any'];
  const f = plan.focus || 'both';
  if (f !== 'both') return [f];
  const best = (s) => { const c = candidates(plan, 'primary', s, ref)[0]; return c ? rotationScore(c.e.id, ref, plan.type) + (c.reason ? 100 : 0) : -1; };
  return opts.sort((a, b) => best(b) - best(a));
}
function fillBlock(plan, b, bi, used, usedPatterns, ref) {
  const order = sideOrder(plan, ref); const focus = plan.focus || 'both';
  const sideFor = (j) => order[j % order.length];
  const withFallback = (s) => (s === 'any' ? ['any'] : [s, 'any']);
  b.items = [];
  if (b.fmt === 'skill') {
    for (let j = 0; j < (b.n || 1); j++) {
      const it = pickOne(plan, 'skill', withFallback(sideFor(j)), used, usedPatterns, ref, { track: false });
      if (it) b.items.push(it);
    }
  } else if (b.fmt === 'primary' || b.fmt === 'pair') {
    const s = sideFor(bi);
    const p = pickOne(plan, 'primary', withFallback(s), used, usedPatterns, ref, { diverse: false });
    if (p) b.items.push(p);
    if (b.fmt === 'pair') {
      const ps = p ? sideOf(getEx(p.exId)) : s;
      const auxSide = focus === 'both' && OPP[ps] ? OPP[ps] : (OPP[ps] ? ps : 'any');
      const a = pickOne(plan, 'pairaux', withFallback(auxSide), used, usedPatterns, ref) ||
        pickOne(plan, 'aux', withFallback(auxSide), used, usedPatterns, ref);
      if (a) b.items.push(a);
    }
  } else if (b.fmt === 'aux') {
    const n = b.n || 3;
    for (let j = 0; j < n; j++) {
      let it;
      if (b.pool) it = pickOne(plan, b.pool, ['any'], used, usedPatterns, ref);
      else if (n >= 3 && j === n - 1) it = pickOne(plan, 'aux', ['core', 'any'], used, usedPatterns, ref);
      else it = pickOne(plan, 'aux', withFallback(sideFor(j + bi)), used, usedPatterns, ref);
      if (it) b.items.push(it);
    }
  }
}
function buildPlan(type, opts) {
  opts = opts || {}; const ref = today();
  const plan = { date: ref, type, mode: 'suggested', focus: opts.focus || 'both', avoid: opts.avoid || [], skip: opts.skip || [], caliOnly: !!opts.caliOnly && type !== 'cali', blocks: [] };
  const used = new Set(), usedPatterns = new Set();
  const warm = warmupsFor(type).filter((e) => !plan.skip.includes(e.id));
  warm.forEach((e) => used.add(e.id));
  if (warm.length) plan.blocks.push({ fmt: 'warm', label: 'Warm-up', items: warm.map((e) => ({ exId: e.id, kind: 'warm', reason: '' })) });
  (BLOCKS[type] || []).forEach((tpl, i) => {
    const b = { fmt: tpl.fmt, n: tpl.n, pool: tpl.pool, label: tpl.label || '', items: [] };
    fillBlock(plan, b, i, used, usedPatterns, ref);
    plan.blocks.push(b);
  });
  // Optional finisher for an unmet conditioning goal (e.g. sprints) on lifting days
  if (LIFT_TYPES.includes(type)) {
    const due = dueMap(type, ref);
    const fin = Object.keys(due).map(getEx).find((e) => e.role === 'conditioning' && !used.has(e.id) &&
      !plan.skip.includes(e.id) && !plan.avoid.includes(e.pattern));
    if (fin) plan.blocks.push({ fmt: 'finisher', label: 'Finisher (optional)', items: [{ exId: fin.id, kind: 'aux', reason: due[fin.id] }] });
  }
  plan.blocks = plan.blocks.filter((b) => b.items.length);
  return plan;
}
function planIds(plan) { return plan.blocks.flatMap((b) => b.items.map((i) => i.exId)); }
/* Default: an empty plan with just the day's warm-ups. The user adds exercises (or taps "Suggest a workout"). */
function emptyPlan(type, opts) {
  opts = opts || {};
  const warm = warmupsFor(type);
  const blocks = [];
  if (warm.length) blocks.push({ fmt: 'warm', label: 'Warm-up', items: warm.map((e) => ({ exId: e.id, kind: 'warm', reason: '' })) });
  blocks.push({ fmt: 'mixed', items: [] });
  return { date: today(), type, mode: 'empty', focus: opts.focus || 'both', avoid: opts.avoid || [], skip: [],
    caliOnly: !!opts.caliOnly && type !== 'cali', blocks };
}
function rebuildPlan(changes) {
  const p = db.plan || {};
  if (p.mode !== 'suggested') {
    if (changes.type && changes.type !== p.type) db.plan = emptyPlan(changes.type, { caliOnly: p.caliOnly });
    else { if (changes.focus) p.focus = changes.focus; if (changes.avoid) p.avoid = changes.avoid; if ('caliOnly' in changes) p.caliOnly = changes.caliOnly; }
    save(); return;
  }
  db.plan = buildPlan(changes.type || p.type, { focus: changes.focus || (changes.type && changes.type !== p.type ? 'both' : p.focus),
    avoid: changes.avoid || (changes.type && changes.type !== p.type ? [] : p.avoid), skip: p.skip || [],
    caliOnly: 'caliOnly' in changes ? changes.caliOnly : p.caliOnly });
  save();
}
function currentPlan() {
  if (!db.plan || db.plan.date !== today() || !db.plan.blocks) { db.plan = emptyPlan(suggestType().type); save(); }
  return db.plan;
}
function swapItem(bi, ii) {
  const plan = db.plan; const b = plan.blocks[bi]; const it = b.items[ii]; const ex = getEx(it.exId);
  const kind = b.pool || (it.kind === 'primary' ? 'primary' : 'aux');
  const s = sideOf(ex); const side = s === 'other' ? (ex.region === 'core' ? 'core' : 'any') : s;
  const inPlan = new Set(planIds(plan));
  let c = candidates(plan, kind, side, today()).filter((x) => !inPlan.has(x.e.id));
  if (!c.length) c = candidates(plan, kind, 'any', today()).filter((x) => !inPlan.has(x.e.id));
  if (!c.length) { toast('No other options here'); return; }
  // rotate: remember what was swapped out so repeated taps cycle through options
  plan.skipSwap = (plan.skipSwap || []).concat(it.exId);
  const next = c.find((x) => !plan.skipSwap.includes(x.e.id)) || c[0];
  b.items[ii] = { exId: next.e.id, kind: it.kind, reason: next.reason };
  save();
}
function cycleFormat(bi) {
  const plan = db.plan; const b = plan.blocks[bi];
  b.fmt = FMT_ORDER[(FMT_ORDER.indexOf(b.fmt) + 1) % FMT_ORDER.length];
  b.n = b.fmt === 'aux' ? 3 : b.fmt === 'skill' ? 2 : b.n;
  const used = new Set(plan.blocks.filter((x, i) => i !== bi).flatMap((x) => x.items.map((i) => i.exId)));
  const usedPatterns = new Set([...used].map((id) => getEx(id).pattern));
  fillBlock(plan, b, bi - (plan.blocks[0].fmt === 'warm' ? 1 : 0), used, usedPatterns, today());
  save();
}

/* ---------------- sessions ---------------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const inProgress = () => db.sessions.find((s) => s.inProgress);
function addToPlan(id) {
  if (planIds(db.plan).includes(id)) { toast('Already in the plan'); return; }
  db.plan.skip = (db.plan.skip || []).filter((x) => x !== id);
  let b = db.plan.blocks.find((x) => x.fmt === 'extra');
  if (!b) { b = { fmt: 'extra', label: 'Added', items: [] }; db.plan.blocks.push(b); }
  b.items.push({ exId: id, kind: 'aux', reason: dueMap(null, today())[id] || '' }); save();
}
function newSession(type, list) {
  const s = { id: uid(), date: today(), type, notes: '', inProgress: true,
    entries: list.map((x) => (typeof x === 'string' ? { exId: x, sets: [], note: '' }
      : { exId: x.exId, block: x.block || '', ...(x.warm ? { warm: true } : {}), sets: [], note: '' })) };
  s.entries.forEach((en, i) => {
    if (!i) return; const prev = s.entries[i - 1];
    const sameBlock = en.block && prev.block && en.block[0] === prev.block[0];
    const bothWarm = getEx(en.exId).role === 'warmup' && getEx(prev.exId).role === 'warmup';
    if (sameBlock || bothWarm) en.link = true;
  });
  db.sessions.push(s); save(); return s;
}
/* Groups in a workout: an entry with link=true belongs with the one above it. */
/* The finisher's sets, drawn inside the card of the exercise it finishes; set numbers carry on from it. */
function finisherHTML(s, fi, startN) {
  const en = s.entries[fi]; const ex = getEx(en.exId);
  const noW = (ex.metric === 'rounds' && !ex.weighted) || ex.metric === 'min' || ex.metric === 'intervals' || ex.metric === 'done';
  const rl = ex.metric === 'sec' ? 'sec' : ex.metric === 'min' ? 'min' : ex.metric === 'rounds' ? 'rounds' : 'reps';
  const last = hist(en.exId).find((x) => x.sid !== s.id);
  let h = `<div class="finh"><span><span class="badge">Finisher</span> <b>${esc(ex.name)}</b>${last ? ` <span class="muted small">Last: ${esc(fmtEntry(last.e, ex.metric))}</span>` : ''}</span>
    <button class="ibtn" data-act="rmentry" data-ei="${fi}" aria-label="Remove finisher">✕</button></div><div class="sets">`;
  en.sets.forEach((st, si) => {
    h += `<div class="set ${noW ? 'noweight' : ''}"><span class="n">${startN + si + 1}</span>
      ${noW ? '' : `<input inputmode="decimal" data-ei="${fi}" data-si="${si}" data-f="w" value="${st.w ?? ''}" placeholder="BW">
      <button class="unit" data-act="unit" data-ei="${fi}" data-si="${si}" style="${st.w == null || st.w === '' || Number(st.w) === 0 ? 'visibility:hidden' : ''}">${st.u || db.settings.unit}</button>`}
      <input inputmode="decimal" data-ei="${fi}" data-si="${si}" data-f="r" value="${st.r ?? ''}" placeholder="${rl}">
      <button class="ibtn" data-act="rmset" data-ei="${fi}" data-si="${si}" aria-label="Delete set">✕</button></div>`;
  });
  return h + `</div>`;
}
/* A finisher is a different exercise done as the last set(s) of the exercise right before it.
   It is stored as its own entry (so it keeps its own history) but shown inside that exercise's card. */
const isFin = (s, i) => { const en = s.entries[i]; const p = s.entries[i - 1];
  return !!(en && en.finisher && p && !p.finisher && !isWarmEntry(p)); };
const finIdx = (s, i) => (isFin(s, i + 1) ? i + 1 : -1);
const realCount = (s, g) => { let n = 0; for (let i = g.start; i <= g.end; i++) if (!isFin(s, i)) n++; return n; };
function sessionGroups(s) {
  const groups = []; let letter = 0;
  const linked = (en, i) => {
    if (!i) return false;
    if (isWarmEntry(en) || isWarmEntry(s.entries[i - 1])) return false; // warm-ups live in their own checklist
    if (en.link !== undefined) return en.link;
    // workouts started before grouping existed: use the builder blocks they were started from
    const prev = s.entries[i - 1];
    return !!(en.block && prev.block && en.block[0] === prev.block[0]) ||
      (getEx(en.exId).role === 'warmup' && getEx(prev.exId).role === 'warmup');
  };
  s.entries.forEach((en, i) => { if (linked(en, i)) groups[groups.length - 1].end = i; else groups.push({ start: i, end: i }); });
  groups.forEach((g) => {
    const size = realCount(s, g); if (size < 2) return;
    const allWarm = s.entries.slice(g.start, g.end + 1).every((en) => getEx(en.exId).role === 'warmup');
    g.label = allWarm ? 'Warm-up' : String.fromCharCode(65 + letter++);
  });
  return groups;
}
/* Before taking an entry out of its place, keep the rest of its group together. */
function detachEntry(s, i) {
  // freeze the current grouping as explicit links first, then take entry i out of its group
  const gs = sessionGroups(s);
  s.entries.forEach((en, k) => { const g = gs.find((gr) => k >= gr.start && k <= gr.end); en.link = k > g.start; });
  const x = s.entries[i], next = s.entries[i + 1];
  if (next && next.link && !x.link) next.link = false;
  x.link = false;
}
/* Default warm-ups for a day type, in the order the user saved them */
function warmupsFor(type) {
  const order = ((db.settings.warmOrder || {})[type]) || [];
  const pos = (id) => { const i = order.indexOf(id); return i < 0 ? 999 : i; };
  return db.exercises.filter((e) => e.active !== false && (e.warmupFor || []).includes(type))
    .map((e, i) => ({ e, i })).sort((a, b) => pos(a.e.id) - pos(b.e.id) || a.i - b.i).map((x) => x.e);
}
/* Warm-ups are a simple checklist: entries flagged warm (or warm-up exercises) */
const isWarmEntry = (en) => !!en.warm || getEx(en.exId).role === 'warmup';
const warmDone = (en) => (en.warmChecks ? en.warmChecks.length > 0 && en.warmChecks.every(Boolean) : !!en.done || !!(en.sets && en.sets[0] && en.sets[0].done));
const warmSetsOf = (en) => (en.warmChecks && en.warmChecks.length) || Math.max(1, getEx(en.exId).warmSets || 2); // 2 sets unless set otherwise
function lastWarm(exId, sid, key) { const x = hist(exId).find((h) => h.sid !== sid && h.e[key]); return x ? x.e[key] : ''; }
function allDone(s) {
  const work = s.entries.filter((en) => !isWarmEntry(en)); const warm = s.entries.filter(isWarmEntry);
  return work.length > 0 && work.every((en) => en.collapsed) && (!warm.length || s.warmCollapsed || warm.every(warmDone));
}
const getSession = (id) => db.sessions.find((s) => s.id === id);
function defaultUnit(exId) {
  const h = hist(exId);
  for (const x of h) for (const s of x.e.sets || []) if (s.u && Number(s.w) > 0) return s.u;
  return db.settings.unit;
}
// optional "type" per exercise (e.g. Norwegian 4x4: running / assault bike / row / bike)
function kindHTML(s, ei, en, ex) {
  if (!en.kind) { const l = hist(en.exId).find((x) => x.sid !== s.id && x.e.kind && ex.kinds.includes(x.e.kind)); en.kind = l ? l.e.kind : ex.kinds[0]; }
  const opts = [...new Set([...ex.kinds, en.kind])];
  if (en.kindAdd) return `<div class="kindrow"><input id="kindnew" placeholder="New type, e.g. Ski erg" autocomplete="off" autocorrect="on">
    <button class="link" data-act="kindadd" data-ei="${ei}">Add</button><button class="ibtn" data-act="kindcancel" data-ei="${ei}" aria-label="Cancel">✕</button></div>`;
  return `<div class="kindrow"><select data-sel="kind" data-ei="${ei}" aria-label="Type">${opts.map((k) => `<option value="${esc(k)}" ${k === en.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}
    <option value="__add">＋ Add a type…</option></select></div>`;
}
function lastSetsFor(exId, sid) { const h = hist(exId).filter((x) => x.sid !== sid); return h.length ? h[0].e.sets || [] : []; }

/* ---------------- UI helpers ---------------- */
const $app = document.getElementById('app');
function toast(msg) {
  const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2200);
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
const badgeFor = (e) => `<span class="badge">${esc(LABEL[e.role] || e.role)}</span>`;

/* ---------------- views ---------------- */
/* Options for an exercise's dropdown in the builder: same kind of slot, ranked, current choice first. */
const isPrimaryEx = (e) => e.role === 'primary' || (e.role === 'power' && e.pattern === 'olympic');
/* Block title from what's actually in it */
function blockLabel(b) {
  if (b.fmt === 'skill') return 'Skill work (do first)';
  if (b.pool) return b.label || 'Exercises';
  const p = b.items.filter((i) => i.kind === 'primary').length, a = b.items.length - p;
  if (p === 0 && a === 0) return 'Exercises';
  if (p === 0) return a === 1 ? 'Auxiliary' : 'Auxiliaries';
  if (p === 1) return a ? (a === 1 ? 'Primary + auxiliary' : 'Primary + auxiliaries') : 'Primary';
  return a ? `${p} primaries + auxiliary` : `${p} primaries`;
}
/* Add one exercise of a kind to a block, keeping everything already chosen. */
function addToBlock(bi, kind) {
  const plan = db.plan; const b = plan.blocks[bi]; const ref = today();
  const used = new Set(planIds(plan)); const usedPatterns = new Set([...used].map((id) => getEx(id).pattern));
  const prim = b.items.find((i) => i.kind === 'primary');
  const ps = prim ? sideOf(getEx(prim.exId)) : null;
  const focus = plan.focus || 'both';
  let side;
  if (kind === 'primary') side = ps && OPP[ps] && focus === 'both' ? OPP[ps] : (ps && OPP[ps] ? ps : sideOrder(plan, ref)[0]);
  else side = ps && OPP[ps] ? (focus === 'both' ? OPP[ps] : ps) : 'any';
  const sides = side === 'any' ? ['any'] : [side, 'any'];
  const it = kind === 'primary' ? pickOne(plan, 'primary', sides, used, usedPatterns, ref, { diverse: false })
    : kind === 'skill' ? pickOne(plan, 'skill', sides, used, usedPatterns, ref, { track: false })
      : (pickOne(plan, 'pairaux', sides, used, usedPatterns, ref) || pickOne(plan, 'aux', sides, used, usedPatterns, ref));
  if (!it) { toast('No more options — use “More exercises…” in a dropdown'); return; }
  if (kind === 'primary') { const at = b.items.filter((i) => i.kind === 'primary').length; b.items.splice(at, 0, it); } else b.items.push(it);
  if (b.fmt === 'primary' || b.fmt === 'pair' || b.fmt === 'aux') b.fmt = 'mixed';
  save();
}
/* ＋ Primary / ＋ Auxiliary / ＋ Skill: open the list on that category and add what the user picks */
function pickIntoBlock(bi, kind) {
  const cat = kind === 'primary' ? 'primary' : kind === 'skill' ? 'skill' : 'auxiliary';
  openPicker((id) => {
    const b = db.plan.blocks[bi]; const e = getEx(id);
    const it = { exId: id, kind: isPrimaryEx(e) ? 'primary' : 'aux', reason: '' };
    if (it.kind === 'primary') b.items.splice(b.items.filter((i) => i.kind === 'primary').length, 0, it); else b.items.push(it);
    if (['primary', 'pair', 'aux'].includes(b.fmt)) b.fmt = 'mixed';
    db.plan.skip = (db.plan.skip || []).filter((x) => x !== id); save(); rerenderKeepScroll();
  }, { type: db.plan.type, exclude: planIds(db.plan), cat });
}
function removePlanItem(bi, ii) {
  const bl = db.plan.blocks; const b = bl[bi]; const [it] = b.items.splice(ii, 1);
  db.plan.skip = (db.plan.skip || []).concat(it.exId);
  const liftBlocks = bl.filter((x) => x.fmt !== 'warm' && x !== b);
  if (!b.items.length && b.fmt !== 'warm' && (b.fmt !== 'mixed' || liftBlocks.length)) bl.splice(bi, 1);
  save();
}
function addBlock() {
  const plan = db.plan; const fin = plan.blocks.findIndex((b) => ['finisher', 'extra'].includes(b.fmt));
  plan.blocks.splice(fin < 0 ? plan.blocks.length : fin, 0, { fmt: 'mixed', items: [] }); save();
}
function addBlockSuggested() {
  const plan = db.plan; const fin = plan.blocks.findIndex((b) => ['finisher', 'extra'].includes(b.fmt));
  const b = { fmt: 'mixed', items: [] }; const at = fin < 0 ? plan.blocks.length : fin;
  plan.blocks.splice(at, 0, b); addToBlock(at, 'primary');
  if (!b.items.length) plan.blocks.splice(at, 1);
  save();
}
function slotKind(b, it) {
  if (b.fmt === 'warm') return 'warmup';
  if (b.pool) return b.pool;
  if (b.fmt === 'skill') return 'skill';
  return it.kind === 'primary' ? 'primary' : 'aux';
}
const OPT_GROUPS = [['primary', 'Primary lifts'], ['aux', 'Auxiliary'], ['skill', 'Skills'], ['core', 'Core'], ['cond', 'Conditioning'], ['warm', 'Warm-up / mobility']];
function optGroupOf(e) {
  if (isPrimaryEx(e)) return 'primary';
  if (e.role === 'skill') return 'skill';
  if (['warmup', 'prehab', 'mobility'].includes(e.role)) return 'warm';
  if (e.role === 'conditioning') return 'cond';
  if (e.region === 'core') return 'core';
  return 'aux';
}
/* Dropdown for one exercise: grouped by type, the slot's own type first, regulars and due items on top of each group. */
function slotOptionsHTML(plan, b, it) {
  const ref = today(); const others = new Set(planIds(plan).filter((id) => id !== it.exId));
  const due = dueMap(plan.type, ref);
  const pool = db.exercises.filter((e) => e.active !== false && !others.has(e.id) && (e.id === it.exId ||
    ((fitsDay(e, plan.type) || (e.warmupFor || []).includes(plan.type)) && !(plan.avoid || []).includes(e.pattern) && (!plan.caliOnly || isCali(e)))));
  const own = b.fmt === 'warm' ? 'warm' : optGroupOf(getEx(it.exId));
  const order = [own].concat(OPT_GROUPS.map((g) => g[0]).filter((g) => g !== own));
  const sc = (e) => rotationScore(e.id, ref, plan.type) + (due[e.id] ? 100 : 0);
  return order.map((g) => {
    const items = pool.filter((e) => optGroupOf(e) === g).sort((x, y) => sc(y) - sc(x) || x.name.localeCompare(y.name)).slice(0, 25);
    if (!items.length) return '';
    const label = OPT_GROUPS.find((x) => x[0] === g)[1];
    return `<optgroup label="${label}">${items.map((e) => `<option value="${e.id}" ${e.id === it.exId ? 'selected' : ''}>${esc(e.name)}${due[e.id] ? ' ★' : ''}</option>`).join('')}</optgroup>`;
  }).join('') + `<option value="__more">More exercises…</option><option value="__remove">✕ Remove from workout</option>`;
}
function moveItem(bi, ii, d) {
  const bl = db.plan.blocks; const b = bl[bi]; const j = ii + d;
  if (j >= 0 && j < b.items.length) { [b.items[ii], b.items[j]] = [b.items[j], b.items[ii]]; }
  else {
    const nb = bi + d; if (nb < 0 || nb >= bl.length) return;
    // crossing into the neighbouring block: step past its nearest exercise so the order visibly changes
    const [it] = b.items.splice(ii, 1); const t = bl[nb].items;
    if (d < 0) t.splice(Math.max(0, t.length - 1), 0, it); else t.splice(Math.min(1, t.length), 0, it);
    if (!b.items.length && ['extra', 'finisher'].includes(b.fmt)) bl.splice(bi, 1);
  }
  save();
}

/* Days-since is only shown for exercises you track: ones with a reminder or in a weekly goal. */
function isTracked(e) { return remindersOn() && (!!e.remindDays || db.goals.some((g) => g.active !== false && g.exIds.includes(e.id))); }
let _dueCache = null;
function dueBadge(id) {
  if (!_dueCache || _dueCache.date !== today() || _dueCache.v !== _idx) _dueCache = { date: today(), v: idx(), m: dueMap(null, today()) };
  return _dueCache.m[id] ? ' <span class="badge accent">Due</span>' : '';
}

/* "Up next" while training: three good options based on the day and what's already in the workout. */
const KIND_LABEL = { primary: 'Primary', pairaux: 'Auxiliary', aux: 'Auxiliary', skill: 'Skill', core: 'Core', conditioning: 'Conditioning', coremob: 'Core / mobility', mobility: 'Mobility' };
function nextSuggestions(s, n) {
  n = n || 3; const ref = today(); const type = s.type;
  const inSes = new Set(s.entries.map((e) => e.exId));
  const plan = { type, focus: 'both', avoid: [], skip: [...inSes], caliOnly: false, blocks: [] };
  const work = s.entries.map((e) => getEx(e.exId)).filter((e) => !['warmup', 'prehab', 'mobility'].includes(e.role));
  const prim = work.filter((e) => e.role === 'primary' || (e.role === 'power' && e.pattern === 'olympic')).length;
  const count = {}; work.forEach((e) => { const sd = sideOf(e); count[sd] = (count[sd] || 0) + 1; });
  const pairs = ['upper', 'cali', 'full'].includes(type) ? ['pull', 'push'] : type === 'lower' ? ['knee', 'hip'] : null;
  const first = pairs ? pairs.slice().sort((a, b) => (count[a] || 0) - (count[b] || 0))[0] : 'any';
  const sides = pairs ? [first, OPP[first]] : ['any'];
  let kinds;
  if (type === 'cardio') kinds = ['conditioning', 'coremob', 'coremob'];
  else if (type === 'light') kinds = ['mobility', 'mobility', 'core'];
  else if (prim === 0) kinds = ['primary', 'primary', type === 'lower' ? 'pairaux' : 'skill'];
  else if (prim === 1) kinds = ['primary', 'pairaux', 'aux'];
  else kinds = ['pairaux', 'aux', 'core'];
  const out = []; const used = new Set(inSes);
  const due = dueMap(type, ref);
  const phaseOk = (e) => {
    if (e.role === 'conditioning') return type === 'cardio' || work.length >= 3; // sprints etc. as a finisher
    if (e.role === 'skill') return work.length === 0;                             // skills first, while fresh
    if (isPrimaryEx(e)) return prim < 2;
    return prim >= 1;                                                              // accessories after a main lift
  };
  const dueId = Object.keys(due).find((id) => !used.has(id) && fitsDay(getEx(id), type) && phaseOk(getEx(id)));
  if (dueId) { out.push({ exId: dueId, why: due[dueId] }); used.add(dueId); }
  kinds.forEach((k, i) => {
    if (out.length >= n) return;
    for (const sd of [sides[i % sides.length], 'any']) {
      const c = candidates(plan, k, sd, ref).map((x) => ({ ...x, s2: rotationScore(x.e.id, ref, type) }))
        .sort((x, y) => y.s2 - x.s2).find((x) => !used.has(x.e.id));
      if (c) { used.add(c.e.id); out.push({ exId: c.e.id, why: `${KIND_LABEL[k]} · ${c.e.pattern}` }); break; }
    }
  });
  return out.slice(0, n);
}

/* Recent workouts on Today: last 3 (or 5) finished sessions with each exercise's top set */
let recentShowAll = false, avoidOpen = false;
function entryBrief(en) {
  const ex = getEx(en.exId);
  if (ex.metric === 'intervals') { const f = fmtEntry(en, ex.metric); return `${esc(ex.name)}${f ? ` <b>${esc(f)}</b>` : ''}`; }
  const t = topWeight(en); let s = '';
  if (t) s = fmtSet(t.s, ex.metric);
  else {
    const r = Math.max(0, ...(en.sets || []).map((x) => Number(x.r) || 0));
    if (r) s = ex.metric === 'sec' ? `${r}s` : ex.metric === 'min' ? `${r} min` : ex.metric === 'rounds' ? `${r} rounds` : `×${r}`;
  }
  return `${esc(ex.name)}${s ? ` <b>${esc(s)}</b>` : ''}`;
}
function viewRecent(ref) {
  const done = db.sessions.filter((s) => !s.inProgress && s.date <= ref).sort((a, b) => b.date.localeCompare(a.date));
  let h = `<div class="top-actions"><h3 style="margin:18px 4px 6px">Recent workouts</h3>${done.length ? '<a class="small" href="#/history">See all ›</a>' : ''}</div>`;
  if (!done.length) return h + `<div class="card small muted">No workouts yet. Log one, or load your history in More → Restore from backup.</div>`;
  h += `<div class="list">`;
  done.slice(0, recentShowAll ? 5 : 3).forEach((s) => {
    const logged = s.entries.filter((e) => entryHasData(e));
    const work = logged.filter((e) => !['warmup', 'prehab', 'mobility'].includes(getEx(e.exId).role));
    const main = work.length ? work : logged;
    const brief = main.slice(0, 4).map(entryBrief).join(' · ') + (main.length > 4 ? ` · +${main.length - 4} more` : '');
    h += `<a class="row tap" href="#/session/${s.id}"><div class="grow">
      <div class="name">${fmtDate(s.date)} · ${LABEL[s.type] || s.type} <span class="muted small">· ${ago(daysBetween(s.date, ref))}</span></div>
      <div class="meta">${brief || 'No exercises logged'}</div></div><span class="chev">›</span></a>`;
  });
  h += `</div>`;
  if (done.length > 3) h += `<button class="link small" data-act="recentmore">${recentShowAll ? 'Show fewer' : 'Show last 5'}</button>`;
  return h;
}

function viewToday() {
  const ref = today(); const sug = suggestType();
  const plan = currentPlan();
  const ip = inProgress();
  let h = `<div class="sub">${fmtDate(ref, { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Today</h1>`;
  if (ip) h += `<div class="banner">Workout in progress <a href="#/session/${ip.id}">Continue ›</a></div>`;
  h += viewRecent(ref);

  // ---- Build today's workout ----
  h += `<h3>Build today's workout</h3><div class="seg">${DAY_TYPES.map((t) =>
    `<button data-act="type" data-type="${t}" class="${t === plan.type ? 'on' : ''}">${SEG_LABEL[t]}${t === sug.type ? '<span class="dot"></span>' : ''}</button>`).join('')}</div>`;
  if (sug.why) h += `<div class="sub" style="margin:0 4px 6px">● Suggested: <b>${LABEL[sug.type]}</b>. ${esc(sug.why)}</div>`;
  if (FOCUS[plan.type]) {
    h += `<div class="seg">${FOCUS[plan.type].map((f) => `<button data-act="focus" data-f="${f}" class="${(plan.focus || 'both') === f ? 'on' : ''}">${FOCUS_LABEL[f]}</button>`).join('')}</div>`;
  }
  h += `<button class="btn sec" data-act="freestyle">Freestyle: choose as I go</button>`;
  h += `<div class="sub" style="margin:0 4px 8px">Starts your warm-ups, then suggests 3 options at a time while you train.</div>`;
  if (['upper', 'lower', 'full'].includes(plan.type)) {
    h += `<div class="chips"><button class="chip ${plan.caliOnly ? 'on' : ''}" data-act="calionly">🤸 Calisthenics only</button>
      <button class="chip ${(plan.avoid || []).length ? 'on' : ''}" data-act="avoidtoggle">🩹 Sore? Avoid…${(plan.avoid || []).length ? ` (${plan.avoid.length})` : ''}</button></div>`;
  } else if (FOCUS[plan.type] || plan.type === 'cali') {
    h += `<div class="chips"><button class="chip ${(plan.avoid || []).length ? 'on' : ''}" data-act="avoidtoggle">🩹 Sore? Avoid…${(plan.avoid || []).length ? ` (${plan.avoid.length})` : ''}</button></div>`;
  }
  const regs = REGION_OF[plan.type] || [];
  const pats = [...new Set(db.exercises.filter((e) => e.active !== false && (regs.includes(e.region) || (plan.type !== 'light' && e.region === 'core')) &&
    !['warmup', 'mobility', 'prehab'].includes(e.role)).map((e) => e.pattern).filter((p) => STD_PATTERNS.has(p)))].sort();
  if (pats.length && avoidOpen) {
    h += `<div class="sub" style="margin:6px 4px 2px">Tap movements to leave out today:</div><div class="chips">${pats.map((p) =>
      `<button class="chip ${(plan.avoid || []).includes(p) ? 'on' : ''}" data-act="avoid" data-p="${esc(p)}">${(plan.avoid || []).includes(p) ? '✕ ' : ''}${esc(p)}</button>`).join('')}</div>`;
  }
  const hasLift = plan.blocks.some((b) => b.fmt !== 'warm' && b.items.length);
  h += `<div class="sub" style="margin:8px 4px 0">${hasLift ? 'Tap a name to change or remove it. ↑↓ reorders.' : 'Add exercises with ＋ Primary / ＋ Auxiliary, or let the app suggest a workout.'}</div>`;

  let letter = 0;
  // Warm-up: a simple list (names only), with ＋ Add and ✕
  const wbi = plan.blocks.findIndex((b) => b.fmt === 'warm');
  const wItems = wbi >= 0 ? plan.blocks[wbi].items : [];
  h += `<div class="top-actions" style="margin-top:14px"><h3 style="margin:0 4px">Warm-up</h3><div class="adders"><button class="link small" data-act="warmaddplan">＋ Add</button></div></div><div class="list">`;
  wItems.forEach((it, ii) => {
    h += `<div class="row warmrow"><div class="grow">${esc(getEx(it.exId).name)}</div>
      <div class="mv"><button class="ibtn" data-act="wpmv" data-ii="${ii}" data-d="-1" aria-label="Move up">↑</button><button class="ibtn" data-act="wpmv" data-ii="${ii}" data-d="1" aria-label="Move down">↓</button></div>
      <button class="ibtn" data-act="rm" data-bi="${wbi}" data-ii="${ii}" aria-label="Remove warm-up">✕</button></div>`;
  });
  if (!wItems.length) h += `<div class="row muted small">No warm-up for ${LABEL[plan.type].toLowerCase()} days yet. Tap ＋ Add.</div>`;
  h += `</div>`;
  plan.blocks.forEach((b, bi) => {
    if (b.fmt === 'warm') return; // shown above
    if (!b.items.length && b.fmt !== 'mixed') return; // hide empty suggestion blocks
    const isLift = ['skill', 'primary', 'pair', 'aux', 'mixed'].includes(b.fmt);
    const L = isLift || b.fmt === 'finisher' ? String.fromCharCode(65 + letter++) : '';
    const title = b.fmt === 'warm' ? 'Warm-up' : b.fmt === 'finisher' ? `${L} · ${b.label}` : b.fmt === 'extra' ? 'Added' : `${L} · ${blockLabel(b)}`;
    const adders = isLift && !b.pool ? (b.fmt === 'skill'
      ? `<button class="link small" data-act="blockadd" data-bi="${bi}" data-k="skill">＋ Skill</button>`
      : `<button class="link small" data-act="blockadd" data-bi="${bi}" data-k="primary">＋ Primary</button>
         <button class="link small" data-act="blockadd" data-bi="${bi}" data-k="aux">＋ Auxiliary</button>`) : '';
    h += `<div class="top-actions" style="margin-top:14px"><h3 style="margin:0 4px">${esc(title)}</h3><div class="adders">${adders}</div></div><div class="list">`;
    if (!b.items.length) h += `<div class="row muted small">Empty. Add a primary or auxiliary.</div>`;
    b.items.forEach((it, ii) => {
      const e = getEx(it.exId);
      const kindLabel = b.fmt === 'warm' ? 'Warm-up' : it.kind === 'primary' ? 'Primary' : e.role === 'skill' ? 'Skill' : e.region === 'core' ? 'Core' : 'Auxiliary';
      const tag = `<span class="badge ${it.kind === 'primary' ? 'accent' : ''}">${L ? `${L}${ii + 1} · ` : ''}${kindLabel}</span> `;
      const opts = slotOptionsHTML(plan, b, it);
      h += `<div class="row"><div class="grow">
        <div class="selwrap"><div class="name">${esc(e.name)} <span class="caret">▾</span></div><select class="exsel" data-sel="pick" data-bi="${bi}" data-ii="${ii}" aria-label="Choose exercise">${opts}</select></div>
        <div class="meta" data-act="openex" data-id="${e.id}">${tag}<span class="muted">${hist(e.id).length ? `Last: ${esc(fmtEntry(hist(e.id)[0].e, e.metric))}` : esc(e.pattern || '')} ›</span></div>
        ${it.reason && remindersOn() ? `<div class="reason">${esc(it.reason)}</div>` : ''}</div>
        <div class="mv"><button class="ibtn" data-act="pmv" data-bi="${bi}" data-ii="${ii}" data-d="-1" aria-label="Move up">↑</button>
        <button class="ibtn" data-act="pmv" data-bi="${bi}" data-ii="${ii}" data-d="1" aria-label="Move down">↓</button></div>
        <button class="ibtn" data-act="prm" data-bi="${bi}" data-ii="${ii}" aria-label="Remove from workout">✕</button></div>`;
    });
    h += `</div>`;
  });
  h += `<div class="top-actions"><button class="link" data-act="addblock">＋ Add block</button><button class="link" data-act="addplan">＋ Add any exercise</button></div>`;
  h += `<button class="btn" data-act="start">Start workout</button>`;
  const lastSame = [...db.sessions].filter((s) => s.type === plan.type && !s.inProgress).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (lastSame) h += `<button class="btn sec" data-act="repeat" data-sid="${lastSame.id}">Repeat last ${LABEL[plan.type].toLowerCase()} day (${fmtDate(lastSame.date, { day: 'numeric', month: 'short' })})</button>`;
  h += `<button class="btn sec" data-act="suggest">✨ ${hasLift ? 'Replace with a suggested workout' : 'Suggest a workout for me'}</button>`;
  if (hasLift) h += `<button class="btn sec" data-act="clearplan">Clear and start empty</button>`;

  // ---- Due this week (below; only when goals & reminders are on) ----
  if (remindersOn()) {
  const goals = db.goals.filter((g) => g.active !== false).map((g) => ({ g, st: goalStatus(g, ref) }));
  const od = overdueList(ref); const inPlan = new Set(planIds(plan));
  const addBtn = (id) => (inPlan.has(id) ? '<span class="badge ok">In plan</span>' : `<button class="ibtn" style="color:var(--blue)" data-act="dueadd" data-id="${id}">＋ Add</button>`);
  h += `<h3>Due this week</h3><div class="list">`;
  goals.forEach(({ g, st }) => {
    const pick = !st.met ? (g.exIds.find((id) => inPlan.has(id)) || g.exIds.slice().sort((a, b) => rotationScore(b, ref) - rotationScore(a, ref))[0]) : null;
    h += `<div class="row goalrow"><div class="ring ${st.met ? 'ok' : ''}">${st.met ? '✓' : `${st.count}/${st.target}`}</div>
      <div class="grow"><div class="name">${esc(g.name)}</div><div class="meta">${st.met ? 'Done this week' : 'Not done this week'} · last ${ago(st.days)}</div></div>
      ${pick ? addBtn(pick) : ''}</div>`;
  });
  od.forEach(({ e, ds }) => {
    h += `<div class="row"><div class="ring" style="width:30px;text-align:center">⏰</div>
      <div class="grow" data-act="openex" data-id="${e.id}"><div class="name">${esc(e.name)}</div><div class="meta">${ds} days since last · target every ${e.remindDays} d</div></div>${addBtn(e.id)}</div>`;
  });
  if (!goals.length && !od.length) h += `<div class="row muted">Nothing due 🎉</div>`;
  h += `</div>`;
  }
  const lb = db.settings.lastBackup;
  if (!lb || daysBetween(lb.slice(0, 10), ref) > 14) h += `<div class="card small">💾 ${lb ? `Last backup ${ago(daysBetween(lb.slice(0, 10), ref))}.` : 'No backup yet.'} Your data lives only on this phone — <a href="#/settings">back it up</a>.</div>`;
  return h;
}

function viewSession(id) {
  const s = getSession(id); if (!s) return `<div class="empty">Workout not found.</div>`;
  let h = `<div class="top-actions"><a href="#/${s.inProgress ? 'today' : 'history'}">‹ Back</a>
    ${s.estimated ? '<span class="badge warn">Imported · estimated date</span>' : ''}</div>
    <h1>${s.inProgress ? 'Workout' : esc(fmtDate(s.date))}</h1>
    ${s.inProgress && allDone(s) ? `<div class="banner">Everything's marked done <button class="link" style="color:#fff;font-weight:700;margin-left:auto" data-act="finish">Finish workout ›</button></div>` : ''}
    <div class="list"><div class="field"><label>Date</label><input type="date" data-sf="date" value="${s.date}"></div>
    <div class="field"><label>Type</label><select data-sf="type">${DAY_TYPES.map((t) => `<option value="${t}" ${t === s.type ? 'selected' : ''}>${LABEL[t]}</option>`).join('')}</select></div>
    <div class="field"><label>Notes</label><textarea class="autogrow" rows="1" data-sf="notes" placeholder="How did it feel?">${esc(s.notes)}</textarea></div></div>`;
  const warmIdx = s.entries.map((en, i) => (isWarmEntry(en) ? i : -1)).filter((i) => i >= 0);
  const warmOpen = warmIdx.filter((i) => !warmDone(s.entries[i])).length;
  if (s.warmCollapsed && warmIdx.length) {
    // finished warm-up: compact summary, tap to open again
    h += `<div class="done-card" data-act="wopen" style="margin-top:14px"><div class="done-h"><span>✓ Warm-up · ${warmIdx.length - warmOpen}/${warmIdx.length}</span><span class="link small">Open ›</span></div>
      ${warmIdx.map((i) => { const en = s.entries[i]; const me = getEx(en.exId);
        return `<div class="done-line"><b>${esc(me.name)}</b> <span class="muted">${esc(fmtEntry(en, me.metric) || (warmDone(en) ? '✓' : 'not done'))}</span></div>`; }).join('')}</div>`;
  } else {
  h += `<div class="top-actions" style="margin-top:14px"><h3 style="margin:0 4px">Warm-up${warmIdx.length ? ` · ${warmIdx.length - warmOpen}/${warmIdx.length}` : ''}</h3>
    <div class="adders">${warmOpen ? '<button class="link small" data-act="warmdone">Check all</button>' : ''}<button class="link small" data-act="warmadd">＋ Add</button>${warmIdx.length ? '<button class="link small" data-act="wcollapse">✓ Done</button>' : ''}</div></div><div class="list">`;
  warmIdx.forEach((i) => {
    const en = s.entries[i]; const ex = getEx(en.exId); const done = warmDone(en);
    const n = warmSetsOf(en); const checks = en.warmChecks || (en.done ? Array(n).fill(true) : Array(n).fill(false));
    const variants = ex.warmVariants || [];
    const variant = en.variant || lastWarm(ex.id, s.id, 'variant') || variants[0] || '';
    const ph = lastWarm(ex.id, s.id, 'reps') || ex.warmDefault || (ex.metric === 'sec' ? '20s' : 'reps');
    h += `<div class="row warmrow"><div class="grow">
        <div class="name ${done ? 'muted strike' : ''}">${esc(ex.name)}</div>
        <div class="setctl"><button data-act="wsetadd" data-ei="${i}">＋ set</button>${n > 1 ? `<button data-act="wsetrm" data-ei="${i}">− set</button>` : ''}</div>
        ${variants.length ? `<div class="mini-seg">${variants.map((v) => `<button class="${v === variant ? 'on' : ''}" data-act="wvar" data-ei="${i}" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : ''}
      </div>
      ${ex.warmWeight ? `<input class="wreps" inputmode="decimal" data-wweight="${i}" value="${esc(en.w ?? '')}" placeholder="${esc(lastWarm(ex.id, s.id, 'w') ? lastWarm(ex.id, s.id, 'w') + ' ' + db.settings.unit : db.settings.unit)}" aria-label="Weight (${db.settings.unit})"><span class="small muted">${db.settings.unit}</span>` : ''}
      ${ex.metric === 'done' ? '' : `<input class="wreps" data-wreps="${i}" value="${esc(en.reps || '')}" placeholder="${esc(ph)}" aria-label="Reps">`}
      <div class="wchecks">${checks.map((c, k) => `<input type="checkbox" data-act="wset" data-ei="${i}" data-k="${k}" ${c ? 'checked' : ''} aria-label="Set ${k + 1}">`).join('')}</div>
      <div class="mv"><button class="ibtn" data-act="wmv" data-ei="${i}" data-d="-1" aria-label="Move up">↑</button><button class="ibtn" data-act="wmv" data-ei="${i}" data-d="1" aria-label="Move down">↓</button></div>
      <button class="ibtn" data-act="warmrm" data-ei="${i}" aria-label="Remove warm-up">✕</button></div>`;
  });
  if (!warmIdx.length) h += `<div class="row muted small">No warm-up yet. Tap ＋ Add.</div>`;
  h += `</div>`;
  if (s.inProgress && LIFT_TYPES.includes(s.type)) h += `<button class="link small" data-act="warmsave" style="margin:0 4px">Save this list as my ${LABEL[s.type].toLowerCase()}-day warm-up</button>`;
  }
  const groups = sessionGroups(s); const gOf = {};
  groups.forEach((g) => { for (let i = g.start; i <= g.end; i++) gOf[i] = g; });
  s.entries.forEach((en, ei) => {
    if (isWarmEntry(en)) return; // shown in the warm-up checklist above
    const ex = getEx(en.exId); const last = hist(en.exId).find((x) => x.sid !== s.id);
    const g = gOf[ei]; const inGroup = realCount(s, g) > 1;
    const members = s.entries.slice(g.start, g.end + 1);
    if (isFin(s, ei)) { if (inGroup && ei === g.end && !members.every((m) => m.collapsed)) h += `</div>`; return; } // drawn inside the card above
    // finished group (or single exercise): show a compact summary; tap to open again
    if (members.every((m) => m.collapsed)) {
      if (ei !== g.start) return;
      const title = inGroup ? `Group ${g.label}` : esc(ex.name);
      h += `<div class="done-card" data-act="gopen" data-ei="${g.start}"><div class="done-h"><span>✓ ${title}</span><span class="link small">Open ›</span></div>
        ${members.map((m, k) => { if (isFin(s, g.start + k)) return ''; const me = getEx(m.exId); const sum = fmtEntry(m, me.metric);
          const fi = finIdx(s, g.start + k); const fm = fi >= 0 ? s.entries[fi] : null; const fsum = fm ? fmtEntry(fm, getEx(fm.exId).metric) : '';
          return `<div class="done-line">${inGroup ? `<b>${esc(me.name)}</b> ` : ''}<span class="muted">${esc(sum || 'not logged')}${fm ? ` + ${esc(getEx(fm.exId).name)} ${esc(fsum || '')}` : ''}</span></div>`; }).join('')}</div>`;
      return;
    }
    if (inGroup && ei === g.start) h += `<div class="grp"><div class="grp-h"><span>Group ${g.label} · ${realCount(s, g)} exercises</span>
      <button class="link small" data-act="gdone" data-ei="${ei}">✓ Done</button></div>`;
    let posN = 0; for (let k = g.start; k <= ei; k++) if (!isFin(s, k)) posN++;
    const pos = inGroup && g.label !== 'Warm-up' ? `<span class="badge accent">${g.label}${posN}</span> ` : '';
    const fi = finIdx(s, ei);
    h += `<div class="ex"><div class="ex-h"><div class="t" data-act="openex" data-id="${ex.id}">${pos}<b>${esc(ex.name)}</b>
      <div class="last">${last ? `Last: ${esc(fmtEntry(last.e, ex.metric))}` : ''}${last && ex.note ? '<br>' : ''}${ex.note ? esc(ex.note) : ''}</div></div>
      <button class="ibtn" data-act="mv" data-ei="${ei}" data-d="-1" aria-label="Move up">↑</button>
      <button class="ibtn" data-act="mv" data-ei="${ei}" data-d="1" aria-label="Move down">↓</button>
      <button class="ibtn" data-act="rmentry" data-ei="${ei}" aria-label="Remove">✕</button></div>`;
    if ((ex.kinds || []).length) h += kindHTML(s, ei, en, ex);
    if (ex.metric === 'done') {
      const done = (en.sets[0] || {}).done;
      h += `<div class="ex-f"><label class="check"><input type="checkbox" data-act="done" data-ei="${ei}" ${done ? 'checked' : ''}> Done</label>
        ${!inGroup ? `<button class="link" style="margin-left:auto" data-act="gdone" data-ei="${ei}">✓ Done</button>` : ''}</div>`;
    } else if (ex.metric === 'intervals') {
      const wu = en.wu || ((en.sets[0] || {}).wu) || (ex.intervalUnits || {}).work || 's';
      const ru = en.ru || ((en.sets[0] || {}).ru) || (ex.intervalUnits || {}).rest || 's';
      const uBtn = (k, u) => `<button class="unit ivu" data-act="ivunit" data-ei="${ei}" data-k="${k}">${u === 'min' ? 'min' : 's'}</button>`;
      const rc = ex.rateOn ? ' rate' : '';
      if (en.sets.length) h += `<div class="sethead iv${rc}"><span>Set</span><span>Rounds</span><span>Work ${uBtn('wu', wu)}</span><span>Rest ${uBtn('ru', ru)}</span>${ex.rateOn ? `<span>${esc(rateUnitOf(ex) || 'Rate')}</span>` : ''}<span></span></div>`;
      h += `<div class="sets">`;
      en.sets.forEach((st, si) => {
        h += `<div class="set iv${rc}"><span class="n">${si + 1}</span>
          <input inputmode="numeric" data-ei="${ei}" data-si="${si}" data-f="r" value="${st.r ?? ''}" placeholder="rounds">
          <input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="work" value="${st.work ?? ''}" placeholder="${wu === 'min' ? 'min' : 'sec'}">
          <input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="rest" value="${st.rest ?? ''}" placeholder="${ru === 'min' ? 'min' : 'sec'}">
          ${ex.rateOn ? `<input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="v" value="${st.v ?? ''}" placeholder="${esc(rateUnitOf(ex) || 'rate')}">` : ''}
          <button class="ibtn" data-act="rmset" data-ei="${ei}" data-si="${si}" aria-label="Delete set">✕</button></div>`;
      });
      h += `</div><div class="ex-f"><button class="link" data-act="addset" data-ei="${ei}">＋ Interval</button>
        ${!inGroup ? `<button class="link" style="margin-left:auto" data-act="gdone" data-ei="${ei}">✓ Done</button>` : ''}</div>`;
    } else {
      const noW = (ex.metric === 'rounds' && !ex.weighted) || ex.metric === 'min';
      const rl = ex.metric === 'sec' ? 'Sec' : ex.metric === 'min' ? 'Min' : ex.metric === 'rounds' ? 'Rounds' : 'Reps';
      if (en.raw && !en.sets.length) h += `<div class="last">Logged as: ${esc(en.raw)}</div>`;
      const rc = ex.rateOn ? ' rate' : '';
      if (en.sets.length) h += `<div class="sethead ${noW ? 'noweight' : ''}${rc}"><span>Set</span>${noW ? '' : '<span>Weight</span><span></span>'}<span>${rl}</span>${ex.rateOn ? `<span>${esc(rateUnitOf(ex) || 'Rate')}</span>` : ''}<span></span></div>`;
      h += `<div class="sets">`;
      en.sets.forEach((st, si) => {
        h += `<div class="set ${noW ? 'noweight' : ''}${rc}"><span class="n">${si + 1}</span>
          ${noW ? '' : `<input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="w" value="${st.w ?? ''}" placeholder="BW">
          <button class="unit" data-act="unit" data-ei="${ei}" data-si="${si}" style="${st.w == null || st.w === '' || Number(st.w) === 0 ? 'visibility:hidden' : ''}">${st.u || db.settings.unit}</button>`}
          <input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="r" value="${st.r ?? ''}" placeholder="${rl.toLowerCase()}">
          ${ex.rateOn ? `<input inputmode="decimal" data-ei="${ei}" data-si="${si}" data-f="v" value="${st.v ?? ''}" placeholder="${esc(rateUnitOf(ex) || 'rate')}">` : ''}
          <button class="ibtn" data-act="rmset" data-ei="${ei}" data-si="${si}" aria-label="Delete set">✕</button></div>`;
      });
      h += `</div>`;
      if (fi >= 0) h += finisherHTML(s, fi, en.sets.length);
      h += `<div class="ex-f"><button class="link" data-act="addset" data-ei="${ei}">＋ Set</button>
        ${fi >= 0 ? `<button class="link small" data-act="addset" data-ei="${fi}">＋ ${esc(getEx(s.entries[fi].exId).name)} set</button>`
          : s.inProgress ? `<button class="link small" data-act="finisher" data-ei="${ei}">＋ Finisher</button>` : ''}
        ${!en.sets.length && last && (last.e.sets || []).length ? `<button class="link" data-act="copylast" data-ei="${ei}">Copy last time</button>` : ''}
        ${!inGroup ? `<button class="link" style="margin-left:auto" data-act="gdone" data-ei="${ei}">✓ Done</button>` : ''}</div>`;
    }
    h += `<div class="ex-f"><textarea class="autogrow" rows="1" data-ei="${ei}" data-f="note" placeholder="Note">${esc(en.note)}</textarea>
      ${ei > 0 ? `<button class="link small nowrap" data-act="link" data-ei="${ei}">${ei > g.start ? 'Ungroup' : '🔗 Group with above'}</button>` : ''}</div></div>`;
    if (inGroup && ei === g.end) h += `</div>`;
  });
  if (s.inProgress) {
    const nx = nextSuggestions(s);
    h += `<h3>＋ Add an exercise</h3><div class="sub" style="margin:0 4px 6px">Suggestions for what's next, or search the full list.</div><div class="list">${nx.map((x) => `<div class="row tap" data-act="addnext" data-id="${x.exId}">
      <div class="grow"><div class="name">${esc(getEx(x.exId).name)}</div><div class="meta">${esc(x.why)}</div></div>
      <span class="badge accent">＋ Add</span></div>`).join('')}
      <div class="row tap" data-act="addentry"><div class="grow name" style="color:var(--blue)">🔍 Search all exercises…</div><span class="chev">›</span></div></div>`;
  } else h += `<button class="link" data-act="addentry">＋ Add exercise</button>`;
  if (s.inProgress) h += `<button class="btn" data-act="finish">Finish workout</button>`;
  h += `<button class="btn danger" data-act="delsession">Delete workout</button>`;
  return h;
}

function viewHistory() {
  const ss = [...db.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.inProgress ? 1 : 0));
  let h = `<h1>History</h1><div class="sub">${ss.length} workouts</div>`;
  if (!ss.length) return h + `<div class="empty">No workouts yet.</div>`;
  let month = '';
  ss.forEach((s) => {
    const m = fmtDate(s.date, { month: 'long', year: 'numeric' });
    if (m !== month) { if (month) h += `</div>`; month = m; h += `<h3>${m}</h3><div class="list">`; }
    // only the work itself: no warm-ups or stretches (a day of only mobility still lists what was done)
    const work = s.entries.filter((en) => !isWarmEntry(en));
    const lifts = work.filter((en) => !isWarmCat(getEx(en.exId)));
    const names = (lifts.length ? lifts : work).map((en) => getEx(en.exId).name + (en.kind ? ` (${en.kind})` : ''));
    h += `<a class="row tap" href="#/session/${s.id}"><div class="grow"><div class="name">${fmtDate(s.date)} · ${LABEL[s.type] || s.type}
      ${s.inProgress ? '<span class="badge accent">In progress</span>' : ''}${s.estimated ? ' <span class="badge">est.</span>' : ''}</div>
      <div class="meta">${esc(names.slice(0, 5).join(', '))}${names.length > 5 ? '…' : ''}</div></div><span class="chev">›</span></a>`;
  });
  return h + `</div>`;
}

let exFilter = { q: '', region: 'all', review: false };
/* Warm-up & stretching = warm-ups, stretches/mobility and prehab, whatever body region */
const isWarmCat = (e) => ['warmup', 'mobility', 'prehab'].includes(e.role) || (e.warmupFor || []).length > 0;
const WARM_SUBS = [['Warm-ups', (e) => e.role === 'warmup' || ((e.warmupFor || []).length > 0 && e.role !== 'mobility')],
  ['Stretching & mobility', (e) => e.role === 'mobility'], ['Prehab / joint health', (e) => e.role === 'prehab' && !(e.warmupFor || []).length]];
const EX_CATS = [['all', 'All'], ['warm', 'Warm-up & stretching'], ['upper', 'Upper'], ['lower', 'Lower'], ['core', 'Core'], ['cardio', 'Cardio']];
function viewExercises() {
  const ref = today(); const q = exFilter.q.toLowerCase();
  if (exFilter.region === 'mobility') exFilter.region = 'warm';
  const unreviewed = db.exercises.filter((e) => !e.reviewed).length;
  let h = `<div class="top-actions"><h1>Exercises</h1><button class="link" data-act="newex">＋ New</button></div>
    <input type="search" id="exq" placeholder="Search (English or Polish)" value="${esc(exFilter.q)}">
    <div class="chips" style="margin-top:8px">${EX_CATS.map(([k, l]) =>
      `<button class="chip ${exFilter.region === k ? 'on' : ''}" data-act="exregion" data-r="${k}">${l}</button>`).join('')}
      <button class="chip ${exFilter.cali ? 'on' : ''}" data-act="excali">🤸 Calisthenics</button>
      <button class="chip ${exFilter.review ? 'on' : ''}" data-act="exreview">Needs review (${unreviewed})</button></div>`;
  const list = db.exercises.filter((e) => (!exFilter.review || !e.reviewed) && (!exFilter.cali || isCali(e)) &&
    (!q || e.name.toLowerCase().includes(q) || (e.pl || '').toLowerCase().includes(q) || (e.pattern || '').includes(q)));
  const row = (e) => {
    const ds = daysSince(e.id, ref);
    return `<a class="row tap" href="#/exercise/${e.id}"><div class="grow"><div class="name">${esc(e.name)}${e.active === false ? ' <span class="badge">archived</span>' : ''}</div>
      <div class="meta">${esc(e.pattern || '')}${e.remindDays ? ` · every ${e.remindDays} d` : ''}${isTracked(e) ? ` · ${ago(ds)}` : ''}</div></div><span class="chev">›</span></a>`;
  };
  const section = (title, items) => {
    if (!items.length) return '';
    return `<h3>${title} (${items.length})</h3><div class="list">${items.sort((a, b) => a.name.localeCompare(b.name)).map(row).join('')}</div>`;
  };
  let shown = 0;
  if (exFilter.region === 'all' || exFilter.region === 'warm') {
    const w = list.filter(isWarmCat); const used = new Set();
    WARM_SUBS.forEach(([title, f]) => {
      const items = w.filter((e) => !used.has(e.id) && f(e)); items.forEach((e) => used.add(e.id));
      h += section(`Warm-up & stretching · ${title}`, items); shown += items.length;
    });
  }
  REGIONS.filter((r) => r !== 'mobility').forEach((r) => {
    if (exFilter.region !== 'all' && exFilter.region !== r) return;
    const inR = list.filter((e) => e.region === r && !isWarmCat(e));
    ['primary', 'power', 'auxiliary', 'skill', 'conditioning'].forEach((role) => {
      const items = inR.filter((e) => e.role === role); h += section(`${LABEL[r]} · ${LABEL[role]}`, items); shown += items.length;
    });
  });
  if (!shown) h += `<div class="empty">No matches.</div>`;
  return h;
}

function chartSVG(points, unit) {
  if (points.length < 2) return '';
  const W = 340, H = 160, L = 34, R = 10, T = 10, B = 22;
  const ys = points.map((p) => p.y); let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const t0 = parseD(points[0].x).getTime(), t1 = parseD(points[points.length - 1].x).getTime() || t0 + 1;
  const X = (d) => L + ((parseD(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  return `<div class="card chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Progress chart">
    ${ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="axis" x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${round1(v)}</text>`).join('')}
    <path class="line" d="${path}"/>${points.map((p) => `<circle class="pt" cx="${X(p.x)}" cy="${Y(p.y)}" r="3"/>`).join('')}
    <text class="axis" x="${L}" y="${H - 6}">${fmtDate(points[0].x, { day: 'numeric', month: 'short' })}</text>
    <text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${fmtDate(points[points.length - 1].x, { day: 'numeric', month: 'short' })}</text>
    <text class="axis" x="${L}" y="9">${esc(unit)}</text></svg></div>`;
}

function viewExercise(id) {
  const e = exMap()[id]; if (!e) return `<div class="empty">Exercise not found.</div>`;
  const h0 = hist(id); const unit = db.settings.unit; const ref = today();
  let h = `<div class="top-actions"><a href="javascript:history.back()">‹ Back</a><a href="#/edit/${e.id}">Edit</a></div>
    <h1 style="font-size:26px">${esc(e.name)}</h1>${e.pl ? `<div class="sub">🇵🇱 ${esc(e.pl)}</div>` : ''}`;
  if (h0.length) {
    const L0 = h0[0];
    const sets = (L0.e.sets || []).filter((x) => x.done || x.r != null || (x.w != null && x.w !== ''));
    h += `<h3>Last time · ${fmtDate(L0.date)}</h3><div class="card">
      ${sets.length ? sets.map((x, i) => `<div class="lastset"><span class="muted">Set ${i + 1}</span><b>${esc(fmtSet(x, e.metric))}</b></div>`).join('')
        : `<div><b>${esc(fmtEntry(L0.e, e.metric) || '✓')}</b></div>`}
      ${L0.e.note ? `<div class="small muted" style="margin-top:6px">“${esc(L0.e.note)}”</div>` : ''}</div>`;
  }
  if (e.note) h += `<div class="card small">${esc(e.note)}</div>`;
  // stats
  const weighted = h0.map((x) => ({ x: x.date, t: topWeight(x.e) })).filter((p) => p.t).reverse();
  const best = weighted.reduce((b, p) => (!b || p.t.kg > b.t.kg ? p : b), null);
  h += `<div class="stat"><div><b>${h0.length}</b><span>times logged</span></div><div><b>${ago(daysSince(id, ref))}</b><span>last done</span></div>
    ${best ? `<div><b>${round1(convert(best.t.kg, 'kg', unit))} ${unit}</b><span>best top set</span></div>` : ''}</div>`;
  if (weighted.length >= 2) {
    h += `<h3>Top set weight</h3>` + chartSVG(weighted.map((p) => ({ x: p.x, y: round1(convert(p.t.kg, 'kg', unit)) })), unit);
  } else if (['reps', 'sec', 'min'].includes(e.metric)) {
    const pts = h0.map((x) => ({ x: x.date, y: Math.max(0, ...(x.e.sets || []).map((s) => Number(s.r) || 0)) })).filter((p) => p.y > 0).reverse();
    const unitName = { sec: ['seconds', 'sec'], min: ['minutes', 'min'], reps: ['reps', 'reps'] }[e.metric];
    if (pts.length >= 2) h += `<h3>Best set (${unitName[0]})</h3>` + chartSVG(pts, unitName[1]);
  }
  h += `<h3>History</h3><div class="list">`;
  if (!h0.length) h += `<div class="row muted">Not logged yet.</div>`;
  h0.forEach((x) => {
    h += `<a class="row tap" href="#/session/${x.sid}"><div class="grow"><div class="name">${fmtDate(x.date)}${x.s.estimated ? ' <span class="badge">est.</span>' : ''}</div>
      <div class="meta">${esc(fmtEntry(x.e, e.metric))}${x.e.note ? ' — ' + esc(x.e.note) : ''}</div></div><span class="chev">›</span></a>`;
  });
  h += `</div><div class="sub" style="margin:14px 4px">${LABEL[e.role] || e.role} · ${LABEL[e.region]} · ${esc(e.pattern || '')}${isCali(e) ? ' · 🤸 calisthenics' : ''} · <a href="#/edit/${e.id}">Edit</a></div>`;
  return h;
}
function _unused_viewExerciseTail() {
  return h + `</div>`;
}

function viewEdit(id) {
  const isNew = id === 'new';
  const e = isNew ? { id: '', name: decodeURIComponent((location.hash.split('?name=')[1] || '')), pl: '', region: 'upper', role: 'auxiliary',
    pattern: '', metric: 'reps', remindDays: null, warmupFor: [], dayTypes: ['upper'], note: '', active: true, reviewed: true } : exMap()[id];
  if (!e) return `<div class="empty">Not found.</div>`;
  const opt = (arr, v, lab) => arr.map((x) => `<option value="${x}" ${x === v ? 'selected' : ''}>${lab ? lab(x) : x}</option>`).join('');
  const boxes = (name, vals) => `<div class="opts">${DAY_TYPES.map((t) => `<label><input type="checkbox" name="${name}" value="${t}" ${vals.includes(t) ? 'checked' : ''}>${LABEL[t]}</label>`).join('')}</div>`;
  const patterns = [...STD_PATTERNS].sort();
  return `<div class="top-actions"><a href="javascript:history.back()">Cancel</a></div><h1>${isNew ? 'New exercise' : 'Edit exercise'}</h1>
  <form id="exform"><div class="list">
    <div class="field"><label>Name</label><textarea name="name" required class="autogrow oneline" rows="1" autocomplete="off" autocorrect="on">${esc(e.name)}</textarea></div>
    <div class="field"><label>Polish name</label><textarea name="pl" class="autogrow oneline" rows="1" autocomplete="off" autocorrect="on" lang="pl">${esc(e.pl)}</textarea></div>
    <div class="field"><label>Body region</label><select name="region" onchange="if (this.value === 'cardio') { const m = this.form.metric; if (m && ['reps', 'done'].includes(m.value)) m.value = 'min'; }">${opt(REGIONS, e.region, (x) => LABEL[x])}</select></div>
    <div class="field"><label>Role</label><select name="role">${opt(ROLES, e.role, (x) => LABEL[x])}</select></div>
    <div class="field"><label>Movement pattern</label><textarea name="pattern" class="autogrow oneline" rows="1" autocomplete="off" autocorrect="on">${esc(e.pattern)}</textarea>
      <div class="chips" style="margin-top:6px">${patterns.map((p) => `<button type="button" class="chip small" data-act="pickpattern" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>
    <div class="field"><label class="check" style="color:var(--text)"><input type="checkbox" name="rateOn" ${e.rateOn ? 'checked' : ''} onchange="document.getElementById('rateunit').hidden = !this.checked"> Track speed / rate</label>
      <div id="rateunit" ${e.rateOn ? '' : 'hidden'}><input name="rateUnit" value="${esc(e.rateUnit || '')}" placeholder="Unit, e.g. km/h, mph, rpm, W" autocomplete="off"></div></div>
    <div class="field"><label class="check" style="color:var(--text)"><input type="checkbox" name="kindOn" ${(e.kinds || []).length ? 'checked' : ''} onchange="document.getElementById('kinds').hidden = !this.checked"> Choose a type each time</label>
      <div id="kinds" ${(e.kinds || []).length ? '' : 'hidden'}><textarea name="kinds" class="autogrow" rows="2" placeholder="One per line, e.g. Running, Assault bike, Row" autocomplete="off" autocorrect="on">${esc((e.kinds || []).join('\n'))}</textarea></div></div>
    <div class="field"><label>Measured in</label><select name="metric">${opt(Object.keys(METRICS), e.metric, (x) => METRICS[x])}</select></div>
  </div><div class="list">
    <div class="field"><label>Remind me if not done in (days) — leave blank for no reminder</label><input name="remindDays" inputmode="numeric" value="${e.remindDays || ''}"></div>
    <div class="field"><label class="check" style="color:var(--text)"><input type="checkbox" name="isWarm" ${(e.warmupFor || []).length ? 'checked' : ''}
        onchange="document.getElementById('warmdays').hidden = !this.checked"> Use as a warm-up</label>
      <div id="warmdays" ${(e.warmupFor || []).length ? '' : 'hidden'}><label>Show in the warm-up on</label>${boxes('warmupFor', e.warmupFor || [])}</div></div>
    <div class="field"><label>Can be suggested on</label>${boxes('dayTypes', e.dayTypes || [])}</div>
    <div class="field"><label>Notes / cues</label><textarea name="note" class="autogrow" rows="2" autocomplete="off">${esc(e.note)}</textarea></div>
    <div class="field"><label class="check" style="color:var(--text)"><input type="checkbox" name="active" ${e.active !== false ? 'checked' : ''}> Active (uncheck to archive)</label>
      <label class="check" style="color:var(--text)"><input type="checkbox" name="cali" ${isCali(e) ? 'checked' : ''}> 🤸 Calisthenics</label>
      <label class="check" style="color:var(--text)"><input type="checkbox" name="reviewed" ${e.reviewed ? 'checked' : ''}> Reviewed</label></div>
  </div>
  <button class="btn" type="submit">Save</button></form>
  ${!isNew && !hist(id).length ? `<button class="btn danger" data-act="delex" data-id="${id}">Delete exercise</button>` : ''}`;
}

let goalEdit = null;
function viewGoals() {
  const ref = today();
  let h = `<div class="top-actions"><h1>Goals</h1><button class="link" data-act="newgoal">＋ New goal</button></div>
    <div class="sub">Weekly goals reset every Monday. Any listed exercise counts toward a goal.</div><h3>Weekly goals</h3><div class="list">`;
  db.goals.forEach((g) => {
    const st = goalStatus(g, ref);
    h += `<a class="row tap goalrow" href="#/goal/${g.id}"><div class="ring ${st.met ? 'ok' : ''}">${st.met ? '✓' : `${st.count}/${st.target}`}</div>
      <div class="grow"><div class="name">${esc(g.name)}${g.active === false ? ' <span class="badge">paused</span>' : ''}</div>
      <div class="meta">${g.target}× per week · last ${ago(st.days)} · ${esc(g.exIds.map((x) => getEx(x).name).join(', '))}</div></div><span class="chev">›</span></a>`;
  });
  if (!db.goals.length) h += `<div class="row muted">No goals yet.</div>`;
  h += `</div><h3>Exercise reminders</h3><div class="sub" style="margin:0 4px 6px">Set “Remind me if not done in…” on any exercise (Edit).</div><div class="list">`;
  const rem = db.exercises.filter((e) => e.remindDays && e.active !== false).map((e) => ({ e, ds: daysSince(e.id, ref) }))
    .sort((a, b) => (b.ds ?? -1) / b.e.remindDays - (a.ds ?? -1) / a.e.remindDays);
  rem.forEach(({ e, ds }) => {
    const over = ds != null && ds > e.remindDays;
    h += `<a class="row tap" href="#/exercise/${e.id}"><div class="grow"><div class="name">${esc(e.name)}</div>
      <div class="meta">every ${e.remindDays} d · last ${ago(ds)}</div></div>${over ? '<span class="badge accent">Overdue</span>' : ds == null ? '<span class="badge">Never</span>' : '<span class="badge ok">OK</span>'}</a>`;
  });
  return h + `</div>`;
}
function viewGoal(id) {
  if (!goalEdit || goalEdit.id !== id) {
    const g = id === 'new' ? { id: 'g_' + uid(), name: '', target: 1, exIds: [], active: true, isNew: true } : db.goals.find((x) => x.id === id);
    if (!g) return `<div class="empty">Goal not found.</div>`;
    goalEdit = JSON.parse(JSON.stringify(g));
  }
  const g = goalEdit;
  return `<div class="top-actions"><a href="#/goals" data-act="cancelgoal">Cancel</a></div><h1>${g.isNew ? 'New goal' : 'Edit goal'}</h1>
  <div class="list"><div class="field"><label>Name</label><textarea id="gname" class="autogrow oneline" rows="1" autocomplete="off" autocorrect="on" placeholder="e.g. Sprints">${esc(g.name)}</textarea></div>
  <div class="field"><label>Times per week</label><input id="gtarget" inputmode="numeric" value="${g.target}"></div>
  <div class="field"><label class="check" style="color:var(--text)"><input type="checkbox" id="gactive" ${g.active !== false ? 'checked' : ''}> Active</label></div></div>
  <h3>Exercises that count</h3><div class="list">${g.exIds.map((x, i) => `<div class="row"><div class="grow name">${esc(getEx(x).name)}</div><button class="ibtn" data-act="grm" data-i="${i}">✕</button></div>`).join('') || '<div class="row muted">None yet</div>'}</div>
  <button class="link" data-act="gadd">＋ Add exercise</button>
  <button class="btn" data-act="gsave">Save goal</button>${g.isNew ? '' : `<button class="btn danger" data-act="gdel">Delete goal</button>`}`;
}

function viewSettings() {
  const lb = db.settings.lastBackup;
  return `<h1>More</h1><h3>Goals & reminders</h3><div class="list"><div class="row tap" data-act="remtoggle"><div class="grow"><div class="name">Show goals & reminders</div>
    <div class="meta">${remindersOn() ? 'On: Due list, Goals tab, and goal/reminder nudges in suggestions' : 'Off: your goal and reminder settings are saved, just hidden'}</div></div>
    <span class="badge ${remindersOn() ? 'ok' : ''}">${remindersOn() ? 'On' : 'Off'}</span></div></div>
  <h3>Units</h3><div class="seg">${['kg', 'lb'].map((u) => `<button data-act="unitpref" data-u="${u}" class="${db.settings.unit === u ? 'on' : ''}">${u}</button>`).join('')}</div>
  <div class="sub" style="margin:0 4px">Default for new sets and charts. Each set can still be switched between kg and lb.</div>
  <h3>Backup</h3><div class="list">
    <div class="row tap" data-act="export"><div class="grow"><div class="name">Export backup</div><div class="meta">${lb ? 'Last: ' + fmtDate(lb.slice(0, 10)) : 'Never backed up'} · save to Files / iCloud Drive</div></div><span class="chev">›</span></div>
    <label class="row tap"><div class="grow"><div class="name">Restore from backup</div><div class="meta">Replaces everything on this phone</div></div><input type="file" id="importfile" accept="application/json,.json" hidden><span class="chev">›</span></label>
  </div>
  <h3>Install on iPhone</h3><div class="card small">Open this page in <b>Safari</b> → tap <b>Share</b> → <b>Add to Home Screen</b>. It then opens full-screen and works offline at the gym. Keep using the home-screen icon (not a Safari tab) so iOS keeps your data.</div>
  <h3>Data</h3><div class="list"><div class="row"><div class="grow">${db.exercises.length} exercises · ${db.sessions.length} workouts</div></div>
  <div class="row tap" data-act="reset"><div class="grow" style="color:#ff3b30">Reset to original imported data</div></div></div>
  <div class="sub" style="text-align:center;margin-top:16px">Forma ${APP_VERSION} · <span id="persist"></span></div>`;
}

/* ---------------- exercise picker sheet ---------------- */
let pickCb = null, pickQ = '', pickCat = 'all', pickCtx = null;
const PICK_CATS = [['suggested', 'Suggested'], ['primary', 'Primary'], ['auxiliary', 'Auxiliary'], ['skill', 'Skill'],
  ['core', 'Core'], ['cardio', 'Cardio'], ['mobility', 'Warm-up & stretching'], ['all', 'All'], ['similar', 'Similar']];
/* ctx (optional): { type: day type, exclude: [exercise ids already chosen] } */
function openPicker(cb, ctx) { pickCb = cb; pickQ = ''; pickCtx = ctx || null; pickCat = (ctx && ctx.cat) || (ctx && ctx.type ? 'suggested' : 'all'); renderPicker(); }
function closePicker() { const el = document.getElementById('sheet'); el.hidden = true; el.innerHTML = ''; pickCb = null; }
function pickerList() {
  const ref = today(); const q = pickQ.trim().toLowerCase(); const type = pickCtx && pickCtx.type;
  const excl = new Set((pickCtx && pickCtx.exclude) || []);
  let list = db.exercises.filter((e) => e.active !== false && !excl.has(e.id));
  if (q) return list.filter((e) => e.name.toLowerCase().includes(q) || (e.pl || '').toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  const score = (e) => (type ? rotationScore(e.id, ref, type) : 0);
  if (pickCat === 'similar' && pickCtx && pickCtx.similarTo) {
    // finishers: same movement pattern first, then the same side (knee/hip, push/pull), same body region only
    const b = getEx(pickCtx.similarTo);
    // lighter work first (primaries last); the finisher he used last time with this exercise goes on top
    const sim = (e) => (e.pattern && e.pattern === b.pattern ? 2 : 0) + (sideOf(e) !== 'other' && sideOf(e) === sideOf(b) ? 1 : 0)
      + (e.role !== 'primary' ? 1 : 0) + ((b.finishers || []).includes(e.id) ? 10 - b.finishers.indexOf(e.id) : 0);
    return list.filter((e) => e.id !== b.id && e.region === b.region && e.role !== 'warmup' && !isWarmCat(e) && sim(e) > 0)
      .sort((x, y) => sim(y) - sim(x) || score(y) - score(x) || x.name.localeCompare(y.name));
  }
  if (pickCat === 'suggested' && type) {
    const plan = { type, focus: 'both', avoid: [], skip: [...excl], blocks: [] };
    const kinds = type === 'cardio' ? ['conditioning', 'coremob'] : type === 'light' ? ['mobility', 'core'] : ['primary', 'skill', 'pairaux', 'aux', 'core'];
    const seen = new Set(); const out = [];
    kinds.forEach((k) => candidates(plan, k, 'any', ref).slice(0, 4).forEach((c) => { if (!seen.has(c.e.id)) { seen.add(c.e.id); out.push(c.e); } }));
    return out;
  }
  const f = {
    primary: (e) => e.role === 'primary' || (e.role === 'power' && e.pattern === 'olympic'),
    auxiliary: (e) => ['auxiliary', 'power'].includes(e.role) && !['core', 'cardio'].includes(e.region) && !(e.role === 'power' && e.pattern === 'olympic'),
    skill: (e) => e.role === 'skill',
    core: (e) => e.region === 'core',
    cardio: (e) => e.region === 'cardio',
    mobility: (e) => isWarmCat(e),
    all: () => true
  }[pickCat] || (() => true);
  list = list.filter(f);
  if (type && pickCat !== 'all' && pickCat !== 'mobility') list = list.filter((e) => fitsDay(e, type));
  return list.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
function renderPicker(keepFocus) {
  const el = document.getElementById('sheet');
  const list = pickerList();
  const cats = PICK_CATS.filter(([k]) => (k !== 'suggested' || (pickCtx && pickCtx.type)) && (k !== 'similar' || (pickCtx && pickCtx.similarTo)));
  if (pickCtx && pickCtx.similarTo) cats.unshift(cats.pop()); // Similar first when picking a finisher
  const body = `${pickQ ? '' : `<div class="chips">${cats.map(([k, l]) => `<button class="chip ${pickCat === k ? 'on' : ''}" data-act="pcat" data-c="${k}">${l}</button>`).join('')}</div>`}
    <div class="list">${list.slice(0, 150).map((e) => `<div class="row tap" data-pick="${e.id}"><div class="grow"><div class="name">${esc(e.name)}${dueBadge(e.id)}</div>
    <div class="meta">${LABEL[e.role] || e.role} · ${esc(e.pattern || LABEL[e.region])}</div></div></div>`).join('') || '<div class="row muted">Nothing here.</div>'}</div>
    ${pickQ ? `<button class="btn sec" data-act="pnew">Create “${esc(pickQ)}”</button>` : ''}`;
  if (keepFocus && el.querySelector('.pb')) { el.querySelector('.pb').innerHTML = body; return; }
  el.innerHTML = `<div class="panel"><div class="ph"><input type="search" id="pq" placeholder="Search exercises" value="${esc(pickQ)}"><button class="link" data-act="pclose">Close</button></div><div class="pb">${body}</div></div>`;
  el.hidden = false;
}

/* ---------------- router ---------------- */
const oneLine = (v) => String(v || '').replace(/\s*\n\s*/g, ' ').trim();
/* The standard movement patterns (from the built-in exercise bank), never text typed for one exercise */
const STD_PATTERNS = new Set((window.SEED.exercises || []).map((e) => e.pattern).filter(Boolean));
/* Text boxes that grow with their content */
function autogrow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; }
function autogrowAll() { document.querySelectorAll('textarea.autogrow').forEach(autogrow); }
function render() {
  const hash = location.hash || '#/today';
  const [path, query] = hash.slice(2).split('?');
  const [view, arg] = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  let html;
  switch (view) {
    case 'session': html = viewSession(arg); break;
    case 'history': html = viewHistory(); break;
    case 'exercises': html = viewExercises(); break;
    case 'exercise': html = viewExercise(arg); break;
    case 'edit': html = viewEdit(arg); break;
    case 'goals': html = viewGoals(); break;
    case 'goal': html = viewGoal(arg); break;
    case 'settings': html = viewSettings(); break;
    default: html = viewToday(params);
  }
  $app.innerHTML = html;
  autogrowAll();
  const tab = { session: 'history', exercise: 'exercises', edit: 'exercises', goal: 'goals' }[view] || view || 'today';
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  const gt = document.querySelector('#tabs a[data-tab=goals]'); if (gt) gt.hidden = !remindersOn();
  if (view === 'settings' && navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then((p) => { const el = document.getElementById('persist'); if (el) el.textContent = p ? 'storage: persistent' : 'storage: standard'; });
  }
}
let lastView = '';
window.addEventListener('hashchange', () => {
  const v = (location.hash.slice(2).split('/')[0]) || 'today';
  if (v !== lastView) window.scrollTo(0, 0);
  lastView = v; render();
});

/* ---------------- events ---------------- */
function rerenderKeepScroll() { const y = window.scrollY; render(); window.scrollTo(0, y); }
function currentSession() { const m = location.hash.match(/^#\/session\/([^/?]+)/); return m ? getSession(m[1]) : null; }

document.addEventListener('click', async (ev) => {
  const pick = ev.target.closest('[data-pick]');
  if (pick && pickCb) { const cb = pickCb; closePicker(); cb(pick.dataset.pick); return; }
  const t = ev.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act; const s = currentSession();
  const ei = t.dataset.ei != null ? Number(t.dataset.ei) : null;
  switch (a) {
    case 'type': rebuildPlan({ type: t.dataset.type }); rerenderKeepScroll(); break;
    case 'focus': rebuildPlan({ focus: t.dataset.f }); rerenderKeepScroll(); break;
    case 'calionly': rebuildPlan({ caliOnly: !db.plan.caliOnly }); rerenderKeepScroll(); break;
    case 'avoid': {
      const p = t.dataset.p; const av = new Set(db.plan.avoid || []);
      av.has(p) ? av.delete(p) : av.add(p); rebuildPlan({ avoid: [...av] }); rerenderKeepScroll(); break;
    }
    case 'suggest': { const p = db.plan; db.plan = buildPlan(p.type, { focus: p.focus, avoid: p.avoid, caliOnly: p.caliOnly }); save(); rerenderKeepScroll(); toast('Suggested workout filled in'); break; }
    case 'clearplan': { const p = db.plan; db.plan = emptyPlan(p.type, { focus: p.focus, avoid: p.avoid, caliOnly: p.caliOnly }); save(); rerenderKeepScroll(); break; }
    case 'blockadd': pickIntoBlock(Number(t.dataset.bi), t.dataset.k); break;
    case 'warmaddplan': openPicker((id) => {
      let wb = db.plan.blocks.find((b) => b.fmt === 'warm');
      if (!wb) { wb = { fmt: 'warm', label: 'Warm-up', items: [] }; db.plan.blocks.unshift(wb); }
      wb.items.push({ exId: id, kind: 'warm', reason: '' }); save(); rerenderKeepScroll();
    }, { type: db.plan.type, exclude: planIds(db.plan), cat: 'mobility' }); break;
    case 'addblock': addBlock(); rerenderKeepScroll(); break;
    case 'swap': swapItem(Number(t.dataset.bi), Number(t.dataset.ii)); rerenderKeepScroll(); break;
    case 'rm': removePlanItem(Number(t.dataset.bi), Number(t.dataset.ii)); rerenderKeepScroll(); break;
    case 'openex': go('#/exercise/' + t.dataset.id); break;
    case 'dueadd': addToPlan(t.dataset.id); rerenderKeepScroll(); toast("Added to today's workout"); break;
    case 'recentmore': recentShowAll = !recentShowAll; rerenderKeepScroll(); break;
    case 'prm': removePlanItem(Number(t.dataset.bi), Number(t.dataset.ii)); rerenderKeepScroll(); toast('Removed'); break;
    case 'pmv': moveItem(Number(t.dataset.bi), Number(t.dataset.ii), Number(t.dataset.d)); rerenderKeepScroll(); break;
    case 'addplan': openPicker((id) => { addToPlan(id); rerenderKeepScroll(); }, { type: db.plan.type, exclude: planIds(db.plan) }); break;
    case 'freestyle': {
      if (inProgress() && !confirm('A workout is already in progress. Start a new one anyway?')) return;
      const t = db.plan.type;
      // use the warm-up list as shown (and edited) on the Today screen
      const wb = db.plan.blocks.find((x) => x.fmt === 'warm');
      const warm = (wb ? wb.items.map((i) => i.exId) : warmupsFor(t).map((e) => e.id)).map((id) => ({ exId: id, warm: true }));
      const ses = newSession(t, warm); ses.freestyle = true; save(); go('#/session/' + ses.id); break;
    }
    case 'avoidtoggle': avoidOpen = !avoidOpen; rerenderKeepScroll(); break;
    case 'start': {
      if (inProgress() && !confirm('A workout is already in progress. Start a new one anyway?')) return;
      const entries = []; let letter = 0;
      db.plan.blocks.forEach((b) => {
        if (!b.items.length) return;
        const L = ['skill', 'primary', 'pair', 'aux', 'mixed', 'finisher'].includes(b.fmt) ? String.fromCharCode(65 + letter++) : '';
        b.items.forEach((it, ii) => entries.push({ exId: it.exId, block: L ? `${L}${ii + 1}` : '', warm: b.fmt === 'warm' }));
      });
      const ses = newSession(db.plan.type, entries); go('#/session/' + ses.id); break;
    }
    case 'repeat': {
      const src = getSession(t.dataset.sid); const seen = new Set();
      const list = src.entries.filter((e) => !seen.has(e.exId) && seen.add(e.exId)).map((e) => ({ exId: e.exId, block: e.block || '' }));
      const ses = newSession(src.type, list); go('#/session/' + ses.id); break;
    }
    case 'blank': { const ses = newSession(db.plan ? db.plan.type : 'upper', []); go('#/session/' + ses.id); break; }
    case 'addset': {
      const en = s.entries[ei]; const prev = en.sets[en.sets.length - 1];
      const lastSets = lastSetsFor(en.exId, s.id); const ref = lastSets[en.sets.length] || lastSets[lastSets.length - 1];
      const ex = getEx(en.exId);
      if (ex.metric === 'intervals') {
        const ivRef = (ref && (hasIv(ref) ? ref : null)) || null;
        const b = prev || ivRef || ex.intervalDefault || {};
        const u = ex.intervalUnits || {};
        en.sets.push({ r: b.r ?? null, work: b.work ?? null, rest: b.rest ?? null, v: b.v ?? null, vu: b.vu || rateUnitOf(ex),
          wu: en.wu || (prev && prev.wu) || (ivRef && ivRef.wu) || u.work || 's', ru: en.ru || (prev && prev.ru) || (ivRef && ivRef.ru) || u.rest || 's' });
        save(); rerenderKeepScroll(); break;
      }
      const base = prev || ref || {};
      en.sets.push({ w: base.w ?? null, u: base.u || defaultUnit(en.exId), r: base.r ?? null, ...(ex.rateOn ? { v: base.v ?? null, vu: base.vu || rateUnitOf(ex) } : {}) });
      save(); rerenderKeepScroll(); break;
    }
    case 'copylast': {
      const en = s.entries[ei]; en.sets = lastSetsFor(en.exId, s.id).filter((x) => !x.done).map((x) => (hasIv(x)
        ? { r: x.r ?? null, work: x.work, rest: x.rest ?? null, wu: x.wu || 's', ru: x.ru || 's', v: x.v ?? null, vu: x.vu }
        : { w: x.w ?? null, u: x.u || defaultUnit(en.exId), r: x.r ?? null, v: x.v ?? null, vu: x.vu }));
      save(); rerenderKeepScroll(); break;
    }
    case 'ratetoggle': {
      const ex = getEx(s.entries[ei].exId); ex.rateOn = !ex.rateOn;
      if (ex.rateOn && !ex.rateUnit) ex.rateUnit = rateUnitOf(ex);
      save(); rerenderKeepScroll(); if (ex.rateOn) toast(`Speed column on for ${ex.name}${ex.rateUnit ? ` (${ex.rateUnit})` : ''}. Change the unit in Edit.`); break;
    }
    case 'kindadd': {
      const en = s.entries[ei]; const ex = getEx(en.exId); const v = oneLine((document.getElementById('kindnew') || {}).value || '');
      delete en.kindAdd; if (v) { if (!ex.kinds.includes(v)) ex.kinds.push(v); en.kind = v; }
      save(); rerenderKeepScroll(); break;
    }
    case 'kindcancel': { delete s.entries[ei].kindAdd; rerenderKeepScroll(); break; }
    case 'ivunit': {
      const en = s.entries[ei]; const k = t.dataset.k; const ex = getEx(en.exId);
      const cur = en[k] || ((en.sets[0] || {})[k]) || ((ex.intervalUnits || {})[k === 'wu' ? 'work' : 'rest']) || 's';
      const nu = cur === 'min' ? 's' : 'min'; en[k] = nu; en.sets.forEach((x) => { x[k] = nu; });
      save(); rerenderKeepScroll(); break;
    }
    case 'rmset': s.entries[ei].sets.splice(Number(t.dataset.si), 1); save(); rerenderKeepScroll(); break;
    case 'unit': { const st = s.entries[ei].sets[Number(t.dataset.si)]; st.u = (st.u || db.settings.unit) === 'kg' ? 'lb' : 'kg'; save(); t.textContent = st.u; break; }
    case 'mv': {
      const moving = s.entries[ei];
      const fin = finIdx(s, ei) >= 0 ? s.entries.splice(ei + 1, 1)[0] : null;
      const putBack = () => { if (fin) { fin.link = true; s.entries.splice(s.entries.indexOf(moving) + 1, 0, fin); } };
      const d = Number(t.dataset.d); let j = ei + d;
      if (d > 0 && isFin(s, j + 1)) j++; // hop over the next exercise's finisher too
      if (d < 0 && isFin(s, j)) j--;
      if (j < 0 || j >= s.entries.length) { putBack(); return; }
      const x = s.entries[ei]; const wasLinked = x.link;
      // moving within its own group keeps it in the group; otherwise it leaves the group
      const gs = sessionGroups(s); const g = gs.find((gr) => ei >= gr.start && ei <= gr.end);
      if (j >= g.start && j <= g.end) {
        s.entries.forEach((en, k) => { const gg = gs.find((gr) => k >= gr.start && k <= gr.end); en.link = k > gg.start; });
        const other = d > 0 ? s.entries[ei + 1] : s.entries[j]; [x.link, other.link] = [other.link, x.link];
        s.entries.splice(ei, 1); s.entries.splice(j, 0, x);
      } else {
        // leaving its group: hop over the whole neighbouring group instead of landing inside it
        const tg = gs.find((gr) => j >= gr.start && j <= gr.end);
        const at = d < 0 ? tg.start : tg.end;
        detachEntry(s, ei); s.entries.splice(ei, 1); s.entries.splice(at, 0, x);
      }
      putBack(); save(); rerenderKeepScroll(); break;
    }
    case 'rmentry': {
      if (isFin(s, ei)) { s.entries.splice(ei, 1); save(); rerenderKeepScroll(); break; } // just the finisher
      const fi = finIdx(s, ei);
      if ((entryHasData(s.entries[ei]) || (fi >= 0 && entryHasData(s.entries[fi]))) && !confirm('Remove this exercise and its sets?')) return;
      if (fi >= 0) s.entries.splice(fi, 1);
      detachEntry(s, ei); s.entries.splice(ei, 1); save(); rerenderKeepScroll(); break;
    }
    case 'gdone': case 'gopen': {
      const g = sessionGroups(s).find((gr) => ei >= gr.start && ei <= gr.end);
      for (let i = g.start; i <= g.end; i++) s.entries[i].collapsed = a === 'gdone';
      save(); rerenderKeepScroll(); break;
    }
    case 'link': { const g = sessionGroups(s).find((gr) => ei >= gr.start && ei <= gr.end); s.entries[ei].link = !(ei > g.start); save(); rerenderKeepScroll(); break; }
    case 'finisher': {
      const base = s.entries[ei];
      openPicker((id) => {
        const fl = lastSetsFor(id, s.id).filter((x) => !x.done && !hasIv(x)).slice(-1)[0] || {};
        s.entries.splice(ei + 1, 0, { exId: id, sets: [{ w: fl.w ?? null, u: fl.u || defaultUnit(id), r: fl.r ?? null }], note: '', link: true, finisher: true, ...(base.block ? { block: base.block } : {}) });
        const bx = getEx(base.exId); bx.finishers = [id].concat((bx.finishers || []).filter((x) => x !== id)).slice(0, 3);
        save(); rerenderKeepScroll(); toast(`${getEx(id).name} added as a finisher`);
      }, { type: s.type, exclude: s.entries.map((e) => e.exId), similarTo: base.exId, cat: 'similar' });
      break;
    }
    case 'addentry': openPicker((id) => { s.entries.push({ exId: id, sets: [], note: '' }); save(); rerenderKeepScroll(); }, { type: s.type, exclude: s.entries.map((e) => e.exId) }); break;
    case 'warmdone': s.entries.forEach((en) => { if (isWarmEntry(en)) { en.warmChecks = Array(warmSetsOf(en)).fill(true); en.done = true; } }); save(); rerenderKeepScroll(); toast('Warm-up done'); break;
    case 'wsetadd': case 'wsetrm': {
      const en = s.entries[ei]; const n = warmSetsOf(en);
      en.warmChecks = en.warmChecks || Array(n).fill(!!en.done);
      if (a === 'wsetadd') en.warmChecks.push(false); else if (en.warmChecks.length > 1) en.warmChecks.pop();
      en.done = en.warmChecks.every(Boolean); save(); rerenderKeepScroll(); break;
    }
    case 'wcollapse': s.warmCollapsed = true; save(); rerenderKeepScroll(); break;
    case 'wopen': s.warmCollapsed = false; save(); rerenderKeepScroll(); break;
    case 'wvar': { const en = s.entries[ei]; en.variant = t.dataset.v; save(); rerenderKeepScroll(); break; }
    case 'wmv': {
      const wi = s.entries.map((en, i) => (isWarmEntry(en) ? i : -1)).filter((i) => i >= 0);
      const tgt = wi[wi.indexOf(ei) + Number(t.dataset.d)]; if (tgt === undefined) return;
      [s.entries[ei], s.entries[tgt]] = [s.entries[tgt], s.entries[ei]]; save(); rerenderKeepScroll(); break;
    }
    case 'wpmv': {
      const wb = db.plan.blocks.find((b) => b.fmt === 'warm'); const i = Number(t.dataset.ii); const j = i + Number(t.dataset.d);
      if (!wb || j < 0 || j >= wb.items.length) return;
      [wb.items[i], wb.items[j]] = [wb.items[j], wb.items[i]]; save(); rerenderKeepScroll(); break;
    }
    case 'warmrm': s.entries.splice(ei, 1); save(); rerenderKeepScroll(); break;
    case 'warmadd': openPicker((id) => {
      const last = s.entries.reduce((m, en, i) => (isWarmEntry(en) ? i : m), -1);
      s.entries.splice(last + 1, 0, { exId: id, warm: true, sets: [], note: '' }); save(); rerenderKeepScroll();
    }, { type: s.type, exclude: s.entries.map((e) => e.exId), cat: 'mobility' }); break;
    case 'warmsave': {
      const list = s.entries.filter(isWarmEntry).map((en) => en.exId); const ids = new Set(list); const t2 = s.type;
      if (!confirm(`Use these ${ids.size} warm-ups for every ${LABEL[t2].toLowerCase()} day from now on?`)) return;
      db.exercises.forEach((e) => {
        const w = new Set(e.warmupFor || []);
        if (ids.has(e.id)) w.add(t2); else w.delete(t2);
        const en = s.entries.find((x) => isWarmEntry(x) && x.exId === e.id);
        if (en && en.warmChecks && en.warmChecks.length) e.warmSets = en.warmChecks.length;
        e.warmupFor = [...w];
      });
      db.settings.warmOrder = Object.assign({}, db.settings.warmOrder, { [t2]: list });
      save(); toast(`Saved as your ${LABEL[t2].toLowerCase()}-day warm-up`); break;
    }
    case 'addnext': s.entries.push({ exId: t.dataset.id, sets: [], note: '' }); save(); rerenderKeepScroll(); toast(`Added ${getEx(t.dataset.id).name}`); break;
    case 'finish': {
      s.entries = s.entries.filter((e) => entryHasData(e) || e.note); s.inProgress = false; save();
      toast(`Saved · ${s.entries.length} exercise${s.entries.length === 1 ? '' : 's'}`); db.plan = null; save(); go('#/today'); break;
    }
    case 'delsession': if (!confirm('Delete this workout? This cannot be undone.')) return; db.sessions = db.sessions.filter((x) => x.id !== s.id); save(); go('#/history'); break;
    case 'exregion': exFilter.region = t.dataset.r; render(); break;
    case 'exreview': exFilter.review = !exFilter.review; render(); break;
    case 'excali': exFilter.cali = !exFilter.cali; render(); break;
    case 'newex': go('#/edit/new'); break;
    case 'delex': if (!confirm('Delete this exercise?')) return; db.exercises = db.exercises.filter((e) => e.id !== t.dataset.id); save(); go('#/exercises'); break;
    case 'newgoal': goalEdit = null; go('#/goal/new'); break;
    case 'gadd': syncGoalFields(); openPicker((id) => { if (!goalEdit.exIds.includes(id)) goalEdit.exIds.push(id); render(); }); break;
    case 'grm': syncGoalFields(); goalEdit.exIds.splice(Number(t.dataset.i), 1); render(); break;
    case 'gsave': {
      syncGoalFields(); const g = goalEdit; if (!g.name.trim()) { toast('Give the goal a name'); return; }
      if (!g.exIds.length) { toast('Add at least one exercise'); return; }
      const isNew = g.isNew; delete g.isNew;
      if (isNew) db.goals.push(g); else db.goals[db.goals.findIndex((x) => x.id === g.id)] = g;
      goalEdit = null; db.plan = null; save(); go('#/goals'); break;
    }
    case 'gdel': if (!confirm('Delete this goal?')) return; db.goals = db.goals.filter((x) => x.id !== goalEdit.id); goalEdit = null; save(); go('#/goals'); break;
    case 'cancelgoal': goalEdit = null; break;
    case 'remtoggle': db.settings.reminders = !remindersOn(); db.plan = null; save(); render(); toast(remindersOn() ? 'Goals & reminders on' : 'Goals & reminders hidden'); break;
    case 'unitpref': db.settings.unit = t.dataset.u; save(); render(); break;
    case 'export': await exportData(); break;
    case 'reset':
      if (!confirm('Reset everything to the originally imported data? Workouts you logged in the app will be lost (export a backup first).')) return;
      db = fresh(); save(); toast('Reset done'); render(); break;
    case 'pclose': closePicker(); break;
    case 'pickpattern': { const ta = document.querySelector('textarea[name=pattern]'); if (ta) { ta.value = t.dataset.p; autogrow(ta); } break; }
    case 'pcat': pickCat = t.dataset.c; renderPicker(true); break;
    case 'pnew': { const name = pickQ; closePicker(); go('#/edit/new?name=' + encodeURIComponent(name)); break; }
  }
});
function syncGoalFields() {
  const n = document.getElementById('gname'); if (!n) return;
  goalEdit.name = oneLine(n.value); goalEdit.target = Math.max(1, parseInt(document.getElementById('gtarget').value, 10) || 1);
  goalEdit.active = document.getElementById('gactive').checked;
}

let saveTimer = null;
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('oneline')) { ev.preventDefault(); ev.target.blur(); }
});
document.addEventListener('focusin', (ev) => {
  const t = ev.target;
  if (!t || !(t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && ['text', ''].includes((t.getAttribute('type') || '').toLowerCase())))) return;
  const before = t.value;
  // only before the first keystroke, so fast typing is never interrupted
  const toEnd = () => { if (t.value !== before || document.activeElement !== t) return; try { const n = t.value.length; t.setSelectionRange(n, n); } catch (e) { /* not a text field */ } };
  setTimeout(toEnd, 0); setTimeout(toEnd, 60); // iOS places the caret after focus; move it to the end
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'pq') { pickQ = t.value; renderPicker(true); return; }
  if (t.id === 'exq') { exFilter.q = t.value; const pos = t.selectionStart; render(); const n = document.getElementById('exq'); n.focus(); n.setSelectionRange(pos, pos); return; }
  if (t.classList && t.classList.contains('autogrow')) autogrow(t);
  const s = currentSession(); if (!s) return;
  if (t.dataset.wweight !== undefined) {
    const en = s.entries[Number(t.dataset.wweight)]; const v = t.value.trim().replace(',', '.');
    en.w = v === '' ? null : (isNaN(Number(v)) ? v : Number(v)); en.u = db.settings.unit;
    clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); return;
  }
  if (t.dataset.wreps !== undefined) { s.entries[Number(t.dataset.wreps)].reps = t.value.trim(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); return; }
  if (t.dataset.sf) { s[t.dataset.sf] = t.value; }
  else if (t.dataset.f) {
    const en = s.entries[Number(t.dataset.ei)];
    if (t.dataset.f === 'note') en.note = t.value;
    else {
      const v = t.value.trim().replace(',', '.'); const st = en.sets[Number(t.dataset.si)];
      st[t.dataset.f] = v === '' ? null : (isNaN(Number(v)) ? v : Number(v));
      if (t.dataset.f === 'v') st.vu = rateUnitOf(getEx(en.exId));
      if (t.dataset.f === 'w') { const u = t.nextElementSibling; if (u && u.classList.contains('unit')) u.style.visibility = v === '' || Number(v) === 0 ? 'hidden' : ''; }
    }
  } else return;
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 300);
});
function setPlanItem(bi, ii, id) {
  const it = db.plan.blocks[bi].items[ii];
  it.exId = id; it.reason = dueMap(db.plan.type, today())[id] || '';
  const b = db.plan.blocks[bi]; if (b.fmt !== 'warm') it.kind = isPrimaryEx(getEx(id)) ? 'primary' : 'aux';
  if (['primary', 'pair', 'aux'].includes(b.fmt)) b.fmt = 'mixed';
  db.plan.skip = (db.plan.skip || []).filter((x) => x !== id); save();
}
document.addEventListener('change', (ev) => {
  const t = ev.target; const s = currentSession();
  if (t.dataset.sel === 'pick') {
    const bi = Number(t.dataset.bi), ii = Number(t.dataset.ii);
    if (t.value === '__remove') { removePlanItem(bi, ii); rerenderKeepScroll(); toast('Removed'); return; }
    if (t.value === '__more') { openPicker((id) => { setPlanItem(bi, ii, id); rerenderKeepScroll(); }, { type: db.plan.type, exclude: planIds(db.plan) }); rerenderKeepScroll(); return; }
    setPlanItem(bi, ii, t.value); rerenderKeepScroll(); return;
  }
  if (t.dataset.sel === 'kind' && s) {
    const en = s.entries[Number(t.dataset.ei)];
    if (t.value === '__add') { en.kindAdd = true; rerenderKeepScroll(); setTimeout(() => { const i = document.getElementById('kindnew'); if (i) i.focus(); }, 50); return; }
    en.kind = t.value; save(); rerenderKeepScroll(); return;
  }
  if (t.dataset.act === 'done' && s) { s.entries[Number(t.dataset.ei)].sets = t.checked ? [{ done: true }] : []; save(); rerenderKeepScroll(); return; }
  if (t.dataset.act === 'wset' && s) {
    const en = s.entries[Number(t.dataset.ei)]; const n = warmSetsOf(en);
    en.warmChecks = en.warmChecks || Array(n).fill(!!en.done);
    en.warmChecks[Number(t.dataset.k)] = t.checked; en.done = en.warmChecks.every(Boolean);
    const ex = getEx(en.exId); if ((ex.warmVariants || []).length && !en.variant) en.variant = lastWarm(ex.id, s.id, 'variant') || ex.warmVariants[0];
    save(); rerenderKeepScroll(); return;
  }
  if (t.dataset.act === 'wtick' && s) { const en = s.entries[Number(t.dataset.ei)]; en.done = t.checked; if (!t.checked && en.sets) en.sets = en.sets.filter((x) => !x.done); save(); rerenderKeepScroll(); return; }
  if (t.dataset.act === 'edone' && s) { s.entries[Number(t.dataset.ei)].done = t.checked; save(); rerenderKeepScroll(); return; }
  if (t.dataset.sf === 'type' && s) { s.type = t.value; save(); return; }
  if (t.dataset.sf === 'date' && s) { s.date = t.value || s.date; save(); return; }
  if (t.id === 'importfile' && t.files[0]) importData(t.files[0]);
});
document.addEventListener('submit', (ev) => {
  if (ev.target.id !== 'exform') return; ev.preventDefault();
  const f = new FormData(ev.target); const id = location.hash.split('/')[2].split('?')[0];
  const isNew = id === 'new';
  const ex = isNew ? { id: f.get('name').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') + '_' + uid().slice(-4) } : exMap()[id];
  Object.assign(ex, {
    name: oneLine(f.get('name')), pl: oneLine(f.get('pl')), region: f.get('region'), role: f.get('role'), pattern: oneLine(f.get('pattern')),
    metric: f.get('metric'), rateOn: f.get('rateOn') === 'on', rateUnit: oneLine(f.get('rateUnit')),
    kinds: f.get('kindOn') === 'on' ? [...new Set(String(f.get('kinds') || '').split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))] : [], remindDays: parseInt(f.get('remindDays'), 10) || null, warmupFor: f.get('isWarm') === 'on' ? f.getAll('warmupFor') : [],
    dayTypes: f.getAll('dayTypes'), note: f.get('note').trim(), active: f.get('active') === 'on', reviewed: f.get('reviewed') === 'on',
    tags: f.get('cali') === 'on' ? ['calisthenics'] : []
  });
  if (isNew) db.exercises.push(ex);
  db.plan = null; save(); toast('Saved'); go('#/exercise/' + ex.id);
});

/* ---------------- backup ---------------- */
async function exportData() {
  db.settings.lastBackup = new Date().toISOString(); save();
  const name = `forma-backup-${today()}.json`;
  const file = new File([JSON.stringify({ app: 'forma', exportedAt: db.settings.lastBackup, data: db })], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); render(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); render();
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result); const d = j.data || j;
      if (!Array.isArray(d.exercises) || !Array.isArray(d.sessions)) throw new Error('bad file');
      if (!confirm(`Restore backup with ${d.sessions.length} workouts? This replaces the data on this phone.`)) return;
      db = migrate(d); save(); toast('Backup restored'); go('#/today');
    } catch (e) { toast('That file is not a Forma backup'); }
  };
  r.readAsText(file);
}

if (closeOldWorkouts()) setTimeout(() => toast('Your unfinished workout was saved and closed'), 400);
render();
// app left open overnight: close yesterday's workout when it comes back to the screen
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && closeOldWorkouts()) { render(); toast('Your unfinished workout was saved and closed'); }
});
