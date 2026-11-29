// views/trip.js：單趟旅行畫面。上方是旅程名稱，中間是分頁內容，底部固定 4 個分頁。
// 每個分頁交給各自的檔案畫：
//   行程 → views/days.js、地點 → views/places.js、記帳 → views/expenses.js、清單 → views/checklist.js
// 網址：#/trip/<id>/<分頁>/<子項目>
//   子項目：days 是日期、places 是類型、checklist 是 todo（只看未完成）

import {get} from "../db.js";
import {esc, shortDate} from "../util.js";
import {renderDays} from "./days.js";
import {renderPlaces} from "./places.js";
import {renderExpenses} from "./expenses.js";
import {renderChecklist} from "./checklist.js";

const TABS = [
  {key: "days", label: "行程", render: renderDays},
  {key: "places", label: "地點", render: renderPlaces},
  {key: "expenses", label: "記帳", render: renderExpenses},
  {key: "checklist", label: "清單", render: renderChecklist}
];

export async function renderTrip(app, tripId, tabKey, sub) {
  const trip = await get("trips", tripId);
  if (!trip || trip.deleted) {
    app.innerHTML = `<p class="empty">找不到這趟旅程</p><p class="empty"><a href="#/">回旅程列表</a></p>`;
    return;
  }
  const tab = TABS.find((t) => t.key === tabKey) || TABS[0];
  const base = "#/trip/" + encodeURIComponent(tripId);

  app.innerHTML = `
    <header class="page-head">
      <a class="back" href="#/" aria-label="回旅程列表">‹ 旅程</a>
      <h1>${esc(trip.name)}</h1>
      <div class="trip-dates">${shortDate(trip.startDate)} – ${shortDate(trip.endDate)}</div>
    </header>

    <section id="tab-content"></section>

    <nav class="tabbar">
      ${TABS.map((t) => `
        <a href="${base}/${t.key}" class="${t.key === tab.key ? "active" : ""}"
           ${t.key === tab.key ? 'aria-current="page"' : ""}>${t.label}</a>`).join("")}
    </nav>`;

  await tab.render(app.querySelector("#tab-content"), trip, sub);
}
