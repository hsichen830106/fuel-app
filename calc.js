// 加油計算：純函式，不碰畫面和網路

export function parseNum(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/[,\s]/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

const round = (x, digits) => Number((x + Number.EPSILON).toFixed(digits));
export const litersFrom = (total, price) => round(total / price, 2);
export const priceFrom = (total, liters) => round(total / liters, 1);

const byOdo = fuel => [...fuel].sort((a, b) => a.odo - b.odo);
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);

// 填表時互相帶出數字。manual 是使用者最後親手填的那一格：填了公升就由公升反推油價
export function fillForm({total, price, liters}, changed, manual) {
  if (changed !== 'total') manual = changed;
  if (changed === 'liters' && !liters) return {price, liters: null, manual: null};
  if (manual === 'liters') return {price: total ? priceFrom(total, liters) : null, liters, manual};
  return {price, liters: total && price ? litersFrom(total, price) : null, manual};
}

// gaps：試算表中看不懂的加油紀錄日期。跨過缺口的那段少算一次加油，油耗設為 null
export function trips(fuel, gaps = []) {
  const all = byOdo(fuel);
  const broken = new Set(gaps.filter(g => all.length && g >= all[0].date).map(g => all.slice(1).find(f => f.date >= g)?.id));
  return all.slice(1).map((f, i) => {
    const km = f.odo - all[i].odo, known = km > 0 && !broken.has(f.id);
    return {...f, km, eco: known ? km / f.liters : null, perKm: known ? f.total / km : null};
  });
}

// 下次加油里程 = 最近一次的里程 + 前 5 次加油間隔的平均。跨過缺口的間隔不算
export function nextFill(fuel, gaps) {
  const t = trips(fuel, gaps).filter(x => x.eco !== null).slice(-5);
  if (!t.length) return null;
  const range = sum(t, 'km') / t.length;
  return {odo: byOdo(fuel).at(-1).odo + range, range, count: t.length};
}

export function summary(fuel, gaps) {
  const all = trips(fuel, gaps);
  if (!all.length) return null;
  const last = all[all.length - 1], t = all.filter(x => x.eco !== null), km = sum(t, 'km');
  return {
    last: {eco: last.eco, perKm: last.perKm},
    avg: t.length ? {eco: km / sum(t, 'liters'), perKm: sum(t, 'total') / km} : {eco: null, perKm: null},
  };
}

export function monthly(fuel, gaps) {
  const months = new Map();
  const at = date => {
    const month = date.slice(0, 7);
    if (!months.has(month)) months.set(month, {month, total: 0, km: 0, ecoKm: 0, liters: 0});
    return months.get(month);
  };
  for (const f of fuel) at(f.date).total += f.total;
  for (const t of trips(fuel, gaps)) {
    const m = at(t.date);
    m.km += t.km;
    if (t.eco !== null) { m.ecoKm += t.km; m.liters += t.liters; }
  }
  return [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(({month, total, km, ecoKm, liters}) => ({month, total, km, eco: liters ? ecoKm / liters : null}));
}

export function stationStats(fuel) {
  const places = new Map();
  for (const f of fuel) {
    if (!f.place) continue;
    const p = places.get(f.place) ?? {count: 0, total: 0, liters: 0};
    p.count++; p.total += f.total; p.liters += f.liters;
    places.set(f.place, p);
  }
  return [...places].map(([place, p]) => ({place, count: p.count, avgPrice: p.total / p.liters}))
    .sort((a, b) => b.count - a.count);
}

function meters(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const h = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export const AT_STATION = 150; // 公尺內視為就在這一站
// 附近的加油站，近的在前。saved 是自己存過的站，和 listed 是同一站時用自己取的名字
export function nearbyStations(saved, listed, lat, lng, maxM = 2000, n = 5) {
  const others = listed.filter(l => !saved.some(s => meters(s.lat, s.lng, l.lat, l.lng) <= AT_STATION));
  const near = [...saved, ...others].map(s => ({name: s.name, m: meters(lat, lng, s.lat, s.lng)}))
    .filter(s => s.m <= maxM).sort((a, b) => a.m - b.m);
  // 站名只到區／鄉／鎮，同名的只留最近的一間
  return near.filter((s, i) => near.findIndex(o => o.name === s.name) === i).slice(0, n);
}

const km = n => n.toLocaleString('en-US');

export function checkFuel(fuel, row) {
  const others = byOdo(fuel.filter(f => f.id !== row.id));
  const error = message => ({level: 'error', message});
  if (others.some(f => f.odo === row.odo)) return error(`已經有一筆里程是 ${km(row.odo)} km`);
  const earlier = others.filter(f => f.date < row.date).at(-1);
  const later = others.find(f => f.date > row.date);
  if (earlier && row.odo < earlier.odo) return error(`里程要大於上次的 ${km(earlier.odo)} km`);
  if (later && row.odo > later.odo) return error(`里程要小於下一筆的 ${km(later.odo)} km`);
  const sameDay = others.filter(f => f.date === row.date).at(-1);
  if (sameDay && row.odo < sameDay.odo) {
    return {level: 'confirm', message: `同一天已有 ${km(sameDay.odo)} km 的紀錄。如果這是較早的一次，再按一次儲存`};
  }
  const prev = others.filter(f => f.odo < row.odo).at(-1);
  if (prev && row.odo - prev.odo > 1500) {
    return {level: 'confirm', message: `距上次 ${km(row.odo - prev.odo)} km，確定的話再按一次儲存`};
  }
  return {level: 'ok', message: ''};
}

// 近幾次加油，新的在前
export const recent = (fuel, n = 5) => [...fuel].sort((a, b) => b.odo - a.odo).slice(0, n);
