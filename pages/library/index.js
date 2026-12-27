const date = require('../../utils/date');
const storage = require('../../utils/storage');
const library = require('../../utils/library');
const format = require('../../utils/format');
const { EXERCISE_TYPE_OPTIONS } = require('../../utils/constants');
const ui = require('../../utils/ui');

Page({
  data: {
    categories: [],
    typeOptions: EXERCISE_TYPE_OPTIONS,
    addCategory: {
      open: false,
      name: '',
      firstActionName: '',
      typeIndex: 0
    },
    renameCategory: {
      open: false,
      id: '',
      name: ''
    },
    actionEditor: {
      open: false,
      mode: 'add',
      categoryId: '',
      actionId: '',
      name: '',
      typeIndex: 0
    }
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
    const categories = state.categories.map((category) => {
      const actions = state.actions
        .filter((action) => action.categoryId === category.id)
        .map((action) => ({
          id: action.id,
          name: action.name,
          builtIn: action.builtIn,
          enabled: action.enabled,
          typeLabel: format.typeLabel(action.type)
        }));
      return {
        id: category.id,
        name: category.name,
        builtIn: category.builtIn,
        enabled: category.enabled,
        enabledLabel: category.enabled ? '已启用' : '已停用',
        actionCount: actions.length,
        actions
      };
    });
    this.setData({ categories });
  },

  openAddCategory() {
    this.setData({
      addCategory: { open: true, name: '', firstActionName: '', typeIndex: 0 }
    });
  },

  onNewCategoryNameInput(event) {
    this.setData({ 'addCategory.name': event.detail.value });
  },

  onNewCategoryActionInput(event) {
    this.setData({ 'addCategory.firstActionName': event.detail.value });
  },

  onNewCategoryTypeChange(event) {
    this.setData({ 'addCategory.typeIndex': Number(event.detail.value) });
  },

  closeAddCategory() {
    this.setData({ addCategory: { open: false, name: '', firstActionName: '', typeIndex: 0 } });
  },

  saveNewCategory() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const draft = this.data.addCategory;
      library.addCategoryWithAction(state, {
        name: draft.name,
        actionName: draft.firstActionName,
        actionType: EXERCISE_TYPE_OPTIONS[draft.typeIndex].key
      });
      storage.saveState(state);
      ui.toast('自定义大类已创建');
      this.closeAddCategory();
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  openRenameCategory(event) {
    const categoryId = event.currentTarget.dataset.id;
    const category = this.data.categories.find((item) => item.id === categoryId);
    if (!category) return;
    this.setData({ renameCategory: { open: true, id: categoryId, name: category.name } });
  },

  onRenameCategoryInput(event) {
    this.setData({ 'renameCategory.name': event.detail.value });
  },

  closeRenameCategory() {
    this.setData({ renameCategory: { open: false, id: '', name: '' } });
  },

  saveRenameCategory() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      library.renameCategory(state, this.data.renameCategory.id, this.data.renameCategory.name);
      storage.saveState(state);
      ui.toast('大类名称已更新');
      this.closeRenameCategory();
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  toggleCategory(event) {
    try {
      const categoryId = event.currentTarget.dataset.id;
      const category = this.data.categories.find((item) => item.id === categoryId);
      if (!category) return;
      const today = date.todayString();
      const state = storage.loadForToday(today);
      library.setCategoryEnabled(state, categoryId, !category.enabled);
      storage.saveState(state);
      ui.toast(category.enabled ? '大类已停用' : '大类已重新启用');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  openAddAction(event) {
    const categoryId = event.currentTarget.dataset.id;
    this.setData({
      actionEditor: { open: true, mode: 'add', categoryId, actionId: '', name: '', typeIndex: 0 }
    });
  },

  openRenameAction(event) {
    const actionId = event.currentTarget.dataset.id;
    const category = this.data.categories.find((item) =>
      item.actions.some((action) => action.id === actionId)
    );
    if (!category) return;
    const action = category.actions.find((item) => item.id === actionId);
    this.setData({
      actionEditor: {
        open: true,
        mode: 'rename',
        categoryId: category.id,
        actionId,
        name: action.name,
        typeIndex: 0
      }
    });
  },

  onActionNameInput(event) {
    this.setData({ 'actionEditor.name': event.detail.value });
  },

  onActionTypeChange(event) {
    this.setData({ 'actionEditor.typeIndex': Number(event.detail.value) });
  },

  closeActionEditor() {
    this.setData({
      actionEditor: { open: false, mode: 'add', categoryId: '', actionId: '', name: '', typeIndex: 0 }
    });
  },

  saveAction() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const editor = this.data.actionEditor;
      if (editor.mode === 'add') {
        library.addCustomAction(state, {
          categoryId: editor.categoryId,
          name: editor.name,
          type: EXERCISE_TYPE_OPTIONS[editor.typeIndex].key
        });
      } else {
        library.renameCustomAction(state, editor.actionId, editor.name);
      }
      storage.saveState(state);
      ui.toast(editor.mode === 'add' ? '自定义动作已添加' : '动作名称已更新');
      this.closeActionEditor();
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  toggleAction(event) {
    try {
      const actionId = event.currentTarget.dataset.id;
      let current = null;
      this.data.categories.forEach((category) => {
        const found = category.actions.find((action) => action.id === actionId);
        if (found) current = found;
      });
      if (!current) return;
      const today = date.todayString();
      const state = storage.loadForToday(today);
      library.setCustomActionEnabled(state, actionId, !current.enabled);
      storage.saveState(state);
      ui.toast(current.enabled ? '动作已停用' : '动作已重新启用');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  }
});
