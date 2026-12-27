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
    if (options && options.success) {
      options.success({ type: 'jpeg', width: 100, height: 100 });
    }
  },
  chooseMedia() {},
  compressImage() {}
};

const date = require('../utils/date');
const storage = require('../utils/storage');
const engine = require('../utils/engine');
const media = require('../utils/media');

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
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    if (lastModal) console.error('last modal:', lastModal.title, lastModal.content);
    if (lastToast) console.error('last toast:', lastToast.title);
    console.error(error.message.split('\n')[0]);
    failures.push(error);
  }
}

function todayCycleState(today) {
  const state = createInitialState();
  engine.createPlan(
    state,
    'cycle_training',
    today,
    {
      kind: 'cycle',
      nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }] }]
    },
    today
  );
  return state;
}

async function main() {
  console.log('page regression tests');

  await test('saving a custom circumference keeps unsaved body values', async () => {
    resetApp();
    const page = instantiatePage('body');
    page.onShow();
    page.onFieldInput(evt({ index: 0 }, { value: '65.5' }));
    page.openAddMetric();
    page.onMetricNameInput(evt({}, { value: '颈围' }));
    page.saveMetric();

    assert.equal(page.data.fields[0].value, '65.5');
    assert.equal(page.data.customMetrics.length, 1);
    assert.equal(storage.loadState().bodyRecords.length, 0);

    page.openRenameMetric(evt({ id: page.data.customMetrics[0].id }));
    page.onMetricNameInput(evt({}, { value: '上臂围' }));
    page.saveMetric();

    assert.equal(page.data.fields[0].value, '65.5');
    assert.equal(page.data.customMetrics[0].name, '上臂围');
    assert.equal(storage.loadState().bodyRecords.length, 0);
  });

  await test('body save reloads instead of copying yesterday values after midnight', async () => {
    resetApp();
    const originalToday = date.todayString;
    let current = '2026-12-27';
    date.todayString = () => current;
    try {
      const page = instantiatePage('body');
      page.onShow();
      page.onFieldInput(evt({ index: 0 }, { value: '65.5' }));
      await page.saveTodayRecord();
      assert.equal(storage.loadState().bodyRecords.length, 1);

      current = '2026-12-28';
      await page.saveTodayRecord();

      const state = storage.loadState();
      assert.equal(state.bodyRecords.length, 1);
      assert.equal(state.bodyRecords[0].date, '2026-12-27');
      assert.equal(page.data.today, '2026-12-28');
      assert.equal(page.data.fields[0].value, '');
    } finally {
      date.todayString = originalToday;
    }
  });

  await test('image selection during an in-flight workout save cannot corrupt the saved paths', async () => {
    resetApp();
    const today = date.todayString();
    setMemoryState(todayCycleState(today));
    const page = instantiatePage('workout');
    page.onLoad();
    page.addFromPlan(evt({ index: 0 }));
    page.onSetInput(evt({ ei: 0, si: 0, field: 'weightKg' }, { value: '40' }));
    page.onSetInput(evt({ ei: 0, si: 0, field: 'reps' }, { value: '8' }));
    page.setData({
      images: [
        { path: '/tmp/a.jpg', isNew: true },
        { path: '/tmp/b.jpg', isNew: true }
      ]
    });

    const originalPersist = media.persistSelectedImages;
    let releasePersist;
    let persistArg;
    media.persistSelectedImages = (paths) => new Promise((resolve) => {
      persistArg = paths.slice();
      releasePersist = resolve;
    });
    try {
      const pending = page.saveWorkout();
      assert.equal(page.data.saving, true);
      assert.deepEqual(persistArg, ['/tmp/a.jpg', '/tmp/b.jpg']);

      page.removeImage(evt({ index: 0 }));
      page.chooseImages();
      page.data.images.push({ path: '/tmp/c.jpg', isNew: true });
      assert.equal(page.data.images.length, 3);

      releasePersist(['/persisted/a.jpg', '/persisted/b.jpg']);
      await pending;

      const stored = storage.loadState().workouts[0];
      assert.deepEqual(stored.images, ['/persisted/a.jpg', '/persisted/b.jpg']);
      assert.equal(stored.images.includes('undefined'), false);
    } finally {
      media.persistSelectedImages = originalPersist;
    }
  });

  await test('workout save reloads instead of writing stale data after the date changes', async () => {
    resetApp();
    const originalToday = date.todayString;
    let current = '2026-12-27';
    date.todayString = () => current;
    try {
      const state = createInitialState();
      engine.createPlan(
        state,
        'cycle_training',
        '2026-12-27',
        { kind: 'cycle', nodes: [{ kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }] }] },
        '2026-12-27'
      );
      setMemoryState(state);
      const page = instantiatePage('workout');
      page.onLoad();
      page.addFromPlan(evt({ index: 0 }));
      page.onSetInput(evt({ ei: 0, si: 0, field: 'weightKg' }, { value: '40' }));
      page.onSetInput(evt({ ei: 0, si: 0, field: 'reps' }, { value: '8' }));
      current = '2026-12-28';
      await page.saveWorkout();

      assert.equal(storage.loadState().workouts.length, 0);
      assert.equal(page.data.today, '2026-12-28');
      assert.match(lastToast.title, /日期已更新/);
    } finally {
      date.todayString = originalToday;
    }
  });

  if (failures.length) {
    console.error(`\n${passed} passed, ${failures.length} failed.`);
    process.exitCode = 1;
  } else {
    console.log(`\n${passed} page regression tests passed.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
