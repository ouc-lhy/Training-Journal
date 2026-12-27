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
  getImageInfo(options) {
    if (options && options.success) options.success({ type: 'jpeg', width: 100, height: 100 });
  },
  chooseMedia(options) {
    if (options && options.success) {
      options.success({ tempFiles: [{ tempFilePath: '/tmp/pick.jpg', size: 10 }] });
    }
  },
  compressImage() {}
};

const date = require('../utils/date');
const storage = require('../utils/storage');
const engine = require('../utils/engine');
const format = require('../utils/format');
const body = require('../utils/body');

const BENCH = 'a_barbell_bench';
const SHOULDER = 'a_barbell_ohp';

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

function training(actionId) {
  return { kind: 'training', items: [{ actionId, targets: {} }] };
}

function rest() {
  return { kind: 'rest', items: [] };
}

function cycle(nodes) {
  return { kind: 'cycle', nodes };
}

function weekly(days) {
  return { kind: 'weekly', days };
}

function cycleState(mode, nodes, start) {
  const today = date.todayString();
  const state = createInitialState();
  const plan = engine.createPlan(state, mode, start || today, cycle(nodes), today);
  engine.ensureState(state, today);
  return { state, plan };
}

function payload(actionId, overrides) {
  return {
    exercises: [{ actionId, sets: [{ weightKg: 40, reps: 8 }], pr: false, prNote: '' }],
    note: '',
    images: [],
    ...(overrides || {})
  };
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error.message);
    failures.push(error);
  }
}

function installCanvas() {
  const counters = { fillText: 0, moveTo: 0, lineTo: 0, stroke: 0, arc: 0, fill: 0, clearRect: 0, scale: 0 };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(counters, prop)) {
        return () => { counters[prop] += 1; };
      }
      if (prop in target) return target[prop];
      target[prop] = () => {};
      return target[prop];
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    }
  });
  const node = { width: 0, height: 0, getContext() { return ctx; } };
  const previous = global.wx.createSelectorQuery;
  global.wx.createSelectorQuery = () => ({
    in() { return this; },
    select() { return this; },
    fields() { return this; },
    exec(callback) { callback([{ node, width: 300, height: 160 }]); }
  });
  return { counters, node, restore() { global.wx.createSelectorQuery = previous; } };
}

async function main() {
  console.log('white-box page tests');

  await test('home renders empty, ended, before-start, training, completed, rest, missed, waiting and blocked states', async () => {
    resetApp();
    const today = date.todayString();
    const home = instantiatePage('home');
    home.onShow();
    assert.equal(home.data.stateKind, 'empty');
    assert.equal(home.data.infoKind, 'none');
    home.handleSkip();
    await Promise.resolve();

    let state = createInitialState();
    let plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    engine.endPlan(state, plan.id, today);
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.stateKind, 'ended');
    assert.ok(home.data.endedPlan);

    state = createInitialState();
    engine.createPlan(state, 'cycle_training', date.addDays(today, 1), cycle([training(BENCH)]), today);
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'not_started');

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'training');
    assert.equal(home.data.plannedItems.length, 1);
    navCalls = [];
    home.goPlan();
    home.goStats();
    home.goBody();
    home.goWorkout();
    assert.deepEqual(navCalls.map((call) => call.url), [
      '/pages/plan/index',
      '/pages/stats/index',
      '/pages/body/index',
      '/pages/workout/index'
    ]);
    confirmResult = false;
    await home.handleSkip();
    assert.equal(storage.loadState().missedEvents.length, 0);
    confirmResult = true;
    await home.handleSkip();
    assert.equal(home.data.infoKind, 'missed');
    assert.equal(storage.loadState().missedEvents.length, 1);

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(SHOULDER)]), today);
    engine.completeTraining(state, plan.id, today, payload(SHOULDER));
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'completed');
    assert.equal(home.data.workout.actionCount, 1);
    assert.equal(home.data.workout.setCount, 1);

    state = createInitialState();
    const restIndex = date.dayOfWeek(today);
    const weeklyDays = Array.from({ length: 7 }, (_, index) =>
      index === restIndex ? rest() : training(BENCH)
    );
    engine.createPlan(state, 'weekly', today, weekly(weeklyDays), today);
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'rest');

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    plan.availableDate = date.addDays(today, 2);
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'waiting');

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    state.workouts.push({ id: 'foreign', planId: 'other', date: today });
    setMemoryState(state);
    home.onShow();
    assert.equal(home.data.infoKind, 'blocked_today');
  });

  await test('stats page draws both multi-point and single-point charts and switches month and metric', async () => {
    resetApp();
    const today = date.todayString();
    const state = createInitialState();
    engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    const metric = body.addCustomMetric(state, '颈围');
    state.bodyRecords.push(
      { id: 'b1', date: date.addDays(today, -1), values: { weight: 65.5, [metric.id]: 30 }, createdAt: 1, updatedAt: 1 },
      { id: 'b2', date: today, values: { weight: 65.8, [metric.id]: 30.2 }, createdAt: 1, updatedAt: 1 }
    );
    setMemoryState(state);
    const canvas = installCanvas();
    try {
      const page = instantiatePage('stats');
      page.onShow();
      assert.equal(page.data.hasPlan, true);
      assert.ok(page.data.bodyPoints.length >= 1);
      assert.ok(canvas.counters.arc > 0);
      assert.ok(canvas.counters.fillText > 0);
      page.setData({ bodyPoints: [{ date: today, value: 65.5 }] });
      page.drawChart();
      assert.ok(canvas.counters.arc > 0);

      page.setPeriod(evt({ period: 'all' }));
      assert.equal(page.data.bodyPoints.length, 2);
      assert.equal(page.data.bodyDeltaText, '比本期第一条 +0.3 kg');
      const same = page.data.period;
      page.setPeriod(evt({ period: same }));
      assert.equal(page.data.period, same);

      page.selectBodyMetric(evt({ key: metric.id }));
      assert.equal(page.data.selectedBodyMetric, metric.id);
      assert.equal(page.data.selectedBodyMetricLabel, '颈围');

      const originalMonth = page.data.calendarMonth;
      const originalYear = page.data.calendarYear;
      page.changeMonth(evt({ delta: '-1' }));
      assert.notEqual(page.data.calendarMonth, originalMonth);
      assert.equal(page.data.selectedDetail.isBlank, true);
      page.changeMonth(evt({ delta: '1' }));
      assert.equal(page.data.calendarMonth, originalMonth);
      assert.equal(page.data.calendarYear, originalYear);
      page.selectDay(evt({ date: today }));
      assert.equal(page.data.selectedDetail.status, 'pending');
    } finally {
      canvas.restore();
    }
  });

  await test('stats page tolerates no plan and selection of a day outside the current month', async () => {
    resetApp();
    let page = instantiatePage('stats');
    page.onShow();
    assert.equal(page.data.hasPlan, false);
    assert.equal(page.data.selectedDetail, null);
    page.selectDay(evt({ date: date.todayString() }));
    assert.equal(page.data.selectedDetail, null);
    page.selectBodyMetric(evt({ key: 'weight' }));

    const today = date.todayString();
    const state = createInitialState();
    engine.createPlan(state, 'cycle_training', date.addDays(today, 1), cycle([training(BENCH)]), today);
    setMemoryState(state);
    page = instantiatePage('stats');
    page.onShow();
    page.setPeriod(evt({ period: 'month' }));
    page.changeMonth(evt({ delta: '1' }));
  });

  await test('plan editor covers cycle-rest defaults, node editing, target validation and save', async () => {
    resetApp();
    const today = date.todayString();
    const page = instantiatePage('plan');
    page.onShow();
    page.openEditPlan();
    assert.ok(lastToast.title);
    page.openCreate();
    page.changeCycleLength(evt({ delta: '1' }));
    page.onStartDateChange(evt({}, { value: date.addDays(today, -1) }));
    page.goScheduleStep();
    assert.equal(page.data.editorStep, 1);
    assert.match(lastToast.title, /不能早于今天/);
    page.onStartDateChange(evt({}, { value: today }));
    page.selectMode(evt({ mode: 'cycle_rest' }));
    page.goScheduleStep();
    assert.equal(page.data.draftNodes.length, 4);
    assert.deepEqual(page.data.draftNodes.map((node) => node.kind), ['training', 'rest', 'training', 'rest']);
    page.changeCycleLength(evt({ delta: '1' }));
    assert.equal(page.data.draftNodes.length, 5);
    page.setNodeKind(evt({ index: 4, kind: 'rest' }));
    assert.equal(page.data.draftNodes[4].kind, 'rest');
    page.setNodeKind(evt({ index: 0, kind: 'training' }));
    page.backToBasics();
    assert.equal(page.data.editorStep, 1);
    page.goScheduleStep();
    assert.equal(page.data.draftNodes.length, 5);

    page.openAddItem(evt({ node: 0 }));
    page.onItemCategoryChange(evt({}, { value: '1' }));
    page.onItemActionChange(evt({}, { value: '1' }));
    assert.equal(page.data.itemEditor.categoryOptions[1].id, 'cat_chest');
    page.onTargetInput(evt({ field: 'targetSets' }, { value: '3' }));
    page.onTargetInput(evt({ field: 'targetReps' }, { value: '8' }));
    page.onTargetInput(evt({ field: 'targetWeight' }, { value: '20' }));
    page.saveItem();
    assert.equal(page.data.draftNodes[0].items.length, 1);
    assert.equal(page.data.draftNodes[0].items[0].targets.sets, 3);
    page.openEditItem(evt({ node: 0, item: 0 }));
    assert.equal(page.data.itemEditor.mode, 'edit');
    page.onTargetInput(evt({ field: 'targetSets' }, { value: '4' }));
    page.saveItem();
    assert.equal(page.data.draftNodes[0].items[0].targets.sets, 4);
    page.removeItem(evt({ node: 0, item: 0 }));
    assert.equal(page.data.draftNodes[0].items.length, 0);
    page.closeItemEditor();

    page.openAddItem(evt({ node: 0 }));
    assert.equal(page.data.itemEditor.selectedType, 'cardio');
    page.onTargetInput(evt({ field: 'targetDuration' }, { value: '0' }));
    page.saveItem();
    assert.equal(page.data.itemEditor.open, true);
    assert.match(lastModal.content, /大于 0/);
    page.onTargetInput(evt({ field: 'targetDuration' }, { value: '20' }));
    page.onTargetInput(evt({ field: 'targetSets' }, { value: '3' }));
    page.saveItem();
    assert.equal(page.data.draftNodes[0].items.length, 1);
    page.setNodeKind(evt({ index: 2, kind: 'rest' }));
    page.saveDraft();
    const stored = storage.loadState();
    assert.equal(page.data.editorOpen, false);
    assert.equal(stored.plans[0].mode, 'cycle_rest');
    assert.equal(stored.plans[0].currentVersion.nodes.length, 5);
    assert.equal(stored.plans[0].currentVersion.nodes[0].items[0].targets.durationSec, 1200);
    assert.equal(stored.plans[0].currentVersion.nodes[0].items[0].targets.sets, 3);
  });

  await test('plan page covers before-start edits, close confirmation, ending cancel and empty library alert', async () => {
    resetApp();
    const today = date.todayString();
    let page = instantiatePage('plan');
    page.onShow();
    page.openEditPlan();
    assert.match(lastToast.title, /没有进行中的计划/);

    const state = createInitialState();
    engine.createPlan(
      state,
      'cycle_training',
      date.addDays(today, 1),
      cycle([training(BENCH)]),
      today
    );
    setMemoryState(state);
    page.onShow();
    assert.equal(page.data.activePlan.isBeforeStart, true);
    page.openCreate();
    assert.match(lastToast.title, /先结束当前计划/);
    page.openEditPlan();
    assert.equal(page.data.editorMode, 'edit');
    page.saveDraft();
    assert.equal(lastToast.title, '计划已更新');
    assert.equal(page.data.editorOpen, false);

    page.openEditPlan();
    confirmResult = false;
    page.closeEditor();
    await Promise.resolve();
    assert.equal(page.data.editorOpen, true);
    confirmResult = true;
    page.closeEditor();
    await Promise.resolve();
    assert.equal(page.data.editorOpen, false);

    confirmResult = false;
    await page.endPlan();
    assert.equal(storage.loadState().plans[0].status, 'active');
    confirmResult = true;
    await page.endPlan();
    assert.equal(storage.loadState().plans[0].status, 'ended');

    const blockedState = createInitialState();
    blockedState.categories.forEach((category) => { category.enabled = false; });
    setMemoryState(blockedState);
    page = instantiatePage('plan');
    page.onShow();
    page.openAddItem(evt({ node: 0 }));
    assert.match(lastModal.content, /训练库/);
  });

  await test('workout page covers set editing, PR, picker, images, save validation and delete cancel', async () => {
    resetApp();
    const today = date.todayString();
    const { state, plan } = cycleState('cycle_training', [training(BENCH)]);
    setMemoryState(state);
    const page = instantiatePage('workout');
    page.onLoad();
    page.onShow();
    assert.equal(page.data.loaded, true);
    page.addFromPlan(evt({ index: 0 }));
    assert.equal(page.data.exercises.length, 1);
    page.onSetInput(evt({ ei: 0, si: 0, field: 'weightKg' }, { value: '40' }));
    page.onSetInput(evt({ ei: 0, si: 0, field: 'reps' }, { value: '8' }));
    page.addSet(evt({ ei: 0 }));
    assert.equal(page.data.exercises[0].sets.length, 2);
    page.removeSet(evt({ ei: 0, si: 1 }));
    assert.equal(page.data.exercises[0].sets.length, 1);
    page.removeSet(evt({ ei: 0, si: 0 }));
    assert.equal(page.data.exercises[0].sets.length, 1);
    page.onPrChange(evt({ ei: 0 }, { value: true }));
    page.onPrNoteInput(evt({ ei: 0 }, { value: '新重量' }));
    page.onNoteInput(evt({}, { value: '备注' }));
    page.openActionPicker();
    assert.equal(page.data.actionPicker.open, true);
    page.onPickerCategoryChange(evt({}, { value: '1' }));
    assert.equal(page.data.actionPicker.categoryOptions[1].id, 'cat_chest');
    page.onPickerActionChange(evt({}, { value: '0' }));
    page.addFromPicker();
    assert.equal(page.data.exercises.length, 2);
    page.removeExercise(evt({ ei: 1 }));
    assert.equal(page.data.exercises.length, 1);
    page.openActionPicker();
    page.closeActionPicker();
    assert.equal(page.data.actionPicker.open, false);

    page.chooseImages();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(page.data.images.length, 1);
    page.removeImage(evt({ index: 0 }));
    assert.equal(page.data.images.length, 0);
    page.setData({ images: new Array(9).fill({ path: '/x.jpg', isNew: false }) });
    page.chooseImages();
    assert.match(lastToast.title, /最多保存 9 张图片/);
    page.setData({ images: [] });

    page.removeExercise(evt({ ei: 0 }));
    assert.equal(page.data.exercises.length, 0);
    await page.saveWorkout();
    assert.match(lastModal.content, /至少添加 1 个实际动作/);

    page.addFromPlan(evt({ index: 0 }));
    page.onSetInput(evt({ ei: 0, si: 0, field: 'weightKg' }, { value: '40' }));
    page.onSetInput(evt({ ei: 0, si: 0, field: 'reps' }, { value: '8' }));
    page.onPrChange(evt({ ei: 0 }, { value: true }));
    page.onPrNoteInput(evt({ ei: 0 }, { value: '新重量' }));
    await page.saveWorkout();
    const stored = storage.loadState();
    assert.equal(stored.workouts.length, 1);
    assert.equal(stored.workouts[0].exercises[0].pr, true);
    assert.equal(stored.workouts[0].note, '备注');

    const editing = instantiatePage('workout');
    editing.onLoad();
    confirmResult = false;
    await editing.deleteTodayRecord();
    assert.equal(storage.loadState().workouts.length, 1);

    const limited = instantiatePage('workout');
    limited.onLoad();
    limited.addFromPlan(evt({ index: 0 }));
    limited.data.exercises[0].sets = new Array(20).fill({ weightKg: '40', reps: '8' });
    limited.addSet(evt({ ei: 0 }));
    assert.match(lastToast.title, /最多 20 组/);
    limited.data.isEditing = true;
    limited.data.exercises = limited.data.exercises.slice(0, 1);
    limited.removeExercise(evt({ ei: 0 }));
    assert.match(lastToast.title, /至少保留一个实际动作/);
    limited.data.exercises[0].sets = [{ weightKg: '40', reps: '8' }];
    limited.removeSet(evt({ ei: 0, si: 0 }));
    assert.match(lastToast.title, /至少保留一组/);
    limited.openActionPicker();
    limited.data.actionPicker.actionIndex = 99;
    limited.addFromPicker();
    assert.match(lastToast.title, /请选择一个动作/);
    limited.removeExercise(evt({ ei: 99 }));
  });

  await test('workout page covers blocked states and action-picker empty alert', async () => {
    resetApp();
    const today = date.todayString();
    const page = instantiatePage('workout');
    page.onLoad();
    assert.equal(page.data.blocked, true);
    assert.equal(page.data.blockedTitle, '不能打卡');
    page.onShow();
    page._loadedDate = 'stale';
    page.onShow();

    let state = createInitialState();
    let plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    engine.skipCurrentTraining(state, plan.id, today);
    setMemoryState(state);
    page.loadPage();
    assert.equal(page.data.blockedTitle, '今天已跳过。');

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', date.addDays(today, 1), cycle([training(BENCH)]), today);
    setMemoryState(state);
    page.loadPage();
    assert.match(page.data.blockedMessage, /暂时还不能打卡/);

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    plan.availableDate = date.addDays(today, 2);
    setMemoryState(state);
    page.loadPage();
    assert.match(page.data.blockedMessage, /最早在/);

    state = createInitialState();
    plan = engine.createPlan(state, 'cycle_training', today, cycle([training(BENCH)]), today);
    state.workouts.push({ planId: 'other', date: today });
    setMemoryState(state);
    page.loadPage();
    assert.match(page.data.blockedMessage, /已经记录过训练/);

    state = createInitialState();
    const restIndex = date.dayOfWeek(today);
    const restDays = Array.from({ length: 7 }, (_, index) => (index === restIndex ? rest() : training(BENCH)));
    engine.createPlan(state, 'weekly', today, weekly(restDays), today);
    setMemoryState(state);
    page.loadPage();
    assert.equal(page.data.blockedTitle, '今天休息。');

    state = createInitialState();
    state.categories.forEach((category) => { category.enabled = false; });
    setMemoryState(state);
    page.loadPage();
    page.openActionPicker();
    assert.match(lastModal.content, /训练库没有可用/);
  });

  await test('library page covers rename, cancel and validation error branches', async () => {
    resetApp();
    const page = instantiatePage('library');
    page.onShow();
    const categoryId = page.data.categories[0].id;
    page.openRenameCategory(evt({ id: categoryId }));
    page.onRenameCategoryInput(evt({}, { value: '有氧训练' }));
    page.saveRenameCategory();
    assert.equal(storage.loadState().categories[0].name, '有氧训练');
    assert.equal(page.data.renameCategory.open, false);
    page.openRenameCategory(evt({ id: categoryId }));
    page.onRenameCategoryInput(evt({}, { value: '胸' }));
    page.saveRenameCategory();
    assert.match(lastModal.content, /同名大类/);
    assert.equal(page.data.renameCategory.open, true);
    page.closeRenameCategory();
    assert.equal(page.data.renameCategory.open, false);
    page.openRenameCategory(evt({ id: 'missing' }));
    assert.equal(page.data.renameCategory.open, false);

    page.openAddCategory();
    page.saveNewCategory();
    assert.match(lastModal.content, /请输入大类名称/);
    page.closeAddCategory();
    page.openAddAction(evt({ id: categoryId }));
    page.saveAction();
    assert.match(lastModal.content, /请输入动作名称/);
    page.closeActionEditor();
    page.openRenameAction(evt({ id: 'missing' }));
    assert.equal(page.data.actionEditor.open, false);
    page.toggleAction(evt({ id: 'missing' }));
    page.openRenameAction(evt({ id: 'a_barbell_bench' }));
    assert.equal(page.data.actionEditor.mode, 'rename');
    page.onActionNameInput(evt({}, { value: '新名字' }));
    page.saveAction();
    assert.match(lastModal.content, /预设动作不能改名/);
    page.closeActionEditor();
  });

  await test('body page covers invalid input, metric error and cancel branches', async () => {
    resetApp();
    const page = instantiatePage('body');
    page.onShow();
    page.onFieldInput(evt({ index: 0 }, { value: 'abc' }));
    await page.saveTodayRecord();
    assert.match(lastModal.content, /请输入数字/);
    assert.equal(storage.loadState().bodyRecords.length, 0);
    page.onFieldInput(evt({ index: 0 }, { value: '65.5' }));
    await page.saveTodayRecord();
    confirmResult = false;
    await page.deleteTodayRecord();
    assert.equal(storage.loadState().bodyRecords.length, 1);
    page.openRenameMetric(evt({ id: 'missing' }));
    assert.equal(page.data.metricEditor.open, false);
    page.openAddMetric();
    page.onMetricNameInput(evt({}, { value: '体重' }));
    page.saveMetric();
    assert.match(lastModal.content, /基础项目/);
    page.closeMetricEditor();
    confirmResult = true;
    await page.deleteTodayRecord();
    await page.deleteTodayRecord();
    assert.match(lastModal.content, /今天还没有身体记录/);
  });

  await test('pages report storage read failures through their normal error UI', async () => {
    resetApp();
    const originalLoad = storage.loadForToday;
    storage.loadForToday = () => { throw new Error('本地读取失败'); };
    try {
      for (const name of ['home', 'plan', 'library', 'body', 'stats']) {
        lastModal = null;
        const page = instantiatePage(name);
        page.onShow();
        assert.equal(lastModal.title, '操作未完成', name);
        assert.equal(lastModal.content, '本地读取失败', name);
      }
      lastModal = null;
      const workout = instantiatePage('workout');
      workout.onLoad();
      assert.equal(lastModal.title, '操作未完成');
      assert.equal(lastModal.content, '本地读取失败');
    } finally {
      storage.loadForToday = originalLoad;
    }
  });

  console.log(`  ${passed} page tests passed in white-box suite.`);

  if (failures.length) {
    console.error(`\n${passed} passed, ${failures.length} failed.`);
    process.exitCode = 1;
  } else {
    console.log(`\n${passed} tests passed.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
