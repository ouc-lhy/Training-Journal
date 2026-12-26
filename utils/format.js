const { EXERCISE_TYPES, WEEKDAY_LABELS, PLAN_MODES } = require('./constants');
const date = require('./date');

function trimNumber(value) {
  if (value === undefined || value === null || value === '') return '';
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return String(Math.round(num * 100) / 100);
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return `${total} 秒`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const parts = [];
  if (hours > 0) parts.push(`${hours} 小时`);
  if (minutes > 0) parts.push(`${minutes} 分钟`);
  if (secs > 0) parts.push(`${secs} 秒`);
  return parts.length ? parts.join(' ') : '0 秒';
}

function formatDurationCompact(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return `${total}秒`;
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return secs ? `${minutes}分${secs}秒` : `${minutes}分钟`;
}

function durationMinutesValue(seconds) {
  if (seconds === undefined || seconds === null || seconds === '') return '';
  const minutes = Number(seconds) / 60;
  if (!Number.isFinite(minutes)) return '';
  return trimNumber(minutes);
}

function minutesToSeconds(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return NaN;
  return Math.round(num * 60);
}

function formatTargets(type, targets) {
  if (!targets) return '';
  const parts = [];
  const has = (value) => value !== undefined && value !== null && value !== '';
  if (has(targets.sets) && has(targets.reps)) {
    parts.push(`${targets.sets} 组 × ${targets.reps} 次`);
  } else {
    if (has(targets.sets)) parts.push(`${targets.sets} 组`);
    if (has(targets.reps)) parts.push(`${targets.reps} 次`);
  }
  if (has(targets.weightKg)) {
    parts.push(type === 'bodyweight' ? `负重 ${trimNumber(targets.weightKg)} kg` : `${trimNumber(targets.weightKg)} kg`);
  }
  if (has(targets.durationSec)) parts.push(formatDurationCompact(targets.durationSec));
  return parts.join(' · ');
}

function formatSet(type, set) {
  if (!set) return '';
  if (type === 'strength') return `${trimNumber(set.weightKg)} kg × ${set.reps}`;
  if (type === 'bodyweight') {
    const weight = set.addedWeightKg !== undefined && set.addedWeightKg !== null && set.addedWeightKg !== ''
      ? `（负重 ${trimNumber(set.addedWeightKg)} kg）`
      : '';
    return `${set.reps} 次${weight}`;
  }
  if (type === 'timed' || type === 'cardio') return formatDurationCompact(set.durationSec);
  return '';
}

function formatExerciseSets(exercise) {
  if (!exercise || !Array.isArray(exercise.sets)) return [];
  return exercise.sets.map((set) => formatSet(exercise.type, set));
}

function typeLabel(type) {
  return (EXERCISE_TYPES[type] && EXERCISE_TYPES[type].label) || '未知类型';
}

function modeLabel(mode) {
  return (PLAN_MODES[mode] && PLAN_MODES[mode].label) || mode;
}

function shortDateCN(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const weekday = WEEKDAY_LABELS[date.dayOfWeek(dateStr)];
  return `${parts[1]} 月 ${parts[2]} 日 · ${weekday}`;
}

function dateCN(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const weekday = WEEKDAY_LABELS[date.dayOfWeek(dateStr)];
  return `${parts[0]} 年 ${parts[1]} 月 ${parts[2]} 日 · ${weekday}`;
}

function weekdayLabel(dateStr) {
  return WEEKDAY_LABELS[date.dayOfWeek(dateStr)];
}

function monthLabel(year, month) {
  return `${year} 年 ${month} 月`;
}

function percentText(value) {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toFixed(1)}%`;
}

module.exports = {
  trimNumber,
  formatDuration,
  formatDurationCompact,
  durationMinutesValue,
  minutesToSeconds,
  formatTargets,
  formatSet,
  formatExerciseSets,
  typeLabel,
  modeLabel,
  shortDateCN,
  dateCN,
  weekdayLabel,
  monthLabel,
  percentText
};
