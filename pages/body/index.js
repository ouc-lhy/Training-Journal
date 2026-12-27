const date = require('../../utils/date');
const storage = require('../../utils/storage');
const body = require('../../utils/body');
const format = require('../../utils/format');
const validation = require('../../utils/validation');
const ui = require('../../utils/ui');

function summarizeRecord(record, fields) {
  const parts = [];
  fields.forEach((field) => {
    const value = record.values ? record.values[field.key] : undefined;
    if (typeof value === 'number') {
      parts.push(`${field.label} ${format.trimNumber(value)} ${field.unit}`);
    }
  });
  return parts.join(' · ');
}

Page({
  data: {
    today: '',
    todayLabel: '',
    fields: [],
    hasTodayRecord: false,
    history: [],
    customMetrics: [],
    metricEditor: {
      open: false,
      mode: 'add',
      id: '',
      name: ''
    }
  },

  onShow() {
    this.refresh();
  },

  refresh(options) {
    const today = date.todayString();
    let state;
    try {
      state = storage.loadForToday(today);
    } catch (error) {
      ui.alertError(error);
      return;
    }
    const keepDraft = Boolean(options && options.keepDraft);
    const draftValues = {};
    if (keepDraft) {
      this.data.fields.forEach((field) => {
        draftValues[field.key] = field.value;
      });
    }
    const record = body.getTodayBodyRecord(state, today);
    const fields = body.getBodyFields(state).map((field) => ({
      key: field.key,
      label: field.label,
      unit: field.unit,
      custom: Boolean(field.custom),
      value: keepDraft && Object.prototype.hasOwnProperty.call(draftValues, field.key)
        ? draftValues[field.key]
        : (record && record.values && typeof record.values[field.key] === 'number'
          ? String(record.values[field.key])
          : '')
    }));
    const fieldsForSummary = body.getBodyFields(state);
    const history = body.getHistory(state).map((item) => ({
      id: item.id,
      date: item.date,
      dateLabel: item.date === today ? '今天' : format.shortDateCN(item.date),
      summary: summarizeRecord(item, fieldsForSummary)
    }));
    this.setData({
      today,
      todayLabel: format.dateCN(today),
      fields,
      hasTodayRecord: Boolean(record),
      history,
      customMetrics: state.customMetrics.map((metric) => ({ id: metric.id, name: metric.name }))
    });
  },

  onFieldInput(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`fields[${index}].value`]: event.detail.value });
  },

  async saveTodayRecord() {
    let values;
    try {
      const today = date.todayString();
      if (this.data.today && today !== this.data.today) {
        this.refresh();
        ui.toast('日期已更新，请重新填写');
        return;
      }
      values = {};
      this.data.fields.forEach((field) => {
        const raw = String(field.value || '').trim();
        if (raw === '') return;
        const number = Number(raw);
        if (!Number.isFinite(number)) throw new Error(`${field.label}请输入数字`);
        values[field.key] = number;
      });
      const state = storage.loadForToday(today);
      body.upsertTodayBodyRecord(state, today, values);
      storage.saveState(state);
      ui.toast(this.data.hasTodayRecord ? '今日记录已更新' : '今日记录已保存');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  async deleteTodayRecord() {
    const confirmed = await ui.confirm('删除今日身体记录？', '会删除今天填写的体重和围度，历史日期不受影响。', '删除');
    if (!confirmed) return;
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      body.deleteTodayBodyRecord(state, today);
      storage.saveState(state);
      ui.toast('今日记录已删除');
      this.refresh();
    } catch (error) {
      ui.alertError(error);
    }
  },

  openAddMetric() {
    this.setData({ metricEditor: { open: true, mode: 'add', id: '', name: '' } });
  },

  openRenameMetric(event) {
    const id = event.currentTarget.dataset.id;
    const metric = this.data.customMetrics.find((item) => item.id === id);
    if (!metric) return;
    this.setData({ metricEditor: { open: true, mode: 'rename', id, name: metric.name } });
  },

  onMetricNameInput(event) {
    this.setData({ 'metricEditor.name': event.detail.value });
  },

  closeMetricEditor() {
    this.setData({ metricEditor: { open: false, mode: 'add', id: '', name: '' } });
  },

  saveMetric() {
    try {
      const today = date.todayString();
      const state = storage.loadForToday(today);
      const editor = this.data.metricEditor;
      const sameDay = this.data.today === today;
      if (editor.mode === 'add') {
        body.addCustomMetric(state, editor.name);
      } else {
        body.renameCustomMetric(state, editor.id, editor.name);
      }
      storage.saveState(state);
      ui.toast(editor.mode === 'add' ? '已新增围度' : '围度名称已更新');
      this.closeMetricEditor();
      this.refresh({ keepDraft: sameDay });
    } catch (error) {
      ui.alertError(error);
    }
  }
});
