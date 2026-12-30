// 手機端資料、待上傳佇列與同步。試算表是正本，手機只留上次的副本。

const KEYS = {conn: 'fuel.conn', data: 'fuel.data', queue: 'fuel.queue'};
const PK = {fuel: 'id', care: 'id', types: 'type', stations: 'name'};
const EMPTY = {fuel: [], care: [], types: [], stations: []};

// 連線碼 = Apps Script 網址#密鑰
function parseCode(code) {
  let u;
  try { u = new URL(String(code).trim()); } catch { return null; }
  const google = u.origin === 'https://script.google.com' && /^(\/a)?\/macros\/.+\/exec$/.test(u.pathname);
  const dev = u.protocol === 'http:' && u.hostname === 'localhost';
  const key = u.hash.slice(1);
  return (google || dev) && key ? {url: u.origin + u.pathname, key} : null;
}

export function createStore({storage, fetch}) {
  const load = (k, fallback) => {
    try { return JSON.parse(storage.getItem(k)) ?? fallback; } catch { return fallback; }
  };
  const save = (k, v) => storage.setItem(k, JSON.stringify(v));

  let conn = load(KEYS.conn, null), base = load(KEYS.data, EMPTY), queue = load(KEYS.queue, []);
  let rev = queue.reduce((m, q) => Math.max(m, q.rev), 0), running = null;

  const same = (a, table, row) => a.table === table && a.row[PK[table]] === row[PK[table]];

  async function run() {
    if (!conn) return {ok: false, error: 'no_connection'};
    const sent = [...queue];
    let res;
    try {
      const r = await fetch(conn.url, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify({key: conn.key, ops: sent.map(({table, row}) => ({table, row}))}),
        signal: AbortSignal.timeout(30000),
      });
      res = JSON.parse(await r.text());
    } catch {
      return {ok: false, error: 'offline'};
    }
    if (!res?.ok) return {ok: false, error: res?.error ?? 'offline'};
    const done = new Set(sent.map(q => q.rev));
    const left = queue.filter(q => !done.has(q.rev));
    // 先存新資料再清佇列：中途失敗頂多重傳，不會遺失
    save(KEYS.data, res.data);
    save(KEYS.queue, left);
    base = res.data; queue = left;
    return {ok: true, skipped: res.skipped};
  }

  return {
    connect(code) {
      const next = parseCode(code);
      if (!next) return false;
      save(KEYS.conn, next);
      conn = next;
      return true;
    },
    disconnect() { storage.removeItem(KEYS.conn); conn = null; },
    connected: () => conn !== null,
    pending: () => queue.length,
    data() {
      const d = {gaps: base.gaps ?? []};
      for (const t of Object.keys(PK)) {
        const rows = new Map(base[t].map(r => [r[PK[t]], r]));
        for (const q of queue) if (q.table === t) rows.set(q.row[PK[t]], q.row);
        d[t] = [...rows.values()];
      }
      return d;
    },
    put(table, row) {
      const next = [...queue.filter(q => !same(q, table, row)), {table, row, rev: ++rev}];
      save(KEYS.queue, next);
      queue = next;
    },
    sync() {
      running ??= run().finally(() => { running = null; });
      return running;
    },
  };
}
