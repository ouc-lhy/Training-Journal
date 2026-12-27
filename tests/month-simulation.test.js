const assert = require('node:assert/strict');
const { createInitialState } = require('../utils/catalog');

let memory = {};
global.wx = {
  getStorageSync(key) {
    return memory[key] === undefined ? '' : clone(memory[key]);
  },
  setStorageSync(key, value) {
    memory[key] = clone(value);
  }
};

const date = require('../utils/date');
const storage = require('../utils/storage');
const engine = require('../utils/engine');
const stats = require('../utils/stats');
const body = require('../utils/body');
const format = require('../utils/format');

const START = '2026-12-01';
const END = '2026-12-31';
const DAYS = Array.from({ length: 31 }, (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`);
const WEEK_START = '2026-12-28';
const BODY_DAYS = ['01', '04', '07', '10', '13', '16', '19', '22', '25', '28', '31'].map((day) => `2026-12-${day}`);

const BENCH = 'a_barbell_bench';
const SQUAT = 'a_barbell_squat';
const SHOULDER = 'a_barbell_ohp';
const PUSHUP = 'a_pushup';
const PULLUP = 'a_pullup';
const PLANK = 'a_plank';
const JOG = 'a_jog';

const ACTION_META = {
  [BENCH]: { name: '杠铃卧推', type: 'strength', categoryName: '胸' },
  [SQUAT]: { name: '杠铃深蹲', type: 'strength', categoryName: '腿' },
  [SHOULDER]: { name: '杠铃推举', type: 'strength', categoryName: '肩' },
  [PUSHUP]: { name: '俯卧撑', type: 'bodyweight', categoryName: '胸' },
  [PULLUP]: { name: '引体向上', type: 'bodyweight', categoryName: '背' },
  [PLANK]: { name: '平板支撑', type: 'timed', categoryName: '腹部' },
  [JOG]: { name: '慢跑', type: 'cardio', categoryName: '有氧' }
};

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function reset() {
  memory = {};
}

function rest() {
  return { kind: 'rest', items: [] };
}

function training(actionId, targets) {
  return { kind: 'training', items: [{ actionId, targets: targets || {} }] };
}

function weekly(days) {
  return { kind: 'weekly', days };
}

function cycle(nodes) {
  return { kind: 'cycle', nodes };
}

function strengthSets(count, weightKg, reps) {
  return Array.from({ length: count }, () => ({ weightKg, reps }));
}

function bodyweightSets(count, reps) {
  return Array.from({ length: count }, () => ({ reps }));
}

function durationSets(count, durationSec) {
  return Array.from({ length: count }, () => ({ durationSec }));
}

function exercise(actionId, sets, options) {
  const opts = options || {};
  return {
    actionId,
    sets,
    pr: Boolean(opts.pr),
    prNote: opts.prNote || ''
  };
}

function ledgerWorkout(day, exercises, note) {
  return { date: day, exercises, note: note || '' };
}

function payloadFrom(workout) {
  return {
    exercises: workout.exercises.map((item) => ({
      actionId: item.actionId,
      sets: clone(item.sets),
      pr: Boolean(item.pr),
      prNote: item.prNote || ''
    })),
    note: workout.note || '',
    images: []
  };
}

function initialWeeklyVersion() {
  return weekly([
    training(BENCH, { sets: 4, reps: 8, weightKg: 40 }),
    training(JOG, { durationSec: 1800 }),
    rest(),
    training(SQUAT, { sets: 4, reps: 8 }),
    rest(),
    training(PLANK, { durationSec: 60 }),
    rest()
  ]);
}

function secondWeeklyVersion() {
  return weekly([
    training(SHOULDER),
    rest(),
    training(PUSHUP),
    rest(),
    training(JOG),
    rest(),
    rest()
  ]);
}

function initialRestCycleVersion() {
  return cycle([training(BENCH), rest(), training(SQUAT), training(SHOULDER)]);
}

function secondRestCycleVersion() {
  return cycle([rest(), training(PUSHUP), training(PLANK), training(JOG)]);
}

function initialTrainingCycleVersion() {
  return cycle([training(PUSHUP), training(BENCH), training(PLANK), training(JOG)]);
}

function secondTrainingCycleVersion() {
  return cycle([training(SQUAT), training(PULLUP), training(PLANK), training(JOG)]);
}

function makeLedger(workouts, missed) {
  return {
    workouts: workouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
    missed: missed.slice().sort()
  };
}

const WEEKLY_LEDGER = makeLedger([
  ledgerWorkout('2026-12-01', [exercise(JOG, durationSets(1, 1800))]),
  ledgerWorkout('2026-12-03', [exercise(SQUAT, strengthSets(4, 60, 8))]),
  ledgerWorkout('2026-12-05', [exercise(PLANK, durationSets(3, 60))]),
  ledgerWorkout('2026-12-08', [exercise(JOG, durationSets(1, 2100))]),
  ledgerWorkout('2026-12-10', [
    exercise(BENCH, strengthSets(4, 40, 8), { pr: true, prNote: '卧推 40 kg' }),
    exercise(PUSHUP, bodyweightSets(2, 12))
  ], '上肢训练'),
  ledgerWorkout('2026-12-14', [exercise(SHOULDER, strengthSets(4, 30, 8))]),
  ledgerWorkout('2026-12-18', [exercise(JOG, durationSets(1, 2400))]),
  ledgerWorkout('2026-12-23', [exercise(PULLUP, bodyweightSets(4, 8), { pr: true, prNote: '第一次做到 8 次' })]),
  ledgerWorkout('2026-12-25', [exercise(JOG, durationSets(1, 2700))]),
  ledgerWorkout('2026-12-28', [exercise(SHOULDER, strengthSets(5, 35, 5))]),
  ledgerWorkout('2026-12-30', [exercise(PUSHUP, bodyweightSets(4, 20))])
], ['2026-12-07', '2026-12-12', '2026-12-16', '2026-12-21']);

const REST_CYCLE_LEDGER = makeLedger([
  ledgerWorkout('2026-12-01', [exercise(BENCH, strengthSets(4, 40, 8))]),
  ledgerWorkout('2026-12-03', [exercise(SQUAT, strengthSets(4, 60, 8))]),
  ledgerWorkout('2026-12-04', [exercise(SHOULDER, strengthSets(3, 30, 8))]),
  ledgerWorkout('2026-12-07', [exercise(SQUAT, strengthSets(4, 65, 8), { pr: true, prNote: '深蹲 65 kg' })]),
  ledgerWorkout('2026-12-08', [exercise(SHOULDER, strengthSets(4, 32.5, 8))]),
  ledgerWorkout('2026-12-10', [exercise(PUSHUP, bodyweightSets(3, 12))]),
  ledgerWorkout('2026-12-11', [exercise(PLANK, durationSets(3, 60))]),
  ledgerWorkout('2026-12-12', [exercise(JOG, durationSets(1, 1800))]),
  ledgerWorkout('2026-12-15', [exercise(PLANK, durationSets(3, 75))]),
  ledgerWorkout('2026-12-16', [exercise(JOG, durationSets(1, 2100))]),
  ledgerWorkout('2026-12-18', [exercise(PUSHUP, bodyweightSets(4, 12))]),
  ledgerWorkout('2026-12-20', [exercise(JOG, durationSets(1, 2400))]),
  ledgerWorkout('2026-12-22', [exercise(PUSHUP, bodyweightSets(4, 15))]),
  ledgerWorkout('2026-12-24', [exercise(PLANK, durationSets(3, 90))]),
  ledgerWorkout('2026-12-25', [exercise(JOG, durationSets(1, 2700))]),
  ledgerWorkout('2026-12-27', [exercise(PUSHUP, bodyweightSets(4, 16))]),
  ledgerWorkout('2026-12-28', [exercise(PLANK, durationSets(3, 100))]),
  ledgerWorkout('2026-12-29', [exercise(JOG, durationSets(1, 3000))]),
  ledgerWorkout('2026-12-31', [exercise(PUSHUP, bodyweightSets(4, 20), { pr: true, prNote: '俯卧撑 4×20' })])
], ['2026-12-05', '2026-12-14', '2026-12-19']);

const TRAINING_CYCLE_LEDGER = makeLedger([
  ledgerWorkout('2026-12-02', [exercise(PUSHUP, bodyweightSets(3, 12))]),
  ledgerWorkout('2026-12-03', [exercise(BENCH, strengthSets(4, 40, 8), { pr: true, prNote: '卧推 40 kg' })]),
  ledgerWorkout('2026-12-04', [exercise(PLANK, durationSets(3, 45))]),
  ledgerWorkout('2026-12-05', [exercise(JOG, durationSets(1, 1200))]),
  ledgerWorkout('2026-12-06', [exercise(SQUAT, strengthSets(4, 60, 8))]),
  ledgerWorkout('2026-12-08', [exercise(PLANK, durationSets(3, 60))]),
  ledgerWorkout('2026-12-09', [exercise(JOG, durationSets(1, 1500))]),
  ledgerWorkout('2026-12-11', [exercise(SQUAT, strengthSets(4, 65, 8))]),
  ledgerWorkout('2026-12-12', [exercise(PULLUP, bodyweightSets(4, 8))]),
  ledgerWorkout('2026-12-13', [exercise(PLANK, durationSets(3, 75))]),
  ledgerWorkout('2026-12-14', [exercise(JOG, durationSets(1, 1800))]),
  ledgerWorkout('2026-12-15', [exercise(SQUAT, strengthSets(5, 70, 5), { pr: true, prNote: '深蹲 70 kg' })]),
  ledgerWorkout('2026-12-16', [exercise(PULLUP, bodyweightSets(4, 10))]),
  ledgerWorkout('2026-12-17', [exercise(PLANK, durationSets(3, 90))]),
  ledgerWorkout('2026-12-18', [exercise(JOG, durationSets(1, 2100))]),
  ledgerWorkout('2026-12-20', [exercise(PULLUP, bodyweightSets(4, 12))]),
  ledgerWorkout('2026-12-21', [exercise(PLANK, durationSets(3, 100))]),
  ledgerWorkout('2026-12-22', [exercise(JOG, durationSets(1, 2400))]),
  ledgerWorkout('2026-12-23', [exercise(SQUAT, strengthSets(4, 75, 8))]),
  ledgerWorkout('2026-12-24', [exercise(PULLUP, bodyweightSets(4, 14))]),
  ledgerWorkout('2026-12-26', [exercise(PLANK, durationSets(3, 120))]),
  ledgerWorkout('2026-12-27', [exercise(JOG, durationSets(1, 2700))]),
  ledgerWorkout('2026-12-28', [exercise(SQUAT, strengthSets(5, 80, 5))]),
  ledgerWorkout('2026-12-29', [exercise(PULLUP, bodyweightSets(4, 16), { pr: true, prNote: '引体 16 次' })]),
  ledgerWorkout('2026-12-30', [exercise(PLANK, durationSets(3, 120))]),
  ledgerWorkout('2026-12-31', [exercise(JOG, durationSets(1, 3600))])
], ['2026-12-07', '2026-12-19']);

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error.message);
    failures.push(error);
  }
}

function completeFromLedger(state, plan, day, ledgerMap) {
  const target = ledgerMap[day];
  assert.ok(target, `missing ledger for ${day}`);
  const workout = engine.completeTraining(state, plan.id, day, payloadFrom(target));
  assert.equal(engine.getTodayInfo(state, plan, day).kind, 'completed');
  return workout;
}

function seedBodyCustomMetrics(state) {
  const neck = body.addCustomMetric(state, '颈围');
  const forearm = body.addCustomMetric(state, '前臂围');
  return { neckId: neck.id, forearmId: forearm.id };
}

function recordBodyForDay(state, day, metrics) {
  const index = BODY_DAYS.indexOf(day);
  if (index === -1) return;
  const values = {
    weight: Number((66 - index * 0.1).toFixed(1)),
    waist: Number((82 - index * 0.2).toFixed(1))
  };
  if (index % 4 === 2) values[metrics.neckId] = Number((38.2 - index * 0.05).toFixed(1));
  if (index % 4 === 1) values[metrics.forearmId] = Number((27 - index * 0.1).toFixed(1));
  body.upsertTodayBodyRecord(state, day, values);
}

function finishDay(state, day, metrics) {
  recordBodyForDay(state, day, metrics);
  storage.saveState(state);
}

function simulateWeekly() {
  reset();
  let state = createInitialState();
  engine.createPlan(state, 'weekly', START, initialWeeklyVersion(), START);
  const metrics = seedBodyCustomMetrics(state);
  storage.saveState(state);
  const ledger = Object.fromEntries(WEEKLY_LEDGER.workouts.map((item) => [item.date, item]));
  const restDays = ['02', '04', '06', '09', '11', '13', '15', '17', '19', '20', '22', '24', '26', '27', '29', '31']
    .map((day) => `2026-12-${day}`);

  for (const day of DAYS) {
    state = storage.loadForToday(day);
    let plan = engine.getActivePlan(state);
    const info = engine.getTodayInfo(state, plan, day);
    assert.equal(info.kind, restDays.includes(day) ? 'rest' : 'training', `weekly pre-state ${day}`);

    if (day === '2026-12-01') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-03') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-05') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-08') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-10') {
      const initial = ledgerWorkout(day, [exercise(BENCH, strengthSets(4, 40, 8))]);
      const created = completeFromLedger(state, plan, day, { [day]: initial });
      const finalTarget = ledger[day];
      const updatedPayload = {
        exercises: finalTarget.exercises.map((item, index) => ({
          id: index === 0 ? created.exercises[0].id : undefined,
          actionId: item.actionId,
          sets: item.sets,
          pr: item.pr,
          prNote: item.prNote
        })),
        note: finalTarget.note,
        images: []
      };
      engine.updateTodayWorkout(state, plan.id, day, updatedPayload);
    } else if (day === '2026-12-14') {
      assert.equal(plan.pendingVersion, null);
      assert.equal(plan.currentVersion.days[0].items[0].actionId, SHOULDER);
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-16') {
      completeFromLedger(state, plan, day, {
        [day]: ledgerWorkout(day, [exercise(PUSHUP, bodyweightSets(3, 15))])
      });
      engine.deleteTodayWorkout(state, plan.id, day);
      assert.equal(engine.findWorkoutForDate(state, plan.id, day), null);
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'training');
    } else if (day === '2026-12-18') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-23') {
      completeFromLedger(state, plan, day, {
        [day]: ledgerWorkout(day, [exercise(PUSHUP, bodyweightSets(3, 12))])
      });
      engine.deleteTodayWorkout(state, plan.id, day);
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'training');
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-25') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-28') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-30') {
      completeFromLedger(state, plan, day, ledger);
    }

    if (day === '2026-12-13') {
      plan = engine.getActivePlan(state);
      engine.editPlanVersion(state, plan.id, secondWeeklyVersion(), day);
      assert.ok(plan.pendingVersion);
      assert.equal(plan.currentVersion.days[0].items[0].actionId, BENCH);
    }
    if (day === '2026-12-23') {
      plan = engine.getActivePlan(state);
      assert.equal(plan.pendingVersion, null);
    }
    finishDay(state, day, metrics);
  }

  return { state: storage.loadState(), ledger, restDays, metrics, statusNoEvent: 'rest' };
}

function simulateRestCycle() {
  reset();
  let state = createInitialState();
  engine.createPlan(state, 'cycle_rest', START, initialRestCycleVersion(), START);
  const metrics = seedBodyCustomMetrics(state);
  storage.saveState(state);
  const ledger = Object.fromEntries(REST_CYCLE_LEDGER.workouts.map((item) => [item.date, item]));
  const restDays = ['02', '06', '09', '13', '17', '21', '26', '30'].map((day) => `2026-12-${day}`);

  for (const day of DAYS) {
    state = storage.loadForToday(day);
    let plan = engine.getActivePlan(state);
    const info = engine.getTodayInfo(state, plan, day);
    assert.equal(info.kind, restDays.includes(day) ? 'rest' : 'training', `mode② pre-state ${day}`);

    if (day === '2026-12-05' || day === '2026-12-14' || day === '2026-12-19') {
      const event = engine.skipCurrentTraining(state, plan.id, day);
      assert.equal(event.reason, 'skipped');
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'missed');
      if (day === '2026-12-05') {
        assert.throws(
          () => engine.completeTraining(state, plan.id, day, payloadFrom(REST_CYCLE_LEDGER.workouts[0])),
          /跳过|尚未开始/
        );
        assert.throws(() => engine.skipCurrentTraining(state, plan.id, day), /处理过|漏练/);
      }
    } else if (day === '2026-12-07') {
      completeFromLedger(state, plan, day, ledger);
      engine.editPlanVersion(state, plan.id, secondRestCycleVersion(), day);
      assert.ok(plan.pendingVersion);
      assert.equal(plan.currentVersion.nodes[0].items[0].actionId, BENCH);
    } else if (day === '2026-12-08') {
      completeFromLedger(state, plan, day, ledger);
      assert.equal(plan.pendingVersion, null);
      assert.equal(plan.currentVersion.nodes[1].items[0].actionId, PUSHUP);
    } else if (day === '2026-12-23') {
      completeFromLedger(state, plan, day, {
        [day]: ledgerWorkout(day, [exercise(PLANK, durationSets(3, 90))])
      });
      const beforeDelete = engine.getTodayInfo(state, plan, day).kind;
      assert.equal(beforeDelete, 'completed');
      engine.deleteTodayWorkout(state, plan.id, day);
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'training');
      assert.equal(plan.nodeIndex, 2);
      assert.equal(plan.availableDate, day);
    } else if (ledger[day]) {
      completeFromLedger(state, plan, day, ledger);
    }

    finishDay(state, day, metrics);
  }

  return { state: storage.loadState(), ledger: REST_CYCLE_LEDGER, restDays, metrics, statusNoEvent: 'none' };
}

function simulateTrainingCycle() {
  reset();
  let state = createInitialState();
  engine.createPlan(state, 'cycle_training', START, initialTrainingCycleVersion(), START);
  const metrics = seedBodyCustomMetrics(state);
  storage.saveState(state);
  const ledger = Object.fromEntries(TRAINING_CYCLE_LEDGER.workouts.map((item) => [item.date, item]));
  const pendingDays = ['2026-12-01', '2026-12-10', '2026-12-25'];
  const restDays = ['2026-12-01', '2026-12-10', '2026-12-25'];

  for (const day of DAYS) {
    state = storage.loadForToday(day);
    let plan = engine.getActivePlan(state);
    const info = engine.getTodayInfo(state, plan, day);
    assert.equal(info.kind, 'training', `mode③ pre-state ${day}`);
    const nodeIndexAtStart = plan.nodeIndex;

    if (day === '2026-12-07' || day === '2026-12-19') {
      const event = engine.skipCurrentTraining(state, plan.id, day);
      assert.equal(event.reason, 'skipped');
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'missed');
      if (day === '2026-12-07') {
        assert.throws(
          () => engine.completeTraining(state, plan.id, day, payloadFrom(TRAINING_CYCLE_LEDGER.workouts[1])),
          /跳过|尚未开始/
        );
        assert.throws(() => engine.skipCurrentTraining(state, plan.id, day), /处理过|漏练/);
      }
    } else if (day === '2026-12-02') {
      completeFromLedger(state, plan, day, ledger);
      engine.editPlanVersion(state, plan.id, secondTrainingCycleVersion(), day);
      assert.ok(plan.pendingVersion);
      assert.equal(plan.currentVersion.nodes[1].items[0].actionId, BENCH);
    } else if (day === '2026-12-03' || day === '2026-12-04' || day === '2026-12-05') {
      completeFromLedger(state, plan, day, ledger);
    } else if (day === '2026-12-30') {
      completeFromLedger(state, plan, day, ledger);
      engine.deleteTodayWorkout(state, plan.id, day);
      assert.equal(plan.nodeIndex, 2);
      assert.equal(plan.availableDate, day);
      assert.equal(engine.getTodayInfo(state, plan, day).kind, 'training');
      completeFromLedger(state, plan, day, ledger);
    } else if (ledger[day]) {
      completeFromLedger(state, plan, day, ledger);
    }

    if (day === '2026-12-05') {
      assert.equal(plan.pendingVersion, null);
      assert.equal(plan.currentVersion.nodes[0].items[0].actionId, SQUAT);
      assert.equal(plan.nodeIndex, 0);
    }
    if (pendingDays.includes(day)) {
      assert.equal(plan.nodeIndex, nodeIndexAtStart, `mode③ pending node stays at ${day}`);
    }
    finishDay(state, day, metrics);
  }

  return { state: storage.loadState(), ledger: TRAINING_CYCLE_LEDGER, restDays, pendingDays, metrics, statusNoEvent: 'rest' };
}

function expectedStreak(ledger) {
  const events = [];
  ledger.workouts.forEach((workout) => events.push({ date: workout.date, kind: 'completed' }));
  ledger.missed.forEach((missedDate) => events.push({ date: missedDate, kind: 'missed' }));
  events.sort((left, right) => (left.date < right.date ? -1 : 1));
  let streak = 0;
  events.forEach((event) => {
    streak = event.kind === 'completed' ? streak + 1 : 0;
  });
  return streak;
}

function sortByKey(items, keyFn) {
  return items.slice().sort((left, right) => {
    const leftKey = keyFn(left);
    const rightKey = keyFn(right);
    if (leftKey === rightKey) return 0;
    return leftKey < rightKey ? -1 : 1;
  });
}

function expectedForPeriod(ledger, period) {
  const start = period === 'month' ? START : period === 'week' ? WEEK_START : '0000-01-01';
  const includedWorkouts = ledger.workouts.filter((workout) => workout.date >= start && workout.date <= END);
  const includedMissed = ledger.missed.filter((missedDate) => missedDate >= start && missedDate <= END);
  const strengths = new Map();
  const durations = new Map();
  const prEntries = [];

  includedWorkouts.forEach((workout) => {
    workout.exercises.forEach((item) => {
      const meta = ACTION_META[item.actionId];
      if (meta.type === 'strength' || meta.type === 'bodyweight') {
        const key = `${meta.categoryName}|${meta.name}|${meta.type}`;
        if (!strengths.has(key)) {
          strengths.set(key, {
            categoryName: meta.categoryName,
            actionName: meta.name,
            type: meta.type,
            totalSets: 0,
            totalReps: 0
          });
        }
        const group = strengths.get(key);
        group.totalSets += item.sets.length;
        group.totalReps += item.sets.reduce((sum, set) => sum + set.reps, 0);
      } else {
        const key = `${meta.categoryName}|${meta.name}|${meta.type}`;
        if (!durations.has(key)) {
          durations.set(key, {
            categoryName: meta.categoryName,
            actionName: meta.name,
            type: meta.type,
            totalSets: 0,
            totalDurationSec: 0
          });
        }
        const group = durations.get(key);
        group.totalSets += item.sets.length;
        group.totalDurationSec += item.sets.reduce((sum, set) => sum + set.durationSec, 0);
      }
      if (item.pr) {
        prEntries.push({
          date: workout.date,
          categoryName: meta.categoryName,
          actionName: meta.name,
          type: meta.type,
          note: item.prNote || ''
        });
      }
    });
  });

  const totalProcessed = includedWorkouts.length + includedMissed.length;
  return {
    trainingCount: includedWorkouts.length,
    missedCount: includedMissed.length,
    completionRate: totalProcessed === 0 ? null : (includedWorkouts.length / totalProcessed) * 100,
    streak: expectedStreak(ledger),
    strengthGroups: sortByKey(Array.from(strengths.values()), (group) => `${group.categoryName}\u0001${group.actionName}`),
    durationGroups: sortByKey(Array.from(durations.values()), (group) => `${group.categoryName}\u0001${group.actionName}`),
    prEntries: prEntries.sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : 0))
  };
}

function assertPeriod(state, ledger, period) {
  const actual = stats.buildStats(state, period, END);
  const expected = expectedForPeriod(ledger, period);
  assert.equal(actual.trainingCount, expected.trainingCount, `${period} trainingCount`);
  assert.equal(actual.missedCount, expected.missedCount, `${period} missedCount`);
  assert.equal(actual.completionRate, expected.completionRate, `${period} completionRate`);
  assert.equal(actual.streak, expected.streak, `${period} streak`);
  assert.equal(actual.prEntries.length, expected.prEntries.length, `${period} pr count`);

  assert.deepEqual(
    actual.strengthGroups.map((group) => ({
      categoryName: group.categoryName,
      actionName: group.actionName,
      type: group.type,
      totalSets: group.totalSets,
      totalReps: group.totalReps
    })),
    expected.strengthGroups,
    `${period} strength groups`
  );
  assert.deepEqual(
    actual.durationGroups.map((group) => ({
      categoryName: group.categoryName,
      actionName: group.actionName,
      type: group.type,
      totalSets: group.totalSets,
      totalDurationSec: group.totalDurationSec
    })),
    expected.durationGroups,
    `${period} duration groups`
  );
  assert.deepEqual(
    actual.prEntries.map((entry) => ({
      date: entry.date,
      categoryName: entry.categoryName,
      actionName: entry.actionName,
      type: entry.type,
      note: entry.note
    })),
    expected.prEntries,
    `${period} PR entries`
  );
  return actual;
}

function verifyCalendar(state, plan, ledger, restDays, statusNoEvent) {
  const cells = stats.buildMonthCells(state, plan, END, 2026, 12).filter((cell) => !cell.blank);
  assert.equal(cells.length, 31);
  const workoutDates = new Set(ledger.workouts.map((workout) => workout.date));
  const missedDates = new Set(ledger.missed);
  const restSet = new Set(restDays);
  const actual = cells.map((cell) => `${cell.date}:${cell.status}`);
  const expected = DAYS.map((day) => {
    let status;
    if (workoutDates.has(day)) status = 'training';
    else if (missedDates.has(day)) status = 'missed';
    else if (restSet.has(day)) status = 'rest';
    else status = statusNoEvent;
    return `${day}:${status}`;
  });
  assert.deepEqual(actual, expected);
  assert.equal(stats.getCalendarStatus(state, plan, '2026-11-30', END), 'blank');
  assert.equal(stats.getCalendarStatus(state, plan, '2027-01-01', END), 'blank');
}

function verifyBody(state, metrics) {
  const weight = stats.getBodySeries(state, 'weight', 'month', END);
  assert.equal(weight.length, 11);
  assert.deepEqual(weight.map((point) => point.date), BODY_DAYS);
  assert.equal(weight[0].value, 66);
  assert.equal(weight[10].value, 65);
  const weekWeight = stats.getBodySeries(state, 'weight', 'week', END);
  assert.deepEqual(weekWeight.map((point) => point.date), ['2026-12-28', '2026-12-31']);
  assert.deepEqual(weekWeight.map((point) => point.value), [65.1, 65]);
  const neck = stats.getBodySeries(state, metrics.neckId, 'month', END);
  assert.deepEqual(neck.map((point) => point.value), [38.1, 37.9, 37.7]);
  const forearm = stats.getBodySeries(state, metrics.forearmId, 'month', END);
  assert.deepEqual(forearm.map((point) => point.value), [26.9, 26.5, 26.1]);
  assert.equal(stats.findBodyMetric(state, metrics.neckId).label, '颈围');
}

function reportScenario(label, state, plan, ledger, periodResults) {
  const month = periodResults.month;
  const week = periodResults.week;
  const all = periodResults.all;
  const pointer = plan.mode === 'weekly'
    ? `按周循环 / 当前版本首日 ${plan.currentVersion.days[0].items[0] ? plan.currentVersion.days[0].items[0].actionId : 'rest'}`
    : `月末节点 ${plan.nodeIndex} / 下一可处理日 ${plan.availableDate}`;
  console.log(
    `    ${label}: 完成 ${month.trainingCount} 次 / 漏练 ${month.missedCount} 次 / 完成率 ${format.percentText(month.completionRate)} / 连续 ${month.streak}；本周 ${week.trainingCount} 次；全部 ${all.trainingCount} 次`
  );
  console.log(
    `    力量/自重 ${month.strengthGroups.reduce((sum, group) => sum + group.totalSets, 0)} 组 / 计时/有氧 ${month.durationGroups.reduce((sum, group) => sum + group.totalSets, 0)} 组 / PR ${month.prEntries.length} 条 / ${pointer}`
  );
}

console.log('one-month three-mode simulation');

test('模式① 自然周：整月 31 天（完成/漏练/休息/改版/删除与重做）', () => {
  const result = simulateWeekly();
  const state = result.state;
  const plan = engine.getActivePlan(state);
  assert.ok(plan);
  assert.equal(plan.mode, 'weekly');
  assert.deepEqual(state.workouts.map((workout) => workout.date), WEEKLY_LEDGER.workouts.map((workout) => workout.date));
  assert.deepEqual(state.missedEvents.map((event) => event.date), WEEKLY_LEDGER.missed);
  assert.equal(state.workouts.length, 11);
  assert.equal(state.missedEvents.length, 4);
  assert.equal(expectedStreak(WEEKLY_LEDGER), 4);
  assert.equal(plan.currentVersion.days[0].items[0].actionId, SHOULDER);
  assert.equal(plan.pendingVersion, null);

  const periods = {
    week: assertPeriod(state, WEEKLY_LEDGER, 'week'),
    month: assertPeriod(state, WEEKLY_LEDGER, 'month'),
    all: assertPeriod(state, WEEKLY_LEDGER, 'all')
  };
  assert.equal(periods.month.trainingCount, 11);
  assert.equal(periods.month.missedCount, 4);
  assert.equal(format.percentText(periods.month.completionRate), '73.3%');
  assert.equal(periods.week.trainingCount, 2);
  assert.equal(periods.week.missedCount, 0);
  assert.equal(format.percentText(periods.week.completionRate), '100.0%');
  const jog = periods.month.durationGroups.find((group) => group.actionName === '慢跑');
  assert.equal(jog.totalDurationSec, 9000);
  assert.equal(jog.totalSets, 4);
  const squat = periods.month.strengthGroups.find((group) => group.actionName === '杠铃深蹲');
  assert.equal(squat.totalSets, 4);
  assert.equal(squat.totalReps, 32);
  assert.equal(periods.month.prEntries.length, 2);
  assert.equal(periods.month.prEntries[0].actionName, '引体向上');
  verifyCalendar(state, plan, WEEKLY_LEDGER, result.restDays, result.statusNoEvent);
  verifyBody(state, result.metrics);
  reportScenario('模式①', state, plan, WEEKLY_LEDGER, periods);
});

test('模式② 带休息循环：整月 31 天（休息自动完成/跳过/回退/版本切换）', () => {
  const result = simulateRestCycle();
  const state = result.state;
  const plan = engine.getActivePlan(state);
  assert.equal(plan.mode, 'cycle_rest');
  assert.equal(plan.cycleIndex, 7);
  assert.equal(plan.nodeIndex, 2);
  assert.equal(plan.availableDate, '2027-01-01');
  assert.deepEqual(state.workouts.map((workout) => workout.date), REST_CYCLE_LEDGER.workouts.map((workout) => workout.date));
  assert.deepEqual(state.missedEvents.map((event) => event.date), REST_CYCLE_LEDGER.missed);
  assert.deepEqual(plan.restDates, result.restDays);
  assert.equal(state.workouts.length, 19);
  assert.equal(state.missedEvents.length, 3);
  assert.equal(expectedStreak(REST_CYCLE_LEDGER), 8);

  const periods = {
    week: assertPeriod(state, REST_CYCLE_LEDGER, 'week'),
    month: assertPeriod(state, REST_CYCLE_LEDGER, 'month'),
    all: assertPeriod(state, REST_CYCLE_LEDGER, 'all')
  };
  assert.equal(periods.month.trainingCount, 19);
  assert.equal(periods.month.missedCount, 3);
  assert.equal(format.percentText(periods.month.completionRate), '86.4%');
  const jog = periods.month.durationGroups.find((group) => group.actionName === '慢跑');
  assert.equal(jog.totalDurationSec, 12000);
  const plank = periods.month.durationGroups.find((group) => group.actionName === '平板支撑');
  assert.equal(plank.totalDurationSec, 975);
  const pushup = periods.month.strengthGroups.find((group) => group.actionName === '俯卧撑');
  assert.equal(pushup.totalSets, 19);
  assert.equal(pushup.totalReps, 288);
  assert.equal(periods.month.prEntries.length, 2);
  verifyCalendar(state, plan, REST_CYCLE_LEDGER, result.restDays, result.statusNoEvent);
  verifyBody(state, result.metrics);
  reportScenario('模式②', state, plan, REST_CYCLE_LEDGER, periods);
});

test('模式③ 只排训练日：整月 31 天（跨日待训练/跳过/回退/版本切换）', () => {
  const result = simulateTrainingCycle();
  const state = result.state;
  const plan = engine.getActivePlan(state);
  assert.equal(plan.mode, 'cycle_training');
  assert.equal(plan.cycleIndex, 7);
  assert.equal(plan.nodeIndex, 0);
  assert.equal(plan.availableDate, '2027-01-01');
  assert.deepEqual(state.workouts.map((workout) => workout.date), TRAINING_CYCLE_LEDGER.workouts.map((workout) => workout.date));
  assert.deepEqual(state.missedEvents.map((event) => event.date), TRAINING_CYCLE_LEDGER.missed);
  assert.equal(state.workouts.length, 26);
  assert.equal(state.missedEvents.length, 2);
  assert.equal(expectedStreak(TRAINING_CYCLE_LEDGER), 11);

  const periods = {
    week: assertPeriod(state, TRAINING_CYCLE_LEDGER, 'week'),
    month: assertPeriod(state, TRAINING_CYCLE_LEDGER, 'month'),
    all: assertPeriod(state, TRAINING_CYCLE_LEDGER, 'all')
  };
  assert.equal(periods.month.trainingCount, 26);
  assert.equal(periods.month.missedCount, 2);
  assert.equal(format.percentText(periods.month.completionRate), '92.9%');
  const jog = periods.month.durationGroups.find((group) => group.actionName === '慢跑');
  assert.equal(jog.totalDurationSec, 15300);
  const plank = periods.month.durationGroups.find((group) => group.actionName === '平板支撑');
  assert.equal(plank.totalSets, 21);
  assert.equal(plank.totalDurationSec, 1830);
  const squat = periods.month.strengthGroups.find((group) => group.actionName === '杠铃深蹲');
  assert.equal(squat.totalSets, 22);
  assert.equal(squat.totalReps, 146);
  assert.equal(periods.month.prEntries.length, 3);
  verifyCalendar(state, plan, TRAINING_CYCLE_LEDGER, result.restDays, result.statusNoEvent);
  verifyBody(state, result.metrics);
  reportScenario('模式③', state, plan, TRAINING_CYCLE_LEDGER, periods);
});

console.log(`\n${passed} month simulations passed.`);
if (failures.length) {
  process.exitCode = 1;
}
