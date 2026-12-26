const assert = require('node:assert/strict');
const path = require('node:path');
const { createInitialState } = require('../utils/catalog');
const { STORAGE_KEY } = require('../utils/constants');

let memory = {};
let confirmResult = true;
let lastModal = null;
let lastToast = null;
let navCalls = [];

const mockFs = {
  unlinkSync() {},
  accessSync() {},
  mkdirSync() {},
  copyFile(options) { if (options && options.success) options.success(); },
  statSync() { return { size: 0 }; }
};

global.wx = {
  env: { USER_DATA_PATH: '/mock_user_data' },
  getStorageSync(key) {
    return memory[key] === undefined ? '' : clone(memory[key]);
  },
  setStorageSync(key, value) {
    memory[key] = clone(value);
  },
  showToast(options) { lastToast = options; },
  showModal(options) {
    lastModal = options;
    if (options && options.success) {
      options.success({ confirm: confirmResult, cancel: !confirmResult });
    }
  },
  switchTab(options) { navCalls.push({ type: 'switchTab', url: options.url }); if (options.success) options.success(); },
  navigateTo(options) { navCalls.push({ type: 'navigateTo', url: options.url }); if (options.success) options.success(); },
  hideTabBar() {},
  showTabBar() {},
  getFileSystemManager() { return mockFs; },
  createSelectorQuery() {
    return {
      in() { return this; },
      select() { return this; },
      fields() { return this; },
      exec(callback) { callback([]); }
    };
  },
  getWindowInfo() { return { pixelRatio: 2 }; },
  getSystemInfoSync() { return { pixelRatio: 2 }; },
  getImageInfo() { if (this && this.fail) this.fail(); },
  chooseMedia() {},
  compressImage() {}
};

const date = require('../utils/date');
const storage = require('../utils/storage');
const engine = require('../utils/engine');
const body = require('../utils/body');

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function resetApp() {
  memory = {};
  confirmResult = true;
  lastModal = null;
  lastToast = null;
  navCalls = [];
}

function setMemoryState(state) {
  memory[STORAGE_KEY] = clone(state);
}

function setDataPath(target, rawPath, value) {
  const bits = rawPath.replace(/\[(\d+)\]/g, '.$1').split('.');
  let cursor = target;
  for (let i = 0; i < bits.length - 1; i += 1) {
    const key = bits[i];
    if (cursor[key] === undefined || cursor[key] === null) cursor[key] = /^\d+$/.test(bits[i + 1]) ? [] : {};
    cursor = cursor[key];
  }
  cursor[bits[bits.length - 1]] = value;
}

function instantiatePage(name) {
  let definition = null;
  const previous = global.Page;
  global.Page = (config) => { definition = config; };
  const pagePath = path.resolve(__dirname, '..', 'pages', name, 'index.js');
  delete require.cache[require.resolve(pagePath)];
  require(pagePath);
  global.Page = previous;
  assert.ok(definition, `Page() not called for ${name}`);
  const instance = { data: clone(definition.data || {}) };
  Object.keys(definition).forEach((key) => {
    if (key === 'data') return;
    instance[key] = typeof definition[key] === 'function'
      ? definition[key].bind(instance)
      : clone(definition[key]);
  });
  instance.setData = function setData(patch, callback) {
    Object.keys(patch || {}).forEach((key) => setDataPath(this.data, key, clone(patch[key])));
    if (typeof callback === 'function') callback();
  };
  return instance;
}

function evt(dataset, detail) {
  return { currentTarget: { dataset: dataset || {} }, detail: detail || {} };
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    if (lastModal) console.error('last modal:', lastModal.title, lastModal.content);
    if (lastToast) console.error('last toast:', lastToast.title);
    throw error;
  }
}

function workoutPayload(exercises, note) {
  return { exercises, note: note || '', images: [] };
}

async function main() {
  console.log('page-flow tests (mock WeChat runtime)');

  await test('home shows empty state; plan page creates a weekly plan through handlers', async () => {
    resetApp();
    let home = instantiatePage('home');
    home.onShow();
    assert.equal(home.data.stateKind, 'empty');
    assert.equal(home.data.infoKind, 'none');

    const planPage = instantiatePage('plan');
    planPage.onShow();
    assert.equal(planPage.data.hasActive, false);
    planPage.openCreate();
    assert.equal(planPage.data.editorOpen, true);
    assert.equal(planPage.data.editorStep, 1);
    planPage.goScheduleStep();
    assert.equal(planPage.data.editorStep, 2);
    assert.equal(planPage.data.draftNodes.length, 7);
    assert.equal(planPage.data.draftNodes[0].kind, 'training');
    planPage.openAddItem(evt({ node: 0 }));
    assert.equal(planPage.data.itemEditor.open, true);
    assert.ok(planPage.data.itemEditor.actionOptions.length > 0);
    planPage.saveItem();
    assert.equal(planPage.data.itemEditor.open, false);
    assert.equal(planPage.data.draftNodes[0].items.length, 1);
    planPage.saveDraft();
    assert.equal(planPage.data.editorOpen, false);
    assert.equal(planPage.data.hasActive, true);

    const state = storage.loadState();
    assert.equal(state.plans.length, 1);
    assert.equal(state.plans[0].status, 'active');
    assert.equal(state.plans[0].mode, 'weekly');
    const item = state.plans[0].currentVersion.days[0].items[0];
    assert.equal(item.targets.sets, undefined);

    home = instantiatePage('home');
    home.onShow();
    assert.equal(home.data.stateKind, 'active');
    assert.ok(home.data.planModeLabel);

    planPage.openEditPlan();
    assert.equal(planPage.data.editorMode, 'edit');
    assert.equal(planPage.data.editorStep, 2);
    assert.equal(planPage.data.draftNodes[0].items.length, 1);
    planPage.openAddItem(evt({ node: 0 }));
    planPage.saveItem();
    planPage.saveDraft();
    const edited = storage.loadState();
    assert.ok(edited.plans[0].pendingVersion);
    assert.equal(edited.plans[0].pendingVersion.days[0].items.length, 2);
    assert.equal(edited.plans[0].currentVersion.days[0].items.length, 1);
    assert.equal(planPage.data.hasPending, true);
  });

  await test('plan page creates a one-node mode③ cycle with optional target values', async () => {
    resetApp();
    const planPage = instantiatePage('plan');
    planPage.onShow();
    planPage.openCreate();
    planPage.selectMode(evt({ mode: 'cycle_training' }));
    planPage.goScheduleStep();
    assert.equal(planPage.data.draftNodes.length, 4);
    planPage.changeCycleLength(evt({ delta: '-1' }));
    planPage.changeCycleLength(evt({ delta: '-1' }));
    planPage.changeCycleLength(evt({ delta: '-1' }));
    assert.equal(planPage.data.draftNodes.length, 1);
    planPage.openAddItem(evt({ node: 0 }));
    assert.equal(planPage.data.itemEditor.selectedType, 'cardio');
    planPage.onTargetInput(evt({ field: 'targetSets' }, { value: '3' }));
    planPage.onTargetInput(evt({ field: 'targetDuration' }, { value: '20' }));
    planPage.saveItem();
    assert.equal(planPage.data.draftNodes[0].items.length, 1);
    planPage.saveDraft();
    const state = storage.loadState();
    assert.equal(state.plans.length, 1);
    assert.equal(state.plans[0].mode, 'cycle_training');
    assert.equal(state.plans[0].currentVersion.nodes.length, 1);
    const item = state.plans[0].currentVersion.nodes[0].items[0];
    assert.equal(item.targets.sets, 3);
    assert.equal(item.targets.durationSec, 1200);
  });

  await test('workout page can add a non-plan cardio action from the picker and save duration', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    engine.createPlan(
      state,
      'cycle_training',
      today,
      { kind: 'cycle', nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }] }] },
      today
    );
    setMemoryState(state);
    const workout = instantiatePage('workout');
    workout.onLoad();
    workout.openActionPicker();
    assert.equal(workout.data.actionPicker.open, true);
    workout.onPickerActionChange(evt({}, { value: '1' }));
    assert.equal(workout.data.actionPicker.actionOptions[1].name, '慢跑');
    workout.addFromPicker();
    assert.equal(workout.data.exercises.length, 1);
    assert.equal(workout.data.exercises[0].type, 'cardio');
    workout.onSetInput(evt({ ei: 0, si: 0, field: 'durationMin' }, { value: '30' }));
    await workout.saveWorkout();
    const stored = storage.loadState();
    assert.equal(stored.workouts.length, 1);
    assert.equal(stored.workouts[0].exercises[0].actionName, '慢跑');
    assert.equal(stored.workouts[0].exercises[0].sets[0].durationSec, 1800);
  });

  await test('ending the plan through handlers produces ended state and blocks new plan until ended', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    engine.createPlan(
      state,
      'weekly',
      today,
      { kind: 'weekly', days: Array.from({ length: 7 }, (_, index) => ({ kind: index === 0 ? 'training' : 'rest', items: index === 0 ? [{ actionId: 'a_barbell_bench', targets: {} }] : [] })) },
      today
    );
    setMemoryState(state);
    const planPage = instantiatePage('plan');
    planPage.onShow();
    await planPage.endPlan();
    const stored = storage.loadState();
    assert.equal(stored.plans[0].status, 'ended');
    assert.equal(planPage.data.hasActive, false);
    assert.equal(planPage.data.hasEnded, true);
    const home = instantiatePage('home');
    home.onShow();
    assert.equal(home.data.stateKind, 'ended');
  });

  await test('workout page: add from plan, validate sets, complete, edit, PR, delete', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    const plan = engine.createPlan(
      state,
      'cycle_training',
      today,
      { kind: 'cycle', nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: { sets: 4, reps: 8 } }] }] },
      today
    );
    setMemoryState(state);

    let home = instantiatePage('home');
    home.onShow();
    assert.equal(home.data.infoKind, 'training');

    let workout = instantiatePage('workout');
    workout.onLoad();
    workout.onShow();
    assert.equal(workout.data.loaded, true);
    assert.equal(workout.data.blocked, false);
    assert.equal(workout.data.isEditing, false);
    assert.equal(workout.data.plannedItems.length, 1);
    assert.equal(workout.data.plannedItems[0].targetText, '4 组 × 8 次');
    workout.addFromPlan(evt({ index: 0 }));
    assert.equal(workout.data.exercises.length, 1);
    assert.equal(workout.data.exercises[0].type, 'strength');
    workout.onSetInput(evt({ ei: 0, si: 0, field: 'weightKg' }, { value: '40' }));
    workout.onSetInput(evt({ ei: 0, si: 0, field: 'reps' }, { value: '8' }));
    await workout.saveWorkout();
    assert.equal(navCalls[navCalls.length - 1].url, '/pages/home/index');

    let stored = storage.loadState();
    assert.equal(stored.workouts.length, 1);
    assert.equal(stored.workouts[0].exercises[0].sets[0].weightKg, 40);
    assert.equal(stored.workouts[0].planned[0].actionName, '杠铃卧推');
    assert.equal(stored.workouts[0].planned[0].targetText, '4 组 × 8 次');
    assert.equal(engine.getActivePlan(stored).availableDate, date.addDays(today, 1));

    const editing = instantiatePage('workout');
    editing.onLoad();
    editing.onShow();
    assert.equal(editing.data.isEditing, true);
    assert.equal(editing.data.exercises.length, 1);
    assert.equal(editing.data.exercises[0].sets[0].weightKg, '40');
    editing.onNoteInput(evt({}, { value: '第一次训练，状态不错' }));
    editing.onPrChange(evt({ ei: 0 }, { value: true }));
    editing.onPrNoteInput(evt({ ei: 0 }, { value: '今天 5 公里配速 5 分 30 秒' }));
    await editing.saveWorkout();

    stored = storage.loadState();
    assert.equal(stored.workouts.length, 1);
    assert.equal(stored.workouts[0].pr, undefined);
    assert.equal(stored.workouts[0].exercises[0].pr, true);
    assert.match(stored.workouts[0].exercises[0].prNote, /5 公里/);
    assert.equal(stored.workouts[0].note, '第一次训练，状态不错');

    await editing.deleteTodayRecord();
    stored = storage.loadState();
    assert.equal(stored.workouts.length, 0);
    assert.equal(engine.getActivePlan(stored).nodeIndex, 0);
    assert.equal(engine.getActivePlan(stored).availableDate, today);
    assert.equal(engine.getLatestEndedPlan(stored), null);
  });

  await test('completed workout with zero actions is rejected', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    engine.createPlan(
      state,
      'cycle_training',
      today,
      { kind: 'cycle', nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }] }] },
      today
    );
    setMemoryState(state);
    const workout = instantiatePage('workout');
    workout.onLoad();
    await workout.saveWorkout();
    assert.equal(storage.loadState().workouts.length, 0);
    assert.match(lastModal.content, /至少添加 1 个实际动作/);
    assert.equal(workout.data.blocked, false);
  });

  await test('body page saves, adds/renames custom metric, updates and deletes today', async () => {
    resetApp();
    const page = instantiatePage('body');
    page.onShow();
    assert.equal(page.data.fields.length, 7);
    assert.equal(page.data.hasTodayRecord, false);
    page.onFieldInput(evt({ index: 0 }, { value: '65.5' }));
    page.onFieldInput(evt({ index: 1 }, { value: '80.5' }));
    page.saveTodayRecord();
    let state = storage.loadState();
    assert.equal(state.bodyRecords.length, 1);
    assert.equal(state.bodyRecords[0].values.weight, 65.5);
    assert.equal(state.bodyRecords[0].values.waist, 80.5);
    assert.equal(page.data.hasTodayRecord, true);

    page.openAddMetric();
    page.onMetricNameInput(evt({}, { value: '颈围' }));
    page.saveMetric();
    state = storage.loadState();
    assert.equal(state.customMetrics.length, 1);
    assert.equal(page.data.fields.length, 8);
    assert.equal(page.data.fields[7].label, '颈围');

    const metricId = state.customMetrics[0].id;
    page.openRenameMetric(evt({ id: metricId }));
    page.onMetricNameInput(evt({}, { value: '前臂围' }));
    page.saveMetric();
    assert.equal(storage.loadState().customMetrics[0].name, '前臂围');
    assert.equal(page.data.fields[7].label, '前臂围');
    page.onFieldInput(evt({ index: 7 }, { value: '25.5' }));
    page.saveTodayRecord();
    state = storage.loadState();
    assert.equal(state.bodyRecords[0].values[metricId], 25.5);

    await page.deleteTodayRecord();
    assert.equal(storage.loadState().bodyRecords.length, 0);
    assert.equal(page.data.hasTodayRecord, false);
  });

  await test('library page adds a category with its first action, adds/renames/toggles actions and categories', async () => {
    resetApp();
    const page = instantiatePage('library');
    page.onShow();
    assert.equal(page.data.categories.length, 8);
    assert.equal(page.data.categories[0].actions.length, 6);

    page.openAddCategory();
    page.onNewCategoryNameInput(evt({}, { value: '拉伸' }));
    page.onNewCategoryActionInput(evt({}, { value: '颈肩拉伸' }));
    page.onNewCategoryTypeChange(evt({}, { value: '2' }));
    page.saveNewCategory();
    let state = storage.loadState();
    assert.equal(state.categories.length, 9);
    assert.equal(state.actions.length, 49);
    const category = state.categories[8];
    assert.equal(category.name, '拉伸');
    assert.equal(state.actions[48].type, 'timed');

    page.openAddAction(evt({ id: category.id }));
    page.onActionNameInput(evt({}, { value: '猫牛式' }));
    page.onActionTypeChange(evt({}, { value: '1' }));
    page.saveAction();
    state = storage.loadState();
    const added = state.actions.find((action) => action.name === '猫牛式');
    assert.ok(added);
    assert.equal(added.type, 'bodyweight');

    page.openRenameAction(evt({ id: added.id }));
    page.onActionNameInput(evt({}, { value: '猫牛式伸展' }));
    page.saveAction();
    state = storage.loadState();
    assert.equal(state.actions.find((action) => action.id === added.id).name, '猫牛式伸展');

    page.toggleAction(evt({ id: added.id }));
    assert.equal(storage.loadState().actions.find((action) => action.id === added.id).enabled, false);
    page.toggleAction(evt({ id: added.id }));
    assert.equal(storage.loadState().actions.find((action) => action.id === added.id).enabled, true);

    page.toggleCategory(evt({ id: category.id }));
    state = storage.loadState();
    assert.equal(state.categories.find((item) => item.id === category.id).enabled, false);
    page.toggleCategory(evt({ id: category.id }));
    assert.equal(storage.loadState().categories.find((item) => item.id === category.id).enabled, true);
  });

  await test('stats page reads summaries, switches period, selects calendar day and body metric', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    const plan = engine.createPlan(
      state,
      'cycle_training',
      today,
      {
        kind: 'cycle',
        nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }, { actionId: 'a_jog', targets: {} }] }]
      },
      today
    );
    engine.completeTraining(state, plan.id, today, workoutPayload([
      { actionId: 'a_barbell_bench', sets: [{ weightKg: 40, reps: 8 }, { weightKg: 45, reps: 6 }], pr: true, prNote: '5 公里配速 5 分 30 秒' },
      { actionId: 'a_jog', sets: [{ durationSec: 900 }], pr: false, prNote: '' }
    ], '统计用'));
    state.bodyRecords.push({ id: 'b1', date: today, values: { weight: 65.5 }, createdAt: 1, updatedAt: 1 });
    setMemoryState(state);

    const page = instantiatePage('stats');
    page.onShow();
    assert.equal(page.data.hasPlan, true);
    assert.equal(page.data.trainingCount, 1);
    assert.equal(page.data.completionRateText, '100.0%');
    assert.equal(page.data.streak, 1);
    assert.equal(page.data.strengthGroups.length, 1);
    assert.equal(page.data.strengthGroups[0].totalSets, 2);
    assert.equal(page.data.strengthGroups[0].totalReps, 14);
    assert.equal(page.data.durationGroups.length, 1);
    assert.equal(page.data.durationGroups[0].totalDurationSec, 900);
    assert.equal(page.data.prEntries.length, 1);
    assert.match(page.data.prEntries[0].note, /配速/);
    assert.equal(page.data.selectedDetail.status, 'training');
    assert.equal(page.data.selectedDetail.workout.exercises.length, 2);
    assert.equal(page.data.bodyPoints.length, 1);

    page.setPeriod(evt({ period: 'month' }));
    assert.equal(page.data.period, 'month');
    assert.equal(page.data.trainingCount, 1);
    page.setPeriod(evt({ period: 'all' }));
    assert.equal(page.data.period, 'all');
    page.setPeriod(evt({ period: 'week' }));
    assert.equal(page.data.period, 'week');

    page.selectDay(evt({ date: today }));
    assert.equal(page.data.selectedDetail.status, 'training');
    assert.equal(page.data.selectedDetail.workout.exercises[0].sets.length, 2);
  });

  console.log(`\n${passed} page-flow tests passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
