const date = require('../../utils/date');
const storage = require('../../utils/storage');
const engine = require('../../utils/engine');
const library = require('../../utils/library');
const media = require('../../utils/media');
const format = require('../../utils/format');
const validation = require('../../utils/validation');
const ui = require('../../utils/ui');
const { LIMITS } = require('../../utils/constants');

function emptySetForType(type) {
  const key = engine.uid('set');
  if (type === 'strength') return { key, weightKg: '', reps: '' };
  if (type === 'bodyweight') return { key, reps: '', addedWeightKg: '' };
  return { key, durationMin: '' };
}

function exerciseFromStored(exercise) {
  return {
    id: exercise.id,
    actionId: exercise.actionId,
    actionName: exercise.actionName,
    categoryId: exercise.categoryId,
    categoryName: exercise.categoryName,
    type: exercise.type,
    typeLabel: format.typeLabel(exercise.type),
    sets: (exercise.sets || []).map((set) => {
      if (exercise.type === 'strength') {
        return { key: engine.uid('set'), weightKg: String(set.weightKg), reps: String(set.reps) };
      }
      if (exercise.type === 'bodyweight') {
        return {
          key: engine.uid('set'),
          reps: String(set.reps),
          addedWeightKg: set.addedWeightKg === undefined || set.addedWeightKg === null ? '' : String(set.addedWeightKg)
        };
      }
      return { key: engine.uid('set'), durationMin: format.durationMinutesValue(set.durationSec) };
    }),
    pr: Boolean(exercise.pr),
    prNote: exercise.prNote || ''
  };
}

function exerciseFromAction(state, actionId) {
  const action = engine.getAction(state, actionId);
  if (!action) return null;
  const category = engine.getCategory(state, action.categoryId);
  if (!category) return null;
  return {
    id: engine.uid('ex'),
    actionId: action.id,
    actionName: action.name,
    categoryId: category.id,
    categoryName: category.name,
    type: action.type,
    typeLabel: format.typeLabel(action.type),
    sets: [emptySetForType(action.type)],
    pr: false,
    prNote: ''
  };
}

function pickerState(state) {
  const categories = library.selectableCategories(state).map((category) => ({
    id: category.id,
    name: category.name
  }));
  const first = categories[0];
  const actions = first
    ? library.actionsForCategory(state, first.id, true).map((action) => ({
        id: action.id,
        name: action.name,
        type: action.type,
        typeLabel: format.typeLabel(action.type)
      }))
    : [];
  return {
    open: true,
    categoryOptions: categories,
    actionOptions: actions,
    categoryIndex: 0,
    actionIndex: 0
  };
}

Page({
  data: {
    loaded: false,
    today: '',
    todayLabel: '',
    blocked: false,
    blockedTitle: '',
    blockedMessage: '',
    planId: '',
    isEditing: false,
    infoKind: '',
    nodeTitle: '',
    plannedItems: [],
    exercises: [],
    note: '',
    images: [],
    actionPicker: {
      open: false,
      categoryOptions: [],
      actionOptions: [],
      categoryIndex: 0,
      actionIndex: 0
    },
    saving: false
  },

  onLoad() {
    this.loadPage();
  },

  onShow() {
    const today = date.todayString();
    if (!this.data.loaded || this._loadedDate !== today) {
      this.loadPage();
    }
  },

  loadPage() {
    const today = date.todayString();
    let state;
    try {
      state = storage.loadForToday(today);
    } catch (error) {
      ui.alertError(error);
      return;
    }
    this._loadedDate = today;
    this._state = state;
    const plan = engine.getActivePlan(state);
    if (!plan) {
      this.setData({
        loaded: true,
        today,
        todayLabel: format.dateCN(today),
        blocked: true,
        blockedTitle: '现在不能打卡',
        blockedMessage: '当前没有进行中的训练计划。先在“计划”里创建或启用一份安排。'
      });
      return;
    }

    const info = engine.getTodayInfo(state, plan, today);
    if (info.kind === 'completed') {
      const workout = info.workout;
      this._originalImages = (workout.images || []).slice();
      this.setData({
        loaded: true,
        today,
        todayLabel: format.dateCN(today),
        blocked: false,
        planId: plan.id,
        isEditing: true,
        infoKind: info.kind,
        nodeTitle: engine.resolveNode(state, { kind: 'training', items: [] }).title,
        plannedItems: workout.planned || [],
        exercises: (workout.exercises || []).map(exerciseFromStored),
        note: workout.note || '',
        images: (workout.images || []).map((path) => ({ path, isNew: false })),
        actionPicker: { open: false, categoryOptions: [], actionOptions: [], categoryIndex: 0, actionIndex: 0 }
      });
      return;
    }

    if (info.kind === 'training') {
      this._originalImages = [];
      this.setData({
        loaded: true,
        today,
        todayLabel: format.dateCN(today),
        blocked: false,
        planId: plan.id,
        isEditing: false,
        infoKind: info.kind,
        nodeTitle: info.node.title,
        plannedItems: info.node.items,
        exercises: [],
        note: '',
        images: [],
        actionPicker: { open: false, categoryOptions: [], actionOptions: [], categoryIndex: 0, actionIndex: 0 }
      });
      return;
    }

    const messages = {
      not_started: `计划将从 ${format.shortDateCN(plan.startDate)} 开始，目前还不能打卡。`,
      rest: '今天按计划是休息日。休息日自动完成日期状态，不需要打卡。',
      waiting: `下一个训练节点还没有到可处理日期（${info.availableDate ? format.shortDateCN(info.availableDate) : '稍后'}）。`,
      missed: '今天已跳过当前训练节点，不能再完成或跳过。明天再继续下一节点。',
      blocked_today: '同一自然日只能保留一条训练记录，今天已经练过了。明天再继续。'
    };
    this.setData({
      loaded: true,
      today,
      todayLabel: format.dateCN(today),
      blocked: true,
      blockedTitle: info.kind === 'rest' ? '今天休息。' : info.kind === 'missed' ? '今天已跳过。' : '现在不能打卡',
      blockedMessage: messages[info.kind] || '当前没有可以完成的训练节点。'
    });
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/index' });
  },

  onNoteInput(event) {
    this.setData({ note: event.detail.value });
  },

  onSetInput(event) {
    const dataset = event.currentTarget.dataset;
    const exerciseIndex = Number(dataset.ei);
    const setIndex = Number(dataset.si);
    const field = dataset.field;
    this.setData({
      [`exercises[${exerciseIndex}].sets[${setIndex}].${field}`]: event.detail.value
    });
  },

  addSet(event) {
    const exerciseIndex = Number(event.currentTarget.dataset.ei);
    const exercise = this.data.exercises[exerciseIndex];
    if (!exercise) return;
    if (exercise.sets.length >= LIMITS.maxSetsPerAction) {
      ui.toast(`每个动作最多 ${LIMITS.maxSetsPerAction} 组`);
      return;
    }
    this.setData({
      [`exercises[${exerciseIndex}].sets`]: exercise.sets.concat([emptySetForType(exercise.type)])
    });
  },

  removeSet(event) {
    const exerciseIndex = Number(event.currentTarget.dataset.ei);
    const setIndex = Number(event.currentTarget.dataset.si);
    const exercise = this.data.exercises[exerciseIndex];
    if (!exercise) return;
    if (exercise.sets.length <= 1) {
      ui.toast('每个动作至少保留 1 组；要删除动作请点右上角删除');
      return;
    }
    const sets = exercise.sets.slice();
    sets.splice(setIndex, 1);
    this.setData({ [`exercises[${exerciseIndex}].sets`]: sets });
  },

  removeExercise(event) {
    const exerciseIndex = Number(event.currentTarget.dataset.ei);
    if (this.data.isEditing && this.data.exercises.length <= 1) {
      ui.toast('至少保留 1 个实际动作；要清空请删除整次训练记录');
      return;
    }
    const exercises = this.data.exercises.slice();
    exercises.splice(exerciseIndex, 1);
    const patch = { exercises };
    if (!exercises.length) patch.actionPicker = this.data.actionPicker;
    this.setData(patch);
  },

  onPrChange(event) {
    const exerciseIndex = Number(event.currentTarget.dataset.ei);
    this.setData({ [`exercises[${exerciseIndex}].pr`]: Boolean(event.detail.value) });
  },

  onPrNoteInput(event) {
    const exerciseIndex = Number(event.currentTarget.dataset.ei);
    this.setData({ [`exercises[${exerciseIndex}].prNote`]: event.detail.value });
  },

  addFromPlan(event) {
    const index = Number(event.currentTarget.dataset.index);
    const title = this.data.plannedItems[index];
    if (!title) return;
    const attempt = (state) => {
      const exercise = exerciseFromAction(state, title.actionId);
      if (!exercise) {
        ui.alert('动作不可用', '这个计划动作在训练库中找不到。请重新打开页面，或到训练库确认。');
        return;
      }
      this.setData({ exercises: this.data.exercises.concat([exercise]) });
    };
    try {
      attempt(storage.loadForToday(date.todayString()));
    } catch (error) {
      ui.alertError(error);
    }
  },

  openActionPicker() {
    try {
      const state = storage.loadForToday(date.todayString());
      const picker = pickerState(state);
      if (!picker.categoryOptions.length) {
        ui.alert('暂无可选动作', '训练库没有启用的大类，或大类下没有启用动作。请到“训练库”恢复或新增动作。');
        return;
      }
      this._pickerState = state;
      this.setData({ actionPicker: picker });
    } catch (error) {
      ui.alertError(error);
    }
  },

  closeActionPicker() {
    this.setData({
      actionPicker: { open: false, categoryOptions: [], actionOptions: [], categoryIndex: 0, actionIndex: 0 }
    });
  },

  onPickerCategoryChange(event) {
    const categoryIndex = Number(event.detail.value);
    const picker = this.data.actionPicker;
    const category = picker.categoryOptions[categoryIndex];
    const state = this._pickerState;
    if (!category || !state) return;
    const actionOptions = library.actionsForCategory(state, category.id, true).map((action) => ({
      id: action.id,
      name: action.name,
      type: action.type,
      typeLabel: format.typeLabel(action.type)
    }));
    this.setData({
      'actionPicker.categoryIndex': categoryIndex,
      'actionPicker.actionOptions': actionOptions,
      'actionPicker.actionIndex': 0
    });
  },

  onPickerActionChange(event) {
    this.setData({ 'actionPicker.actionIndex': Number(event.detail.value) });
  },

  addFromPicker() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const picker = this.data.actionPicker;
      const actionOption = picker.actionOptions[picker.actionIndex];
      if (!actionOption) {
        ui.toast('请选择一个动作');
        return;
      }
      const exercise = exerciseFromAction(state, actionOption.id);
      if (!exercise) throw new Error('动作不存在，请重试');
      this.setData({
        exercises: this.data.exercises.concat([exercise]),
        actionPicker: { open: false, categoryOptions: [], actionOptions: [], categoryIndex: 0, actionIndex: 0 }
      });
    } catch (error) {
      ui.alertError(error);
    }
  },

  chooseImages() {
    const remaining = LIMITS.maxImages - this.data.images.length;
    if (remaining <= 0) {
      ui.toast(`最多保存 ${LIMITS.maxImages} 张图片`);
      return;
    }
    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['original'],
      success: async (result) => {
        const valid = [];
        const problems = [];
        for (let i = 0; i < result.tempFiles.length; i += 1) {
          const file = result.tempFiles[i];
          try {
            await media.validateImageFile(file);
            valid.push({ path: file.tempFilePath, isNew: true });
          } catch (error) {
            problems.push(error.message);
          }
        }
        if (valid.length) {
          const images = this.data.images.concat(valid).slice(0, LIMITS.maxImages);
          this.setData({ images });
        }
        if (problems.length) {
          ui.alert('部分图片没有添加', `${problems.length} 张图片未添加：${problems[0]}`);
        }
      }
    });
  },

  removeImage(event) {
    const index = Number(event.currentTarget.dataset.index);
    const images = this.data.images.slice();
    images.splice(index, 1);
    this.setData({ images });
  },

  makePayload(finalImages) {
    const exercises = this.data.exercises.map((exercise) => {
      const sets = exercise.sets.map((set) => {
        if (exercise.type === 'strength') {
          return { weightKg: Number(set.weightKg), reps: Number(set.reps) };
        }
        if (exercise.type === 'bodyweight') {
          const output = { reps: Number(set.reps) };
          const weight = String(set.addedWeightKg === undefined ? '' : set.addedWeightKg).trim();
          if (weight !== '') output.addedWeightKg = Number(weight);
          return output;
        }
        const seconds = format.minutesToSeconds(set.durationMin);
        return { durationSec: seconds === null ? null : seconds };
      });
      return {
        id: exercise.id,
        actionId: exercise.actionId,
        actionName: exercise.actionName,
        sets,
        pr: Boolean(exercise.pr),
        prNote: exercise.pr ? String(exercise.prNote || '') : ''
      };
    });
    return {
      exercises,
      note: String(this.data.note || ''),
      images: finalImages
    };
  },

  async saveWorkout() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    let persisted = [];
    let committed = false;
    try {
      const newFiles = this.data.images.filter((image) => image.isNew).map((image) => image.path);
      persisted = await media.persistSelectedImages(newFiles);
      let newIndex = 0;
      const finalImages = this.data.images.map((image) => {
        if (image.isNew) {
          const finalPath = persisted[newIndex];
          newIndex += 1;
          return finalPath;
        }
        return image.path;
      });
      const payload = this.makePayload(finalImages);
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const plan = engine.getActivePlan(state);
      if (!plan) throw new Error('当前没有进行中的计划');
      if (this.data.isEditing) {
        engine.updateTodayWorkout(state, plan.id, today, payload);
      } else {
        engine.completeTraining(state, plan.id, today, payload);
      }
      storage.saveState(state);
      committed = true;
      if (this.data.isEditing) {
        const removed = this._originalImages.filter((path) => finalImages.indexOf(path) === -1);
        media.removePersistedFiles(removed);
      }
      ui.toast(this.data.isEditing ? '修改已保存' : '训练已完成');
      wx.switchTab({ url: '/pages/home/index' });
    } catch (error) {
      if (!committed && persisted.length) media.removePersistedFiles(persisted);
      ui.alertError(error);
    } finally {
      this.setData({ saving: false });
    }
  },

  async deleteTodayRecord() {
    const confirmed = await ui.confirm(
      '删除今天的训练记录？',
      '删除后，今天的训练日会回到“待训练”，计划节点回退，连续完成数与统计都会重算。已保存图片也会被清理，不能恢复。',
      '删除记录'
    );
    if (!confirmed) return;
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const plan = engine.getActivePlan(state);
      if (!plan) throw new Error('当前没有进行中的计划');
      const removed = engine.deleteTodayWorkout(state, plan.id, today);
      storage.saveState(state);
      media.removePersistedFiles(removed.images || []);
      ui.toast('今天的训练记录已删除');
      wx.switchTab({ url: '/pages/home/index' });
    } catch (error) {
      ui.alertError(error);
    }
  }
});
