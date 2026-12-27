const assert = require('node:assert/strict');
const date = require('../utils/date');
const engine = require('../utils/engine');
const stats = require('../utils/stats');
const library = require('../utils/library');
const { createInitialState } = require('../utils/catalog');

const BENCH = 'a_barbell_bench';
const SHOULDER = 'a_barbell_ohp';
const PUSHUP = 'a_pushup';
const PLANK = 'a_plank';
const JOG = 'a_jog';
const D = '2026-12-28';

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

function training(actionId) {
  return { kind: 'training', items: [{ actionId, targets: {} }] };
}

function rest() {
  return { kind: 'rest', items: [] };
}

function weekly(days) {
  return { kind: 'weekly', days };
}

function cycle(nodes) {
  return { kind: 'cycle', nodes };
}

function payload(actionId, extras) {
  return {
    exercises: [{ actionId, sets: [{ weightKg: 40, reps: 8 }], pr: false, prNote: '' }],
    note: '',
    images: [],
    ...(extras || {})
  };
}

function weekState(actions, start) {
  const state = createInitialState();
  const startDate = start || D;
  const days = Array.from({ length: 7 }, (_, index) =>
    actions[index] ? training(actions[index]) : rest()
  );
  const plan = engine.createPlan(state, 'weekly', startDate, weekly(days), startDate);
  engine.ensureState(state, startDate);
  return { state, plan, start: startDate };
}

function cycleState(mode, nodes, start) {
  const state = createInitialState();
  const startDate = start || D;
  const plan = engine.createPlan(state, mode, startDate, cycle(nodes), startDate);
  engine.ensureState(state, startDate);
  return { state, plan, start: startDate };
}

console.log('white-box engine and stats tests');

test('normalizeVersion rejects malformed weekly and cycle definitions', () => {
  const state = createInitialState();
  assert.throws(() => engine.normalizeVersion(state, 'weekly', null), /计划内容格式不正确/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', cycle([])), /完整的周一至周日/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly([])), /完整的周一至周日/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly(Array(7).fill(rest()))), /至少需要一个训练日/);
  assert.throws(() => engine.normalizeVersion(state, 'bad-mode', weekly([])), /未知的排期模式/);
  assert.throws(() => engine.normalizeVersion(state, 'cycle_training', weekly([])), /循环计划需要节点安排/);
  assert.throws(() => engine.normalizeVersion(state, 'cycle_training', cycle([])), /1–30 个节点/);
  assert.throws(
    () => engine.normalizeVersion(state, 'cycle_training', cycle(new Array(31).fill(training(BENCH)))),
    /1–30 个节点/
  );
  assert.throws(() => engine.normalizeVersion(state, 'cycle_rest', cycle([])), /1–30 个节点/);
  assert.throws(() => engine.normalizeVersion(state, 'cycle_rest', cycle([rest()])), /至少需要一个训练日/);
  assert.throws(() => engine.normalizeVersion(state, 'cycle_training', cycle([rest()])), /不能设为休息/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly([null, ...Array(6).fill(rest())])), /类型不正确/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly([training(BENCH), ...Array(6).fill(rest())].map((node, i) => (i === 1 ? { kind: 'training', items: [] } : node)))), /至少需要添加一个动作/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly([{ kind: 'training', items: [null] }, ...Array(6).fill(rest())])), /格式不正确/);
  assert.throws(() => engine.normalizeVersion(state, 'weekly', weekly([{ kind: 'training', items: [{}] }, ...Array(6).fill(rest())])), /在训练库中不存在/);
  assert.throws(
    () => engine.normalizeVersion(state, 'weekly', weekly([{ kind: 'training', items: [{ actionId: BENCH, targets: { sets: 0 } }] }, ...Array(6).fill(rest())])),
    /目标组数/
  );

  const valid = engine.normalizeVersion(state, 'weekly', weekly([training(BENCH), rest(), rest(), rest(), rest(), rest(), rest()]));
  assert.equal(valid.days[0].items[0].actionId, BENCH);
  assert.equal(valid.days[1].items.length, 0);
  const custom = engine.normalizeVersion(state, 'cycle_rest', cycle([training(JOG), rest()]));
  assert.equal(custom.nodes.length, 2);
});

test('resolution helpers handle missing names, duplicate parts and labels', () => {
  const state = createInitialState();
  assert.equal(engine.getCategory(state, 'missing'), null);
  assert.equal(engine.getAction(state, 'missing'), null);
  assert.equal(engine.getPlanById(state, 'missing'), null);
  assert.equal(engine.getLatestEndedPlan(state), null);
  state.plans.push({ id: 'old', status: 'ended', endedAt: 2 });
  state.plans.push({ id: 'older', status: 'ended', endedAt: 1 });
  state.plans.push({ id: 'current', status: 'active' });
  assert.equal(engine.getLatestEndedPlan(state).id, 'old');
  assert.equal(engine.getActivePlan(state).id, 'current');

  const unknown = engine.resolveItem(state, { actionId: 'missing' });
  assert.equal(unknown.actionName, '未知动作');
  assert.equal(unknown.categoryName, '未知部位');
  const missingCategory = engine.resolveItem(state, { actionId: BENCH, categoryId: 'missing' });
  assert.equal(missingCategory.categoryName, '胸');
  const manual = engine.resolveItem(state, { actionId: 'missing', categoryId: 'cat_chest' });
  assert.equal(manual.categoryName, '胸');
  assert.equal(manual.type, 'strength');

  const bothChest = engine.resolveNode(state, {
    kind: 'training',
    items: [{ actionId: BENCH }, { actionId: 'a_dumbbell_bench' }]
  });
  assert.equal(bothChest.title, '胸');
  assert.deepEqual(bothChest.partNames, ['胸']);
  assert.equal(engine.resolveNode(state, { kind: 'rest', items: [] }).title, '休息');
  assert.equal(engine.resolveNode(state, { kind: 'training', items: [] }).title, '训练');
  assert.equal(engine.nodeLabel(state, null), '训练');
  assert.equal(engine.nodeLabel(state, { kind: 'training', items: [{ actionId: BENCH }] }), '胸');
  assert.equal(engine.nodeLabel(state, { kind: 'rest', items: [] }), '训练');
  assert.equal(engine.plannedSnapshotForNode(state, { items: [{ actionId: BENCH }] })[0].actionName, '杠铃卧推');
});

test('ensureState only advances active started plans and fills rest dates', () => {
  const empty = createInitialState();
  assert.equal(engine.ensureState(empty, D), false);
  const { state, plan } = weekState([BENCH]);
  engine.ensureState(state, D);
  assert.equal(plan.restDates.length, 0);
  engine.ensureState(state, date.addDays(D, 2));
  assert.equal(plan.restDates.includes(date.addDays(D, 1)), true);
  assert.equal(state.missedEvents.length, 1);
  assert.equal(engine.ensurePlanState(state, plan, date.addDays(D, -1)), false);
  plan.status = 'ended';
  assert.equal(engine.ensurePlanState(state, plan, date.addDays(D, 3)), false);
  assert.equal(engine.ensureState(state, date.addDays(D, 3)), false);
  assert.equal(engine.ensurePlanState(state, null, D), false);

  const trainingState = cycleState('cycle_training', [training(BENCH), training(SHOULDER)]).state;
  assert.equal(engine.ensureState(trainingState, date.addDays(D, 5)), false);
  assert.equal(engine.ensureState(trainingState, D), false);
});

test('a cycle made only of rest nodes stops at the guard', () => {
  const state = createInitialState();
  const plan = {
    id: 'guard-plan',
    mode: 'cycle_rest',
    startDate: D,
    status: 'active',
    currentVersion: { kind: 'cycle', nodes: new Array(1001).fill(rest()) },
    pendingVersion: null,
    restDates: [],
    cycleIndex: 0,
    nodeIndex: 0,
    availableDate: D
  };
  state.plans.push(plan);
  assert.equal(engine.ensureState(state, date.addDays(D, 1002)), true);
  assert.equal(plan.restDates.length, 1001);
  assert.equal(plan.availableDate, date.addDays(D, 1001));
});

test('completeTraining normalizes every actual exercise type and optional fields', () => {
  const { state, plan } = weekState(new Array(7).fill(BENCH));
  const bodyweight = engine.completeTraining(state, plan.id, D, {
    exercises: [
      { id: 'ex-1', actionId: PUSHUP, sets: [{ reps: 12, addedWeightKg: '' }], pr: false, prNote: 'ignored' },
      { actionId: PLANK, sets: [{ durationSec: 45 }], pr: true, prNote: '  稳定  ' }
    ],
    note: '  首次训练  ',
    images: ['/a.jpg', 42]
  });
  assert.equal(bodyweight.note, '首次训练');
  assert.deepEqual(bodyweight.images, ['/a.jpg', '42']);
  assert.deepEqual(bodyweight.exercises[0], {
    id: 'ex-1',
    actionId: PUSHUP,
    actionName: '俯卧撑',
    categoryId: 'cat_chest',
    categoryName: '胸',
    type: 'bodyweight',
    sets: [{ reps: 12 }],
    pr: false,
    prNote: ''
  });
  assert.equal(bodyweight.exercises[1].prNote, '稳定');
  assert.equal(state.workouts.length, 1);
});

test('completeTraining rejects invalid payloads and invalid state for each branch', () => {
  const { state, plan } = weekState([BENCH]);
  assert.throws(() => engine.completeTraining(state, 'missing', D, payload(BENCH)), /当前没有进行中的计划/);
  assert.throws(
    () => engine.completeTraining(state, plan.id, D, { exercises: [{ actionId: 'missing', sets: [{ weightKg: 40, reps: 8 }] }], note: '', images: [] }),
    /在训练库中不存在/
  );
  assert.throws(
    () => engine.completeTraining(state, plan.id, D, { exercises: [{ actionId: BENCH, sets: [{ weightKg: 40 }] }], note: '', images: [] }),
    /次数/
  );

  state.actions.push({ id: 'orphan', categoryId: 'no-cat', name: '孤儿动作', type: 'strength', enabled: true });
  assert.throws(
    () => engine.completeTraining(state, plan.id, D, { exercises: [{ actionId: 'orphan', sets: [{ weightKg: 40, reps: 8 }] }], note: '', images: [] }),
    /所属部位不存在/
  );
  assert.throws(() => engine.completeTraining(state, plan.id, date.addDays(D, 1), payload(BENCH)), /休息日/);

  const noStart = cycleState('cycle_rest', [training(BENCH), rest()], date.addDays(D, 1));
  assert.throws(() => engine.completeTraining(noStart.state, noStart.plan.id, D, payload(BENCH)), /尚未开始/);
  const restStart = cycleState('cycle_rest', [rest(), training(BENCH)], D);
  assert.throws(() => engine.completeTraining(restStart.state, restStart.plan.id, D, payload(BENCH)), /当前不是训练节点/);
  engine.endPlan(state, plan.id, D);
  assert.throws(() => engine.completeTraining(state, plan.id, D, payload(BENCH)), /当前没有进行中的计划/);
});

test('completeTraining rejects repeated completion and cycle waiting dates', () => {
  const { state, plan } = weekState([BENCH]);
  engine.completeTraining(state, plan.id, D, payload(BENCH));
  assert.throws(() => engine.completeTraining(state, plan.id, D, payload(BENCH)), /不能重复完成/);
  const cycle = cycleState('cycle_training', [training(BENCH), training(SHOULDER)]);
  cycle.plan.availableDate = date.addDays(D, 1);
  assert.throws(() => engine.completeTraining(cycle.state, cycle.plan.id, D, payload(BENCH)), /下一个训练日尚未开始/);
});

test('plan lifecycle validates missing, ended and before-start edits', () => {
  const state = createInitialState();
  assert.throws(() => engine.createPlan(state, 'bad', D, cycle([training(BENCH)]), D), /未知的排期模式/);
  assert.throws(() => engine.createPlan(state, 'cycle_training', 'bad-date', cycle([training(BENCH)]), D), /开始日期格式不正确/);
  assert.throws(() => engine.createPlan(state, 'cycle_training', D, cycle([training(BENCH)]), date.addDays(D, 1)), /不能早于今天/);
  const start = date.addDays(D, 2);
  const plan = engine.createPlan(state, 'cycle_training', start, cycle([training(BENCH)]), D);
  const replacement = engine.editPlanVersion(state, plan.id, cycle([training(SHOULDER)]), D);
  assert.equal(replacement.currentVersion.nodes[0].items[0].actionId, SHOULDER);
  assert.equal(replacement.pendingVersion, null);
  assert.throws(() => engine.editPlanVersion(state, 'missing', cycle([training(BENCH)]), D), /计划不存在/);
  assert.throws(() => engine.endPlan(state, 'missing', D), /计划不存在/);
  assert.equal(engine.endPlan(state, plan.id, D).status, 'ended');
  assert.equal(plan.endedDate, D);
  assert.equal(plan.pendingVersion, null);
  assert.throws(() => engine.endPlan(state, plan.id, D), /已经结束/);
  assert.throws(() => engine.editPlanVersion(state, plan.id, cycle([training(BENCH)]), D), /已结束的计划不能编辑/);
});

test('update and delete workout error and success paths', () => {
  const empty = createInitialState();
  assert.throws(() => engine.updateTodayWorkout(empty, 'missing', D, payload(BENCH)), /当前没有进行中的计划/);
  assert.throws(() => engine.deleteTodayWorkout(empty, 'missing', D), /只有进行中计划当天的训练记录可以删除/);
  const { state, plan } = weekState([BENCH]);
  assert.throws(() => engine.updateTodayWorkout(state, plan.id, D, payload(BENCH)), /今天还没有训练记录/);
  assert.throws(() => engine.deleteTodayWorkout(state, plan.id, D), /今天没有可以删除的训练记录/);
  engine.completeTraining(state, plan.id, D, payload(BENCH));
  assert.throws(() => engine.updateTodayWorkout(state, plan.id, D, { exercises: [], note: '', images: [] }), /至少添加 1 个实际动作/);
  assert.throws(() => engine.deleteTodayWorkout(state, plan.id, '2026-12-29'), /今天没有可以删除的训练记录/);
});

test('skip rejects weekly, missing, early, completed, already processed and rest nodes', () => {
  const empty = createInitialState();
  assert.throws(() => engine.skipCurrentTraining(empty, 'missing', D), /当前没有进行中的计划/);
  const weeklyPlan = weekState([BENCH]);
  assert.throws(() => engine.skipCurrentTraining(weeklyPlan.state, weeklyPlan.plan.id, D), /自然周计划不支持手动跳过/);
  const early = cycleState('cycle_training', [training(BENCH)], date.addDays(D, 1));
  assert.throws(() => engine.skipCurrentTraining(early.state, early.plan.id, D), /尚未开始/);
  const done = cycleState('cycle_training', [training(BENCH)]);
  engine.completeTraining(done.state, done.plan.id, D, payload(BENCH));
  assert.throws(() => engine.skipCurrentTraining(done.state, done.plan.id, D), /今天已有训练记录/);
  const waiting = cycleState('cycle_training', [training(BENCH), training(SHOULDER)]);
  waiting.plan.availableDate = date.addDays(D, 1);
  assert.throws(() => engine.skipCurrentTraining(waiting.state, waiting.plan.id, D), /今天已经处理过当前训练节点/);
  const restStart = cycleState('cycle_rest', [rest(), training(BENCH)]);
  assert.throws(() => engine.skipCurrentTraining(restStart.state, restStart.plan.id, D), /当前不是训练节点，不能跳过/);
  const ended = cycleState('cycle_training', [training(BENCH)]);
  engine.endPlan(ended.state, ended.plan.id, D);
  assert.throws(() => engine.skipCurrentTraining(ended.state, ended.plan.id, D), /当前没有进行中的计划/);
});

test('getStreak handles empty, completed, missed and duplicate-day ordering', () => {
  const state = createInitialState();
  assert.equal(engine.getStreak(state, 'p'), 0);
  state.workouts.push({ planId: 'p', date: '2026-12-26' });
  state.missedEvents.push({ planId: 'p', date: '2026-12-27' });
  state.workouts.push({ planId: 'p', date: '2026-12-28' });
  state.workouts.push({ planId: 'other', date: '2026-12-29' });
  assert.equal(engine.getStreak(state, 'p'), 1);
  state.missedEvents.push({ planId: 'p', date: '2026-12-28' });
  assert.equal(engine.getStreak(state, 'p'), 0);
});

test('getNextUp covers weekly upcoming, pending versions, start skip and empty cycle', () => {
  const { state, plan } = weekState([BENCH, null, SHOULDER], D);
  const afterMonday = engine.getTodayInfo(state, plan, D);
  assert.equal(afterMonday.kind, 'training');
  assert.equal(engine.getNextUp(state, plan, D).node.items[0].actionId, SHOULDER);
  assert.equal(engine.getNextUp(state, plan, date.addDays(D, -1)).date, D);
  assert.equal(engine.getNextUp(state, plan, date.addDays(D, -30)), null);
  const pendingDays = Array.from({ length: 7 }, () => rest());
  pendingDays[1] = training(SHOULDER);
  engine.editPlanVersion(state, plan.id, weekly(pendingDays), D);
  const pending = engine.getNextUp(state, plan, date.addDays(D, 3));
  assert.equal(pending.node.items[0].actionId, SHOULDER);
  assert.equal(pending.date, date.addDays(D, 8));
  assert.equal(engine.getNextUp(state, null, D), null);
  plan.status = 'ended';
  assert.equal(engine.getNextUp(state, plan, D), null);

  const cyc = cycleState('cycle_rest', [rest(), training(BENCH)]);
  const next = engine.getNextUp(cyc.state, cyc.plan, D);
  assert.equal(next.kind, 'rest');
  const fake = { status: 'active', mode: 'cycle_training', currentVersion: { nodes: [] }, nodeIndex: 0, availableDate: D };
  assert.equal(engine.getNextUp(state, fake, D), null);
});

test('getTodayInfo covers completed, rest, missed, waiting and blocked branches', () => {
  const empty = createInitialState();
  assert.equal(engine.getTodayInfo(empty, null, D).kind, 'none');
  assert.equal(engine.getTodayInfo(empty, { status: 'ended' }, D).kind, 'ended');
  const { state, plan } = weekState([BENCH]);
  const beforeStart = engine.getTodayInfo(state, plan, date.addDays(D, -1));
  assert.equal(beforeStart.kind, 'not_started');
  assert.equal(beforeStart.daysUntilStart, 1);
  assert.equal(engine.getTodayInfo(state, plan, D).kind, 'training');
  engine.completeTraining(state, plan.id, D, payload(BENCH));
  const completed = engine.getTodayInfo(state, plan, D);
  assert.equal(completed.kind, 'completed');
  assert.equal(completed.next.date, date.addDays(D, 7));
  assert.equal(engine.getTodayInfo(state, plan, date.addDays(D, 1)).kind, 'rest');
  const blockedWeek = weekState([BENCH, null, BENCH]);
  blockedWeek.state.workouts.push({ id: 'foreign', planId: 'other', date: date.addDays(D, 2) });
  assert.equal(engine.getTodayInfo(blockedWeek.state, blockedWeek.plan, date.addDays(D, 2)).kind, 'blocked_today');

  const cyc = cycleState('cycle_training', [training(BENCH), training(SHOULDER)]);
  cyc.plan.availableDate = date.addDays(D, 2);
  const waiting = engine.getTodayInfo(cyc.state, cyc.plan, D);
  assert.equal(waiting.kind, 'waiting');
  assert.equal(waiting.availableDate, date.addDays(D, 2));
  cyc.plan.availableDate = D;
  assert.equal(engine.getTodayInfo(cyc.state, cyc.plan, D).kind, 'training');
  cyc.state.workouts.push({ planId: 'other', date: D });
  assert.equal(engine.getTodayInfo(cyc.state, cyc.plan, D).kind, 'blocked_today');
  cyc.state.workouts.length = 0;
  const restCycle = cycleState('cycle_rest', [rest(), training(BENCH)]);
  assert.equal(engine.getTodayInfo(restCycle.state, restCycle.plan, D).kind, 'rest');
  const missedCycle = cycleState('cycle_training', [training(BENCH), training(SHOULDER)]);
  engine.skipCurrentTraining(missedCycle.state, missedCycle.plan.id, D);
  assert.equal(engine.getTodayInfo(missedCycle.state, missedCycle.plan, D).kind, 'missed');
});

test('calendar status covers all six states and month cell grids', () => {
  const state = createInitialState();
  const weeklyPlan = { status: 'active', id: 'p', mode: 'weekly', startDate: D, restDates: [], currentVersion: weekly(Array.from({ length: 7 }, () => rest())), pendingVersion: null };
  assert.equal(stats.getCalendarStatus(state, null, D, D), 'blank');
  assert.equal(stats.getCalendarStatus(state, { status: 'ended' }, D, D), 'blank');
  assert.equal(stats.getCalendarStatus(state, weeklyPlan, date.addDays(D, -1), D), 'blank');
  assert.equal(stats.getCalendarStatus(state, weeklyPlan, date.addDays(D, 1), D), 'blank');
  weeklyPlan.restDates = [D];
  assert.equal(stats.getCalendarStatus(state, weeklyPlan, D, D), 'rest');
  state.workouts.push({ planId: 'p', date: D });
  assert.equal(stats.getCalendarStatus(state, weeklyPlan, D, D), 'training');
  state.workouts.length = 0;
  state.missedEvents.push({ planId: 'p', date: D });
  assert.equal(stats.getCalendarStatus(state, weeklyPlan, D, D), 'missed');
  state.missedEvents.length = 0;
  const weeklyToday = { ...weeklyPlan, restDates: [], currentVersion: weekly([training(BENCH), rest(), rest(), rest(), rest(), rest(), rest()]) };
  assert.equal(stats.getCalendarStatus(state, weeklyToday, date.addDays(D, 1), date.addDays(D, 1)), 'rest');
  assert.equal(stats.getCalendarStatus(state, weeklyToday, D, D), 'pending');
  assert.equal(stats.getCalendarStatus(state, weeklyToday, D, date.addDays(D, 2)), 'none');

  const restCycle = { status: 'active', id: 'c', mode: 'cycle_rest', startDate: D, restDates: [], currentVersion: cycle([training(BENCH), rest()]), pendingVersion: null, nodeIndex: 0, availableDate: D };
  assert.equal(stats.getCalendarStatus(state, restCycle, D, D), 'pending');
  restCycle.nodeIndex = 1;
  assert.equal(stats.getCalendarStatus(state, restCycle, D, D), 'rest');
  const pastRestCycle = { ...restCycle, startDate: date.addDays(D, -1), restDates: [D] };
  assert.equal(stats.getCalendarStatus(state, pastRestCycle, D, date.addDays(D, 1)), 'rest');
  restCycle.restDates = [];
  restCycle.availableDate = date.addDays(D, 2);
  assert.equal(stats.getCalendarStatus(state, restCycle, D, D), 'blank');
  const pastNoneCycle = { ...restCycle, startDate: date.addDays(D, -2), availableDate: D };
  assert.equal(stats.getCalendarStatus(state, pastNoneCycle, date.addDays(D, -1), D), 'none');

  const trainingCycle = { status: 'active', id: 't', mode: 'cycle_training', startDate: D, restDates: [], currentVersion: cycle([training(BENCH)]), pendingVersion: null, nodeIndex: 0, availableDate: D };
  assert.equal(stats.getCalendarStatus(state, trainingCycle, D, D), 'pending');
  assert.equal(stats.getCalendarStatus(state, trainingCycle, D, date.addDays(D, 1)), 'rest');

  assert.equal(stats.getStatusLabel('training'), '训练');
  assert.equal(stats.getStatusLabel('missing'), '');
  const cells = stats.buildMonthCells(state, weeklyToday, D, 2026, 12);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].blank, true);
  assert.equal(cells.find((cell) => cell.day === 28).isToday, true);
  const feb = stats.buildMonthCells(state, weeklyToday, D, 2024, 2);
  assert.equal(feb.filter((cell) => !cell.blank && cell.day === 29).length, 1);
});

test('statistics helpers cover detail formatting, periods and body metric options', () => {
  const state = createInitialState();
  assert.equal(stats.getPeriodStart('month', D), '2026-12-01');
  assert.equal(stats.getPeriodStart('week', D), D);
  assert.equal(stats.getPeriodStart('all', D), null);
  assert.equal(stats.inPeriod(D, 'week', D), true);
  assert.equal(stats.inPeriod(date.addDays(D, -7), 'week', D), false);
  assert.equal(stats.inPeriod(date.addDays(D, 1), 'all', D), false);
  assert.equal(stats.inPeriod(D, 'all', D), true);
  assert.equal(stats.getWorkoutDetail(null), null);
  assert.deepEqual(stats.getWorkoutDetail({}).exercises, []);
  assert.equal(stats.getWorkoutDetail({}).plannedText, '');
  const detail = stats.getWorkoutDetail({
    id: 'w', date: D, note: '备注', images: ['/a.jpg'],
    planned: [{ actionName: '杠铃卧推', categoryName: '胸', type: 'strength', targets: { sets: 3, reps: 8, weightKg: 40 } }],
    exercises: [{ id: 'e', actionName: '杠铃卧推', categoryName: '胸', type: 'strength', sets: [{ weightKg: 40, reps: 8 }], pr: true, prNote: '新重量' }]
  });
  assert.equal(detail.plannedText, '杠铃卧推（3 组 × 8 次 · 40 kg）');
  assert.equal(detail.exercises[0].setsText, '40 kg × 8');
  assert.equal(detail.exercises[0].prNote, '新重量');
  assert.deepEqual(detail.images, ['/a.jpg']);

  const custom = require('../utils/body').addCustomMetric(state, '颈围');
  const options = stats.getBodyMetricOptions(state);
  assert.equal(options[0].key, 'weight');
  assert.equal(options[options.length - 1].id === undefined, true);
  assert.equal(stats.findBodyMetric(state, custom.id).label, '颈围');
  assert.equal(stats.findBodyMetric(state, 'missing'), null);
  state.bodyRecords.push({ date: D, values: { weight: 65.5, custom: 'not-number' } });
  assert.deepEqual(stats.getBodySeries(state, 'weight', 'all', D), [{ date: D, value: 65.5 }]);
  assert.deepEqual(stats.getBodySeries(state, 'missing', 'all', D), []);
});

if (failures.length) {
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exitCode = 1;
} else {
  console.log(`\n${passed} tests passed.`);
}
