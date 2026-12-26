const assert = require('node:assert/strict');
const date = require('../utils/date');
const engine = require('../utils/engine');
const stats = require('../utils/stats');
const { createInitialState } = require('../utils/catalog');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    throw error;
  }
}

const BENCH = 'a_barbell_bench';
const SHOULDER = 'a_barbell_ohp';
const PLANK = 'a_plank';
const JOG = 'a_jog';

function training(actionId, targets) {
  return { kind: 'training', items: [{ actionId, targets: targets || {} }] };
}
function rest() {
  return { kind: 'rest', items: [] };
}
function weekly(kinds) {
  return { kind: 'weekly', days: kinds.map((kind) => (kind === 'rest' ? rest() : training(kind))) };
}
function cycle(kinds) {
  return { kind: 'cycle', nodes: kinds.map((kind) => (kind === 'rest' ? rest() : training(kind))) };
}
function payload(actionId, overrides) {
  const base = {
    exercises: [
      {
        actionId,
        sets: [{ weightKg: 40, reps: 8 }],
        pr: false,
        prNote: ''
      }
    ],
    note: '',
    images: []
  };
  return { ...base, ...(overrides || {}) };
}
function setupWeekly() {
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const version = weekly([BENCH, 'rest', BENCH, 'rest', BENCH, 'rest', 'rest']);
  const plan = engine.createPlan(state, 'weekly', start, version, start);
  engine.ensureState(state, start);
  return { state, start, plan };
}
function setupCycle(mode, kinds) {
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const plan = engine.createPlan(state, mode, start, cycle(kinds), start);
  engine.ensureState(state, start);
  return { state, start, plan };
}

console.log('engine tests');

test('only one active plan and start date validation', () => {
  const { state, plan } = setupWeekly();
  assert.throws(() => engine.createPlan(state, 'weekly', plan.startDate, weekly([BENCH]), plan.startDate), /进行中的计划/);
  const other = createInitialState();
  assert.throws(() => engine.createPlan(other, 'weekly', '2026-12-01', weekly([BENCH]), '2026-12-30'), /不能早于今天/);
});

test('weekly: complete, rest, missed resets streak, next week uses pending version', () => {
  const { state, start, plan } = setupWeekly();
  assert.equal(engine.getTodayInfo(state, plan, start).kind, 'training');
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  assert.equal(engine.getStreak(state, plan.id), 1);

  engine.ensureState(state, date.addDays(start, 1));
  assert.equal(engine.getTodayInfo(state, plan, date.addDays(start, 1)).kind, 'rest');

  engine.ensureState(state, date.addDays(start, 3));
  assert.equal(state.missedEvents.length, 1);
  assert.equal(state.missedEvents[0].date, date.addDays(start, 2));
  assert.equal(engine.getStreak(state, plan.id), 0);

  const friday = date.addDays(start, 4);
  engine.ensureState(state, friday);
  engine.completeTraining(state, plan.id, friday, payload(BENCH));
  assert.equal(engine.getStreak(state, plan.id), 1);

  const nextVersion = weekly(['rest', BENCH, 'rest', 'rest', BENCH, 'rest', 'rest']);
  engine.editPlanVersion(state, plan.id, nextVersion, friday);
  assert.equal(plan.currentVersion.days[0].kind, 'training');
  assert.equal(plan.pendingVersion.days[0].kind, 'rest');
  const nextMonday = date.addDays(start, 7);
  engine.ensureState(state, nextMonday);
  assert.equal(plan.pendingVersion, null);
  assert.equal(plan.currentVersion.days[0].kind, 'rest');
  assert.equal(engine.getTodayInfo(state, plan, nextMonday).kind, 'rest');
});

test('weekly: deleting today completion makes the day pending and redo is possible', () => {
  const { state, start, plan } = setupWeekly();
  const workout = engine.completeTraining(state, plan.id, start, payload(BENCH));
  assert.equal(engine.getTodayInfo(state, plan, start).kind, 'completed');
  const removed = engine.deleteTodayWorkout(state, plan.id, start);
  assert.equal(removed.id, workout.id);
  assert.equal(engine.getTodayInfo(state, plan, start).kind, 'training');
  assert.equal(engine.getStreak(state, plan.id), 0);
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  assert.equal(engine.getStreak(state, plan.id), 1);
});

test('mode②: rest node occupies a natural day then auto completes; wrap and skip work', () => {
  const { state, start, plan } = setupCycle('cycle_rest', [BENCH, 'rest', BENCH]);
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  assert.equal(plan.nodeIndex, 1);
  const tuesday = date.addDays(start, 1);
  engine.ensureState(state, tuesday);
  assert.equal(engine.getTodayInfo(state, plan, tuesday).kind, 'rest');
  assert.equal(plan.nodeIndex, 1);
  const wednesday = date.addDays(start, 2);
  engine.ensureState(state, wednesday);
  assert.equal(plan.restDates.includes(tuesday), true);
  assert.equal(engine.getTodayInfo(state, plan, wednesday).kind, 'training');
  assert.equal(plan.nodeIndex, 2);
  engine.completeTraining(state, plan.id, wednesday, payload(BENCH));
  assert.equal(plan.nodeIndex, 0);
  assert.equal(plan.cycleIndex, 1);
  assert.equal(engine.getStreak(state, plan.id), 2);

  const thursday = date.addDays(start, 3);
  engine.ensureState(state, thursday);
  const missing = engine.skipCurrentTraining(state, plan.id, thursday);
  assert.equal(missing.reason, 'skipped');
  assert.equal(engine.getStreak(state, plan.id), 0);
  assert.equal(plan.availableDate, date.addDays(thursday, 1));
  assert.equal(engine.getTodayInfo(state, plan, thursday).kind, 'missed');
  assert.throws(() => engine.completeTraining(state, plan.id, thursday, payload(BENCH)), /尚未开始/);
});

test('mode③: pending training survives days, waiting dates are rest, delete restores pointer', () => {
  const { state, start, plan } = setupCycle('cycle_training', [BENCH, SHOULDER]);
  assert.equal(engine.getTodayInfo(state, plan, start).kind, 'training');
  const day1 = date.addDays(start, 1);
  const day2 = date.addDays(start, 2);
  engine.ensureState(state, day1);
  engine.ensureState(state, day2);
  assert.equal(stats.getCalendarStatus(state, plan, start, day2), 'rest');
  assert.equal(engine.getTodayInfo(state, plan, day2).kind, 'training');
  assert.equal(plan.nodeIndex, 0);

  const workout = engine.completeTraining(state, plan.id, day2, payload(BENCH));
  assert.equal(workout.date, day2);
  assert.equal(plan.nodeIndex, 1);
  assert.equal(plan.availableDate, date.addDays(day2, 1));
  assert.equal(engine.getStreak(state, plan.id), 1);
  assert.equal(stats.getCalendarStatus(state, plan, day2, day2), 'training');

  engine.deleteTodayWorkout(state, plan.id, day2);
  assert.equal(plan.nodeIndex, 0);
  assert.equal(plan.availableDate, start);
  assert.equal(engine.getTodayInfo(state, plan, day2).kind, 'training');

  engine.completeTraining(state, plan.id, day2, payload(BENCH));
  const day3 = date.addDays(day2, 1);
  engine.ensureState(state, day3);
  assert.equal(engine.getTodayInfo(state, plan, day3).kind, 'training');
  engine.skipCurrentTraining(state, plan.id, day3);
  assert.equal(plan.cycleIndex, 1);
  assert.equal(plan.nodeIndex, 0);
  assert.equal(engine.getStreak(state, plan.id), 0);
});

test('mode③: pending next-cycle version applies when the current cycle wraps', () => {
  const { state, start, plan } = setupCycle('cycle_training', [BENCH, SHOULDER]);
  const day2 = date.addDays(start, 2);
  engine.ensureState(state, day2);
  engine.completeTraining(state, plan.id, day2, payload(BENCH));
  const nextVersion = cycle([PLANK]);
  engine.editPlanVersion(state, plan.id, nextVersion, day2);
  assert.equal(plan.currentVersion.nodes.length, 2);
  const day3 = date.addDays(day2, 1);
  engine.ensureState(state, day3);
  engine.skipCurrentTraining(state, plan.id, day3);
  assert.equal(plan.pendingVersion, null);
  assert.equal(plan.currentVersion.nodes.length, 1);
  assert.equal(plan.currentVersion.nodes[0].items[0].actionId, PLANK);
});

test('mode③: deleting the completion that wrapped the cycle restores the old version and pending edit', () => {
  const { state, start, plan } = setupCycle('cycle_training', [BENCH, SHOULDER]);
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  const pendingVersion = cycle([PLANK]);
  engine.editPlanVersion(state, plan.id, pendingVersion, start);
  const nextDay = date.addDays(start, 1);
  engine.ensureState(state, nextDay);
  engine.completeTraining(state, plan.id, nextDay, payload(SHOULDER));
  assert.equal(plan.cycleIndex, 1);
  assert.equal(plan.pendingVersion, null);
  assert.equal(plan.currentVersion.nodes[0].items[0].actionId, PLANK);
  engine.deleteTodayWorkout(state, plan.id, nextDay);
  assert.equal(plan.cycleIndex, 0);
  assert.equal(plan.nodeIndex, 1);
  assert.equal(plan.availableDate, nextDay);
  assert.equal(plan.currentVersion.nodes[0].items[0].actionId, BENCH);
  assert.equal(plan.pendingVersion.nodes[0].items[0].actionId, PLANK);
});

test('actual workout validation: actions required and type fields enforced', () => {
  const { state, start, plan } = setupWeekly();
  assert.throws(() => engine.completeTraining(state, plan.id, start, { exercises: [], note: '', images: [] }), /至少添加 1 个实际动作/);
  assert.throws(
    () => engine.completeTraining(state, plan.id, start, { exercises: [{ actionId: BENCH, sets: [{ weightKg: 40 }] }], note: '', images: [] }),
    /次数/
  );
  const cardio = engine.completeTraining(state, plan.id, start, {
    exercises: [{ actionId: JOG, sets: [{ durationSec: 900 }] }],
    note: '有氧只记了时长',
    images: []
  });
  assert.equal(cardio.exercises[0].type, 'cardio');
  assert.equal(cardio.exercises[0].sets[0].durationSec, 900);
  assert.equal(cardio.exercises[0].prNote, '');
});

test('history snapshot keeps old names, new records use renamed category/action names', () => {
  const library = require('../utils/library');
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const custom = library.addCustomAction(state, { categoryId: 'cat_chest', name: '自定义推', type: 'strength' });
  const version = weekly([BENCH, 'rest', 'rest', 'rest', 'rest', 'rest', 'rest']);
  version.days[0].items[0].actionId = custom.id;
  const plan = engine.createPlan(state, 'weekly', start, version, start);
  engine.ensureState(state, start);
  engine.completeTraining(state, plan.id, start, payload(custom.id));
  const oldWorkout = state.workouts[0];
  assert.equal(oldWorkout.exercises[0].categoryName, '胸');
  assert.equal(oldWorkout.exercises[0].actionName, '自定义推');
  library.renameCategory(state, 'cat_chest', '胸部');
  library.renameCustomAction(state, custom.id, '上斜自定义推');
  assert.equal(state.workouts[0].exercises[0].categoryName, '胸');
  assert.equal(state.workouts[0].exercises[0].actionName, '自定义推');
  assert.equal(engine.resolveItem(state, plan.currentVersion.days[0].items[0]).categoryName, '胸部');
  assert.equal(engine.resolveItem(state, plan.currentVersion.days[0].items[0]).actionName, '上斜自定义推');
});

test('statistics: processed completion rate excludes pending, counts groups, no volume, no distance/pace', () => {
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const version = cycle([BENCH, SHOULDER, BENCH, JOG]);
  const plan = engine.createPlan(state, 'cycle_training', start, version, start);
  engine.completeTraining(state, plan.id, start, payload(BENCH, {
    exercises: [
      { actionId: BENCH, sets: [{ weightKg: 40, reps: 8 }, { weightKg: 45, reps: 6 }], pr: true, prNote: '5 公里配速 5\'30"/km' },
      { actionId: JOG, sets: [{ durationSec: 900 }], pr: false, prNote: '' }
    ],
    note: '含力量和有氧'
  }));
  const day1 = date.addDays(start, 1);
  engine.completeTraining(state, plan.id, day1, payload(SHOULDER));
  const result = stats.buildStats(state, 'week', day1);
  assert.equal(result.trainingCount, 2);
  assert.equal(result.missedCount, 0);
  assert.equal(result.completionRate, 100);
  assert.equal(result.streak, 2);
  const benchGroup = result.strengthGroups.find((group) => group.actionName === '杠铃卧推');
  assert.equal(benchGroup.totalSets, 2);
  assert.equal(benchGroup.totalReps, 14);
  assert.equal('totalVolume' in benchGroup, false);
  const cardioGroup = result.durationGroups.find((group) => group.actionName === '慢跑');
  assert.equal(cardioGroup.totalDurationSec, 900);
  assert.equal('totalDistance' in cardioGroup, false);
  assert.equal(result.prEntries.length, 1);
  assert.match(result.prEntries[0].note, /配速/);
});

test('statistics: unprocessed pending nodes do not enter denominator', () => {
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const plan = engine.createPlan(state, 'cycle_training', start, cycle([BENCH, BENCH, BENCH, BENCH]), start);
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  const later = date.addDays(start, 30);
  engine.ensureState(state, later);
  const result = stats.buildStats(state, 'all', later);
  assert.equal(result.completedCount, 1);
  assert.equal(result.missedCount, 0);
  assert.equal(result.completionRate, 100);
});

test('calendar status covers mode③ rest/pending/training/missed', () => {
  const { state, start, plan } = setupCycle('cycle_training', [BENCH, SHOULDER]);
  const day1 = date.addDays(start, 1);
  const day2 = date.addDays(start, 2);
  engine.ensureState(state, day1);
  assert.equal(stats.getCalendarStatus(state, plan, start, day1), 'rest');
  assert.equal(stats.getCalendarStatus(state, plan, day1, day1), 'pending');
  engine.ensureState(state, day2);
  engine.completeTraining(state, plan.id, day2, payload(BENCH));
  assert.equal(stats.getCalendarStatus(state, plan, day2, day2), 'training');
  const day3 = date.addDays(day2, 1);
  engine.ensureState(state, day3);
  engine.skipCurrentTraining(state, plan.id, day3);
  assert.equal(stats.getCalendarStatus(state, plan, day3, day3), 'missed');
});

console.log(`\n${passed} tests passed.`);
