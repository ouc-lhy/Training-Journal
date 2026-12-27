const assert = require('node:assert/strict');
const { createInitialState } = require('../utils/catalog');
const { STORAGE_KEY, SCHEMA_VERSION, LIMITS } = require('../utils/constants');
const engine = require('../utils/engine');

let memory = {};
let setCalls = 0;
let toasts = [];
let modals = [];
let modalResponder = null;

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

global.wx = {
  getStorageSync(key) {
    return clone(memory[key]);
  },
  setStorageSync(key, value) {
    setCalls += 1;
    memory[key] = clone(value);
  },
  showToast(options) {
    toasts.push(options);
  },
  showModal(options) {
    modals.push(options);
    if (modalResponder) modalResponder(options);
  }
};

const storage = require('../utils/storage');
const ui = require('../utils/ui');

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

async function main() {
  console.log('storage and UI white-box tests');

  await test('normalizeLoadedState rejects bad input and fills missing arrays', () => {
    assert.equal(storage.normalizeLoadedState(null), null);
    assert.equal(storage.normalizeLoadedState(42), null);
    assert.equal(storage.normalizeLoadedState('not json'), null);
    assert.equal(storage.normalizeLoadedState({ schemaVersion: 999 }), null);
    const raw = { schemaVersion: SCHEMA_VERSION };
    const normalized = storage.normalizeLoadedState(raw);
    assert.equal(Array.isArray(normalized.categories), true);
    assert.equal(normalized.categories.length, 8);
    assert.equal(normalized.actions.length, 48);
    assert.deepEqual(normalized.plans, []);
    assert.deepEqual(normalized.workouts, []);
    assert.deepEqual(normalized.missedEvents, []);
    assert.deepEqual(normalized.bodyRecords, []);
    assert.deepEqual(normalized.customMetrics, []);
    const weird = storage.normalizeLoadedState({ schemaVersion: SCHEMA_VERSION, categories: 'bad', actions: null });
    assert.equal(weird.categories.length, 8);
    assert.equal(weird.actions.length, 48);
    const fromString = storage.normalizeLoadedState(JSON.stringify(createInitialState()));
    assert.equal(fromString.schemaVersion, SCHEMA_VERSION);
    assert.deepEqual(fromString.plans, []);
  });

  await test('loadState seeds fresh storage only for an invalid or missing state', () => {
    memory = {};
    setCalls = 0;
    const fresh = storage.loadState();
    assert.equal(setCalls, 1);
    assert.equal(fresh.schemaVersion, SCHEMA_VERSION);
    assert.equal(memory[STORAGE_KEY].categories.length, 8);
    const again = storage.loadState();
    assert.equal(setCalls, 1);
    assert.equal(again.plans.length, 0);
    memory = { [STORAGE_KEY]: { schemaVersion: SCHEMA_VERSION, plans: [{ id: 'p', status: 'ended' }] } };
    setCalls = 0;
    const loaded = storage.loadState();
    assert.equal(loaded.plans[0].id, 'p');
    assert.equal(setCalls, 0);
  });

  await test('loadForToday persists automatic state changes only when state changes', () => {
    memory = {};
    setCalls = 0;
    const initial = createInitialState();
    memory[STORAGE_KEY] = initial;
    const unchanged = storage.loadForToday('2026-12-28');
    assert.equal(setCalls, 0);
    assert.equal(unchanged.plans.length, 0);

    const state = createInitialState();
    const start = '2026-12-21';
    const version = {
      kind: 'weekly',
      days: Array.from({ length: 7 }, (_, index) =>
        index === 0 ? { kind: 'training', items: [{ actionId: 'a_barbell_bench', targets: {} }] } : { kind: 'rest', items: [] }
      )
    };
    engine.createPlan(state, 'weekly', start, version, start);
    memory[STORAGE_KEY] = state;
    setCalls = 0;
    const nextWeek = storage.loadForToday('2026-12-28');
    assert.equal(setCalls, 1);
    assert.equal(nextWeek.missedEvents.length, 1);
    assert.equal(nextWeek.missedEvents[0].date, start);
    assert.equal(memory[STORAGE_KEY].missedEvents.length, 1);
    const saved = { id: 'custom-state' };
    storage.saveState(saved);
    assert.equal(setCalls, 2);
    assert.equal(memory[STORAGE_KEY].id, 'custom-state');
  });

  await test('ui toast and alert normalize defaults, truncate text and pass options', () => {
    toasts = [];
    modals = [];
    ui.toast('x'.repeat(100));
    assert.equal(toasts[0].title.length, 40);
    assert.equal(toasts[0].icon, 'none');
    assert.equal(toasts[0].duration, 1800);
    ui.toast('已保存', 'success');
    assert.equal(toasts[1].icon, 'success');

    ui.alert('', '');
    assert.equal(modals[0].title, '提示');
    assert.equal(modals[0].content, '请稍后再试');
    assert.equal(modals[0].showCancel, false);
    assert.equal(modals[0].confirmText, '知道了');
    assert.equal(modals[0].confirmColor, '#2f6f5e');
    ui.alert('标题', 'x'.repeat(700));
    assert.equal(modals[1].title, '标题');
    assert.equal(modals[1].content.length, 600);
    ui.alertError(new Error('具体错误'));
    assert.equal(modals[2].title, '操作未完成');
    assert.equal(modals[2].content, '具体错误');
    ui.alertError('字符串错误');
    assert.equal(modals[3].content, '字符串错误');
    ui.alertError(null);
    assert.equal(modals[4].content, '操作失败');
  });

  await test('ui confirm resolves only on the success callback and handles failures', async () => {
    modals = [];
    modalResponder = (options) => options.success({ confirm: true, cancel: false });
    assert.equal(await ui.confirm('', '', ''), true);
    assert.equal(modals[0].title, '确认');
    assert.equal(modals[0].content, '');
    assert.equal(modals[0].confirmText, '确定');
    assert.equal(modals[0].cancelText, '取消');
    assert.equal(modals[0].confirmColor, '#b54f3f');
    modalResponder = (options) => options.success({ confirm: false, cancel: true });
    assert.equal(await ui.confirm('标题', '内容', '删除'), false);
    assert.equal(modals[1].confirmText, '删除');
    modalResponder = (options) => options.fail({ errMsg: 'cancel' });
    assert.equal(await ui.confirm('标题', '内容'), false);
    modalResponder = null;
    assert.ok(LIMITS.maxImages > 0);
  });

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
