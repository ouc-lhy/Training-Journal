const { LIMITS, FIXED_BODY_FIELDS, EXERCISE_TYPES } = require('./constants');

function cleanText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizedName(value) {
  return cleanText(value).toLowerCase();
}

function charLength(value) {
  return Array.from(value === undefined || value === null ? '' : String(value)).length;
}

function hasAtMostDecimals(value, places) {
  const factor = 10 ** places;
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-7;
}

function checkNumber(value, label, options) {
  const opts = options || {};
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return `${label}必须是数字`;
  }
  if (opts.integer && !Number.isInteger(value)) {
    return `${label}必须是整数`;
  }
  if (opts.decimals !== undefined && !hasAtMostDecimals(value, opts.decimals)) {
    return `${label}最多保留 ${opts.decimals} 位小数`;
  }
  if (value < opts.min || value > opts.max) {
    return `${label}需在 ${opts.min}–${opts.max} 之间`;
  }
  return null;
}

function validateSet(type, set) {
  if (!set || typeof set !== 'object') return '组数据格式不正确';
  if (type === 'strength') {
    return (
      checkNumber(set.weightKg, '重量', {
        min: LIMITS.minStrengthWeightKg,
        max: LIMITS.maxWeightKg,
        decimals: 2
      }) ||
      checkNumber(set.reps, '次数', { min: 1, max: LIMITS.maxReps, integer: true })
    );
  }
  if (type === 'bodyweight') {
    let error = checkNumber(set.reps, '次数', { min: 1, max: LIMITS.maxReps, integer: true });
    if (error) return error;
    if (set.addedWeightKg !== undefined && set.addedWeightKg !== null && set.addedWeightKg !== '') {
      error = checkNumber(set.addedWeightKg, '负重', {
        min: 0,
        max: LIMITS.maxWeightKg,
        decimals: 2
      });
      if (error) return error;
    }
    return null;
  }
  if (type === 'timed' || type === 'cardio') {
    return checkNumber(set.durationSec, '时长', {
      min: 1,
      max: LIMITS.maxDurationSec,
      integer: true
    });
  }
  return '未知的动作类型';
}

function validateSets(type, sets) {
  if (!Array.isArray(sets) || sets.length < 1 || sets.length > LIMITS.maxSetsPerAction) {
    return `每组数据至少 1 条、最多 ${LIMITS.maxSetsPerAction} 条`;
  }
  for (let i = 0; i < sets.length; i += 1) {
    const error = validateSet(type, sets[i]);
    if (error) return `第 ${i + 1} 组：${error}`;
  }
  return null;
}

function validateTargets(type, targets) {
  if (targets === undefined || targets === null) return null;
  if (typeof targets !== 'object' || Array.isArray(targets)) return '计划目标格式不正确';
  const isPresent = (value) => value !== undefined && value !== null && value !== '';
  if (isPresent(targets.sets)) {
    const error = checkNumber(targets.sets, '目标组数', { min: 1, max: 20, integer: true });
    if (error) return error;
  }
  if (isPresent(targets.reps)) {
    if (type !== 'strength' && type !== 'bodyweight') return '该动作类型不支持次数目标';
    const error = checkNumber(targets.reps, '目标次数', { min: 1, max: LIMITS.maxReps, integer: true });
    if (error) return error;
  }
  if (isPresent(targets.weightKg)) {
    if (type !== 'strength' && type !== 'bodyweight') return '该动作类型不支持重量目标';
    const error = checkNumber(targets.weightKg, '目标重量', {
      min: type === 'strength' ? LIMITS.minStrengthWeightKg : 0,
      max: LIMITS.maxWeightKg,
      decimals: 2
    });
    if (error) return error;
  }
  if (isPresent(targets.durationSec)) {
    if (type !== 'timed' && type !== 'cardio') return '该动作类型不支持时长目标';
    const error = checkNumber(targets.durationSec, '目标时长', {
      min: 1,
      max: LIMITS.maxDurationSec,
      integer: true
    });
    if (error) return error;
  }
  return null;
}

function validateNote(note) {
  if (note === undefined || note === null) return null;
  if (typeof note !== 'string') return '训练文字格式不正确';
  if (charLength(note) > LIMITS.maxNoteChars) return `训练文字最多 ${LIMITS.maxNoteChars} 字`;
  return null;
}

function validatePrNote(note) {
  if (note === undefined || note === null) return null;
  if (typeof note !== 'string') return '破纪录说明格式不正确';
  if (charLength(note) > LIMITS.maxPrNoteChars) return `破纪录说明最多 ${LIMITS.maxPrNoteChars} 字`;
  return null;
}

function validateWorkoutMeta(payload) {
  if (!payload || typeof payload !== 'object') return '训练内容格式不正确';
  if (!Array.isArray(payload.exercises) || payload.exercises.length < 1) {
    return '至少添加 1 个实际动作';
  }
  if (payload.exercises.length > LIMITS.maxExercisesPerWorkout) {
    return `一次训练最多 ${LIMITS.maxExercisesPerWorkout} 个动作`;
  }
  if (payload.images !== undefined && !Array.isArray(payload.images)) return '图片数据格式不正确';
  if (Array.isArray(payload.images) && payload.images.length > LIMITS.maxImages) {
    return `图片最多 ${LIMITS.maxImages} 张`;
  }
  const noteError = validateNote(payload.note);
  if (noteError) return noteError;
  for (let i = 0; i < payload.exercises.length; i += 1) {
    const exercise = payload.exercises[i];
    if (!exercise || typeof exercise !== 'object') return `第 ${i + 1} 个动作格式不正确`;
    if (!exercise.actionId) return `第 ${i + 1} 个动作缺少动作库编号`;
    const prError = validatePrNote(exercise.prNote);
    if (prError) return `动作「${exercise.actionName || i + 1}」的${prError}`;
  }
  return null;
}

function validateNameLength(name, label) {
  const clean = cleanText(name);
  if (!clean) return `请输入${label}`;
  if (charLength(clean) > LIMITS.maxNameChars) return `${label}最多 ${LIMITS.maxNameChars} 个字符`;
  return null;
}

function validateImageCount(images) {
  if (!Array.isArray(images)) return '图片数据格式不正确';
  if (images.length > LIMITS.maxImages) return `图片最多 ${LIMITS.maxImages} 张`;
  return null;
}

function findFixedBodyField(key) {
  return FIXED_BODY_FIELDS.find((field) => field.key === key) || null;
}

function validateBodyValues(values, customMetrics) {
  if (!values || typeof values !== 'object') return '身体数据格式不正确';
  const customList = Array.isArray(customMetrics) ? customMetrics : [];
  const customMap = {};
  customList.forEach((metric) => {
    customMap[metric.id] = metric;
  });
  let count = 0;
  const keys = Object.keys(values);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const value = values[key];
    if (value === undefined || value === null || value === '') continue;
    let definition = findFixedBodyField(key);
    if (!definition) {
      const metric = customMap[key];
      if (!metric) return '包含未知的身体指标';
      definition = {
        key,
        label: metric.name,
        min: 1,
        max: 300,
        decimals: 1
      };
    }
    const error = checkNumber(value, definition.label, {
      min: definition.min,
      max: definition.max,
      decimals: definition.decimals
    });
    if (error) return error;
    count += 1;
  }
  if (count === 0) return '至少填写一项身体数据';
  return null;
}

function isValidExerciseType(type) {
  return Object.prototype.hasOwnProperty.call(EXERCISE_TYPES, type);
}

module.exports = {
  cleanText,
  normalizedName,
  charLength,
  hasAtMostDecimals,
  checkNumber,
  validateSet,
  validateSets,
  validateTargets,
  validateNote,
  validatePrNote,
  validateWorkoutMeta,
  validateNameLength,
  validateImageCount,
  findFixedBodyField,
  validateBodyValues,
  isValidExerciseType
};
