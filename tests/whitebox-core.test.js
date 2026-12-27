const assert = require('node:assert/strict');
const date = require('../utils/date');
const format = require('../utils/format');
const validation = require('../utils/validation');
const library = require('../utils/library');
const body = require('../utils/body');
const { createInitialState } = require('../utils/catalog');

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

console.log('white-box core tests');

test('date helpers format, validate, step, compare and describe months', () => {
  assert.equal(date.pad2(3), '03');
  assert.equal(date.formatLocalDate(new Date(2026, 11, 5)), '2026-12-05');
  assert.match(date.todayString(), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(date.parseDate('2026-12-05') instanceof Date);

  assert.equal(date.isValidDateString('2024-02-29'), true);
  assert.equal(date.isValidDateString('2023-02-29'), false);
  assert.equal(date.isValidDateString('2026-13-01'), false);
  assert.equal(date.isValidDateString('2026-1-01'), false);
  assert.equal(date.isValidDateString('2026-12-01 '), false);
  assert.equal(date.isValidDateString(''), false);
  assert.equal(date.isValidDateString(null), false);
  assert.equal(date.isValidDateString(20261201), false);

  assert.equal(date.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(date.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(date.addDays('2023-02-28', 1), '2023-03-01');
  assert.equal(date.dayOfWeek('2026-12-28'), 0);
  assert.equal(date.dayOfWeek('2027-01-03'), 6);
  assert.equal(date.startOfWeek('2026-12-28'), '2026-12-28');
  assert.equal(date.startOfWeek('2026-12-27'), '2026-12-21');
  assert.equal(date.startOfMonth('2026-12-27'), '2026-12-01');
  assert.equal(date.daysBetween('2026-12-28', '2026-12-28'), 0);
  assert.equal(date.daysBetween('2026-12-28', '2027-01-01'), 4);
  assert.equal(date.compareDate('2026-12-28', '2026-12-28'), 0);
  assert.equal(date.compareDate('2026-12-27', '2026-12-28'), -1);
  assert.equal(date.compareDate('2026-12-29', '2026-12-28'), 1);
  assert.equal(date.isBefore('2026-12-27', '2026-12-28'), true);
  assert.equal(date.isBefore('2026-12-28', '2026-12-28'), false);

  const december = date.getMonthInfo(2026, 12);
  assert.deepEqual(december, {
    year: 2026,
    month: 12,
    firstDate: '2026-12-01',
    daysInMonth: 31,
    startWeekday: 1,
    lastDate: '2026-12-31'
  });
  assert.equal(date.getMonthInfo(2024, 2).daysInMonth, 29);
  assert.equal(date.getMonthInfo(1900, 2).daysInMonth, 28);
});

test('format helpers handle empty, number, duration and label variants', () => {
  assert.equal(format.trimNumber(undefined), '');
  assert.equal(format.trimNumber(null), '');
  assert.equal(format.trimNumber(''), '');
  assert.equal(format.trimNumber('abc'), '');
  assert.equal(format.trimNumber(Infinity), '');
  assert.equal(format.trimNumber(0), '0');
  assert.equal(format.trimNumber(1.239), '1.24');

  assert.equal(format.formatDuration(0), '0 秒');
  assert.equal(format.formatDuration(30), '30 秒');
  assert.equal(format.formatDuration(-3), '0 秒');
  assert.equal(format.formatDuration('bad'), '0 秒');
  assert.equal(format.formatDuration(60), '1 分钟');
  assert.equal(format.formatDuration(61), '1 分钟 1 秒');
  assert.equal(format.formatDuration(3600), '1 小时');
  assert.equal(format.formatDuration(3605), '1 小时 5 秒');
  assert.equal(format.formatDuration(3665), '1 小时 1 分钟 5 秒');
  assert.equal(format.formatDurationCompact(30), '30秒');
  assert.equal(format.formatDurationCompact(60), '1分钟');
  assert.equal(format.formatDurationCompact(65), '1分5秒');
  assert.equal(format.formatDurationCompact('bad'), '0秒');
  assert.equal(format.durationMinutesValue(undefined), '');
  assert.equal(format.durationMinutesValue(null), '');
  assert.equal(format.durationMinutesValue(''), '');
  assert.equal(format.durationMinutesValue(90), '1.5');
  assert.equal(format.durationMinutesValue(1), '0.02');
  assert.equal(format.durationMinutesValue('bad'), '');
  assert.equal(format.minutesToSeconds(undefined), null);
  assert.equal(format.minutesToSeconds(null), null);
  assert.equal(format.minutesToSeconds('  '), null);
  assert.equal(format.minutesToSeconds(30), 1800);
  assert.equal(format.minutesToSeconds('0.5'), 30);
  assert.ok(Number.isNaN(format.minutesToSeconds('0')));
  assert.ok(Number.isNaN(format.minutesToSeconds('-1')));
  assert.ok(Number.isNaN(format.minutesToSeconds('abc')));
});

test('format helpers cover targets, sets, labels and dates', () => {
  assert.equal(format.formatTargets('strength', null), '');
  assert.equal(format.formatTargets('strength', {}), '');
  assert.equal(format.formatTargets('strength', { sets: 3, reps: 8, weightKg: 40 }), '3 组 × 8 次 · 40 kg');
  assert.equal(format.formatTargets('strength', { sets: 3 }), '3 组');
  assert.equal(format.formatTargets('strength', { reps: 8 }), '8 次');
  assert.equal(format.formatTargets('bodyweight', { weightKg: 5 }), '负重 5 kg');
  assert.equal(format.formatTargets('cardio', { durationSec: 90 }), '1分30秒');
  assert.equal(format.formatTargets('timed', { sets: 2, durationSec: 65 }), '2 组 · 1分5秒');

  assert.equal(format.formatSet('strength', null), '');
  assert.equal(format.formatSet('strength', { weightKg: 40, reps: 8 }), '40 kg × 8');
  assert.equal(format.formatSet('bodyweight', { reps: 12 }), '12 次');
  assert.equal(format.formatSet('bodyweight', { reps: 12, addedWeightKg: 5 }), '12 次（负重 5 kg）');
  assert.equal(format.formatSet('bodyweight', { reps: 12, addedWeightKg: 0 }), '12 次（负重 0 kg）');
  assert.equal(format.formatSet('timed', { durationSec: 65 }), '1分5秒');
  assert.equal(format.formatSet('cardio', { durationSec: 60 }), '1分钟');
  assert.equal(format.formatSet('unknown', {}), '');
  assert.deepEqual(format.formatExerciseSets(null), []);
  assert.deepEqual(format.formatExerciseSets({ sets: 'bad' }), []);
  assert.deepEqual(format.formatExerciseSets({ type: 'strength', sets: [{ weightKg: 10, reps: 5 }] }), ['10 kg × 5']);

  assert.equal(format.typeLabel('strength'), '力量类');
  assert.equal(format.typeLabel('unknown'), '未知类型');
  assert.equal(format.modeLabel('weekly'), '自然周循环');
  assert.equal(format.modeLabel('unknown-mode'), 'unknown-mode');
  assert.equal(format.shortDateCN(''), '');
  assert.equal(format.shortDateCN('2026-12-28'), '12 月 28 日 · 周一');
  assert.equal(format.dateCN(''), '');
  assert.equal(format.dateCN('2026-12-28'), '2026 年 12 月 28 日 · 周一');
  assert.equal(format.weekdayLabel('2027-01-03'), '周日');
  assert.equal(format.monthLabel(2026, 12), '2026 年 12 月');
  assert.equal(format.percentText(null), '—');
  assert.equal(format.percentText(undefined), '—');
  assert.equal(format.percentText(33.3), '33.3%');
  assert.equal(format.percentText(0), '0.0%');
});

test('validation helpers cover empty and number boundary cases', () => {
  assert.equal(validation.cleanText(undefined), '');
  assert.equal(validation.cleanText(null), '');
  assert.equal(validation.cleanText('  a  '), 'a');
  assert.equal(validation.cleanText(12), '12');
  assert.equal(validation.normalizedName('  Ab '), 'ab');
  assert.equal(validation.charLength('😀a'), 2);
  assert.equal(validation.charLength(null), 0);
  assert.equal(validation.hasAtMostDecimals(1.23, 2), true);
  assert.equal(validation.hasAtMostDecimals(1.234, 2), false);
  assert.match(validation.checkNumber('1', '数量', { min: 1, max: 5 }), /必须是数字/);
  assert.match(validation.checkNumber(NaN, '数量', { min: 1, max: 5 }), /必须是数字/);
  assert.match(validation.checkNumber(1.5, '数量', { min: 1, max: 5, integer: true }), /必须是整数/);
  assert.match(validation.checkNumber(1.234, '数量', { min: 1, max: 5, decimals: 2 }), /最多保留 2 位小数/);
  assert.match(validation.checkNumber(0, '数量', { min: 1, max: 5 }), /需在 1–5 之间/);
  assert.match(validation.checkNumber(6, '数量', { min: 1, max: 5 }), /需在 1–5 之间/);
  assert.equal(validation.checkNumber(5, '数量', { min: 1, max: 5 }), null);
});

test('validation covers every set, target and note branch', () => {
  assert.equal(validation.validateSet('strength', null), '组数据格式不正确');
  assert.equal(validation.validateSet('unknown', {}), '未知的动作类型');
  assert.match(validation.validateSet('bodyweight', { reps: 0 }), /次数/);
  assert.match(validation.validateSet('bodyweight', { reps: 10, addedWeightKg: '5' }), /负重/);
  assert.match(validation.validateSet('timed', { durationSec: 1.5 }), /必须是整数/);
  assert.match(validation.validateSets('strength', null), /每组数据至少 1 条/);
  assert.match(validation.validateSets('strength', []), /每组数据至少 1 条/);
  assert.match(validation.validateSets('strength', new Array(21).fill({ weightKg: 1, reps: 1 })), /最多 20 条/);
  assert.match(
    validation.validateSets('strength', [{ weightKg: 1, reps: 1 }, { weightKg: 1, reps: 1.5 }]),
    /第 2 组：次数必须是整数/
  );
  assert.equal(validation.validateSets('strength', [{ weightKg: 1, reps: 1 }]), null);

  assert.equal(validation.validateTargets('strength', undefined), null);
  assert.equal(validation.validateTargets('strength', null), null);
  assert.equal(validation.validateTargets('strength', []), '计划目标格式不正确');
  assert.match(validation.validateTargets('strength', { sets: 0 }), /目标组数/);
  assert.match(validation.validateTargets('strength', { sets: 1.5 }), /整数/);
  assert.match(validation.validateTargets('cardio', { reps: 3 }), /不支持次数目标/);
  assert.match(validation.validateTargets('cardio', { weightKg: 3 }), /不支持重量目标/);
  assert.match(validation.validateTargets('strength', { durationSec: 30 }), /不支持时长目标/);
  assert.match(validation.validateTargets('strength', { weightKg: 0 }), /目标重量/);
  assert.match(validation.validateTargets('strength', { reps: 0 }), /目标次数/);
  assert.match(validation.validateTargets('timed', { durationSec: 0 }), /目标时长/);
  assert.equal(validation.validateTargets('bodyweight', { reps: 10, weightKg: 0 }), null);
  assert.equal(validation.validateTargets('strength', { sets: 1, reps: 8, weightKg: 40 }), null);
  assert.equal(validation.validateTargets('timed', { durationSec: 30 }), null);

  assert.equal(validation.validateNote(null), null);
  assert.equal(validation.validateNote('abc'), null);
  assert.equal(validation.validateNote(12), '训练文字格式不正确');
  assert.match(validation.validateNote('x'.repeat(501)), /最多 500 字/);
  assert.equal(validation.validatePrNote(null), null);
  assert.equal(validation.validatePrNote('abc'), null);
  assert.equal(validation.validatePrNote(12), '破纪录说明格式不正确');
  assert.match(validation.validatePrNote('x'.repeat(101)), /最多 100 字/);
});

test('workout metadata, names, images and body validation cover error paths', () => {
  assert.equal(validation.validateWorkoutMeta(null), '训练内容格式不正确');
  assert.match(validation.validateWorkoutMeta({ exercises: 'not-array' }), /至少添加 1 个实际动作/);
  assert.match(validation.validateWorkoutMeta({ exercises: new Array(31).fill({ actionId: 'a' }) }), /最多 30 个动作/);
  assert.equal(validation.validateWorkoutMeta({ exercises: [{ actionId: 'a' }], images: 'bad' }), '图片数据格式不正确');
  assert.match(validation.validateWorkoutMeta({ exercises: [{ actionId: 'a' }], images: new Array(10).fill('x') }), /图片最多 9 张/);
  assert.match(validation.validateWorkoutMeta({ exercises: [{ actionId: 'a' }], note: 'x'.repeat(501) }), /最多 500 字/);
  assert.equal(validation.validateWorkoutMeta({ exercises: [null] }), '第 1 个动作格式不正确');
  assert.equal(validation.validateWorkoutMeta({ exercises: [{}] }), '第 1 个动作缺少动作库编号');
  assert.match(
    validation.validateWorkoutMeta({ exercises: [{ actionId: 'a', actionName: '测试', prNote: 'x'.repeat(101) }] }),
    /动作「测试」的破纪录说明最多 100 字/
  );
  assert.equal(validation.validateWorkoutMeta({ exercises: [{ actionId: 'a' }] }), null);

  assert.equal(validation.validateNameLength('  ', '名称'), '请输入名称');
  assert.match(validation.validateNameLength('x'.repeat(21), '名称'), /最多 20 个字符/);
  assert.equal(validation.validateNameLength('x'.repeat(20), '名称'), null);
  assert.equal(validation.validateImageCount('bad'), '图片数据格式不正确');
  assert.match(validation.validateImageCount(new Array(10).fill('x')), /图片最多 9 张/);
  assert.equal(validation.validateImageCount(['a']), null);
  assert.equal(validation.findFixedBodyField('weight').label, '体重');
  assert.equal(validation.findFixedBodyField('nope'), null);
  assert.equal(validation.isValidExerciseType('strength'), true);
  assert.equal(validation.isValidExerciseType('unknown'), false);
  assert.equal(validation.isValidExerciseType('toString'), false);

  assert.equal(validation.validateBodyValues(null, []), '身体数据格式不正确');
  assert.equal(validation.validateBodyValues({}, []), '至少填写一项身体数据');
  assert.equal(validation.validateBodyValues({ weight: null, waist: '' }, []), '至少填写一项身体数据');
  assert.match(validation.validateBodyValues({ weight: 0 }, []), /体重需在/);
  assert.match(validation.validateBodyValues({ waist: 80.55 }, []), /最多保留 1 位小数/);
  assert.equal(validation.validateBodyValues({ unknown: 1 }, []), '包含未知的身体指标');
  assert.equal(validation.validateBodyValues({ m1: 80.5 }, [{ id: 'm1', name: '颈围' }]), null);
  assert.equal(validation.validateBodyValues({ weight: 65.5 }, undefined), null);
});

test('library validates names, ownership, enable state and missing entities', () => {
  const state = createInitialState();
  assert.equal(library.getCategory(state, 'missing'), null);
  assert.equal(library.getAction(state, 'missing'), null);
  assert.equal(library.validateCategoryName(state, ''), '请输入大类名称');
  assert.match(library.validateCategoryName(state, 'x'.repeat(21)), /最多 20 个字符/);
  assert.match(library.validateCategoryName(state, '有氧'), /同名大类/);
  assert.equal(library.validateCategoryName(state, '有氧', 'cat_cardio'), null);
  library.addCategoryWithAction(state, { name: 'Yoga', actionName: '伸展', actionType: 'timed' });
  assert.match(library.validateCategoryName(state, 'yoga'), /同名大类/);

  assert.equal(library.validateActionName(state, 'cat_chest', ''), '请输入动作名称');
  assert.match(library.validateActionName(state, 'cat_chest', 'x'.repeat(21)), /最多 20 个字符/);
  assert.match(library.validateActionName(state, 'cat_chest', '杠铃卧推'), /同名动作/);
  assert.equal(library.validateActionName(state, 'cat_back', '杠铃卧推'), null);
  assert.equal(library.validateActionName(state, 'cat_chest', '杠铃卧推', 'a_barbell_bench'), null);
  assert.equal(library.validateActionType('bad'), '请选择有效的动作类型');
  assert.equal(library.validateActionType('toString'), '请选择有效的动作类型');
  assert.equal(library.validateActionType('cardio'), null);

  assert.throws(() => library.addCategoryWithAction(state, { name: '', actionName: 'a', actionType: 'timed' }), /请输入大类名称/);
  assert.throws(() => library.addCategoryWithAction(state, { name: '新类', actionName: ' ', actionType: 'timed' }), /请输入动作名称/);
  assert.throws(() => library.renameCategory(state, 'missing', '新的'), /大类不存在/);
  assert.throws(() => library.renameCategory(state, 'cat_cardio', 'Yoga'), /同名大类/);
  assert.equal(library.renameCategory(state, 'cat_cardio', '有氧').name, '有氧');
  assert.throws(() => library.setCategoryEnabled(state, 'missing', false), /大类不存在/);

  assert.throws(() => library.addCustomAction(state, { categoryId: 'missing', name: 'x', type: 'strength' }), /所属大类不存在/);
  assert.throws(() => library.addCustomAction(state, { categoryId: 'cat_chest', name: ' ', type: 'strength' }), /请输入动作名称/);
  assert.throws(() => library.renameCustomAction(state, 'missing', 'x'), /动作不存在/);
  assert.throws(() => library.renameCustomAction(state, 'a_barbell_bench', '杠铃卧推'), /预设动作不能改名/);
  assert.throws(() => library.setCustomActionEnabled(state, 'missing', false), /动作不存在/);
  assert.throws(() => library.setCustomActionEnabled(state, 'a_barbell_bench', false), /预设动作不能单独停用/);

  const custom = library.addCustomAction(state, { categoryId: 'cat_chest', name: '自定义推', type: 'strength' });
  assert.equal(library.renameCustomAction(state, custom.id, '自定义推').name, '自定义推');
  assert.equal(library.setCustomActionEnabled(state, custom.id, false).enabled, false);
  assert.equal(library.actionsForCategory(state, 'cat_chest', true).some((action) => action.id === custom.id), false);
  assert.equal(library.actionsForCategory(state, 'cat_chest', false).some((action) => action.id === custom.id), true);
  assert.equal(library.setCustomActionEnabled(state, custom.id, true).enabled, true);
  library.setCategoryEnabled(state, 'cat_cardio', false);
  assert.equal(library.selectableCategories(state).some((category) => category.id === 'cat_cardio'), false);

  const onlyCustom = createInitialState();
  const emptyCategory = library.addCategoryWithAction(onlyCustom, { name: '空类', actionName: '唯一动作', actionType: 'timed' });
  library.setCustomActionEnabled(onlyCustom, emptyCategory.action.id, false);
  assert.equal(library.selectableCategories(onlyCustom).some((category) => category.id === emptyCategory.category.id), false);
});

test('body helpers cover duplicate names, missing records and history order', () => {
  const state = createInitialState();
  assert.equal(body.getTodayBodyRecord(state, '2026-12-28'), null);
  assert.equal(body.getHistory(state).length, 0);
  assert.equal(body.validateMetricName(state, ''), '请输入围度名称');
  assert.match(body.validateMetricName(state, 'x'.repeat(21)), /最多 20 个字符/);
  assert.match(body.validateMetricName(state, '体重'), /基础项目/);
  assert.match(body.validateMetricName(state, '腰围', 'whatever'), /基础项目/);

  const metric = body.addCustomMetric(state, ' Neck ');
  assert.equal(metric.name, 'Neck');
  assert.match(body.validateMetricName(state, ' neck '), /同名围度/);
  assert.equal(body.validateMetricName(state, ' neck ', metric.id), null);
  assert.equal(body.renameCustomMetric(state, metric.id, '前臂围').name, '前臂围');
  assert.throws(() => body.renameCustomMetric(state, 'missing', '颈围'), /不存在/);
  assert.match(body.getBodyFields(state).map((field) => field.key).join(','), new RegExp(metric.id));

  assert.throws(() => body.upsertTodayBodyRecord(state, '2026-12-28', {}), /至少填写一项/);
  assert.throws(() => body.upsertTodayBodyRecord(state, '2026-12-28', { unknown: 1 }), /未知的身体指标/);
  assert.throws(() => body.deleteTodayBodyRecord(state, '2026-12-28'), /今天还没有身体记录/);
  body.upsertTodayBodyRecord(state, '2026-12-26', { weight: 65.5, waist: undefined });
  body.upsertTodayBodyRecord(state, '2026-12-28', { weight: 66 });
  body.upsertTodayBodyRecord(state, '2026-12-27', { weight: 65.8 });
  assert.deepEqual(body.getHistory(state).map((record) => record.date), ['2026-12-28', '2026-12-27', '2026-12-26']);
  assert.equal(Object.prototype.hasOwnProperty.call(state.bodyRecords.find((record) => record.date === '2026-12-26').values, 'waist'), false);
  assert.equal(body.deleteTodayBodyRecord(state, '2026-12-27').date, '2026-12-27');
  assert.equal(state.bodyRecords.length, 2);
});

if (failures.length) {
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exitCode = 1;
} else {
  console.log(`\n${passed} tests passed.`);
}
