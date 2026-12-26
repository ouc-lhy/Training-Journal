const validation = require('./validation');
const { FIXED_BODY_FIELDS, LIMITS } = require('./constants');

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getTodayBodyRecord(state, dateStr) {
  return state.bodyRecords.find((record) => record.date === dateStr) || null;
}

function upsertTodayBodyRecord(state, dateStr, values) {
  const error = validation.validateBodyValues(values, state.customMetrics);
  if (error) throw new Error(error);
  const cleaned = {};
  Object.keys(values).forEach((key) => {
    const value = values[key];
    if (value !== undefined && value !== null && value !== '') cleaned[key] = value;
  });
  const existing = getTodayBodyRecord(state, dateStr);
  if (existing) {
    existing.values = cleaned;
    existing.updatedAt = Date.now();
    return existing;
  }
  const record = {
    id: uid('body'),
    date: dateStr,
    values: cleaned,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  state.bodyRecords.push(record);
  return record;
}

function deleteTodayBodyRecord(state, dateStr) {
  const index = state.bodyRecords.findIndex((record) => record.date === dateStr);
  if (index === -1) throw new Error('今天还没有身体记录');
  return state.bodyRecords.splice(index, 1)[0];
}

function validateMetricName(state, name, excludeId) {
  const lengthError = validation.validateNameLength(name, '围度名称');
  if (lengthError) return lengthError;
  const key = validation.normalizedName(name);
  const fixedDuplicate = FIXED_BODY_FIELDS.some((field) => validation.normalizedName(field.label) === key);
  if (fixedDuplicate) return '不能与已有基础项目重名';
  const customDuplicate = state.customMetrics.some(
    (metric) => metric.id !== excludeId && validation.normalizedName(metric.name) === key
  );
  return customDuplicate ? '已存在同名围度（不区分英文大小写）' : null;
}

function addCustomMetric(state, name) {
  const error = validateMetricName(state, name, null);
  if (error) throw new Error(error);
  if (state.customMetrics.length >= LIMITS.maxCustomMetrics) {
    throw new Error(`自定义围度最多 ${LIMITS.maxCustomMetrics} 项`);
  }
  const metric = { id: uid('metric'), name: validation.cleanText(name) };
  state.customMetrics.push(metric);
  return metric;
}

function renameCustomMetric(state, metricId, name) {
  const metric = state.customMetrics.find((item) => item.id === metricId);
  if (!metric) throw new Error('自定义围度不存在');
  const error = validateMetricName(state, name, metricId);
  if (error) throw new Error(error);
  metric.name = validation.cleanText(name);
  return metric;
}

function getBodyFields(state) {
  return FIXED_BODY_FIELDS.concat(
    state.customMetrics.map((metric) => ({
      key: metric.id,
      label: metric.name,
      unit: 'cm',
      min: 1,
      max: 300,
      decimals: 1,
      kind: 'circumference',
      custom: true
    }))
  );
}

function getHistory(state) {
  return state.bodyRecords.slice().sort((left, right) => (left.date < right.date ? 1 : -1));
}

module.exports = {
  getTodayBodyRecord,
  upsertTodayBodyRecord,
  deleteTodayBodyRecord,
  validateMetricName,
  addCustomMetric,
  renameCustomMetric,
  getBodyFields,
  getHistory
};
