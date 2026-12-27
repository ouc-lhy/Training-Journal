const EXERCISE_TYPES = {
  strength: { key: 'strength', label: '力量类' },
  bodyweight: { key: 'bodyweight', label: '自重类' },
  timed: { key: 'timed', label: '计时类' },
  cardio: { key: 'cardio', label: '有氧类' }
};

const EXERCISE_TYPE_OPTIONS = [
  { key: 'strength', label: '力量类' },
  { key: 'bodyweight', label: '自重类' },
  { key: 'timed', label: '计时类' },
  { key: 'cardio', label: '有氧类' }
];

const PLAN_MODES = {
  weekly: {
    key: 'weekly',
    label: '自然周循环',
    shortLabel: '按周循环',
    step: '周一到周日固定循环，可直接设置休息日。',
    detail: '按自然周重复。未完成的训练次日自动记为漏练，并清零连续完成数。'
  },
  cycle_rest: {
    key: 'cycle_rest',
    label: '自选天数循环 · 休息写入',
    shortLabel: '自选天数 · 带休息',
    step: '自定每轮天数，把训练日和休息日都排进计划。',
    detail: '完成当前训练后才进入下一节点；休息日到当晚自动完成。'
  },
  cycle_training: {
    key: 'cycle_training',
    label: '自选天数循环 · 只排训练日',
    shortLabel: '自选天数 · 只排训练',
    step: '只安排训练日，不设置休息节点。',
    detail: '完成当前训练后才进入下一节点；两次训练之间没练的日子，次日按休息显示。'
  }
};

const PLAN_MODE_OPTIONS = ['weekly', 'cycle_rest', 'cycle_training'].map((key) => PLAN_MODES[key]);

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const CALENDAR_STATUS = {
  training: { key: 'training', label: '训练', shortLabel: '练' },
  rest: { key: 'rest', label: '休息', shortLabel: '休' },
  missed: { key: 'missed', label: '漏练', shortLabel: '漏' },
  pending: { key: 'pending', label: '待训练', shortLabel: '待' },
  none: { key: 'none', label: '无记录', shortLabel: '' },
  blank: { key: 'blank', label: '—', shortLabel: '' }
};

const FIXED_BODY_FIELDS = [
  { key: 'weight', label: '体重', unit: 'kg', min: 1, max: 500, decimals: 2, kind: 'weight' },
  { key: 'waist', label: '腰围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' },
  { key: 'hip', label: '臀围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' },
  { key: 'arm', label: '臂围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' },
  { key: 'chest', label: '胸围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' },
  { key: 'thigh', label: '大腿围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' },
  { key: 'calf', label: '小腿围', unit: 'cm', min: 1, max: 300, decimals: 1, kind: 'circumference' }
];

const LIMITS = {
  cycleLength: 30,
  maxSetsPerAction: 20,
  maxExercisesPerWorkout: 30,
  maxReps: 999,
  maxWeightKg: 999.9,
  minStrengthWeightKg: 0.1,
  maxDurationSec: 86399,
  maxImages: 9,
  maxNoteChars: 500,
  maxPrNoteChars: 100,
  maxNameChars: 20,
  maxCustomMetrics: 10,
  maxImageBytes: 5 * 1024 * 1024,
  maxImageEdge: 1280
};

const STORAGE_KEY = 'fitness_plan_state_v1';
const SCHEMA_VERSION = 1;

module.exports = {
  EXERCISE_TYPES,
  EXERCISE_TYPE_OPTIONS,
  PLAN_MODES,
  PLAN_MODE_OPTIONS,
  WEEKDAY_LABELS,
  CALENDAR_STATUS,
  FIXED_BODY_FIELDS,
  LIMITS,
  STORAGE_KEY,
  SCHEMA_VERSION
};
