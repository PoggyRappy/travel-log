// views/trip.js：單趟旅行畫面。上方是旅程名稱，底部固定 4 個分頁。
// 目前 4 個分頁都是佔位畫面，只顯示已經載入幾筆資料；之後一個一個換成真的功能。
// 網址：#/trip/<id>/<分頁>，分頁是 days、places、expenses、checklist

import {get, countByTrip} from "../db.js";
import {esc, shortDate} from "../util.js";

const TABS = [
  {key: "days", label: "行程", store: "itineraryItems", unit: "筆行程"},
  {key: "places", label: "地點", store: "places", unit: "個地點"},
  {key: "expenses", label: "記帳", store: "expenses", unit: "筆記帳"},
  {key: "checklist", label: "清單", store: "checklistItems", unit: "項清單"}
];

export async function renderTrip(app, tripId, tabKey) {
  const trip = await get("trips", tripId);
  if (!trip || trip.deleted) {
    app.innerHTML = `<p class="empty">找不到這趟旅程</p><p class="empty"><a href="#/">回旅程列表</a></p>`;
    return;
  }
  const tab = TABS.find((t) => t.key === tabKey) || TABS[0];
  const count = await countByTrip(tab.store, tripId);
  const base = "#/trip/" + encodeURIComponent(tripId);

  app.innerHTML = `
    <header class="page-head">
      <a class="back" href="#/" aria-label="回旅程列表">‹ 旅程</a>
      <h1>${esc(trip.name)}</h1>
      <div class="trip-dates">${shortDate(trip.startDate)} – ${shortDate(trip.endDate)}</div>
    </header>

    <section class="placeholder">
      <h2>${tab.label}</h2>
      <p>尚未完成</p>
      <p class="hint">已載入 ${count} ${tab.unit}</p>
    </section>

    <nav class="tabbar">
      ${TABS.map((t) => `
        <a href="${base}/${t.key}" class="${t.key === tab.key ? "active" : ""}"
           ${t.key === tab.key ? 'aria-current="page"' : ""}>${t.label}</a>`).join("")}
    </nav>`;
}
