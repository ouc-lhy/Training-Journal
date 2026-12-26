const date = require('../../utils/date');
const storage = require('../../utils/storage');
const engine = require('../../utils/engine');
const library = require('../../utils/library');
const format = require('../../utils/format');
const validation = require('../../utils/validation');
const { PLAN_MODE_OPTIONS, PLAN_MODES, WEEKDAY_LABELS, EXERCISE_TYPES } = require('../../utils/constants');
const ui = require('../../utils/ui');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function closedItemEditor() {
  return {
    open: false,
    mode: 'add',
    nodeIndex: -1,
    itemIndex: -1,
    categoryOptions: [],
    actionOptions: [],
    categoryIndex: 0,
    actionIndex: 0,
    selectedType: 'strength',
    selectedTypeLabel: '力量类',
    currentCategoryName: '',
    currentActionName: '',
    targetSets: '',
    targetReps: '',
    targetWeight: '',
    targetDuration: ''
  };
}

function makeItemFromLibrary(state, actionId, targets) {
  const action = engine.getAction(state, actionId);
  const category = action ? engine.getCategory(state, action.categoryId) : null;
  if (!action || !category) return null;
  const cleanTargets = clone(targets || {});
  return {
    id: engine.uid('item'),
    categoryId: category.id,
    actionId: action.id,
    actionName: action.name,
    categoryName: category.name,
    type: action.type,
    typeLabel: format.typeLabel(action.type),
    targets: cleanTargets,
    targetText: format.formatTargets(action.type, cleanTargets)
  };
}

function enrichDraftItem(state, item) {
  const action = engine.getAction(state, item.actionId);
  const category = engine.getCategory(state, action ? action.categoryId : item.categoryId);
  const type = action ? action.type : 'strength';
  return {
    id: item.id || engine.uid('item'),
    categoryId: category ? category.id : item.categoryId,
    actionId: item.actionId,
    actionName: action ? action.name : '未知动作',
    categoryName: category ? category.name : '未知部位',
    type,
    typeLabel: format.typeLabel(type),
    targets: clone(item.targets || {}),
    targetText: format.formatTargets(type, item.targets || {})
  };
}

function defaultNodesForMode(mode) {
  if (mode === 'weekly') {
    return Array.from({ length: 7 }, (_, index) => ({
      key: `node_${index}`,
      label: WEEKDAY_LABELS[index],
      kind: index === 0 ? 'training' : 'rest',
      items: []
    }));
  }
  if (mode === 'cycle_rest') {
    return [
      { key: 'node_0', label: '第 1 天', kind: 'training', items: [] },
      { key: 'node_1', label: '第 2 天', kind: 'rest', items: [] },
      { key: 'node_2', label: '第 3 天', kind: 'training', items: [] },
      { key: 'node_3', label: '第 4 天', kind: 'rest', items: [] }
    ];
  }
  return Array.from({ length: 4 }, (_, index) => ({
    key: `node_${index}`,
    label: `第 ${index + 1} 天`,
    kind: 'training',
    items: []
  }));
}

function relabelNodes(mode, nodes) {
  return nodes.map((node, index) => ({
    ...node,
    key: `node_${index}`,
    label: mode === 'weekly' ? WEEKDAY_LABELS[index] : `第 ${index + 1} 天`
  }));
}

function draftFromVersion(state, mode, version) {
  const rawNodes = mode === 'weekly' ? version.days : version.nodes;
  return relabelNodes(
    mode,
    rawNodes.map((node) => ({
      kind: node.kind,
      items: (node.items || []).map((item) => enrichDraftItem(state, item))
    }))
  );
}

function cleanVersionFromDraft(mode, nodes) {
  const cleanNodes = nodes.map((node) => {
    if (node.kind === 'rest') return { kind: 'rest', items: [] };
    return {
      kind: 'training',
      items: (node.items || []).map((item) => ({
        id: item.id,
        categoryId: item.categoryId,
        actionId: item.actionId,
        targets: clone(item.targets || {})
      }))
    };
  });
  return mode === 'weekly'
    ? { kind: 'weekly', days: cleanNodes }
    : { kind: 'cycle', nodes: cleanNodes };
}

function previewNodes(state, plan, version, mode, today) {
  const rawNodes = mode === 'weekly' ? version.days : version.nodes;
  return rawNodes.map((node, index) => {
    const resolved = engine.resolveNode(state, node);
    let isCurrent = false;
    if (plan && plan.status === 'active' && today >= plan.startDate) {
      if (mode === 'weekly') isCurrent = index === date.dayOfWeek(today);
      else isCurrent = index === plan.nodeIndex;
    }
    return {
      key: `preview_${index}`,
      label: mode === 'weekly' ? WEEKDAY_LABELS[index] : `第 ${index + 1} 天`,
      kind: node.kind,
      kindLabel: node.kind === 'rest' ? '休息' : '训练',
      title: resolved.title,
      items: resolved.items,
      isCurrent
    };
  });
}

Page({
  data: {
    today: '',
    todayLabel: '',
    hasActive: false,
    activePlan: null,
    currentNodes: [],
    pendingNodes: [],
    hasPending: false,
    hasEnded: false,
    endedText: '',
    editorOpen: false,
    editorStep: 1,
    editorMode: 'create',
    editPlanId: '',
    modeOptions: PLAN_MODE_OPTIONS,
    selectedMode: 'weekly',
    startDate: '',
    draftNodes: [],
    draftMode: '',
    draftIsWeekly: false,
    draftAllowsRest: true,
    draftModeLabel: '',
    draftModeDetail: '',
    itemEditor: closedItemEditor()
  },

  onShow() {
    if (!this.data.editorOpen) {
      wx.showTabBar({ animation: false, fail() {} });
    }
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
    if (!plan) {
      const ended = engine.getLatestEndedPlan(state);
      this.setData({
        today,
        todayLabel: format.dateCN(today),
        hasActive: false,
        activePlan: null,
        currentNodes: [],
        pendingNodes: [],
        hasPending: false,
        hasEnded: Boolean(ended),
        endedText: ended ? `上一个计划于 ${format.shortDateCN(ended.endedDate || today)} 结束，历史记录仍然保留。` : ''
      });
      return;
    }

    this.setData({
      today,
      todayLabel: format.dateCN(today),
      hasActive: true,
      hasPending: Boolean(plan.pendingVersion),
      hasEnded: false,
      endedText: '',
      activePlan: {
        id: plan.id,
        modeLabel: format.modeLabel(plan.mode),
        modeShort: PLAN_MODES[plan.mode].shortLabel,
        statusLabel: today < plan.startDate ? '尚未开始' : '进行中',
        startLabel: format.shortDateCN(plan.startDate),
        isBeforeStart: today < plan.startDate
      },
      currentNodes: previewNodes(state, plan, plan.currentVersion, plan.mode, today),
      pendingNodes: plan.pendingVersion
        ? previewNodes(state, null, plan.pendingVersion, plan.mode, today)
        : []
    });
  },

  openCreate() {
    if (this.data.hasActive) {
      ui.toast('请先结束当前计划');
      return;
    }
    const today = date.todayString();
    this.setData({
      editorOpen: true,
      editorStep: 1,
      editorMode: 'create',
      editPlanId: '',
      selectedMode: 'weekly',
      startDate: today,
      draftNodes: [],
      draftMode: '',
      draftIsWeekly: true,
      draftAllowsRest: true,
      draftModeLabel: '',
      draftModeDetail: '',
      itemEditor: closedItemEditor()
    });
    wx.hideTabBar({ animation: false, fail() {} });
  },

  selectMode(event) {
    const mode = event.currentTarget.dataset.mode;
    this.setData({ selectedMode: mode });
  },

  onStartDateChange(event) {
    this.setData({ startDate: event.detail.value });
  },

  goScheduleStep() {
    const mode = this.data.selectedMode;
    const startDate = this.data.startDate || this.data.today;
    if (startDate < this.data.today) {
      ui.toast('开始日不能早于今天');
      return;
    }
    const existingDraft = this.data.draftMode === mode && this.data.draftNodes.length;
    const nodes = existingDraft ? this.data.draftNodes : defaultNodesForMode(mode);
    this.setData({
      editorStep: 2,
      editorMode: 'create',
      startDate,
      draftMode: mode,
      draftNodes: nodes,
      draftIsWeekly: mode === 'weekly',
      draftAllowsRest: mode !== 'cycle_training',
      draftModeLabel: PLAN_MODES[mode].label,
      draftModeDetail: PLAN_MODES[mode].detail,
      itemEditor: closedItemEditor()
    });
  },

  backToBasics() {
    if (this.data.editorMode !== 'create') return;
    this.setData({ editorStep: 1, itemEditor: closedItemEditor() });
  },

  openEditPlan() {
    let state;
    try {
      state = storage.loadForToday(date.todayString());
    } catch (error) {
      ui.alertError(error);
      return;
    }
    const plan = engine.getActivePlan(state);
    if (!plan) {
      ui.toast('当前没有进行中的计划');
      return;
    }
    const baseVersion = plan.pendingVersion || plan.currentVersion;
    const nodes = draftFromVersion(state, plan.mode, baseVersion);
    this.setData({
      editorOpen: true,
      editorStep: 2,
      editorMode: 'edit',
      editPlanId: plan.id,
      selectedMode: plan.mode,
      startDate: plan.startDate,
      draftMode: plan.mode,
      draftNodes: nodes,
      draftIsWeekly: plan.mode === 'weekly',
      draftAllowsRest: plan.mode !== 'cycle_training',
      draftModeLabel: PLAN_MODES[plan.mode].label,
      draftModeDetail: PLAN_MODES[plan.mode].detail,
      itemEditor: closedItemEditor()
    });
    wx.hideTabBar({ animation: false, fail() {} });
  },

  closeEditor() {
    if (!this.data.editorOpen) return;
    ui.confirm('放弃当前编辑？', '还没有保存的修改会丢失。', '放弃').then((confirmed) => {
      if (!confirmed) return;
      this.setData({ editorOpen: false, itemEditor: closedItemEditor() });
      wx.showTabBar({ animation: false, fail() {} });
    });
  },

  setNodeKind(event) {
    if (!this.data.draftAllowsRest) return;
    const index = Number(event.currentTarget.dataset.index);
    const kind = event.currentTarget.dataset.kind;
    if (this.data.draftNodes[index].kind === kind) return;
    const nodes = clone(this.data.draftNodes);
    nodes[index].kind = kind;
    this.setData({ draftNodes: nodes });
  },

  changeCycleLength(event) {
    if (this.data.draftIsWeekly) return;
    const delta = Number(event.currentTarget.dataset.delta);
    const current = this.data.draftNodes.length;
    const nextLength = Math.max(1, Math.min(30, current + delta));
    if (nextLength === current) return;
    let nodes = clone(this.data.draftNodes);
    if (nextLength < current) {
      nodes = nodes.slice(0, nextLength);
    } else {
      for (let index = current; index < nextLength; index += 1) {
        nodes.push({
          key: `node_${index}`,
          label: `第 ${index + 1} 天`,
          kind: 'training',
          items: []
        });
      }
    }
    this.setData({ draftNodes: relabelNodes(this.data.draftMode, nodes) });
  },

  openAddItem(event) {
    const nodeIndex = Number(event.currentTarget.dataset.node);
    const today = date.todayString();
    let state;
    try {
      state = storage.loadForToday(today);
    } catch (error) {
      ui.alertError(error);
      return;
    }
    const categories = library.selectableCategories(state).map((category) => ({
      id: category.id,
      name: category.name
    }));
    if (!categories.length) {
      ui.alert('训练库暂不可用', '当前没有可用的大类或动作。请到“训练库”重新启用内置大类，或新增自定义动作。');
      return;
    }
    this._itemEditorState = state;
    this.setData({
      itemEditor: this.buildAddItemEditor(nodeIndex, categories, 0, state)
    });
  },

  buildAddItemEditor(nodeIndex, categories, categoryIndex, state) {
    const category = categories[categoryIndex];
    const actionOptions = library.actionsForCategory(state, category.id, true).map((action) => ({
      id: action.id,
      name: action.name,
      type: action.type,
      typeLabel: format.typeLabel(action.type)
    }));
    const firstAction = actionOptions[0];
    return {
      ...closedItemEditor(),
      open: true,
      mode: 'add',
      nodeIndex,
      categoryOptions: categories,
      actionOptions,
      categoryIndex,
      actionIndex: 0,
      selectedType: firstAction ? firstAction.type : 'strength',
      selectedTypeLabel: firstAction ? firstAction.typeLabel : '力量类'
    };
  },

  openEditItem(event) {
    const nodeIndex = Number(event.currentTarget.dataset.node);
    const itemIndex = Number(event.currentTarget.dataset.item);
    const node = this.data.draftNodes[nodeIndex];
    const item = node && node.items[itemIndex];
    if (!item) return;
    this.setData({
      itemEditor: {
        ...closedItemEditor(),
        open: true,
        mode: 'edit',
        nodeIndex,
        itemIndex,
        selectedType: item.type,
        selectedTypeLabel: format.typeLabel(item.type),
        currentCategoryName: item.categoryName,
        currentActionName: item.actionName,
        targetSets: item.targets && item.targets.sets !== undefined ? String(item.targets.sets) : '',
        targetReps: item.targets && item.targets.reps !== undefined ? String(item.targets.reps) : '',
        targetWeight: item.targets && item.targets.weightKg !== undefined ? String(item.targets.weightKg) : '',
        targetDuration: item.targets && item.targets.durationSec !== undefined
          ? format.durationMinutesValue(item.targets.durationSec)
          : ''
      }
    });
  },

  onItemCategoryChange(event) {
    const categoryIndex = Number(event.detail.value);
    const categories = this.data.itemEditor.categoryOptions;
    const state = this._itemEditorState;
    if (!state) return;
    const category = categories[categoryIndex];
    if (!category) return;
    const actionOptions = library.actionsForCategory(state, category.id, true).map((action) => ({
      id: action.id,
      name: action.name,
      type: action.type,
      typeLabel: format.typeLabel(action.type)
    }));
    const firstAction = actionOptions[0];
    this.setData({
      'itemEditor.categoryIndex': categoryIndex,
      'itemEditor.actionOptions': actionOptions,
      'itemEditor.actionIndex': 0,
      'itemEditor.selectedType': firstAction ? firstAction.type : 'strength',
      'itemEditor.selectedTypeLabel': firstAction ? firstAction.typeLabel : '力量类',
      'itemEditor.targetSets': '',
      'itemEditor.targetReps': '',
      'itemEditor.targetWeight': '',
      'itemEditor.targetDuration': ''
    });
  },

  onItemActionChange(event) {
    const actionIndex = Number(event.detail.value);
    const option = this.data.itemEditor.actionOptions[actionIndex];
    if (!option) return;
    this.setData({
      'itemEditor.actionIndex': actionIndex,
      'itemEditor.selectedType': option.type,
      'itemEditor.selectedTypeLabel': option.typeLabel,
      'itemEditor.targetSets': '',
      'itemEditor.targetReps': '',
      'itemEditor.targetWeight': '',
      'itemEditor.targetDuration': ''
    });
  },

  onTargetInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`itemEditor.${field}`]: event.detail.value });
  },

  parseTargets(editor) {
    const type = editor.selectedType;
    const targets = {};
    const text = (value) => String(value === undefined || value === null ? '' : value).trim();

    const sets = text(editor.targetSets);
    if (sets !== '') targets.sets = Number(sets);

    if (type === 'strength' || type === 'bodyweight') {
      const reps = text(editor.targetReps);
      if (reps !== '') targets.reps = Number(reps);
      const weight = text(editor.targetWeight);
      if (weight !== '') targets.weightKg = Number(weight);
    }

    if (type === 'timed' || type === 'cardio') {
      const duration = text(editor.targetDuration);
      if (duration !== '') {
        const seconds = format.minutesToSeconds(duration);
        if (!Number.isFinite(seconds)) throw new Error('目标时长请输入大于 0 的分钟数');
        targets.durationSec = seconds;
      }
    }

    const error = validation.validateTargets(type, targets);
    if (error) throw new Error(error);
    return targets;
  },

  saveItem() {
    try {
      const editor = this.data.itemEditor;
      const nodeIndex = editor.nodeIndex;
      if (nodeIndex < 0) return;
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const targets = this.parseTargets(editor);
      let item;
      if (editor.mode === 'add') {
        const category = editor.categoryOptions[editor.categoryIndex];
        const actionOption = editor.actionOptions[editor.actionIndex];
        if (!category || !actionOption) throw new Error('请选择部位和动作');
        const action = engine.getAction(state, actionOption.id);
        if (!action) throw new Error('动作不存在，请重试');
        item = makeItemFromLibrary(state, action.id, targets);
        if (!item) throw new Error('动作所属大类不存在');
      } else {
        const oldNode = this.data.draftNodes[nodeIndex];
        const oldItem = oldNode && oldNode.items[editor.itemIndex];
        if (!oldItem) throw new Error('要编辑的动作不存在');
        item = {
          ...oldItem,
          targets: clone(targets),
          targetText: format.formatTargets(oldItem.type, targets)
        };
      }

      const nodes = clone(this.data.draftNodes);
      const items = nodes[nodeIndex].items || [];
      if (editor.mode === 'add') items.push(item);
      else items.splice(editor.itemIndex, 1, item);
      nodes[nodeIndex].items = items;
      this.setData({ draftNodes: nodes, itemEditor: closedItemEditor() });
    } catch (error) {
      ui.alertError(error);
    }
  },

  removeItem(event) {
    const nodeIndex = Number(event.currentTarget.dataset.node);
    const itemIndex = Number(event.currentTarget.dataset.item);
    const nodes = clone(this.data.draftNodes);
    if (!nodes[nodeIndex] || !nodes[nodeIndex].items) return;
    nodes[nodeIndex].items.splice(itemIndex, 1);
    this.setData({ draftNodes: nodes });
  },

  closeItemEditor() {
    this.setData({ itemEditor: closedItemEditor() });
  },

  saveDraft() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const version = cleanVersionFromDraft(this.data.draftMode, this.data.draftNodes);
      if (this.data.editorMode === 'create') {
        engine.createPlan(state, this.data.selectedMode, this.data.startDate, version, today);
        storage.saveState(state);
        ui.toast('计划已创建');
      } else {
        engine.editPlanVersion(state, this.data.editPlanId, version, today);
        storage.saveState(state);
        ui.toast(today < this.data.startDate ? '计划已更新' : '已保存，下一周期生效');
      }
      this.setData({ editorOpen: false, itemEditor: closedItemEditor() });
      wx.showTabBar({ animation: false, fail() {} });
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  async endPlan() {
    if (!this.data.hasActive || !this.data.activePlan) return;
    const confirmed = await ui.confirm(
      '结束当前计划？',
      '结束后计划只读，不能重新打开；未完成的节点不会记为漏练，但也不会再继续。历史训练记录仍进入“全部”统计。',
      '结束计划'
    );
    if (!confirmed) return;
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      if (!this.data.activePlan.id) return;
      engine.endPlan(state, this.data.activePlan.id, today);
      storage.saveState(state);
      ui.toast('计划已结束');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  }
});
