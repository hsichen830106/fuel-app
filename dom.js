// 建立元素的小工具。文字一律以文字節點放入，不解析 HTML。
const SVG = 'http://www.w3.org/2000/svg';

function fill(el, props, kids) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
export const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
export const svg = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids);

export const num = (x, digits = 0) => x === null || !isFinite(x) ? '–'
  : x.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
// 資料一律存 YYYY-MM-DD，畫面一律顯示 mm/dd/yy
export const shortDate = d => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(2, 4)}`;
export function today() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const field = (label, control, props = {}) =>
  h('div', {class: 'field ' + (props.class ?? '')}, h('div', {class: 'row'}, h('label', {for: control.id}, label), props.hint), control);
