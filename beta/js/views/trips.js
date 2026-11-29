// views/trips.js：旅程列表畫面（App 首頁）。
// 列出所有旅程，依出發日排序；點一張卡片進入那趟旅行。
// 下方有匯出／匯入備份。

import {getAll} from "../db.js";
import {downloadBackup, importFile} from "../backup.js";
import {esc, today, daysBetween, shortDate} from "../util.js";

// 卡片右上角的狀態文字：還有幾天出發／旅行中第幾天／已結束
function status(trip) {
  const t = today();
  const toStart = daysBetween(t, trip.startDate);
  if (toStart > 0) return `還有 ${toStart} 天`;
  if (daysBetween(t, trip.endDate) >= 0) return `旅行中・第 ${1 - toStart} 天`;
  return "已結束";
}

function card(trip) {
  const nights = daysBetween(trip.startDate, trip.endDate);
  return `
    <a class="trip-card" href="#/trip/${encodeURIComponent(trip.id)}">
      <div class="trip-card-top">
        <span class="trip-region">${esc(trip.region)}</span>
        <span class="trip-status">${esc(status(trip))}</span>
      </div>
      <h2>${esc(trip.name)}</h2>
      <div class="trip-dates">${shortDate(trip.startDate)} – ${shortDate(trip.endDate)}・${nights + 1} 天 ${nights} 夜</div>
    </a>`;
}

export async function renderTrips(app) {
  const trips = (await getAll("trips")).sort((a, b) => a.startDate.localeCompare(b.startDate));

  app.innerHTML = `
    <header class="page-head">
      <h1>我的旅程</h1>
    </header>
    <section class="trip-list">
      ${trips.length ? trips.map(card).join("") : `<p class="empty">還沒有旅程</p>`}
    </section>
    <section class="backup">
      <h2>備份</h2>
      <div class="row">
        <button type="button" id="export-btn">匯出備份</button>
        <label class="button">匯入 JSON<input type="file" id="import-file" accept="application/json,.json" hidden></label>
      </div>
      <p class="hint" id="backup-msg">資料只存在這支手機，記得定期匯出。</p>
    </section>`;

  const msg = app.querySelector("#backup-msg");
  app.querySelector("#export-btn").addEventListener("click", async () => {
    try {
      await downloadBackup();
      msg.textContent = "已匯出";
    } catch (err) {
      msg.textContent = "匯出失敗：" + err.message;
    }
  });
  app.querySelector("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const r = await importFile(file);
      msg.textContent = `已匯入：旅程 ${r.trips}、行程 ${r.itineraryItems}、地點 ${r.places}、記帳 ${r.expenses}`;
      renderTrips(app);
    } catch (err) {
      msg.textContent = "匯入失敗：" + err.message;
    }
  });
}
