// 只快取自己的靜態檔案；同步請求（POST、其他網域）完全不經手
const CACHE = 'fuel-23765c231c'; // 由 npm run stamp 產生，不要手改
const FILES = ['./', 'style.css', 'app.js', 'dom.js', 'store.js', 'calc.js', 'care.js', 'page-fuel.js', 'page-care.js', 'page-stat.js',
  'manifest.webmanifest', 'stations.json', 'icon-180.png', 'icon-512.png', 'car.webp', 'previa.webp', 'badge.woff2'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('fuel-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(load(e));
});

// 直接用手機裡的檔案，訊號弱也能立刻開啟；新版由上面的版本號觸發下載，下次打開生效
async function load(e) {
  const cache = await caches.open(CACHE);
  return await cache.match(e.request.mode === 'navigate' ? './' : e.request) ?? fetch(e.request);
}
