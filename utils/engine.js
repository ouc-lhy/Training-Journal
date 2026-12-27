const date = require('./date');
const validation = require('./validation');
const format = require('./format');
const { LIMITS } = require('./constants');

const ALLOWED_MODES = ['weekly', 'cycle_rest', 'cycle_training'];

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getCategory(state, categoryId) {
  return state.categories.find((category) => category.id === categoryId) || null;
}

function getAction(state, actionId) {
  return state.actions.find((action) => action.id === actionId) || null;
}

function getActivePlan(state) {
  return state.plans.find((plan) => plan.status === 'active') || null;
}

function getPlanById(state, planId) {
  return state.plans.find((plan) => plan.id === planId) || null;
}

function getLatestEndedPlan(state) {
  const ended = state.plans.filter((plan) => plan.status === 'ended');
  if (!ended.length) return null;
  return ended.slice().sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
}

function findWorkoutForDate(state, planId, dateStr) {
  return state.workouts.find((workout) => workout.planId === planId && workout.date === dateStr) || null;
}

function findMissedEvent(state, planId, dateStr) {
  return state.missedEvents.find((event) => event.planId === planId && event.date === dateStr) || null;
}

function resolveItem(state, item) {
  const action = getAction(state, item.actionId);
  const category = getCategory(state, action ? action.categoryId : item.categoryId);
  const type = action ? action.type : 'strength';
  return {
    id: item.id,
    actionId: item.actionId,
    categoryId: category ? category.id : item.categoryId,
    actionName: action ? action.name : '未知动作',
    categoryName: category ? category.name : '未知部位',
    type,
    typeLabel: format.typeLabel(type),
    targets: clone(item.targets || {}),
    targetText: format.formatTargets(type, item.targets || {})
  };
}

function resolveNode(state, node) {
  const items = (node.items || []).map((item) => resolveItem(state, item));
  const partNames = [];
  items.forEach((item) => {
    if (partNames.indexOf(item.categoryName) === -1) partNames.push(item.categoryName);
  });
  return {
    kind: node.kind,
    title: partNames.length ? partNames.join(' / ') : node.kind === 'rest' ? '休息' : '训练',
    partNames,
    items
  };
}

function nodeLabel(state, node) {
  if (!node) return '训练';
  const resolved = resolveNode(state, node);
  return resolved.partNames.length ? resolved.partNames.join(' / ') : '训练';
}

function plannedSnapshotForNode(state, node) {
  return (node.items || []).map((item) => resolveItem(state, item));
}

function cleanTargets(targets) {
  const source = targets || {};
  const cleaned = {};
  ['sets', 'reps', 'weightKg', 'durationSec'].forEach((key) => {
    const value = source[key];
    if (value !== undefined && value !== null && value !== '') cleaned[key] = value;
  });
  return cleaned;
}

function normalizeVersion(state, mode, version) {
  if (!version || typeof version !== 'object') throw new Error('计划内容格式不正确');
  if (mode === 'weekly') {
    if (version.kind !== 'weekly' || !Array.isArray(version.days) || version.days.length !== 7) {
      throw new Error('按周循环需要完整的周一至周日七天安排');
    }
    const days = version.days.map((node, index) =>
      normalizeNode(state, node, `周${['一', '二', '三', '四', '五', '六', '日'][index]}`, true)
    );
    if (!days.some((node) => node.kind === 'training')) throw new Error('计划至少需要一个训练日');
    return { kind: 'weekly', days };
  }

  if (mode !== 'cycle_rest' && mode !== 'cycle_training') throw new Error('未知的排期模式');
  if (version.kind !== 'cycle' || !Array.isArray(version.nodes)) throw new Error('循环计划需要节点安排');
  if (version.nodes.length < 1 || version.nodes.length > LIMITS.cycleLength) {
    throw new Error(`一轮循环需要 1–${LIMITS.cycleLength} 个节点`);
  }
  const nodes = version.nodes.map((node, index) =>
    normalizeNode(state, node, `第 ${index + 1} 个节点`, mode !== 'cycle_training')
  );
  if (mode === 'cycle_training' && nodes.some((node) => node.kind !== 'training')) {
    throw new Error('只排训练日的模式只能包含训练节点');
  }
  if (!nodes.some((node) => node.kind === 'training')) throw new Error('计划至少需要一个训练日');
  return { kind: 'cycle', nodes };
}

function normalizeNode(state, node, label, allowRest) {
  if (!node || (node.kind !== 'training' && node.kind !== 'rest')) {
    throw new Error(`${label}的训练/休息类型不正确`);
  }
  if (node.kind === 'rest') {
    if (!allowRest) throw new Error(`${label}不能设为休息`);
    return { kind: 'rest', items: [] };
  }
  const rawItems = Array.isArray(node.items) ? node.items : [];
  if (rawItems.length < 1) throw new Error(`${label}至少需要添加一个动作`);
  const items = rawItems.map((item, index) => normalizePlanItem(state, item, label, index));
  return { kind: 'training', items };
}

function normalizePlanItem(state, item, label, index) {
  if (!item || typeof item !== 'object') throw new Error(`${label}的第 ${index + 1} 个动作格式不正确`);
  const action = getAction(state, item.actionId);
  if (!action) throw new Error(`${label}的第 ${index + 1} 个动作在训练库中不存在`);
  const targets = cleanTargets(item.targets);
  const targetError = validation.validateTargets(action.type, targets);
  if (targetError) throw new Error(`${label}「${action.name}」：${targetError}`);
  return {
    id: item.id || uid('item'),
    categoryId: action.categoryId,
    actionId: action.id,
    targets
  };
}

function ensureState(state, today) {
  const plan = getActivePlan(state);
  if (!plan) return false;
  return ensurePlanState(state, plan, today);
}

function ensurePlanState(state, plan, today) {
  if (!plan || plan.status !== 'active') return false;
  if (today < plan.startDate) return false;
  if (plan.mode === 'weekly') return ensureWeekly(state, plan, today);
  return ensureCycle(state, plan, today);
}

function ensureWeekly(state, plan, today) {
  let changed = false;
  while (plan.cursorDate < today) {
    const nextDate = date.addDays(plan.cursorDate, 1);
    const weekStart = date.startOfWeek(nextDate);
    if (weekStart > plan.currentWeekStart) {
      plan.currentWeekStart = weekStart;
      if (plan.pendingVersion) {
        plan.currentVersion = plan.pendingVersion;
        plan.pendingVersion = null;
      }
      changed = true;
    }
    if (nextDate < today) {
      if (nextDate >= plan.startDate) {
        finalizeWeeklyDay(state, plan, nextDate);
      }
      plan.cursorDate = nextDate;
      changed = true;
    } else {
      break;
    }
  }
  return changed;
}

function finalizeWeeklyDay(state, plan, dateStr) {
  const slot = plan.currentVersion.days[date.dayOfWeek(dateStr)];
  if (!slot) return;
  if (slot.kind === 'rest') {
    if (!plan.restDates.includes(dateStr)) plan.restDates.push(dateStr);
    return;
  }
  if (state.workouts.some((workout) => workout.planId === plan.id && workout.date === dateStr)) return;
  if (state.missedEvents.some((event) => event.planId === plan.id && event.date === dateStr)) return;
  state.missedEvents.push({
    id: uid('miss'),
    planId: plan.id,
    date: dateStr,
    reason: 'missed',
    nodeLabel: nodeLabel(state, slot),
    createdAt: Date.now()
  });
}

function ensureCycle(state, plan, today) {
  if (plan.mode !== 'cycle_rest') return false;
  let changed = false;
  let guard = 0;
  while (plan.availableDate < today) {
    const node = plan.currentVersion.nodes[plan.nodeIndex];
    if (!node || node.kind !== 'rest') break;
    if (!plan.restDates.includes(plan.availableDate)) plan.restDates.push(plan.availableDate);
    advanceCyclePointer(plan, plan.availableDate);
    changed = true;
    guard += 1;
    if (guard > 1000) break;
  }
  return changed;
}

function advanceCyclePointer(plan, processedDate) {
  const nodes = plan.currentVersion.nodes;
  if (plan.nodeIndex + 1 >= nodes.length) {
    plan.cycleIndex += 1;
    plan.nodeIndex = 0;
    if (plan.pendingVersion) {
      plan.currentVersion = plan.pendingVersion;
      plan.pendingVersion = null;
    }
  } else {
    plan.nodeIndex += 1;
  }
  plan.availableDate = date.addDays(processedDate, 1);
}

function normalizeWorkoutPayload(state, payload, existingExercises) {
  const metaError = validation.validateWorkoutMeta(payload);
  if (metaError) throw new Error(metaError);
  const previousExercises = Array.isArray(existingExercises) ? existingExercises : [];
  const exercises = payload.exercises.map((rawExercise, index) => {
    const action = getAction(state, rawExercise.actionId);
    if (!action) throw new Error(`第 ${index + 1} 个实际动作在训练库中不存在`);
    const category = getCategory(state, action.categoryId);
    if (!category) throw new Error(`动作「${action.name}」的所属部位不存在`);
    const previous = previousExercises.find(
      (exercise) => exercise && rawExercise.id && exercise.id === rawExercise.id && exercise.actionId === action.id
    );
    const type = previous ? previous.type : action.type;
    const setsError = validation.validateSets(type, rawExercise.sets);
    if (setsError) throw new Error(`动作「${action.name}」：${setsError}`);
    const sets = rawExercise.sets.map((set) => normalizeSet(type, set));
    const pr = Boolean(rawExercise.pr);
    return {
      id: rawExercise.id || uid('ex'),
      actionId: action.id,
      actionName: previous ? previous.actionName : action.name,
      categoryId: previous ? previous.categoryId : category.id,
      categoryName: previous ? previous.categoryName : category.name,
      type,
      sets,
      pr,
      prNote: pr ? validation.cleanText(rawExercise.prNote) : ''
    };
  });
  return {
    exercises,
    note: validation.cleanText(payload.note),
    images: Array.isArray(payload.images) ? payload.images.map((item) => String(item)) : []
  };
}

function normalizeSet(type, set) {
  if (type === 'strength') return { weightKg: set.weightKg, reps: set.reps };
  if (type === 'bodyweight') {
    const normalized = { reps: set.reps };
    if (set.addedWeightKg !== undefined && set.addedWeightKg !== null && set.addedWeightKg !== '') {
      normalized.addedWeightKg = set.addedWeightKg;
    }
    return normalized;
  }
  return { durationSec: set.durationSec };
}

function createPlan(state, mode, startDate, version, today) {
  if (getActivePlan(state)) throw new Error('当前已有一个进行中的计划，请先结束它');
  if (ALLOWED_MODES.indexOf(mode) === -1) throw new Error('未知的排期模式');
  if (!date.isValidDateString(startDate)) throw new Error('开始日期格式不正确');
  if (startDate < today) throw new Error('开始日不能早于今天');
  const cleanVersion = normalizeVersion(state, mode, version);
  const plan = {
    id: uid('plan'),
    mode,
    startDate,
    status: 'active',
    createdAt: Date.now(),
    endedAt: null,
    endedDate: null,
    currentVersion: cleanVersion,
    pendingVersion: null,
    restDates: []
  };
  if (mode === 'weekly') {
    plan.currentWeekStart = date.startOfWeek(startDate);
    plan.cursorDate = date.addDays(startDate, -1);
  } else {
    plan.cycleIndex = 0;
    plan.nodeIndex = 0;
    plan.availableDate = startDate;
  }
  state.plans.push(plan);
  return plan;
}

function editPlanVersion(state, planId, version, today) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan) throw new Error('计划不存在');
  if (plan.status !== 'active') throw new Error('已结束的计划不能编辑');
  const cleanVersion = normalizeVersion(state, plan.mode, version);
  if (today < plan.startDate) {
    plan.currentVersion = cleanVersion;
    plan.pendingVersion = null;
  } else {
    plan.pendingVersion = cleanVersion;
  }
  return plan;
}

function endPlan(state, planId, today) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan) throw new Error('计划不存在');
  if (plan.status !== 'active') throw new Error('计划已经结束');
  plan.status = 'ended';
  plan.endedAt = Date.now();
  plan.endedDate = today;
  plan.pendingVersion = null;
  return plan;
}

function completeTraining(state, planId, today, payload) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan || plan.status !== 'active') throw new Error('当前没有进行中的计划');
  if (today < plan.startDate) throw new Error('计划尚未开始');
  if (state.workouts.some((workout) => workout.date === today)) {
    throw new Error('今天已有训练记录，不能重复完成');
  }
  let node;
  if (plan.mode === 'weekly') {
    node = plan.currentVersion.days[date.dayOfWeek(today)];
    if (!node || node.kind !== 'training') throw new Error('今天是休息日，不能完成训练');
  } else {
    if (plan.availableDate > today) throw new Error('下一个训练日尚未开始，请明天再继续');
    node = plan.currentVersion.nodes[plan.nodeIndex];
    if (!node || node.kind !== 'training') throw new Error('当前不是训练节点');
  }
  if (state.missedEvents.some((event) => event.date === today)) {
    throw new Error('今天已跳过训练，不能再完成');
  }

  const clean = normalizeWorkoutPayload(state, payload);
  const planUndo = plan.mode === 'weekly'
    ? null
    : {
        cycleIndex: plan.cycleIndex,
        nodeIndex: plan.nodeIndex,
        availableDate: plan.availableDate,
        currentVersion: clone(plan.currentVersion),
        pendingVersion: clone(plan.pendingVersion)
      };
  const workout = {
    id: uid('workout'),
    planId: plan.id,
    date: today,
    completedAt: Date.now(),
    planned: plannedSnapshotForNode(state, node),
    exercises: clean.exercises,
    note: clean.note,
    images: clean.images,
    planUndo
  };
  state.workouts.push(workout);
  if (plan.mode !== 'weekly') advanceCyclePointer(plan, today);
  return workout;
}

function updateTodayWorkout(state, planId, today, payload) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan || plan.status !== 'active') throw new Error('当前没有进行中的计划');
  const workout = findWorkoutForDate(state, plan.id, today);
  if (!workout) throw new Error('今天还没有训练记录');
  const clean = normalizeWorkoutPayload(state, payload, workout.exercises);
  workout.exercises = clean.exercises;
  workout.note = clean.note;
  workout.images = clean.images;
  return workout;
}

function deleteTodayWorkout(state, planId, today) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan || plan.status !== 'active') throw new Error('只有进行中计划当天的训练记录可以删除');
  const index = state.workouts.findIndex((workout) => workout.planId === plan.id && workout.date === today);
  if (index === -1) throw new Error('今天没有可以删除的训练记录');
  const removed = state.workouts.splice(index, 1)[0];
  if (plan.mode !== 'weekly' && removed.planUndo) {
    const undo = removed.planUndo;
    const pendingAfterCompletion = plan.pendingVersion ? clone(plan.pendingVersion) : null;
    plan.cycleIndex = undo.cycleIndex;
    plan.nodeIndex = undo.nodeIndex;
    plan.availableDate = undo.availableDate;
    plan.currentVersion = clone(undo.currentVersion);
    plan.pendingVersion = pendingAfterCompletion || clone(undo.pendingVersion);
  }
  return removed;
}

function skipCurrentTraining(state, planId, today) {
  ensureState(state, today);
  const plan = getPlanById(state, planId);
  if (!plan || plan.status !== 'active') throw new Error('当前没有进行中的计划');
  if (plan.mode === 'weekly') throw new Error('自然周计划不支持手动跳过');
  if (today < plan.startDate) throw new Error('计划尚未开始');
  if (state.workouts.some((workout) => workout.date === today)) {
    throw new Error('今天已有训练记录，不能再跳过');
  }
  if (plan.availableDate > today) throw new Error('今天已经处理过当前训练节点，请明天再继续');
  const node = plan.currentVersion.nodes[plan.nodeIndex];
  if (!node || node.kind !== 'training') throw new Error('当前不是训练节点，不能跳过');
  if (state.missedEvents.some((event) => event.date === today)) {
    throw new Error('今天已经记过漏练，不能再跳过');
  }
  const event = {
    id: uid('miss'),
    planId: plan.id,
    date: today,
    reason: 'skipped',
    nodeLabel: nodeLabel(state, node),
    createdAt: Date.now()
  };
  state.missedEvents.push(event);
  advanceCyclePointer(plan, today);
  return event;
}

function getStreak(state, planId) {
  const outcomes = [];
  state.workouts.forEach((workout) => {
    if (workout.planId === planId) outcomes.push({ date: workout.date, kind: 'completed' });
  });
  state.missedEvents.forEach((event) => {
    if (event.planId === planId) outcomes.push({ date: event.date, kind: 'missed' });
  });
  outcomes.sort((left, right) => {
    if (left.date === right.date) return left.kind === 'completed' ? -1 : 1;
    return left.date < right.date ? -1 : 1;
  });
  let streak = 0;
  outcomes.forEach((outcome) => {
    if (outcome.kind === 'completed') streak += 1;
    else streak = 0;
  });
  return streak;
}

function getNextUp(state, plan, today) {
  if (!plan || plan.status !== 'active') return null;
  if (plan.mode === 'weekly') {
    for (let offset = 1; offset <= 7; offset += 1) {
      const nextDate = date.addDays(today, offset);
      if (nextDate < plan.startDate) continue;
      const usePending = plan.pendingVersion && date.startOfWeek(nextDate) > plan.currentWeekStart;
      const version = usePending ? plan.pendingVersion : plan.currentVersion;
      const slot = version.days[date.dayOfWeek(nextDate)];
      if (slot && slot.kind === 'training') {
        return { kind: 'training', date: nextDate, node: resolveNode(state, slot) };
      }
    }
    return null;
  }
  const node = plan.currentVersion.nodes[plan.nodeIndex];
  if (!node) return null;
  return { kind: node.kind, date: plan.availableDate, node: resolveNode(state, node) };
}

function getTodayInfo(state, plan, today) {
  if (!plan) return { kind: 'none', streak: 0 };
  if (plan.status === 'ended') return { kind: 'ended', plan, streak: 0 };
  if (today < plan.startDate) {
    return {
      kind: 'not_started',
      plan,
      streak: 0,
      daysUntilStart: date.daysBetween(today, plan.startDate)
    };
  }
  const streak = getStreak(state, plan.id);
  const workout = findWorkoutForDate(state, plan.id, today);
  if (workout) {
    return {
      kind: 'completed',
      plan,
      workout,
      streak,
      next: getNextUp(state, plan, today)
    };
  }
  const anyWorkoutToday = state.workouts.some((item) => item.date === today);

  if (plan.mode === 'weekly') {
    const rawNode = plan.currentVersion.days[date.dayOfWeek(today)];
    const node = resolveNode(state, rawNode);
    if (rawNode.kind === 'rest') {
      return { kind: 'rest', plan, node, streak, next: getNextUp(state, plan, today) };
    }
    if (anyWorkoutToday) {
      return { kind: 'blocked_today', plan, node, streak, next: getNextUp(state, plan, today) };
    }
    return { kind: 'training', plan, node, rawNode, streak, canSkip: false };
  }

  const missed = findMissedEvent(state, plan.id, today);
  if (missed) {
    return { kind: 'missed', plan, missed, streak, next: getNextUp(state, plan, today) };
  }
  if (plan.availableDate > today) {
    const rawNode = plan.currentVersion.nodes[plan.nodeIndex];
    return {
      kind: 'waiting',
      plan,
      node: rawNode ? resolveNode(state, rawNode) : null,
      availableDate: plan.availableDate,
      streak
    };
  }
  const rawNode = plan.currentVersion.nodes[plan.nodeIndex];
  if (rawNode.kind === 'rest') {
    return {
      kind: 'rest',
      plan,
      node: resolveNode(state, rawNode),
      availableDate: plan.availableDate,
      streak,
      next: getNextUp(state, plan, today)
    };
  }
  if (anyWorkoutToday) {
    return { kind: 'blocked_today', plan, node: resolveNode(state, rawNode), streak };
  }
  return { kind: 'training', plan, node: resolveNode(state, rawNode), rawNode, streak, canSkip: true };
}

module.exports = {
  ALLOWED_MODES,
  clone,
  uid,
  getCategory,
  getAction,
  getActivePlan,
  getPlanById,
  getLatestEndedPlan,
  findWorkoutForDate,
  findMissedEvent,
  resolveItem,
  resolveNode,
  nodeLabel,
  plannedSnapshotForNode,
  normalizeVersion,
  ensureState,
  ensurePlanState,
  createPlan,
  editPlanVersion,
  endPlan,
  completeTraining,
  updateTodayWorkout,
  deleteTodayWorkout,
  skipCurrentTraining,
  getStreak,
  getNextUp,
  getTodayInfo
};
