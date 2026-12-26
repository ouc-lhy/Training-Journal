const { STORAGE_KEY, SCHEMA_VERSION } = require('./constants');
const { createInitialState } = require('./catalog');
const engine = require('./engine');

function normalizeLoadedState(raw) {
  let state = raw;
  if (typeof state === 'string') {
    try {
      state = JSON.parse(state);
    } catch (error) {
      return null;
    }
  }
  if (!state || typeof state !== 'object' || state.schemaVersion !== SCHEMA_VERSION) return null;
  const base = createInitialState();
  state.categories = Array.isArray(state.categories) ? state.categories : base.categories;
  state.actions = Array.isArray(state.actions) ? state.actions : base.actions;
  state.plans = Array.isArray(state.plans) ? state.plans : [];
  state.workouts = Array.isArray(state.workouts) ? state.workouts : [];
  state.missedEvents = Array.isArray(state.missedEvents) ? state.missedEvents : [];
  state.bodyRecords = Array.isArray(state.bodyRecords) ? state.bodyRecords : [];
  state.customMetrics = Array.isArray(state.customMetrics) ? state.customMetrics : [];
  return state;
}

function loadState() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  const state = normalizeLoadedState(raw);
  if (state) return state;
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}

function saveState(state) {
  wx.setStorageSync(STORAGE_KEY, state);
}

function loadForToday(today) {
  const state = loadState();
  const changed = engine.ensureState(state, today);
  if (changed) saveState(state);
  return state;
}

module.exports = {
  normalizeLoadedState,
  loadState,
  saveState,
  loadForToday
};
