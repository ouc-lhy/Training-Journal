const date = require('../../utils/date');
const storage = require('../../utils/storage');
const engine = require('../../utils/engine');
const stats = require('../../utils/stats');
const format = require('../../utils/format');
const { CALENDAR_STATUS } = require('../../utils/constants');
const ui = require('../../utils/ui');

const PERIOD_OPTIONS = [
  { key: 'week', label: '本周' },
  { key: 'month', label: '本月' },
  { key: 'all', label: '全部' }
];
const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
const LEGEND = ['training', 'rest', 'pending', 'missed', 'none'].map((key) => ({
  key,
  label: CALENDAR_STATUS[key].label
}));

function monthOf(dateStr) {
  return { year: Number(dateStr.slice(0, 4)), month: Number(dateStr.slice(5, 7)) };
}

function buildSelectedDetail(state, plan, today, dateStr) {
  if (!dateStr) return null;
  const status = stats.getCalendarStatus(state, plan, dateStr, today);
  const label = dateStr ? format.shortDateCN(dateStr) : '';
  let badgeClass = 'badge-gray';
  if (status === 'training') badgeClass = 'badge-green';
  if (status === 'missed') badgeClass = 'badge-red';
  if (status === 'pending') badgeClass = 'badge-orange';
  const workout = engine.findWorkoutForDate(state, plan.id, dateStr);
  return {
    date: dateStr,
    dateLabel: label,
    status,
    statusLabel: stats.getStatusLabel(status) || '—',
    badgeClass,
    workout: stats.getWorkoutDetail(workout),
    isBlank: status === 'blank'
  };
}

Page({
  data: {
    today: '',
    todayLabel: '',
    period: 'week',
    periodOptions: PERIOD_OPTIONS,
    trainingCount: 0,
    missedCount: 0,
    completionRateText: '—',
    streak: 0,
    strengthGroups: [],
    durationGroups: [],
    prEntries: [],
    hasPlan: false,
    planStartLabel: '',
    calendarYear: 0,
    calendarMonth: 0,
    calendarMonthLabel: '',
    weekHeaders: WEEK_HEADERS,
    calendarCells: [],
    legend: LEGEND,
    selectedDate: '',
    selectedDetail: null,
    bodyMetricOptions: [],
    selectedBodyMetric: 'weight',
    selectedBodyMetricLabel: '体重',
    selectedBodyUnit: 'kg',
    bodyPoints: [],
    bodyRows: [],
    latestBodyValueText: '—',
    bodyDeltaText: ''
  },

  onShow() {
    this.refreshAll();
  },

  refreshAll() {
    const today = date.todayString();
    let state;
    try {
      state = storage.loadForToday(today);
    } catch (error) {
      ui.alertError(error);
      return;
    }
    this._state = state;
    this._today = today;

    const activePlan = engine.getActivePlan(state);
    const initialMonth = monthOf(today);
    const keepCalendar = this.data.calendarYear && this.data.calendarMonth;
    const year = keepCalendar ? this.data.calendarYear : initialMonth.year;
    const month = keepCalendar ? this.data.calendarMonth : initialMonth.month;
    const availableMetrics = stats.getBodyMetricOptions(state);
    const selectedBodyMetric = availableMetrics.some((item) => item.key === this.data.selectedBodyMetric)
      ? this.data.selectedBodyMetric
      : (availableMetrics[0] ? availableMetrics[0].key : 'weight');
    const currentMonthOfToday = today.slice(0, 7) === `${year}-${date.pad2(month)}`;
    const selectedDate = keepCalendar
      ? (this.data.selectedDate && this.data.selectedDate.slice(0, 7) === `${year}-${date.pad2(month)}` ? this.data.selectedDate : date.addDays(`${year}-${date.pad2(month)}-01`, 0))
      : today;
    this.recompute({
      state,
      today,
      period: this.data.period,
      year,
      month,
      selectedDate: currentMonthOfToday && !keepCalendar ? today : selectedDate,
      selectedBodyMetric
    });
  },

  recompute(options) {
    const state = options.state;
    const today = options.today;
    const period = options.period || 'week';
    const year = options.year;
    const month = options.month;
    const activePlan = engine.getActivePlan(state);
    const summary = stats.buildStats(state, period, today);

    let calendarCells = [];
    let selectedDetail = null;
    let selectedDate = options.selectedDate || today;
    if (activePlan) {
      calendarCells = stats.buildMonthCells(state, activePlan, today, year, month).map((cell) => {
        if (cell.blank) return { ...cell, stateClass: 'calendar-blank' };
        const statusInfo = CALENDAR_STATUS[cell.status] || CALENDAR_STATUS.none;
        return {
          ...cell,
          shortLabel: statusInfo.shortLabel,
          stateClass: cell.status === 'blank' ? 'calendar-off' : `calendar-${cell.status}`,
          isSelected: cell.date === selectedDate
        };
      });
      if (calendarCells.every((cell) => cell.blank || cell.date !== selectedDate)) {
        const first = calendarCells.find((cell) => !cell.blank);
        selectedDate = first ? first.date : '';
      }
      calendarCells = calendarCells.map((cell) => ({
        ...cell,
        isSelected: !cell.blank && cell.date === selectedDate
      }));
      selectedDetail = buildSelectedDetail(state, activePlan, today, selectedDate);
    }

    const metricOptions = stats.getBodyMetricOptions(state);
    const selectedMetricKey = options.selectedBodyMetric || this.data.selectedBodyMetric || 'weight';
    const metric = metricOptions.find((item) => item.key === selectedMetricKey) || metricOptions[0];
    const bodyPoints = metric ? stats.getBodySeries(state, metric.key, period, today) : [];
    const bodyRows = bodyPoints
      .slice()
      .reverse()
      .map((point) => ({
        date: point.date,
        dateLabel: format.shortDateCN(point.date),
        valueText: `${format.trimNumber(point.value)} ${metric ? metric.unit : ''}`
      }));
    let latestBodyValueText = '—';
    let bodyDeltaText = '';
    if (bodyPoints.length) {
      latestBodyValueText = `${format.trimNumber(bodyPoints[bodyPoints.length - 1].value)} ${metric.unit}`;
      if (bodyPoints.length > 1) {
        const first = bodyPoints[0].value;
        const last = bodyPoints[bodyPoints.length - 1].value;
        const delta = last - first;
        bodyDeltaText = delta === 0
          ? '较本期首个记录持平'
          : `较本期首个记录 ${delta > 0 ? '+' : ''}${format.trimNumber(delta)} ${metric.unit}`;
      } else {
        bodyDeltaText = '本期只有 1 个记录';
      }
    }

    this.setData({
      today,
      todayLabel: format.dateCN(today),
      period,
      trainingCount: summary.trainingCount,
      missedCount: summary.missedCount,
      completionRateText: format.percentText(summary.completionRate),
      streak: summary.streak,
      strengthGroups: summary.strengthGroups,
      durationGroups: summary.durationGroups,
      prEntries: summary.prEntries.map((entry) => ({
        ...entry,
        dateLabel: entry.date.slice(5).replace('-', '/')
      })),
      hasPlan: Boolean(activePlan),
      planStartLabel: activePlan ? format.shortDateCN(activePlan.startDate) : '',
      calendarYear: year,
      calendarMonth: month,
      calendarMonthLabel: format.monthLabel(year, month),
      calendarCells,
      selectedDate,
      selectedDetail,
      bodyMetricOptions: metricOptions,
      selectedBodyMetric: metric ? metric.key : 'weight',
      selectedBodyMetricLabel: metric ? metric.label : '体重',
      selectedBodyUnit: metric ? metric.unit : 'kg',
      bodyPoints,
      bodyRows,
      latestBodyValueText,
      bodyDeltaText
    }, () => {
      this.drawChart();
    });
  },

  setPeriod(event) {
    const period = event.currentTarget.dataset.period;
    if (period === this.data.period) return;
    this.recompute({
      state: this._state,
      today: this._today,
      period,
      year: this.data.calendarYear,
      month: this.data.calendarMonth,
      selectedDate: this.data.selectedDate,
      selectedBodyMetric: this.data.selectedBodyMetric
    });
  },

  changeMonth(event) {
    const delta = Number(event.currentTarget.dataset.delta);
    const base = new Date(this.data.calendarYear, this.data.calendarMonth - 1 + delta, 1);
    const year = base.getFullYear();
    const month = base.getMonth() + 1;
    const firstDate = `${year}-${date.pad2(month)}-01`;
    const selectedDate = this._today.slice(0, 7) === `${year}-${date.pad2(month)}` ? this._today : firstDate;
    this.recompute({
      state: this._state,
      today: this._today,
      period: this.data.period,
      year,
      month,
      selectedDate,
      selectedBodyMetric: this.data.selectedBodyMetric
    });
  },

  selectDay(event) {
    const dateStr = event.currentTarget.dataset.date;
    if (!dateStr) return;
    const activePlan = engine.getActivePlan(this._state);
    if (!activePlan) return;
    this.setData({
      selectedDate: dateStr,
      selectedDetail: buildSelectedDetail(this._state, activePlan, this._today, dateStr),
      calendarCells: this.data.calendarCells.map((cell) => ({
        ...cell,
        isSelected: !cell.blank && cell.date === dateStr
      }))
    });
  },

  selectBodyMetric(event) {
    const key = event.currentTarget.dataset.key;
    if (!this._state) return;
    this.recompute({
      state: this._state,
      today: this._today,
      period: this.data.period,
      year: this.data.calendarYear,
      month: this.data.calendarMonth,
      selectedDate: this.data.selectedDate,
      selectedBodyMetric: key
    });
  },

  drawChart() {
    const points = this.data.bodyPoints;
    if (!points || !points.length) return;
    const query = wx.createSelectorQuery().in(this);
    query.select('#trendCanvas').fields({ node: true, size: true }).exec((result) => {
      const info = result && result[0];
      if (!info || !info.node) return;
      const canvas = info.node;
      const ctx = canvas.getContext('2d');
      const windowInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const dpr = windowInfo.pixelRatio || 1;
      const width = info.width;
      const height = info.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const left = 44;
      const right = 16;
      const top = 20;
      const bottom = 30;
      const chartWidth = Math.max(20, width - left - right);
      const chartHeight = Math.max(20, height - top - bottom);
      const values = points.map((point) => point.value);
      let minValue = Math.min.apply(null, values);
      let maxValue = Math.max.apply(null, values);
      if (minValue === maxValue) {
        const padding = Math.abs(minValue) * 0.05 || 1;
        minValue -= padding;
        maxValue += padding;
      } else {
        const padding = (maxValue - minValue) * 0.12;
        minValue -= padding;
        maxValue += padding;
      }

      ctx.font = '11px sans-serif';
      ctx.lineWidth = 1;
      const gridLines = 4;
      for (let i = 0; i < gridLines; i += 1) {
        const ratio = i / (gridLines - 1);
        const y = top + chartHeight * ratio;
        ctx.beginPath();
        ctx.strokeStyle = '#ece5d8';
        ctx.moveTo(left, y);
        ctx.lineTo(width - right, y);
        ctx.stroke();
        const value = maxValue - (maxValue - minValue) * ratio;
        ctx.fillStyle = '#8d978e';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(format.trimNumber(value), left - 7, y);
      }

      const pointsXY = points.map((point, index) => {
        const x = points.length === 1
          ? left + chartWidth / 2
          : left + (chartWidth * index) / (points.length - 1);
        const y = top + ((maxValue - point.value) / (maxValue - minValue)) * chartHeight;
        return { x, y, point };
      });

      if (pointsXY.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = '#2f6f5e';
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        pointsXY.forEach((item, index) => {
          if (index === 0) ctx.moveTo(item.x, item.y);
          else ctx.lineTo(item.x, item.y);
        });
        ctx.stroke();
      }

      pointsXY.forEach((item) => {
        ctx.beginPath();
        ctx.fillStyle = '#fffdf8';
        ctx.strokeStyle = '#2f6f5e';
        ctx.lineWidth = 2.5;
        ctx.arc(item.x, item.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      ctx.fillStyle = '#7b887e';
      ctx.font = '11px sans-serif';
      ctx.textBaseline = 'top';
      const firstPoint = pointsXY[0];
      const lastPoint = pointsXY[pointsXY.length - 1];
      ctx.textAlign = 'left';
      ctx.fillText(firstPoint.point.date.slice(5), Math.min(left, firstPoint.x - 14), height - bottom + 9);
      if (lastPoint !== firstPoint) {
        ctx.textAlign = 'right';
        ctx.fillText(lastPoint.point.date.slice(5), Math.min(width - right, lastPoint.x + 22), height - bottom + 9);
        ctx.fillStyle = '#2f6f5e';
        ctx.beginPath();
        ctx.arc(lastPoint.x, lastPoint.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
});
