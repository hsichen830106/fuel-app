import {h, svg, num, shortDate, today, field} from './dom.js';
import {parseNum} from './calc.js';
import {careStatus, currentOdo, dotDate, levelOf, wholePct, headline, period, inspection, daysSinceWash, TIRE, SERVICE, INSPECT, WASH, DEFAULT_TYPES} from './care.js';

const NEW = '\n自訂項目'; // 不可能和真的項目名稱相同
let ctx, list, dialog;

export function mount(root, context) {
  ctx = context;
  list = h('div');
  dialog = h('dialog', {class: 'card'});
  root.append(h('header', {}, h('h1', {}, '保養'),
    h('button', {class: 'pill add', onclick: addRecord}, h('span', {'aria-hidden': 'true'}, '+'), '新增')), list, dialog);
}

// 試算表的「保養項目」被清空時，仍保有預設項目
function allTypes(data) {
  const all = new Map(data.types.map(t => [t.type, t]));
  for (const t of [...DEFAULT_TYPES, ...data.care.map(c => ({type: c.type, km: null, months: null}))]) if (!all.has(t.type)) all.set(t.type, t);
  return [...all.values()];
}

function flag(s) {
  if (s.level === 'warn') return h('span', {class: 'flag'}, '快到期');
  if (s.level !== 'due') return null;
  const over = [s.kmLeft !== null && s.kmLeft < 0 && `${num(-s.kmLeft)} km`, s.daysLeft !== null && s.daysLeft < 0 && `${num(-s.daysLeft)} 天`].filter(Boolean);
  return h('span', {class: 'flag'}, over.length ? '已超過 ' + over.join('、') : '到期了');
}
const bar = (pct, mark) => h('div', {class: 'bar'}, h('i', {style: {width: pct + '%'}}), h('u', {style: {left: pct + '%'}}),
  mark !== undefined && h('s', {style: {left: mark + '%'}}));

// used 是已用 %，超過 100 時數字照實顯示、長條停在滿格；mark 是紅色指針的位置
function meter(used, title, left, right, mark) {
  return h('div', {class: levelOf(used)},
    h('div', {class: 'row'}, h('span', {class: 'sub'}, title), h('span', {class: 'pct num'}, num(wholePct(used)) + '%')), bar(Math.min(100, used), mark),
    h('div', {class: 'row sub num'}, h('span', {}, left), h('span', {}, right)));
}
const kmMeter = (t, s, mark) => meter(s.kmUsed, '里程已用', `已跑 ${num(s.used)} km`, s.kmLeft >= 0 ? `還剩 ${num(s.kmLeft)} km` : `間隔 ${num(t.km)} km`, mark);
const timeMeter = (t, s) => meter(s.timeUsed, '時間已用', `${shortDate(s.record.date)} 起`, s.daysLeft >= 0 ? `還剩 ${num(s.daysLeft)} 天` : `期限 ${t.months} 個月`);
// 里程和時間都有間隔：同一條長條，藍色是里程，紅色指針是今天走到期限的哪裡
const dualMeter = (t, s) => [kmMeter(t, s, Math.min(100, s.timeUsed)),
  h('div', {class: 'row time-mark num'}, h('span', {}, `時間已用 ${num(wholePct(s.timeUsed))}%`), h('span', {}, s.daysLeft >= 0 ? `還剩 ${num(s.daysLeft)} 天` : `超過 ${num(-s.daysLeft)} 天`))];

function ring(t, s) {
  const c = 2 * Math.PI * 68;
  const color = {due: 'var(--due-bar)', warn: 'var(--warn-bar)', ok: 'url(#g)'}[levelOf(s.timeUsed)];
  return h('div', {class: 'ring'},
    svg('svg', {viewBox: '0 0 154 154', 'aria-hidden': 'true'}, svg('g', {fill: 'none', 'stroke-width': 8, transform: 'rotate(-90 77 77)'},
      svg('circle', {cx: 77, cy: 77, r: 68, stroke: 'var(--track)'}),
      s.timeUsed > 0 && svg('circle', {cx: 77, cy: 77, r: 68, stroke: color, 'stroke-linecap': 'round', 'stroke-dasharray': `${Math.min(100, s.timeUsed) / 100 * c} ${c}`}))),
    h('div', {}, h('b', {class: 'num'}, num(wholePct(s.timeUsed)) + '%'), h('span', {class: 'sub'}, period(t.months) + '已用')));
}

const every = t => t.km || t.months ? '每 ' + [t.km && `${num(t.km)} km`, t.months && `${t.months} 個月`].filter(Boolean).join(' 或 ') + '，點一下可修改' : '點一下設定間隔，就會顯示已用 %';

function card(t, s) {
  const props = {class: 'card', onclick: () => editInterval(t)};
  const title = h('div', {class: 'row ' + (s?.level ?? '')}, h('h2', {}, t.type), s && flag(s));
  if (!s) return h('button', props, title, h('p', {class: 'sub num'}, every(t)), h('p', {class: 'sub'}, '新增一次紀錄後顯示已用 %'));
  if (t.type === TIRE && t.months) {
    return h('button', props, h('div', {class: 'tire'},
      h('div', {}, title, h('p', {class: 'sub'}, `${shortDate(s.record.date)} 更換`),
        s.record.dot && h('p', {class: 'sub'}, `製造週年 ${s.record.dot}`),
        h('p', {class: 'v num'}, num(s.used)), h('p', {class: 'sub'}, 'km 已使用')), ring(t, s)),
      t.km && h('div', {class: 'gap'}, kmMeter(t, s)));
  }
  return h('button', props, title, h('p', {class: 'sub num'}, every(t)),
    t.km && t.months ? dualMeter(t, s) : t.km ? kmMeter(t, s) : t.months && timeMeter(t, s),
    !t.km && !t.months && h('p', {class: 'sub num'}, `已跑 ${num(s.used)} km`));
}

// 首頁小卡的版面：大數字帶單位，下面每行標籤靠左、數值靠右
export const figure = (value, unit) => h('p', {class: 'figure'}, h('strong', {class: 'num'}, value), h('span', {class: 'sub'}, unit));
export const pair = (label, value) => h('p', {class: 'sub pair num'}, h('span', {}, label), h('b', {}, value));

const inspectFlag = s => s.level !== 'ok' && h('span', {class: 'flag'}, s.level === 'warn' ? '可以驗車了' : today() <= s.close ? '已過指定日' : '已逾期');
const inspectDue = s => pair('指定日', `${shortDate(s.due)}，${s.daysLeft >= 0 ? `還剩 ${num(s.daysLeft)} 天` : `已過 ${num(-s.daysLeft)} 天`}`);

function inspectCard(s) {
  return h('div', {class: 'card'}, h('div', {class: 'row ' + s.level}, h('h2', {}, INSPECT), inspectFlag(s)), h('div', {class: 'inspect'}, inspectDue(s),
    pair('可驗期間', `${shortDate(s.open)} – ${shortDate(s.close)}`)), h('p', {class: 'sub'}, '驗完後新增一筆「驗車」紀錄，就會換成下一次。'));
}

function washCard(s) {
  return h('div', {class: 'card'}, h('div', {class: 'row'}, h('h2', {}, WASH), s && h('span', {class: 'pct num'}, s.days ? `${num(s.days)} 天前` : '今天')),
    h('p', {class: 'sub num'}, s ? `上次 ${shortDate(s.last)}` : '新增一次「洗車」紀錄後，顯示距離上次幾天'));
}

// 首頁的驗車提醒，進入可驗期間才出現
export function inspectNotice(data, open) {
  const s = inspection(data.care, today());
  return s.level !== 'ok' && h('button', {class: 'card notice', onclick: open},
    h('div', {class: 'row ' + s.level}, h('h2', {}, INSPECT), h('span', {class: 'row'}, inspectFlag(s), h('span', {class: 'go', 'aria-hidden': 'true'}, '›'))),
    h('div', {class: 'inspect'}, inspectDue(s), pair('最晚', shortDate(s.close))));
}

// 首頁的保養摘要，點一下到保養頁
export function tiles(data, open) {
  const odo = currentOdo(data);
  return allTypes(data).flatMap(t => {
    const s = careStatus(t, data.care, odo, today()), top = headline(t, s);
    if (!top) return [];
    const limit = top.byTime ? pair('期限', period(t.months)) : pair('間隔', `${num(t.km)} km`);
    const state = s.level === 'due' ? h('p', {class: 'sub'}, flag(s))
      : s.level === 'warn' ? pair(flag(s), top.byTime ? `剩 ${num(s.daysLeft)} 天` : `剩 ${num(s.kmLeft)} km`)
      : t.type !== TIRE && s.kmLeft !== null ? pair('還剩', `${num(s.kmLeft)} km`) : pair('已跑', `${num(s.used)} km`);
    return [h('button', {class: 'card ' + s.level, onclick: open}, h('div', {class: 'row'}, h('h2', {}, t.type), h('span', {class: 'go', 'aria-hidden': 'true'}, '›')),
      figure(top.pct, '已用'), limit, state)];
  });
}

export function render() {
  const data = ctx.store.data(), odo = currentOdo(data);
  // 其餘項目沒設間隔就只列在紀錄裡
  const items = allTypes(data).filter(t => [TIRE, SERVICE, INSPECT, WASH].includes(t.type) || t.km || t.months)
    .map(t => t.type === INSPECT ? inspectCard(inspection(data.care, today())) : t.type === WASH ? washCard(daysSinceWash(data.care, today()))
      : card(t, careStatus(t, data.care, odo, today())));
  const records = [...data.care].sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo);
  const time = h('div', {class: 'time'}, records.map(c => h('div', {},
    h('div', {class: 'row'}, h('b', {}, c.type), h('b', {class: 'num'}, c.cost === null ? '–' : `$${num(c.cost)}`)),
    h('div', {class: 'row sub num'}, h('span', {}, shortDate(c.date)), h('span', {}, `${num(c.odo)} km`)), c.note && h('p', {class: 'sub'}, c.note))));
  list.replaceChildren(...items, h('div', {class: 'card'}, h('h2', {style: {'margin-bottom': '16px'}}, '保養紀錄'),
    records.length ? time : h('p', {class: 'sub'}, '尚無紀錄')));
}

function openForm(title, body, onsave) {
  const msg = h('p', {class: 'sub msg err', role: 'status'});
  dialog.replaceChildren(h('form', {novalidate: true, onsubmit: e => {
    e.preventDefault();
    let problem;
    try { problem = onsave(); } catch { problem = '手機空間不足，還沒存下來。'; }
    if (problem) msg.textContent = problem; else dialog.close();
  }}, h('h2', {tabindex: '-1', autofocus: true}, title), body, msg, h('div', {class: 'act'},
    h('button', {type: 'button', class: 'pill', onclick: () => dialog.close()}, '取消'), h('button', {class: 'ok'}, '儲存'))));
  dialog.showModal();
}

function addRecord() {
  const data = ctx.store.data(), odoNow = currentOdo(data);
  const input = (id, props) => h('input', {id, autocomplete: 'off', ...props});
  const type = h('select', {id: 'c-type'}, allTypes(data).map(t => h('option', {}, t.type)), h('option', {value: NEW}, '自訂項目…'));
  const name = input('c-name', {maxlength: 20, placeholder: '例如 換雨刷'}), nameField = field('項目名稱', name);
  const date = input('c-date', {type: 'date', value: today()});
  const odo = input('c-odo', {inputmode: 'decimal', value: odoNow || ''});
  const cost = input('c-cost', {inputmode: 'decimal', placeholder: '選填'});
  const note = input('c-note', {placeholder: '選填', maxlength: 500});
  const dot = input('c-dot', {inputmode: 'numeric', maxlength: 4, placeholder: '選填，例如 3526'});
  const dotField = field('胎側製造週年（週＋年）', dot);
  type.onchange = () => { dotField.hidden = type.value !== TIRE; nameField.hidden = type.value !== NEW; };
  type.onchange();
  let confirmed = null;
  openForm('新增保養', [field('項目', type), nameField, h('div', {class: 'two'}, field('日期', date), field('里程 km', odo)), field('費用 $', cost), dotField, field('備註', note)], () => {
    const at = parseNum(odo.value), paid = parseNum(cost.value), week = type.value === TIRE ? dot.value.normalize('NFKC').trim() : '';
    const kind = type.value === NEW ? name.value.trim() : type.value;
    if (!kind) return '請填項目名稱。';
    if (!date.value) return '請選日期。';
    if (date.value > today()) return '日期不能晚於今天。';
    if (!at) return '請填里程。';
    if (cost.value.trim() && paid === null) return '費用請填數字。';
    if (week && !dotDate(week)) return '製造週年是 4 個數字，例如 3526 代表 2026 年第 35 週。';
    if (week && dotDate(week) > date.value) return '製造日期不能晚於更換日期。';
    if (odoNow && at > odoNow + 1500 && confirmed !== at) { confirmed = at; return `比目前里程多 ${num(at - odoNow)} km，確定的話再按一次儲存。`; }
    ctx.save(['care', {id: crypto.randomUUID(), date: date.value, odo: at, type: kind, cost: paid, note: note.value.trim(), dot: week}]);
  });
}

function editInterval(t) {
  const km = h('input', {id: 'i-km', inputmode: 'numeric', autocomplete: 'off', placeholder: '不設定', value: t.km ?? ''});
  const months = h('input', {id: 'i-months', inputmode: 'numeric', autocomplete: 'off', placeholder: '不設定', value: t.months ?? ''});
  openForm(`${t.type}的間隔`, [field('每多少 km', km), field('每多少個月', months)], () => {
    const read = e => e.value.trim() === '' ? null : parseNum(e.value) || undefined;
    const row = {type: t.type, km: read(km), months: read(months)};
    if (row.km === undefined || row.months === undefined || (row.months && !Number.isInteger(row.months))) return '請填大於 0 的整數，或留空。';
    ctx.save(['types', row]);
  });
}
