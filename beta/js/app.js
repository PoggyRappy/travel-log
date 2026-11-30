// app.js：App 的入口。負責三件事：
// 1. 註冊 service worker（離線快取），有新版時顯示「有新版本」提示
// 2. 第一次開啟時匯入初始資料
// 3. 路由：依網址 # 後面的部分決定要畫哪個畫面
//    #/            → 旅程列表（views/trips.js）
//    #/trip/<id>   → 單趟旅行（views/trip.js），後面可以再接分頁名稱，例如 #/trip/<id>/places
//    #/trip/<id>/days/2027-02-10 → 行程分頁的某一天
//    用 # 是因為 GitHub Pages 沒有伺服器端路由，重新整理時才不會 404

import {seedIfEmpty, patchFromSeed} from "./seed.js";
import {renderTrips} from "./views/trips.js";
import {renderTrip} from "./views/trip.js";
import {esc} from "./util.js";

const app = document.getElementById("app");

// ---- 路由 ----
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  try {
    if (parts[0] === "trip" && parts[1]) {
      await renderTrip(app, decodeURIComponent(parts[1]), parts[2] || "days", parts[3]);
    } else {
      await renderTrips(app);
    }
  } catch (err) {
    console.error(err);
    app.innerHTML = `<p class="error">出錯了：${esc(err.message)}</p>`;
  }
  window.scrollTo(0, 0);
}

// ---- service worker ----
function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const bar = document.getElementById("update-bar");
  const btn = document.getElementById("update-btn");
  let waiting = null;
  const showUpdate = (worker) => { waiting = worker; bar.hidden = false; };

  navigator.serviceWorker.register("sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      nw.addEventListener("statechange", () => {
        // 新版裝好了，而且目前已經有舊版在運作 → 提示更新
        if (nw.state === "installed" && navigator.serviceWorker.controller) showUpdate(nw);
      });
    });
    // App 回到前景時檢查一次有沒有新版
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update();
    });
  });

  btn.addEventListener("click", () => waiting && waiting.postMessage("SKIP_WAITING"));

  // 新版接手後重新整理一次，畫面才會用新的檔案
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
}

// ---- 捲動時收起浮動按鈕 ----
// 有 hide-on-scroll 的浮動按鈕（例如記帳的「＋」）：畫面在捲動時藏起來，停下來 0.6 秒後再出現，
// 看明細時才不會擋到右邊的金額。用 <body> 上的 class 控制，CSS 負責淡出淡入。
function setupScrollHide() {
  let timer = null;
  window.addEventListener("scroll", () => {
    document.body.classList.add("scrolling");
    clearTimeout(timer);
    timer = setTimeout(() => document.body.classList.remove("scrolling"), 600);
  }, {passive: true});
}

// ---- 啟動 ----
async function start() {
  setupServiceWorker();
  setupScrollHide();
  try {
    await seedIfEmpty();
    await patchFromSeed();   // 把初始資料新補的欄位（地點座標等）補進舊資料
  } catch (err) {
    console.error(err);   // 沒網路又沒快取時會失敗，下次開啟會再試
  }
  window.addEventListener("hashchange", route);
  route();
}

start();
