const date = require('../../utils/date');
const engine = require('../../utils/engine');
const storage = require('../../utils/storage');
const format = require('../../utils/format');
const { PLAN_MODES } = require('../../utils/constants');
const ui = require('../../utils/ui');

function workoutSummary(workout) {
  if (!workout) return null;
  const exercises = (workout.exercises || []).map((exercise) => ({
    id: exercise.id,
    actionName: exercise.actionName,
    categoryName: exercise.categoryName,
    typeLabel: format.typeLabel(exercise.type),
    setCount: (exercise.sets || []).length,
    pr: Boolean(exercise.pr)
  }));
  return {
    note: workout.note || '',
    exercises,
    actionCount: exercises.length,
    setCount: exercises.reduce((total, item) => total + item.setCount, 0)
  };
}

function nextText(next) {
  if (!next) return '';
  return `下一次：${next.node.title} · ${format.shortDateCN(next.date)}`;
}

Page({
  data: {
    today: '',
    todayLabel: '',
    stateKind: 'empty',
    infoKind: '',
    heroTitle: '',
    heroSub: '',
    showStreak: false,
    streak: 0,
    planModeLabel: '',
    planModeShort: '',
    planStartLabel: '',
    planHasPending: false,
    nodeTitle: '',
    plannedItems: [],
    workout: null,
    nextText: '',
    canSkip: false,
    endedPlan: null
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const today = date.todayString();
    let state;
    try {
      state = storage.loadForToday(today);
    } catch (error) {
      ui.alertError(error);
      return;
    }
    const plan = engine.getActivePlan(state);
    const base = {
      today,
      todayLabel: format.dateCN(today),
      workout: null,
      plannedItems: [],
      nodeTitle: '',
      nextText: '',
      canSkip: false,
      showStreak: false,
      streak: 0,
      endedPlan: null,
      planHasPending: false
    };

    if (!plan) {
      const ended = engine.getLatestEndedPlan(state);
      if (ended) {
        this.setData({
          ...base,
          stateKind: 'ended',
          infoKind: 'ended',
          endedPlan: {
            modeLabel: format.modeLabel(ended.mode),
            endedLabel: ended.endedDate ? format.shortDateCN(ended.endedDate) : '',
            startLabel: format.shortDateCN(ended.startDate)
          },
          heroTitle: '这份计划已经结束。',
          heroSub: '训练记录会保留下来，在“全部”统计里可以查看。'
        });
      } else {
        this.setData({
          ...base,
          stateKind: 'empty',
          infoKind: 'none',
          heroTitle: '先建一份训练计划。',
          heroSub: '选择一种排期方式，再为每个训练日添加动作。'
        });
      }
      return;
    }

    const info = engine.getTodayInfo(state, plan, today);
    const planView = {
      stateKind: 'active',
      infoKind: info.kind,
      planModeLabel: format.modeLabel(plan.mode),
      planModeShort: PLAN_MODES[plan.mode].shortLabel,
      planStartLabel: format.shortDateCN(plan.startDate),
      planHasPending: Boolean(plan.pendingVersion),
      showStreak: info.kind !== 'not_started',
      streak: info.streak || 0,
      canSkip: info.kind === 'training' && Boolean(info.canSkip)
    };

    let heroTitle = '';
    let heroSub = '';
    let plannedItems = [];
    let nodeTitle = '';
    let next = nextText(info.next);

    if (info.kind === 'not_started') {
      heroTitle = '计划尚未开始。';
      heroSub = `开始日期：${format.dateCN(plan.startDate)}。到开始日才会显示训练安排。`;
    } else if (info.kind === 'training') {
      heroTitle = `今天训练：${info.node.title}`;
      heroSub = '可以按计划练，也可以按实际训练调整动作。至少记录一个实际动作及其部位。';
      nodeTitle = info.node.title;
      plannedItems = info.node.items;
    } else if (info.kind === 'completed') {
      heroTitle = '今天已训练。';
      heroSub = `已记录 ${info.workout.exercises.length} 个动作，共 ${info.workout.exercises.reduce((sum, item) => sum + item.sets.length, 0)} 组。`;
      next = nextText(info.next);
    } else if (info.kind === 'rest') {
      heroTitle = '今天休息。';
      heroSub = '休息日不需要打卡，也不计入连续完成数。';
    } else if (info.kind === 'missed') {
      heroTitle = '今天已跳过。';
      heroSub = '当前训练节点已记为漏练，连续完成数已清零。明天可以继续下一节点。';
    } else if (info.kind === 'waiting') {
      heroTitle = '等待下一次训练。';
      heroSub = `下一个训练节点最早在 ${info.availableDate ? format.shortDateCN(info.availableDate) : '之后'} 开始。`;
    } else if (info.kind === 'blocked_today') {
      heroTitle = '今天已有训练记录。';
      heroSub = '每天只能保存一条训练记录，明天可以继续当前计划。';
    }

    this.setData({
      ...base,
      ...planView,
      heroTitle,
      heroSub,
      nodeTitle,
      plannedItems,
      nextText: next,
      workout: info.kind === 'completed' ? workoutSummary(info.workout) : null
    });
  },

  goPlan() {
    wx.switchTab({ url: '/pages/plan/index' });
  },

  goStats() {
    wx.switchTab({ url: '/pages/stats/index' });
  },

  goBody() {
    wx.switchTab({ url: '/pages/body/index' });
  },

  goWorkout() {
    wx.navigateTo({ url: '/pages/workout/index' });
  },

  async handleSkip() {
    if (!this.data.canSkip) return;
    const confirmed = await ui.confirm(
      '跳过本次训练？',
      '跳过会把当前训练节点记为漏练，并清零连续完成数。今天不能再完成或跳过，明天继续下一节点。',
      '确认跳过'
    );
    if (!confirmed) return;
    const today = date.todayString();
    try {
      const state = storage.loadForToday(today);
      const plan = engine.getActivePlan(state);
      if (!plan) throw new Error('当前没有进行中的计划');
      engine.skipCurrentTraining(state, plan.id, today);
      storage.saveState(state);
      ui.toast('已记录漏练');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  }
});
