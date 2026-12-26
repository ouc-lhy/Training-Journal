const assert = require('node:assert/strict');
const { createInitialState } = require('../utils/catalog');
const library = require('../utils/library');
const body = require('../utils/body');
const validation = require('../utils/validation');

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

console.log('validation / library / body tests');

test('set validation distinguishes four exercise types', () => {
  assert.equal(validation.validateSet('strength', { weightKg: 40, reps: 8 }), null);
  assert.match(validation.validateSet('strength', { weightKg: 0, reps: 8 }), /重量/);
  assert.match(validation.validateSet('strength', { weightKg: 40, reps: 8.5 }), /次数/);
  assert.equal(validation.validateSet('bodyweight', { reps: 12 }), null);
  assert.equal(validation.validateSet('bodyweight', { reps: 12, addedWeightKg: 0 }), null);
  assert.equal(validation.validateSet('bodyweight', { reps: 12, addedWeightKg: '' }), null);
  assert.match(validation.validateSet('bodyweight', { reps: 12, addedWeightKg: -1 }), /负重/);
  assert.equal(validation.validateSet('timed', { durationSec: 60 }), null);
  assert.equal(validation.validateSet('cardio', { durationSec: 900 }), null);
  assert.match(validation.validateSet('cardio', { durationSec: 0 }), /时长/);
});

test('workout requires real action, but meta validation stays independent', () => {
  assert.match(validation.validateWorkoutMeta({ exercises: [], note: '', images: [] }), /至少添加 1 个实际动作/);
  assert.match(validation.validatePrNote('x'.repeat(101)), /最多 100 字/);
  assert.match(validation.validateNote('x'.repeat(501)), /最多 500 字/);
  assert.match(validation.validateWorkoutMeta({ exercises: [{ actionId: 'a' }], images: new Array(10).fill('x') }), /图片最多 9 张/);
});

test('custom category requires at least one action and normalized unique name', () => {
  const state = createInitialState();
  const created = library.addCategoryWithAction(state, {
    name: '  拉伸  ',
    actionName: '颈肩拉伸',
    actionType: 'timed'
  });
  assert.equal(created.category.name, '拉伸');
  assert.equal(created.action.type, 'timed');
  assert.ok(state.actions.some((action) => action.id === created.action.id));
  assert.throws(
    () => library.addCategoryWithAction(state, { name: '拉伸', actionName: '另一个动作', actionType: 'timed' }),
    /同名大类/
  );
  assert.throws(
    () => library.addCategoryWithAction(state, { name: '核心', actionName: '死虫式', actionType: 'not-a-type' }),
    /有效的动作类型/
  );
});

test('custom action naming uses trim + case-insensitive uniqueness inside one category', () => {
  const state = createInitialState();
  const created = library.addCustomAction(state, { categoryId: 'cat_chest', name: '  Cable Fly ', type: 'strength' });
  assert.equal(created.name, 'Cable Fly');
  assert.throws(
    () => library.addCustomAction(state, { categoryId: 'cat_chest', name: 'cable fly', type: 'strength' }),
    /同名动作/
  );
  assert.doesNotThrow(() => library.addCustomAction(state, { categoryId: 'cat_back', name: 'Cable Fly', type: 'strength' }));
  library.renameCustomAction(state, created.id, '绳索飞鸟');
  assert.equal(library.getAction(state, created.id).name, '绳索飞鸟');
  assert.throws(() => library.renameCustomAction(state, 'a_barbell_bench', '改名'), /预设动作/);
});

test('disabling a category hides it and its actions from new selectors until re-enabled', () => {
  const state = createInitialState();
  library.setCategoryEnabled(state, 'cat_chest', false);
  assert.equal(library.selectableCategories(state).some((cat) => cat.id === 'cat_chest'), false);
  assert.equal(library.actionsForCategory(state, 'cat_chest', true).every((action) => action.enabled), true);
  library.setCategoryEnabled(state, 'cat_chest', true);
  assert.equal(library.selectableCategories(state).some((cat) => cat.id === 'cat_chest'), true);
});

test('custom circumference names are normalized, unique against fixed fields, capped at 10', () => {
  const state = createInitialState();
  assert.throws(() => body.addCustomMetric(state, ' 腰围 '), /基础项目/);
  const created = body.addCustomMetric(state, ' 颈围 ');
  assert.equal(created.name, '颈围');
  assert.throws(() => body.addCustomMetric(state, '颈围'), /同名围度/);
  body.renameCustomMetric(state, created.id, '前臂围');
  assert.equal(state.customMetrics[0].name, '前臂围');
  for (let i = state.customMetrics.length; i < 10; i += 1) body.addCustomMetric(state, `围度${i}`);
  assert.throws(() => body.addCustomMetric(state, '第十一项'), /最多 10 项/);
});

test('body record stores one entry per day, optional fields, at least one value', () => {
  const state = createInitialState();
  assert.match(validation.validateBodyValues({}, []), /至少填写一项/);
  assert.match(validation.validateBodyValues({ weight: 0 }, []), /体重需在/);
  assert.equal(validation.validateBodyValues({ weight: 65.5 }, []), null);
  body.upsertTodayBodyRecord(state, '2026-12-26', { weight: 65.5 });
  assert.equal(state.bodyRecords.length, 1);
  body.upsertTodayBodyRecord(state, '2026-12-26', { weight: 66, waist: 80.5 });
  assert.equal(state.bodyRecords.length, 1);
  assert.equal(state.bodyRecords[0].values.waist, 80.5);
  assert.equal(state.bodyRecords[0].values.weight, 66);
  body.upsertTodayBodyRecord(state, '2026-12-27', { weight: 65.8 });
  assert.equal(state.bodyRecords.length, 2);
  body.deleteTodayBodyRecord(state, '2026-12-26');
  assert.equal(state.bodyRecords.length, 1);
  assert.equal(state.bodyRecords[0].date, '2026-12-27');
});

console.log(`\n${passed} tests passed.`);
