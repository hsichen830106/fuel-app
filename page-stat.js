import {h, svg, num, shortDate, today} from './dom.js';
import {tiles, inspectNotice, figure, pair} from './page-care.js';
import {trips, summary, monthly, stationStats, nextFill} from './calc.js';
import {costByType, carAge, currentOdo, INSPECT, WASH} from './care.js';

let ctx, root, facts, picked = null; // picked：趨勢圖選取的紀錄 id，null 代表最新一筆

export function mount(el, context) {
  ctx = context;
  root = h('div');
  facts = h('dl', {class: 'facts num'});
  el.append(h('header', {class: 'hero'}, h('h1', {}, h('span', {}, '2014 TOYOTA'), h('img', {src: 'previa.webp', alt: 'Previa', width: 900, height: 106})), facts,
    h('img', {src: 'car.webp', alt: '', width: 1100, height: 550})), root, credit());
}

// 照片授權要求標示；修改後的圖也採同一授權
function credit() {
  const link = (href, text) => h('a', {href, target: '_blank', rel: 'noopener noreferrer'}, text);
  return h('p', {class: 'sub credit'}, '車輛照片：', link('https://commons.wikimedia.org/wiki/File:TOYOTA_PREVIA_(XR50)_China_(47).jpg', 'Dinkun Chen'), '，',
    link('https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant', 'CC BY-SA 4.0'), '。已修改：去背、改車色、移除車牌。');
}

export function render() {
  const {fuel, care, gaps} = ctx.store.data(), s = summary(fuel, gaps);
  const age = carAge(today()), odo = currentOdo(ctx.store.data());
  facts.replaceChildren(h('dt', {}, '車齡'), h('dd', {}, `${age.years} 年` + (age.months ? ` ${age.months} 個月` : '')),
    ...(odo ? [h('dt', {}, '目前里程'), h('dd', {}, `${num(odo)} km`)] : []));
  const toCare = () => ctx.show('care'), upkeep = tiles(ctx.store.data(), toCare);
  const opened = root.querySelector('details')?.open;
  root.replaceChildren(...[inspectNotice(ctx.store.data(), toCare), next(nextFill(fuel, gaps)), s ? stats(s) : fuel.length ? h('div', {class: 'card'}, h('p', {class: 'sub'}, '再加一次油就能看到油耗。')) : empty(),
    upkeep.length && h('div', {class: 'stats gap'}, upkeep), s?.avg.eco != null && trend(fuel, care, gaps),
    fuel.length && months(fuel, gaps), fuel.length && stations(fuel), care.length && costs(care), fuel.length && records(fuel, gaps, opened)].filter(Boolean));
}

function next(n) {
  return n && h('div', {class: 'card notice row'}, h('div', {}, h('h2', {}, '預計下次加油'), h('p', {class: 'sub num'}, `前 ${n.count} 次平均 ${num(n.range)} km`)),
    h('p', {class: 'next num'}, h('strong', {}, num(n.odo)), ' km'));
}

function empty() {
  return h('div', {}, h('div', {class: 'card form'}, h('p', {class: 'sub'}, '還沒有加油紀錄。記下兩次加油，就能看到油耗。')),
    h('button', {class: 'cta', onclick: () => ctx.show('fuel')}, '記錄第一次加油'));
}

function versus(last, avg) {
  if (last === null) return null;
  const pct = Math.round((last / avg - 1) * 100);
  return pair('比平均', pct ? `${pct > 0 ? '高' : '低'} ${Math.abs(pct)}%` : '差不多');
}

function stats({last, avg}) {
  const tile = (title, value, unit, mean, diff) => h('div', {class: 'card'}, h('h2', {}, title), figure(value, unit), pair('平均', mean), diff);
  return h('div', {class: 'stats'}, tile('最近油耗', num(last.eco, 1), 'km/L', num(avg.eco, 1), versus(last.eco, avg.eco)),
    tile('每公里油錢', '$' + num(last.perKm, 1), '/km', '$' + num(avg.perKm, 1), versus(last.perKm, avg.perKm)));
}

function trend(fuel, care, gaps) {
  const rows = trips(fuel, gaps).filter(t => t.eco !== null).slice(-10);
  // 保養標在同一天或之後最近的一次加油；驗車和洗車不影響油耗，不標
  const labels = rows.map(r => r.note.replace(/[（(]?待確認[）)]?/g, '').trim());
  for (const c of care.filter(c => c.type !== INSPECT && c.type !== WASH)) {
    const i = rows.findIndex(r => r.date >= c.date);
    if (i > 0 || (i === 0 && rows[0].date === c.date)) (rows[i].care ??= []).push(c.type);
  }
  rows.forEach((r, i) => { if (r.care) labels[i] = [...new Set(r.care)].join('、'); });

  const lo = Math.max(0, Math.floor(Math.min(...rows.map(r => r.eco))) - 1), hi = Math.max(lo + 2, Math.ceil(Math.max(...rows.map(r => r.eco))));
  const step = Math.max(1, Math.ceil((hi - lo) / 3));
  const X = i => rows.length === 1 ? 162 : 34 + i * 256 / (rows.length - 1), Y = v => 150 - (v - lo) / (hi - lo) * 122;
  const pts = rows.map((r, i) => ({...r, x: X(i), y: Y(r.eco), label: labels[i].slice(0, 8)}));
  let line = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], m = (p.x + q.x) / 2;
    line += `C${m} ${p.y} ${m} ${q.y} ${q.x} ${q.y}`;
  }
  const chart = svg('svg', {class: 'chart', viewBox: '0 0 306 180', role: 'img', 'aria-label': '每次加油的油耗趨勢，完整數字在下方的所有紀錄'});
  const read = h('p', {class: 'sub read', 'aria-live': 'polite'});

  const place = (p, text, y) => {
    const w = text.length * 12 / 2, x = Math.min(306 - w, Math.max(w, p.x));
    return {l: x - w, r: x + w, el: svg('text', {x, y, 'text-anchor': 'middle'}, text)};
  };
  // 選取的標籤優先，其餘不重疊才顯示
  const spread = (items, y) => {
    const out = [];
    for (const [p, text] of items) {
      const t = place(p, text, y);
      if (out.every(o => t.l > o.r + 4 || t.r < o.l - 4)) out.push(t);
    }
    return out.map(o => o.el);
  };
  let selected = rows.findIndex(r => r.id === picked);
  if (selected < 0) selected = pts.length - 1;
  const draw = () => {
    const s = pts[selected], check = s.note.includes('待確認');
    const order = [s, ...pts.filter(p => p !== s)];
    const ticks = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    chart.replaceChildren(
      ...ticks.flatMap(v => [svg('line', {x1: 26, x2: 300, y1: Y(v), y2: Y(v), stroke: 'var(--grid)'}), svg('text', {x: 0, y: Y(v) + 4}, String(v))]),
      svg('path', {d: `${line}L${pts.at(-1).x} 150L${pts[0].x} 150Z`, fill: 'url(#fade)'}),
      svg('path', {d: line, fill: 'none', stroke: 'var(--blue)', 'stroke-width': 2.5, 'stroke-linecap': 'round'}),
      svg('line', {x1: s.x, x2: s.x, y1: 20, y2: 150, stroke: 'var(--edge)'}),
      ...pts.map(p => {
        const hollow = p.note.includes('待確認');
        return svg('circle', {cx: p.x, cy: p.y, r: p === s ? 7 : 4, 'stroke-width': 2, fill: hollow ? 'var(--hole)' : 'var(--blue)', stroke: hollow ? 'var(--blue)' : 'var(--hole)'});
      }),
      ...spread(order.filter(p => p.label).map(p => [p, p.label]), 12),
      ...spread([s, pts[0], pts.at(-1)].filter((p, i, a) => a.indexOf(p) === i).map(p => [p, shortDate(p.date)]), 172));
    read.replaceChildren(h('b', {class: 'num'}, `${shortDate(s.date)}　${num(s.eco, 1)} km/L`), `　${num(s.km)} km、${num(s.liters, 2)} L`,
      ...(check ? [h('br'), '空心點：這筆的數字待確認'] : s.note ? [h('br'), s.note] : []));
  };
  const pick = e => {
    const b = chart.getBoundingClientRect(), x = (e.clientX - b.left) * 306 / b.width;
    const i = pts.reduce((k, p, j) => Math.abs(p.x - x) < Math.abs(pts[k].x - x) ? j : k, 0);
    if (i !== selected) { selected = i; picked = i === pts.length - 1 ? null : pts[i].id; draw(); }
  };
  chart.addEventListener('pointerdown', pick);
  chart.addEventListener('pointermove', pick);
  draw();
  return h('div', {class: 'card gap'}, h('div', {class: 'row'}, h('h2', {}, '油耗趨勢'), h('span', {class: 'sub'}, 'km/L')), chart, read);
}

function months(fuel, gaps) {
  const rows = monthly(fuel, gaps).slice(-6), top = Math.max(...rows.map(m => m.total)), year = rows.at(-1).month.slice(0, 4), now = today().slice(0, 7);
  return h('div', {class: 'card'}, h('h2', {}, '每月油錢'), rows.map(m => h('div', {class: 'month'},
    h('div', {}, h('span', {}, (m.month.startsWith(year) ? '' : m.month.slice(2, 4) + '/') + `${+m.month.slice(5)}月`), h('i', {style: {width: m.total / top * 100 + '%'}}), h('b', {class: 'num'}, '$' + num(m.total))),
    (m.month === now || m.eco !== null) && h('p', {class: 'sub num'}, h('span', {}, m.month === now && '至今'), h('span', {}, m.eco !== null && `${num(m.km)} km，平均 ${num(m.eco, 1)} km/L`)))));
}

function stations(fuel) {
  const rows = stationStats(fuel);
  return h('div', {class: 'card'}, h('h2', {}, '加油站'), rows.length
    ? rows.map(p => h('div', {class: 'row list'}, h('span', {}, p.place), h('span', {class: 'num'}, `${p.count} 次，平均 $${num(p.avgPrice, 1)}/L`)))
    : h('p', {class: 'sub list'}, '記錄地點後，這裡會顯示各站的次數和平均油價。'));
}

function costs(care) {
  const missing = care.filter(c => c.cost === null).length;
  const rows = costByType(care);
  return h('div', {class: 'card gap'}, h('div', {class: 'row'}, h('h2', {}, '養車費用'), h('span', {class: 'pct num'}, '$' + num(rows.reduce((s, r) => s + r.total, 0)))),
    h('p', {class: 'sub'}, '不含油錢'), rows.map(r => h('div', {class: 'row list'}, h('span', {}, r.type), h('span', {class: 'num'}, '$' + num(r.total)))),
    missing > 0 && h('p', {class: 'sub'}, `${missing} 筆未填費用，可在試算表補上。`));
}

function records(fuel, gaps, open) {
  const eco = new Map(trips(fuel, gaps).map(t => [t.id, t.eco]));
  return h('details', {class: 'card', open}, h('summary', {}, '所有紀錄'), h('table', {},
    h('thead', {}, h('tr', {}, ['日期', '里程', '總價', 'km/L'].map(t => h('th', {}, t)))),
    h('tbody', {}, [...fuel].sort((a, b) => b.odo - a.odo).map(f => h('tr', {}, [shortDate(f.date), num(f.odo), '$' + num(f.total), eco.has(f.id) ? num(eco.get(f.id), 1) : '–'].map(x => h('td', {class: 'num'}, x)))))));
}
