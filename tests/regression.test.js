const assert = require('node:assert/strict');
const date = require('../utils/date');
const engine = require('../utils/engine');
const library = require('../utils/library');
const validation = require('../utils/validation');
const { createInitialState } = require('../utils/catalog');

const BENCH = 'a_barbell_bench';
const SHOULDER = 'a_barbell_ohp';
const PLANK = 'a_plank';

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error.message.split('\n')[0]);
    failures.push(error);
  }
}

function training(actionId) {
  return { kind: 'training', items: [{ actionId, targets: {} }] };
}

function payload(actionId, extra) {
  return {
    exercises: [{ actionId, sets: [{ weightKg: 40, reps: 8 }], pr: false, prNote: '' }],
    note: '',
    images: [],
    ...(extra || {})
  };
}

console.log('regression tests');

test('editing today keeps the completion snapshot for existing exercises', () => {
  const state = createInitialState();
  const start = date.startOfWeek('2026-12-30');
  const custom = library.addCustomAction(state, {
    categoryId: 'cat_chest',
    name: '晨间卧推',
    type: 'strength'
  });
  const version = {
    kind: 'weekly',
    days: Array.from({ length: 7 }, (_, index) =>
      index === 0 ? training(custom.id) : { kind: 'rest', items: [] }
    )
  };
  const plan = engine.createPlan(state, 'weekly', start, version, start);
  const workout = engine.completeTraining(state, plan.id, start, payload(custom.id));
  const original = workout.exercises[0];

  library.renameCategory(state, 'cat_chest', '胸部');
  library.renameCustomAction(state, custom.id, '晚间卧推');

  const updated = engine.updateTodayWorkout(state, plan.id, start, {
    exercises: [
      {
        id: original.id,
        actionId: original.actionId,
        sets: original.sets,
        pr: false,
        prNote: ''
      },
      { actionId: custom.id, sets: [{ weightKg: 35, reps: 10 }], pr: false, prNote: '' }
    ],
    note: '只改了备注',
    images: []
  });

  assert.equal(updated.exercises[0].actionName, '晨间卧推');
  assert.equal(updated.exercises[0].categoryName, '胸');
  assert.equal(updated.exercises[1].actionName, '晚间卧推');
  assert.equal(updated.exercises[1].categoryName, '胸部');
  assert.equal(updated.note, '只改了备注');
});

test('deleting today in a cycle plan keeps edits saved for the next cycle', () => {
  const state = createInitialState();
  const start = '2026-12-28';
  const plan = engine.createPlan(
    state,
    'cycle_training',
    start,
    { kind: 'cycle', nodes: [training(BENCH), training(SHOULDER)] },
    start
  );
  engine.completeTraining(state, plan.id, start, payload(BENCH));
  const nextVersion = { kind: 'cycle', nodes: [training(PLANK)] };
  engine.editPlanVersion(state, plan.id, nextVersion, start);

  engine.deleteTodayWorkout(state, plan.id, start);

  assert.equal(plan.nodeIndex, 0);
  assert.equal(plan.availableDate, start);
  assert.equal(plan.currentVersion.nodes[0].items[0].actionId, BENCH);
  assert.ok(plan.pendingVersion);
  assert.equal(plan.pendingVersion.nodes[0].items[0].actionId, PLANK);
});

test('a skipped day cannot be completed or skipped again through a new plan', () => {
  const state = createInitialState();
  const start = '2026-12-28';
  const first = engine.createPlan(
    state,
    'cycle_training',
    start,
    { kind: 'cycle', nodes: [training(SHOULDER)] },
    start
  );
  engine.skipCurrentTraining(state, first.id, start);
  engine.endPlan(state, first.id, start);
  const second = engine.createPlan(
    state,
    'cycle_training',
    start,
    { kind: 'cycle', nodes: [training(BENCH)] },
    start
  );

  assert.throws(() => engine.completeTraining(state, second.id, start, payload(BENCH)), /跳过|漏练/);
  assert.throws(() => engine.skipCurrentTraining(state, second.id, start), /跳过|漏练/);
});

test('action type validation accepts only own exercise type keys', () => {
  const state = createInitialState();
  assert.equal(validation.isValidExerciseType('toString'), false);
  assert.ok(library.validateActionType('toString'));
  assert.throws(
    () => library.addCustomAction(state, { categoryId: 'cat_chest', name: '测试动作', type: 'toString' }),
    /有效/
  );
});

if (failures.length) {
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exitCode = 1;
} else {
  console.log(`\n${passed} tests passed.`);
}
