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
          heroTitle: '上一段训练，已经收好。',
          heroSub: '结束不是清空。旧计划的训练记录仍会进入“全部”统计，新的计划随时可以开始。'
        });
      } else {
        this.setData({
          ...base,
          stateKind: 'empty',
          infoKind: 'none',
          heroTitle: '把想练的，排进日程。',
          heroSub: '三种循环方式，按自己的节奏来。计划、打卡、身体记录和统计，都只留在本机。'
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
      heroTitle = '计划还没开始。';
      heroSub = `开始日是 ${format.dateCN(plan.startDate)}。开始前不显示待训练节点，也不计连续完成数，先把安排看一眼。`;
    } else if (info.kind === 'training') {
      heroTitle = `今天练：${info.node.title}`;
      heroSub = '按计划来，或者根据今天的状态调整实际动作。至少记录一个实际动作及所属部位，才算完成。';
      nodeTitle = info.node.title;
      plannedItems = info.node.items;
    } else if (info.kind === 'completed') {
      heroTitle = '今天的训练，完成了。';
      heroSub = `${info.workout.exercises.length} 个实际动作 · ${info.workout.exercises.reduce((sum, item) => sum + item.sets.length, 0)} 组已记录。`;
      next = nextText(info.next);
    } else if (info.kind === 'rest') {
      heroTitle = '今天，休息。';
      heroSub = '休息日自动完成日期状态，不增加连续完成数。恢复好，再继续。';
    } else if (info.kind === 'missed') {
      heroTitle = '今天已跳过。';
      heroSub = '当前训练节点记为漏练，连续完成数已清零。今天不能再继续完成下一节点，明天再出发。';
    } else if (info.kind === 'waiting') {
      heroTitle = '下一次，还没到时间。';
      heroSub = `下一个节点将在 ${info.availableDate ? format.shortDateCN(info.availableDate) : '之后'} 可以处理。`;
    } else if (info.kind === 'blocked_today') {
      heroTitle = '今天已经练过了。';
      heroSub = '同一自然日只能保留一条训练记录。今天先好好恢复，明天再继续当前计划。';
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
      '跳过会把当前训练节点记为漏练，连续完成数清零；今天不能再完成或再次跳过，明天才能继续下一节点。',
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
