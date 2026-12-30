import {createStore} from './store.js';
import {h, field} from './dom.js';
import * as fuel from './page-fuel.js';
import * as care from './page-care.js';
import * as stat from './page-stat.js';

const $ = s => document.querySelector(s);
const store = createStore({storage: localStorage, fetch: (...a) => fetch(...a)});
const pages = {stat, fuel, care}; // stat 是首頁
let active = 'stat', last = null, retry;

function refresh() { pages[active].render(); showStatus(); }

function show(name) {
  active = name;
  for (const p of ['connect', ...Object.keys(pages)]) $('#p-' + p).hidden = p !== name;
  $('nav').hidden = name === 'connect';
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.p === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('main').scrollTop = 0;
  if (name === 'fuel') fuel.wake();
  if (name !== 'connect') refresh(); else $('#status').hidden = true;
}

function showStatus() {
  const n = store.pending(), parts = [];
  if (last?.error === 'bad_key') parts.push('連線碼已失效，資料先留在手機。', h('button', {class: 'link', onclick: () => connectPage(true)}, '重新連線'));
  else if (last?.error === 'bad_request') parts.push(`試算表無法接受這 ${n} 筆資料，資料仍留在手機。`);
  else if (last?.error === 'server') parts.push('試算表沒有正常回應，請確認分頁名稱沒有改過。' + (n ? `待上傳 ${n} 筆。` : ''));
  else if (n) parts.push(last?.error === 'offline' ? `待上傳 ${n} 筆，會自動再試。` : `正在上傳 ${n} 筆…`);
  if (last?.ok && last.skipped.length) {
    const where = last.skipped.slice(0, 3).map(s => `「${s.sheet}」第 ${s.row} 列`).join('、');
    parts.push(`試算表${where}${last.skipped.length > 3 ? ` 等 ${last.skipped.length} 列` : ''}格式有誤，已略過。`);
  }
  $('#status').replaceChildren(...parts);
  $('#status').hidden = !parts.length;
}

async function sync() {
  if (!store.connected()) return;
  clearTimeout(retry);
  last = await store.sync();
  if (active !== 'connect') refresh();
  // 同步途中又存了新資料，再送一次
  if (last.ok && store.pending()) return sync();
  if (store.pending() && ['offline', 'server'].includes(last.error)) retry = setTimeout(sync, 60000);
}

const ctx = {
  store, show,
  // 先存手機，再上傳；存不進手機時丟出錯誤，由頁面顯示
  save(...rows) { for (const [table, row] of rows) store.put(table, row); queueMicrotask(() => { refresh(); sync(); }); },
};

// again：連線碼失效後重新連線。失敗也不清掉連線，仍可回去離線記錄
function connectPage(again) {
  const input = h('input', {id: 'code', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '貼上連線碼'});
  const msg = h('p', {class: 'sub msg', role: 'status'}), btn = h('button', {class: 'cta'}, '連線');
  const fail = t => { msg.classList.add('err'); msg.textContent = t; };
  const submit = async e => {
    e.preventDefault();
    if (!store.connect(input.value)) return fail('連線碼格式不對，請整串重新複製。');
    btn.disabled = true; msg.classList.remove('err'); msg.textContent = '連線中…';
    last = await store.sync();
    btn.disabled = false;
    if (last.ok) return show('stat');
    if (!again) store.disconnect();
    fail(last.error === 'bad_key' ? '密鑰不正確，請確認是最新的連線碼。' : last.error === 'offline' ? '連不上試算表，請檢查網路和部署設定。' : '試算表沒有正常回應，請稍後再試。');
  };
  $('#p-connect').replaceChildren(...[
    h('header', {}, h('h1', {}, '連接試算表')),
    h('form', {onsubmit: submit},
      h('div', {class: 'card form'}, h('p', {class: 'sub', style: {'margin-bottom': '20px'}}, '只需要設定一次。連線碼等於鑰匙，請不要傳給別人。'), field('連線碼', input, {class: 'last'})), btn), msg,
    again && h('button', {class: 'link', style: {display: 'block', margin: '0 auto'}, onclick: () => show('stat')}, '先不要')].filter(Boolean));
  show('connect');
}

for (const [name, page] of Object.entries(pages)) page.mount($('#p-' + name), ctx);
for (const b of document.querySelectorAll('nav button')) b.onclick = () => show(b.dataset.p);
document.addEventListener('touchstart', () => {}, {passive: true}); // iOS 要有觸控監聽，:active 按下效果才會出現
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || active === 'connect') return;
  if (active === 'fuel') fuel.wake();
  refresh(); sync();
});
if (store.connected()) { show('stat'); sync(); } else connectPage();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
