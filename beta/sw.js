// sw.js：service worker，負責離線快取和版本更新。
//
// 運作方式：
// 1. 第一次開 App 時（install），把下面 FILES 列的檔案全部存進快取。
// 2. 之後每次 App 要讀檔案（fetch），先從快取拿；快取沒有才上網抓。
//    所以沒有網路時，App 照樣打得開。
// 3. 要發布新版：改 VERSION。瀏覽器發現 sw.js 內容變了，會在背景裝新版，
//    裝好後 App 顯示「有新版本」，使用者按「更新」才切換（見 js/app.js）。
// 4. 新版啟用時（activate），刪掉舊版本的快取。

const VERSION = "2026-11-29-5";
const CACHE = "tl-beta-" + VERSION;   // beta 的快取一律以 tl-beta- 開頭，不會動到正式版的快取

const FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./js/app.js",
  "./js/util.js",
  "./js/icons.js",
  "./js/price.js",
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
  "./icons/apple-touch-icon.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "../data/seed-cebu-bohol.json"
];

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
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k.startsWith("tl-beta-") && k !== CACHE).map((k) => caches.delete(k))
      )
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

  event.respondWith(
    caches.match(req, {ignoreSearch: true}).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() =>
        // 離線又沒有快取：如果是開頁面，就回 App 首頁
        req.mode === "navigate" ? caches.match("./index.html") : Response.error()
      );
    })
  );
});
