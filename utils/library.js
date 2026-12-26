const validation = require('./validation');
const { EXERCISE_TYPES, LIMITS } = require('./constants');

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getCategory(state, categoryId) {
  return state.categories.find((category) => category.id === categoryId) || null;
}

function getAction(state, actionId) {
  return state.actions.find((action) => action.id === actionId) || null;
}

function validateCategoryName(state, name, excludeId) {
  const lengthError = validation.validateNameLength(name, '大类名称');
  if (lengthError) return lengthError;
  const key = validation.normalizedName(name);
  const duplicated = state.categories.some(
    (category) => category.id !== excludeId && validation.normalizedName(category.name) === key
  );
  return duplicated ? '已存在同名大类（不区分英文大小写）' : null;
}

function validateActionName(state, categoryId, name, excludeId) {
  const lengthError = validation.validateNameLength(name, '动作名称');
  if (lengthError) return lengthError;
  const key = validation.normalizedName(name);
  const duplicated = state.actions.some(
    (action) =>
      action.categoryId === categoryId &&
      action.id !== excludeId &&
      validation.normalizedName(action.name) === key
  );
  return duplicated ? '该大类下已存在同名动作（不区分英文大小写）' : null;
}

function validateActionType(type) {
  return EXERCISE_TYPES[type] ? null : '请选择有效的动作类型';
}

function addCategoryWithAction(state, input) {
  const categoryError = validateCategoryName(state, input.name, null);
  if (categoryError) throw new Error(categoryError);
  const actionName = input.actionName;
  const actionError = validateActionName(state, null, actionName, null);
  if (actionError) throw new Error(actionError);
  const typeError = validateActionType(input.actionType);
  if (typeError) throw new Error(typeError);

  const category = {
    id: uid('cat'),
    name: validation.cleanText(input.name),
    builtIn: false,
    enabled: true
  };
  const action = {
    id: uid('act'),
    categoryId: category.id,
    name: validation.cleanText(actionName),
    type: input.actionType,
    builtIn: false,
    enabled: true
  };
  state.categories.push(category);
  state.actions.push(action);
  return { category, action };
}

function renameCategory(state, categoryId, name) {
  const category = getCategory(state, categoryId);
  if (!category) throw new Error('大类不存在');
  const error = validateCategoryName(state, name, categoryId);
  if (error) throw new Error(error);
  category.name = validation.cleanText(name);
  return category;
}

function setCategoryEnabled(state, categoryId, enabled) {
  const category = getCategory(state, categoryId);
  if (!category) throw new Error('大类不存在');
  category.enabled = Boolean(enabled);
  return category;
}

function addCustomAction(state, input) {
  const category = getCategory(state, input.categoryId);
  if (!category) throw new Error('所属大类不存在');
  const nameError = validateActionName(state, category.id, input.name, null);
  if (nameError) throw new Error(nameError);
  const typeError = validateActionType(input.type);
  if (typeError) throw new Error(typeError);
  const action = {
    id: uid('act'),
    categoryId: category.id,
    name: validation.cleanText(input.name),
    type: input.type,
    builtIn: false,
    enabled: true
  };
  state.actions.push(action);
  return action;
}

function renameCustomAction(state, actionId, name) {
  const action = getAction(state, actionId);
  if (!action) throw new Error('动作不存在');
  if (action.builtIn) throw new Error('预设动作不能改名');
  const error = validateActionName(state, action.categoryId, name, actionId);
  if (error) throw new Error(error);
  action.name = validation.cleanText(name);
  return action;
}

function setCustomActionEnabled(state, actionId, enabled) {
  const action = getAction(state, actionId);
  if (!action) throw new Error('动作不存在');
  if (action.builtIn) throw new Error('预设动作不能单独停用，可停用所属大类');
  action.enabled = Boolean(enabled);
  return action;
}

function selectableCategories(state) {
  return state.categories.filter((category) => {
    if (!category.enabled) return false;
    return state.actions.some((action) => action.categoryId === category.id && action.enabled);
  });
}

function actionsForCategory(state, categoryId, onlyEnabled) {
  return state.actions.filter((action) => {
    if (action.categoryId !== categoryId) return false;
    return onlyEnabled ? action.enabled : true;
  });
}

module.exports = {
  uid,
  getCategory,
  getAction,
  validateCategoryName,
  validateActionName,
  validateActionType,
  addCategoryWithAction,
  renameCategory,
  setCategoryEnabled,
  addCustomAction,
  renameCustomAction,
  setCustomActionEnabled,
  selectableCategories,
  actionsForCategory
};
