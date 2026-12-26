const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatLocalDate(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

function todayString() {
  return formatLocalDate(new Date());
}

function parseDate(dateStr) {
  const parts = String(dateStr).split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function isValidDateString(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const parsed = parseDate(dateStr);
  return formatLocalDate(parsed) === dateStr;
}

function addDays(dateStr, days) {
  const parsed = parseDate(dateStr);
  parsed.setDate(parsed.getDate() + days);
  return formatLocalDate(parsed);
}

// 0 = Monday, 6 = Sunday
function dayOfWeek(dateStr) {
  return (parseDate(dateStr).getDay() + 6) % 7;
}

function startOfWeek(dateStr) {
  return addDays(dateStr, -dayOfWeek(dateStr));
}

function startOfMonth(dateStr) {
  return `${dateStr.slice(0, 7)}-01`;
}

function daysBetween(startDate, endDate) {
  return Math.round((parseDate(endDate).getTime() - parseDate(startDate).getTime()) / DAY_MS);
}

function compareDate(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function isBefore(left, right) {
  return left < right;
}

function getMonthInfo(year, month) {
  const firstDate = `${year}-${pad2(month)}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  return {
    year,
    month,
    firstDate,
    daysInMonth,
    startWeekday: dayOfWeek(firstDate),
    lastDate: `${year}-${pad2(month)}-${pad2(daysInMonth)}`
  };
}

module.exports = {
  DAY_MS,
  pad2,
  formatLocalDate,
  todayString,
  parseDate,
  isValidDateString,
  addDays,
  dayOfWeek,
  startOfWeek,
  startOfMonth,
  daysBetween,
  compareDate,
  isBefore,
  getMonthInfo
};
