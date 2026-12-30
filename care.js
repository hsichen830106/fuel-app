// 保養與輪胎期限：純函式

// 間隔只是起始值，可在 app 內點卡片修改；要和 server/Code.gs 的 setupData 一致
export const DEFAULT_TYPES = [
  {type: '輪胎', km: null, months: 60}, {type: '定期保養', km: 5000, months: null},
  {type: '其他', km: null, months: null},
];

const DAY = 864e5;
const utc = date => Date.parse(date + 'T00:00:00Z');
const iso = ms => new Date(ms).toISOString().slice(0, 10);

function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return Date.UTC(y, m - 1 + months, Math.min(d, lastDay));
}

// 胎側的製造週年，例如 3526 = 2026 年第 35 週
export function dotDate(dot) {
  if (!/^\d{4}$/.test(dot)) return null;
  const week = Number(dot.slice(0, 2)), year = 2000 + Number(dot.slice(2));
  if (week < 1) return null;
  const jan4 = Date.UTC(year, 0, 4);
  const monday = jan4 - (new Date(jan4).getUTCDay() + 6) % 7 * DAY + (week - 1) * 7 * DAY;
  return new Date(monday + 3 * DAY).getUTCFullYear() === year ? iso(monday) : null;
}

export const levelOf = used => used >= 100 ? 'due' : used >= 80 ? 'warn' : 'ok';
// 還沒到就不顯示 100，超過了就不停在 100
export const wholePct = used => used > 100 ? Math.ceil(used) : Math.floor(used);

export function careStatus(type, care, odo, today) {
  const record = care.filter(c => c.type === type.type)
    .sort((a, b) => a.date.localeCompare(b.date) || a.odo - b.odo).at(-1);
  if (!record) return null;
  // kmUsed、timeUsed 是已用 %，超過間隔會大於 100；timePct 是剩餘 %，給輪胎圓環用
  const s = {record, used: Math.max(0, odo - record.odo), kmLeft: null, kmUsed: null, daysLeft: null, timeUsed: null, timePct: null, level: 'none'};
  if (type.km) {
    s.kmLeft = type.km - s.used;
    s.kmUsed = s.used * 100 / type.km;
  }
  if (type.months) {
    const from = utc(dotDate(record.dot) ?? record.date), end = addMonths(iso(from), type.months);
    s.daysLeft = Math.round((end - utc(today)) / DAY);
    s.timeUsed = Math.max(0, (utc(today) - from) * 100 / (end - from));
    s.timePct = Math.max(0, 100 - s.timeUsed);
  }
  const used = [s.kmUsed, s.timeUsed].filter(x => x !== null);
  if (used.length) s.level = levelOf(Math.max(...used));
  return s;
}

export function currentOdo(data) {
  return Math.max(0, ...data.fuel.map(f => f.odo), ...data.care.map(c => c.odo));
}

export const TIRE = '輪胎';
export const period = months => months % 12 === 0 ? `${months / 12} 年` : `${months} 個月`;

// 首頁只放一個數字：輪胎看期限剩餘，其他看用得較多的那種間隔
export function headline(type, s) {
  if (!s || s.level === 'none') return null;
  if (type.type === TIRE && type.months) return {pct: s.timePct.toFixed(1) + '%', label: period(type.months) + '剩餘'};
  const byTime = s.kmUsed === null || s.timeUsed > s.kmUsed;
  return {pct: wholePct(byTime ? s.timeUsed : s.kmUsed) + '%', label: byTime ? '時間已用' : '里程已用'};
}
