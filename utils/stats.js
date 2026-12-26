const date = require('./date');
const engine = require('./engine');
const format = require('./format');
const { CALENDAR_STATUS, FIXED_BODY_FIELDS } = require('./constants');

function getPeriodStart(period, today) {
  if (period === 'week') return date.startOfWeek(today);
  if (period === 'month') return date.startOfMonth(today);
  return null;
}

function inPeriod(dateStr, period, today) {
  if (dateStr > today) return false;
  if (period === 'all') return true;
  return dateStr >= getPeriodStart(period, today);
}

function buildStats(state, period, today) {
  const workouts = state.workouts
    .filter((workout) => inPeriod(workout.date, period, today))
    .slice()
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
  const missedEvents = state.missedEvents.filter((event) => inPeriod(event.date, period, today));

  const completedCount = workouts.length;
  const missedCount = missedEvents.length;
  const denominator = completedCount + missedCount;
  const completionRate = denominator === 0 ? null : (completedCount / denominator) * 100;

  const strengthMap = {};
  const durationMap = {};
  const prEntries = [];

  workouts.forEach((workout) => {
    (workout.exercises || []).forEach((exercise) => {
      if (exercise.type === 'strength' || exercise.type === 'bodyweight') {
        const key = `${exercise.categoryName}\u0001${exercise.actionName}\u0001${exercise.type}`;
        if (!strengthMap[key]) {
          strengthMap[key] = {
            categoryName: exercise.categoryName,
            actionName: exercise.actionName,
            type: exercise.type,
            totalSets: 0,
            totalReps: 0
          };
        }
        strengthMap[key].totalSets += (exercise.sets || []).length;
        (exercise.sets || []).forEach((set) => {
          strengthMap[key].totalReps += Number(set.reps) || 0;
        });
      }

      if (exercise.type === 'timed' || exercise.type === 'cardio') {
        const key = `${exercise.categoryName}\u0001${exercise.actionName}\u0001${exercise.type}`;
        if (!durationMap[key]) {
          durationMap[key] = {
            categoryName: exercise.categoryName,
            actionName: exercise.actionName,
            type: exercise.type,
            totalSets: 0,
            totalDurationSec: 0
          };
        }
        durationMap[key].totalSets += (exercise.sets || []).length;
        (exercise.sets || []).forEach((set) => {
          durationMap[key].totalDurationSec += Number(set.durationSec) || 0;
        });
      }

      if (exercise.pr) {
        prEntries.push({
          workoutId: workout.id,
          date: workout.date,
          categoryName: exercise.categoryName,
          actionName: exercise.actionName,
          type: exercise.type,
          note: exercise.prNote || ''
        });
      }
    });
  });

  const strengthGroups = Object.keys(strengthMap)
    .map((key) => strengthMap[key])
    .sort(compareGroups);
  const durationGroups = Object.keys(durationMap)
    .map((key) => durationMap[key])
    .sort(compareGroups);
  prEntries.sort((left, right) => (left.date === right.date ? 0 : left.date < right.date ? 1 : -1));

  const activePlan = engine.getActivePlan(state);
  const streak = activePlan ? engine.getStreak(state, activePlan.id) : 0;

  return {
    period,
    today,
    completedCount,
    missedCount,
    trainingCount: completedCount,
    completionRate,
    streak,
    strengthGroups: strengthGroups.map((group) => ({
      ...group,
      key: `${group.categoryName}\u0001${group.actionName}\u0001${group.type}`,
      typeLabel: format.typeLabel(group.type)
    })),
    durationGroups: durationGroups.map((group) => ({
      ...group,
      key: `${group.categoryName}\u0001${group.actionName}\u0001${group.type}`,
      typeLabel: format.typeLabel(group.type),
      totalDurationText: format.formatDuration(group.totalDurationSec)
    })),
    prEntries: prEntries.map((entry, index) => ({
      ...entry,
      key: `${entry.workoutId}_${entry.actionName}_${index}`,
      typeLabel: format.typeLabel(entry.type)
    }))
  };
}

function compareGroups(left, right) {
  const leftKey = `${left.categoryName}\u0001${left.actionName}`;
  const rightKey = `${right.categoryName}\u0001${right.actionName}`;
  if (leftKey === rightKey) return 0;
  return leftKey < rightKey ? -1 : 1;
}

function getBodySeries(state, metricKey, period, today) {
  return state.bodyRecords
    .filter((record) => inPeriod(record.date, period, today))
    .filter((record) => record.values && typeof record.values[metricKey] === 'number')
    .map((record) => ({ date: record.date, value: record.values[metricKey] }))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
}

function getCalendarStatus(state, plan, dateStr, today) {
  if (!plan || plan.status !== 'active') return 'blank';
  if (dateStr < plan.startDate || dateStr > today) return 'blank';
  if (state.workouts.some((workout) => workout.planId === plan.id && workout.date === dateStr)) {
    return 'training';
  }
  if (state.missedEvents.some((event) => event.planId === plan.id && event.date === dateStr)) {
    return 'missed';
  }

  if (plan.mode === 'weekly') {
    if (plan.restDates.includes(dateStr)) return 'rest';
    if (dateStr === today) {
      const slot = plan.currentVersion.days[date.dayOfWeek(dateStr)];
      return slot && slot.kind === 'rest' ? 'rest' : 'pending';
    }
    return 'none';
  }

  if (plan.mode === 'cycle_rest') {
    if (plan.restDates.includes(dateStr)) return 'rest';
    if (dateStr === today) {
      const node = plan.currentVersion.nodes[plan.nodeIndex];
      if (!node || plan.availableDate > today) return 'blank';
      return node.kind === 'rest' ? 'rest' : 'pending';
    }
    return 'none';
  }

  if (dateStr === today) return 'pending';
  return 'rest';
}

function getStatusLabel(statusKey) {
  return (CALENDAR_STATUS[statusKey] && CALENDAR_STATUS[statusKey].label) || '';
}

function buildMonthCells(state, plan, today, year, month) {
  const info = date.getMonthInfo(year, month);
  const cells = [];
  for (let index = 0; index < info.startWeekday; index += 1) {
    cells.push({ key: `blank_start_${index}`, blank: true });
  }
  for (let day = 1; day <= info.daysInMonth; day += 1) {
    const dateStr = `${year}-${date.pad2(month)}-${date.pad2(day)}`;
    const status = getCalendarStatus(state, plan, dateStr, today);
    cells.push({
      key: dateStr,
      blank: false,
      day,
      date: dateStr,
      status,
      statusLabel: getStatusLabel(status),
      isToday: dateStr === today
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `blank_end_${cells.length}`, blank: true });
  }
  return cells;
}

function getWorkoutDetail(workout) {
  if (!workout) return null;
  const planned = (workout.planned || []).map((item, index) => ({
    key: `planned_${index}`,
    actionName: item.actionName,
    categoryName: item.categoryName,
    typeLabel: format.typeLabel(item.type),
    targetText: format.formatTargets(item.type, item.targets || {})
  }));
  return {
    id: workout.id,
    date: workout.date,
    note: workout.note || '',
    images: workout.images || [],
    planned,
    plannedText: planned
      .map((item) => `${item.actionName}${item.targetText ? `（${item.targetText}）` : ''}`)
      .join('、'),
    exercises: (workout.exercises || []).map((exercise) => {
      const sets = (exercise.sets || []).map((set) => format.formatSet(exercise.type, set));
      return {
        id: exercise.id,
        actionName: exercise.actionName,
        categoryName: exercise.categoryName,
        typeLabel: format.typeLabel(exercise.type),
        sets,
        setsText: sets.join(' / '),
        pr: Boolean(exercise.pr),
        prNote: exercise.prNote || ''
      };
    })
  };
}

function getBodyMetricOptions(state) {
  return FIXED_BODY_FIELDS.concat(
    state.customMetrics.map((metric) => ({
      key: metric.id,
      label: metric.name,
      unit: 'cm'
    }))
  ).map((metric) => ({
    key: metric.key,
    label: metric.label,
    unit: metric.unit
  }));
}

function findBodyMetric(state, key) {
  return getBodyMetricOptions(state).find((metric) => metric.key === key) || null;
}

module.exports = {
  getPeriodStart,
  inPeriod,
  buildStats,
  getBodySeries,
  getCalendarStatus,
  getStatusLabel,
  buildMonthCells,
  getWorkoutDetail,
  getBodyMetricOptions,
  findBodyMetric
};
