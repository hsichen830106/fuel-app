// 保養與輪胎期限：純函式

// 間隔只是起始值，可在 app 內點卡片修改；要和 server/Code.gs 的 setupData 一致
export const DEFAULT_TYPES = [
  {type: '輪胎', km: null, months: 60}, {type: '定期保養', km: 5000, months: 6},
  {type: '驗車', km: null, months: null}, {type: '洗車', km: null, months: null}, {type: '維修', km: null, months: null},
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
  // kmUsed、timeUsed 是已用 %，超過間隔會大於 100
  const s = {record, used: Math.max(0, odo - record.odo), kmLeft: null, kmUsed: null, daysLeft: null, timeUsed: null, level: 'none'};
  if (type.km) {
    s.kmLeft = type.km - s.used;
    s.kmUsed = s.used * 100 / type.km;
  }
  if (type.months) {
    const from = utc(dotDate(record.dot) ?? record.date), end = addMonths(iso(from), type.months);
    s.daysLeft = Math.round((end - utc(today)) / DAY);
    s.timeUsed = Math.max(0, (utc(today) - from) * 100 / (end - from));
  }
  const used = [s.kmUsed, s.timeUsed].filter(x => x !== null);
  if (used.length) s.level = levelOf(Math.max(...used));
  return s;
}

// 車齡從行照的原發照日期算起
const REGISTERED = '2014-01-17';
export function carAge(today) {
  const [y, m, d] = REGISTERED.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  const months = (ty - y) * 12 + tm - m - (td < d ? 1 : 0);
  return {years: Math.floor(months / 12), months: months % 12};
}

export function currentOdo(data) {
  return Math.max(0, ...data.fuel.map(f => f.odo), ...data.care.map(c => c.odo));
}

// 行照上的指定檢驗日，每年固定兩次，前後一個月內都能驗。不能用上次驗車日推算，否則會越來越偏
export const INSPECT = '驗車';
const INSPECT_DAYS = ['01-17', '07-17'];

export function inspection(care, today) {
  const last = care.filter(c => c.type === INSPECT).map(c => c.date).sort().at(-1);
  const year = Number((last ?? today).slice(0, 4));
  const dates = [year - 1, year, year + 1].flatMap(y => INSPECT_DAYS.map(d => `${y}-${d}`));
  const close = d => iso(addMonths(d, 1));
  let due;
  if (last) {
    // 紀錄算在最接近的指定日，下一次就是再下一個
    const gap = d => Math.abs(utc(d) - utc(last));
    due = dates[dates.reduce((k, d, i) => gap(d) < gap(dates[k]) ? i : k, 0) + 1];
  } else due = dates.find(d => close(d) >= today);
  const open = iso(addMonths(due, -1));
  return {due, open, close: close(due), daysLeft: Math.round((utc(due) - utc(today)) / DAY),
    level: today < open ? 'ok' : today <= due ? 'warn' : 'due'};
}

export const WASH = '洗車';
export function daysSinceWash(care, today) {
  const last = care.filter(c => c.type === WASH).map(c => c.date).sort().at(-1);
  return last ? {last, days: Math.round((utc(today) - utc(last)) / DAY)} : null;
}

// 各項目花了多少，多的在前
export function costByType(care) {
  const totals = new Map();
  for (const c of care) if (c.cost !== null) totals.set(c.type, (totals.get(c.type) ?? 0) + c.cost);
  return [...totals].map(([type, total]) => ({type, total})).sort((a, b) => b.total - a.total);
}

export const TIRE = '輪胎';
export const SERVICE = '定期保養';
export const period = months => months % 12 === 0 ? `${months / 12} 年` : `${months} 個月`;

// 首頁只放一個數字：一律是已用 %，看用得較多的那種間隔
export function headline(type, s) {
  if (!s || s.level === 'none') return null;
  const byTime = s.kmUsed === null || s.timeUsed > s.kmUsed;
  return {pct: wholePct(byTime ? s.timeUsed : s.kmUsed) + '%', byTime};
}
