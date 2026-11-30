// views/trip.js：單趟旅行畫面。上方是旅程名稱（旁邊鉛筆可以編輯），中間是分頁內容，底部固定 4 個分頁。
// 每個分頁交給各自的檔案畫：
//   行程 → views/days.js、地圖 → views/places.js、記帳 → views/expenses.js、清單 → views/checklist.js
// 網址：#/trip/<id>/<分頁>/<子項目>
//   子項目：days 和 places 是日期、checklist 是 todo（只看未完成）
//
// 編輯旅程（鉛筆）：名稱、地區、出發日、回程日。
//   改了出發日時，可以勾「行程跟著移動」：每天的行程（dayPlans、itineraryItems）一起往前或往後移同樣天數。
//   記帳、清單提醒是實際發生或預定的日期，不會移。
//   沒跟著移、或縮短天數時，不在新日期範圍內的行程會先提示，資料不會刪掉（把日期改回來就看得到）。

import {get, put, getByTrip} from "../db.js";
import {esc, shortDate, daysBetween, addDays} from "../util.js";
import {svg} from "../icons.js";
import {renderDays} from "./days.js";
import {renderPlaces} from "./places.js";
import {renderExpenses} from "./expenses.js";
import {renderChecklist} from "./checklist.js";

const TABS = [
  {key: "days", label: "行程", render: renderDays},
  {key: "places", label: "地圖", render: renderPlaces},
  {key: "expenses", label: "記帳", render: renderExpenses},
  {key: "checklist", label: "清單", render: renderChecklist}
];

function tripFormHTML(trip) {
  return `
    <dialog id="trip-dialog" class="sheet">
      <form id="trip-form" novalidate>
        <h2>編輯旅程</h2>
        <label class="field">名稱<input name="name" value="${esc(trip.name)}" autocomplete="off"></label>
        <label class="field">國家／地區<input name="region" value="${esc(trip.region || "")}" autocomplete="off"></label>
        <div class="field-row">
          <label class="field">出發日<input type="date" name="startDate" value="${esc(trip.startDate)}"></label>
          <label class="field">回程日<input type="date" name="endDate" value="${esc(trip.endDate)}"></label>
        </div>
        <label class="inline" id="shift-row" hidden><input type="checkbox" name="shift" checked><span id="shift-text">行程跟著移動</span></label>
        <p class="hint" id="trip-warn"></p>
        <p class="form-error" id="trip-error" hidden></p>
        <div class="form-actions">
          <button type="button" data-close>取消</button>
          <button type="submit" class="primary">儲存</button>
        </div>
      </form>
    </dialog>`;
}

export async function renderTrip(app, tripId, tabKey, sub) {
  const trip = await get("trips", tripId);
  if (!trip || trip.deleted) {
    app.innerHTML = `<p class="empty">找不到這趟旅程</p><p class="empty"><a href="#/">回旅程列表</a></p>`;
    return;
  }
  const tab = TABS.find((t) => t.key === tabKey) || TABS[0];
  const base = "#/trip/" + encodeURIComponent(tripId);
  const nights = daysBetween(trip.startDate, trip.endDate);

  app.innerHTML = `
    <header class="page-head">
      <a class="back" href="#/" aria-label="回旅程列表">‹ 旅程</a>
      <div class="title-row">
        <h1>${esc(trip.name)}</h1>
        <button type="button" class="icon-btn" id="trip-edit" aria-label="編輯旅程名稱與日期">${svg("pencil")}</button>
      </div>
      <div class="trip-dates">${shortDate(trip.startDate)} – ${shortDate(trip.endDate)}・${nights + 1} 天 ${nights} 夜</div>
    </header>

    <section id="tab-content"></section>

    <nav class="tabbar">
      ${TABS.map((t) => `
        <a href="${base}/${t.key}" class="${t.key === tab.key ? "active" : ""}"
           ${t.key === tab.key ? 'aria-current="page"' : ""}>${t.label}</a>`).join("")}
    </nav>
    ${tripFormHTML(trip)}`;

  // ---- 編輯旅程 ----
  const dialog = app.querySelector("#trip-dialog");
  const form = app.querySelector("#trip-form");
  const f = form.elements;
  let plans = [], items = [];

  // 依目前填的日期，提示「行程會移幾天」「有幾筆會落在範圍外」
  function updateWarn() {
    const start = f.startDate.value, end = f.endDate.value;
    const warn = app.querySelector("#trip-warn");
    if (!start || !end || end < start) { warn.textContent = ""; return; }
    const delta = daysBetween(trip.startDate, start);
    app.querySelector("#shift-row").hidden = delta === 0;
    app.querySelector("#shift-text").textContent =
      `行程跟著${delta > 0 ? "往後" : "往前"}移 ${Math.abs(delta)} 天`;
    const shift = delta !== 0 && f.shift.checked ? delta : 0;
    const dates = new Set([...plans, ...items].map((x) => addDays(x.date, shift)));
    const out = [...dates].filter((d) => d < start || d > end).sort();
    warn.textContent = out.length
      ? `${out.map(shortDate).join("、")} 的行程會在新日期範圍外，看不到（資料不會刪，日期改回來就會出現）。`
      : "";
  }
  for (const n of ["startDate", "endDate", "shift"]) f[n].onchange = updateWarn;

  app.querySelector("#trip-edit").onclick = async () => {
    [plans, items] = await Promise.all([getByTrip("dayPlans", trip.id), getByTrip("itineraryItems", trip.id)]);
    form.reset();
    app.querySelector("#trip-error").hidden = true;
    updateWarn();
    dialog.showModal();
  };
  form.querySelector("[data-close]").onclick = () => dialog.close();

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fail = (m) => { const e = app.querySelector("#trip-error"); e.textContent = m; e.hidden = false; };
    const name = f.name.value.trim();
    const start = f.startDate.value, end = f.endDate.value;
    if (!name) return fail("請輸入名稱");
    if (!start || !end) return fail("請選出發日和回程日");
    if (end < start) return fail("回程日要在出發日之後");
    if (daysBetween(start, end) > 90) return fail("一趟最多 90 天");

    const delta = daysBetween(trip.startDate, start);
    if (delta !== 0 && f.shift.checked) {
      for (const p of plans) await put("dayPlans", {...p, date: addDays(p.date, delta)});
      for (const i of items) await put("itineraryItems", {...i, date: addDays(i.date, delta)});
    }
    await put("trips", {...trip, name, region: f.region.value.trim() || null, startDate: start, endDate: end});
    dialog.close();
    // 日期變了，原本網址裡的日期可能已經不在範圍內 → 回到這個分頁的預設畫面
    const target = `${base}/${tab.key}`;
    if (location.hash === target) renderTrip(app, tripId, tab.key);
    else location.hash = target;
  };

  await tab.render(app.querySelector("#tab-content"), trip, sub);
}
