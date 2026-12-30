import {h, num, shortDate, today, field} from './dom.js';
import {parseNum, fillForm, trips, checkFuel, nearbyStations, AT_STATION, recent} from './calc.js';

const NEW = '\n新的加油站'; // 不可能和真的站名相同
let ctx, el, editing, confirmed, touched, spot, manual, listed = []; // listed：全台加油站清單

export function mount(root, context) {
  ctx = context;
  const input = (id, props) => h('input', {id, autocomplete: 'off', ...props});
  el = {
    date: input('date', {type: 'date', class: 'pill', 'aria-label': '日期'}),
    diff: h('span', {class: 'hint num'}),
    odo: input('odo', {inputmode: 'decimal', placeholder: '0'}),
    total: input('total', {inputmode: 'decimal', placeholder: '0'}),
    price: input('price', {inputmode: 'decimal', placeholder: '0.0', class: 'num'}),
    liters: input('liters', {inputmode: 'decimal', placeholder: '0.00', class: 'num'}),
    place: h('select', {id: 'place'}),
    name: input('name', {placeholder: '可留空', maxlength: 100}),
    note: input('note', {placeholder: '選填', maxlength: 500}),
    save: h('button', {class: 'cta'}, '儲存'),
    msg: h('div', {class: 'sub msg', role: 'status'}),
    recent: h('div', {class: 'gap'}),
  };
  el.nameField = field('幫這一站取名', el.name, {hint: h('span', {class: 'hint'}, '在現場新增會記住位置')});
  root.append(
    h('header', {}, h('h1', {}, '加油'), el.date),
    h('form', {novalidate: true, onsubmit: submit, oninput: () => el.msg.classList.contains('err') && say('')},
      h('div', {class: 'card form'},
        field('里程 km', el.odo, {class: 'big', hint: el.diff}),
        field('總價 $', el.total, {class: 'big'}),
        h('div', {class: 'two'}, field('油價 $/L', el.price), field('公升', el.liters)),
        field('地點', el.place), el.nameField,
        field('備註', el.note, {class: 'last'})),
      el.save),
    el.msg, el.recent, h('p', {class: 'sub credit'}, '加油站資料：', h('a', {href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer'}, '© OpenStreetMap 貢獻者')));

  el.odo.oninput = () => { confirmed = null; hint(); };
  el.date.onchange = () => { touched.date = true; confirmed = null; hint(); };
  for (const k of ['total', 'price', 'liters']) el[k].oninput = () => calc(k);
  el.place.onchange = () => { touched.place = true; showName(); };
  clear();
  fetch('stations.json').then(r => r.json()).then(rows => { listed = rows.map(([name, lat, lng]) => ({name, lat, lng})); places(); suggest(); });
}

function calc(changed) {
  const r = fillForm({total: parseNum(el.total.value), price: parseNum(el.price.value), liters: parseNum(el.liters.value)}, changed, manual);
  manual = r.manual;
  // 只改寫算出來的那一格，不動使用者填的
  if (manual === 'liters') el.price.value = r.price ? r.price.toFixed(1) : '';
  else if (changed === 'liters') el.price.value = usualPrice(); // 公升被清空，等著重填
  else el.liters.value = r.liters ? r.liters.toFixed(2) : '';
  showAuto();
}
const usualPrice = () => (editing ?? latest())?.price.toFixed(1) ?? '';
function showAuto() {
  el.price.labels[0].textContent = manual === 'liters' ? '油價（自動算）' : '油價 $/L';
  el.liters.labels[0].textContent = manual === 'liters' ? '公升' : '公升（自動算）';
}

function clear() {
  editing = null; confirmed = null; touched = {}; manual = null;
  for (const k of ['odo', 'total', 'price', 'liters', 'note', 'name']) el[k].value = '';
  el.place.value = '';
  el.date.value = today();
  el.save.textContent = '儲存';
  showAuto();
}

const latest = () => ctx.store.data().fuel.sort((a, b) => a.odo - b.odo).at(-1);

export function render() {
  const data = ctx.store.data();
  if (!manual && !editing) { el.price.value = usualPrice(); calc('total'); }
  places();
  if (spot === undefined) locate(); else suggest();
  showName();
  hint();
  const rows = recent(data.fuel);
  el.recent.replaceChildren(...rows.length ? [h('div', {class: 'card'}, h('h2', {}, `近 ${rows.length} 次加油`), h('table', {},
    h('thead', {}, h('tr', {}, ['日期', '里程', '公升', '$'].map(t => h('th', {}, t)))),
    h('tbody', {}, rows.map(f => h('tr', {}, [shortDate(f.date), num(f.odo), num(f.liters, 2), num(f.total)].map(x => h('td', {class: 'num'}, x)))))))] : []);
}

const near = () => spot ? nearbyStations(ctx.store.data().stations, listed, spot.lat, spot.lng) : [];
const distance = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${num(m / 1000, 1)} km`;

// 地點選單：附近的站附上距離，其餘是去過的站
function places() {
  const data = ctx.store.data(), around = near(), keep = el.place.value;
  const been = [...new Set([...data.stations.map(s => s.name), ...data.fuel.map(f => f.place)])].filter(n => n && !around.some(s => s.name === n));
  // 選好之後才移動，選的站可能已經不在附近
  if (keep && keep !== NEW && !been.includes(keep) && !around.some(s => s.name === keep)) been.unshift(keep);
  el.place.replaceChildren(...[h('option', {value: ''}, '不記錄'),
    around.length && h('optgroup', {label: '附近'}, around.map(s => h('option', {value: s.name}, `${s.name}（${distance(s.m)}）`))),
    been.length && h('optgroup', {label: '去過的'}, been.map(n => h('option', {value: n}, n))),
    h('option', {value: NEW}, '新的加油站…')].filter(Boolean));
  el.place.value = keep;
}

// 切到加油頁或回到前景：沒動過的日期要換成今天，地點重新定位
export function wake() {
  if (!touched.date && !editing) el.date.value = today();
  if (!touched.place && !editing) el.place.value = ''; // 可能已經換地方了
  locate();
}

function locate() {
  spot = null;
  navigator.geolocation?.getCurrentPosition(p => {
    if (p.coords.accuracy > 200) return;
    spot = {lat: p.coords.latitude, lng: p.coords.longitude};
    places();
    suggest();
  }, () => {}, {enableHighAccuracy: true, timeout: 8000, maximumAge: 60000});
}
function suggest() {
  if (!spot || touched.place || editing) return;
  const s = near()[0];
  el.place.value = s?.m <= AT_STATION ? s.name : NEW;
  showName();
}
function showName() { el.nameField.hidden = el.place.value !== NEW; }

function hint() {
  const odo = parseNum(el.odo.value), date = el.date.value || today();
  const rows = ctx.store.data().fuel.filter(f => f.id !== editing?.id && f.date <= date).sort((a, b) => a.odo - b.odo);
  const prev = (odo && rows.filter(f => f.odo < odo).at(-1)) || rows.at(-1);
  const ahead = prev && odo > prev.odo;
  el.diff.textContent = !prev ? '' : ahead ? `+${num(odo - prev.odo)} km` : `上次 ${num(prev.odo)}`;
  el.diff.classList.toggle('good', Boolean(ahead));
}

function say(text, isError) {
  el.msg.classList.toggle('err', Boolean(isError));
  el.msg.replaceChildren(text);
  if (text) reveal();
}
// 表單較長時，結果會落在畫面外
const reveal = () => requestAnimationFrame(() => el.msg.scrollIntoView({block: 'nearest'}));

function submit(e) {
  e.preventDefault();
  const v = {};
  for (const k of ['odo', 'total', 'price', 'liters']) v[k] = parseNum(el[k].value);
  if (!v.odo || !v.total) return say('請填里程和總價。', true);
  if (!v.price || !v.liters) return say('請填油價或公升數。', true);
  const date = el.date.value || today();
  if (date > today()) return say('日期不能晚於今天。', true);
  const name = (el.place.value === NEW ? el.name.value : el.place.value).trim();
  const row = {id: editing?.id ?? crypto.randomUUID(), date, ...v, place: name, note: el.note.value.trim()};

  const {fuel, stations} = ctx.store.data(), check = checkFuel(fuel, row);
  if (check.level === 'error') return say(check.message, true);
  if (check.level === 'confirm' && confirmed !== row.odo) { confirmed = row.odo; return say(check.message, true); }

  const rows = [['fuel', row]];
  // 只有當天在現場新增時，才把目前位置當成站點座標
  if (el.place.value === NEW && name && spot && date === today() && !stations.some(s => s.name === name)) {
    rows.push(['stations', {name, ...spot}]);
  }
  document.activeElement?.blur();
  try {
    ctx.save(...rows);
  } catch {
    return say('手機空間不足，這筆還沒存下來。', true);
  }
  clear();
  ctx.store.connected() && render();
  const after = ctx.store.data(), t = trips(after.fuel, after.gaps).find(f => f.id === row.id);
  say('');
  el.msg.replaceChildren('已記下', h('b', {class: 'num'}, t ? `${num(t.eco, 1)} km/L　每公里 $${num(t.perKm, 1)}` : '再加一次油就能看到油耗'),
    h('button', {type: 'button', class: 'link', onclick: () => edit(row)}, '修改'));
  reveal();
}

function edit(row) {
  clear();
  editing = row; touched = {date: true, place: true};
  for (const k of ['date', 'odo', 'total', 'note']) el[k].value = row[k];
  el.price.value = row.price.toFixed(1);
  el.liters.value = row.liters.toFixed(2);
  render();
  el.place.value = row.place;
  showName();
  el.save.textContent = '更新';
  el.msg.classList.remove('err');
  el.msg.replaceChildren('正在修改剛才那筆', h('br'), h('button', {type: 'button', class: 'link', onclick: () => { clear(); render(); say(''); }}, '取消修改'));
}
