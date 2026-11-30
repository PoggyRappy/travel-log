// sw.js：service worker，負責離線快取和版本更新。
//
// 運作方式：
// 1. 第一次開 App 時（install），把下面 FILES 列的檔案全部存進快取。
// 2. 之後每次 App 要讀檔案（fetch），先從快取拿；快取沒有才上網抓。
//    所以沒有網路時，App 照樣打得開。
// 3. 要發布新版：改 VERSION。瀏覽器發現 sw.js 內容變了，會在背景裝新版，
//    裝好後 App 顯示「有新版本」，使用者按「更新」才切換（見 js/app.js）。
// 4. 新版啟用時（activate），刪掉舊版本的快取。
//
// 正式版和 beta 用同一份 sw.js，靠所在網址分辨（和 js/config.js 一樣）：
//   正式版 /travel-log/sw.js       快取名稱 tl-main-<版本>
//   beta   /travel-log/beta/sw.js  快取名稱 tl-beta-<版本>
// 正式版管的範圍是整個 /travel-log/，也包含 /beta/，所以正式版要刻意不碰 /beta/ 底下的請求，
// 也只讀寫自己的快取，兩邊才不會互相干擾。

const VERSION = "2026-11-30-3";
const IS_BETA = self.location.pathname.includes("/beta/");
const PREFIX = IS_BETA ? "tl-beta-" : "tl-main-";
const CACHE = PREFIX + VERSION;

const FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./js/app.js",
  "./js/config.js",
  "./js/util.js",
  "./js/icons.js",
  "./js/price.js",
  "./js/rates.js",
  "./js/ai-import.js",
  "./js/db.js",
  "./js/seed.js",
  "./js/backup.js",
  "./js/views/trips.js",
  "./js/views/trip.js",
  "./js/views/days.js",
  "./js/views/places.js",
  "./js/views/expenses.js",
  "./js/views/checklist.js",
  "./icons/icon-192.png",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  (IS_BETA ? "../" : "./") + "data/seed-cebu-bohol.json"
];

// 正式版：/travel-log/beta/ 開頭的網址交給 beta 自己處理
const BETA_PATH = new URL("beta/", self.registration.scope).pathname;
const isBetaRequest = (url) => !IS_BETA && url.pathname.startsWith(BETA_PATH);

self.addEventListener("install", (event) => {
  // cache: "reload" 確保抓到的是伺服器上最新的檔案，不是瀏覽器的舊快取
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(FILES.map((f) => new Request(f, {cache: "reload"})))
    )
  );
  // 這裡不呼叫 skipWaiting()：等使用者按「更新」再切換，避免用到一半畫面突然換掉
});

self.addEventListener("activate", (event) => {
  // 只刪自己這一邊的舊快取（正式版刪 tl-main-、beta 刪 tl-beta-）
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// App 按「更新」時會送這個訊息過來
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // 外部網站（Google 地圖等）不經過快取
  if (isBetaRequest(url)) return;               // 正式版不管 beta 的檔案

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, {ignoreSearch: true});
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch {
        // 離線又沒有快取：如果是開頁面，就回 App 首頁
        return req.mode === "navigate" ? (await cache.match("./index.html")) : Response.error();
      }
    })
  );
});
