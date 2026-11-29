// views/days.js：「行程」分頁，每日行程時間軸。
//
// 畫面由上到下：
//   日期列（可左右滑，點了切換天）→ 當天標題與摘要 → 紅色提醒 → 時間軸 → 可展開的「其他注意事項」
//
// 資料從哪來：
//   dayPlans       每天一筆：標題、摘要、提醒、注意事項
//   itineraryItems 每個行程項目一筆，用 date 對應到某一天，用 order 排順序
//
// 網址：#/trip/<id>/days/<日期>，例如 #/trip/cebu-bohol-2027/days/2027-02-10
//   沒有日期時：旅行期間跳到今天，其他時候顯示第一天

import {getByTrip} from "../db.js";
import {esc, today, shortDate, daysBetween, parseDate, mapsUrl} from "../util.js";
import {svg} from "../icons.js";
import {priceHTML} from "../price.js";

// ---- 類別 → 圖示與顏色（顏色對應 app.css 裡的 --c-xxx 變數）----
const CATEGORY = {
  "航班": {icon: "fly", color: "fly"},
  "交通": {icon: "car", color: "move"},
  "機車": {icon: "bike", color: "move"},
  "船": {icon: "boat", color: "move"},
  "潛水": {icon: "sea", color: "sea"},
  "景點": {icon: "see", color: "see"},
  "吃飯": {icon: "eat", color: "eat"},
  "住宿": {icon: "stay", color: "stay"},
  "換錢": {icon: "money", color: "fly"}
};

// ---- 一個行程項目 ----
function itemHTML(item, rates) {
  const cat = CATEGORY[item.category] || {icon: "dot", color: "move"};
  const actions = [
    priceHTML(item.note, rates),
    item.mapQuery
      ? `<a class="pill" href="${mapsUrl(item.mapQuery)}" target="_blank" rel="noopener">${svg("pin")}地圖</a>` : "",
    ...(item.links || []).map((l) =>
      `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">${svg("ext")}${esc(l.label)}</a>`)
  ].join("");
  return `
    <li class="stop${item.key ? " key" : ""}" style="--c: var(--c-${cat.color})">
      <span class="stop-ico" title="${esc(item.category)}">${svg(cat.icon)}</span>
      <div class="stop-body">
        <div class="stop-row">
          <span class="stop-time">${esc(item.time)}</span>
          <span class="stop-title">${esc(item.title)}</span>
          ${item.key ? `<span class="badge">重點</span>` : ""}
        </div>
        ${item.desc ? `<div class="stop-desc">${esc(item.desc)}</div>` : ""}
        ${actions ? `<div class="stop-actions">${actions}</div>` : ""}
      </div>
    </li>`;
}

// ---- 要顯示哪一天 ----
// 列出旅程的每一天（從開始日到結束日），網址有指定就用指定的；
// 沒指定時，今天在旅程期間就顯示今天，否則顯示第一天。
function tripDates(trip) {
  const n = daysBetween(trip.startDate, trip.endDate);
  return Array.from({length: n + 1}, (_, i) => {
    const d = parseDate(trip.startDate);
    d.setDate(d.getDate() + i);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  });
}

export async function renderDays(el, trip, wanted) {
  const [plans, items] = await Promise.all([
    getByTrip("dayPlans", trip.id),
    getByTrip("itineraryItems", trip.id)
  ]);
  const dates = tripDates(trip);
  const date = dates.includes(wanted) ? wanted : (dates.includes(today()) ? today() : dates[0]);
  const plan = plans.find((p) => p.date === date) || {};
  const list = items.filter((i) => i.date === date).sort((a, b) => a.order - b.order);
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/days/";
  const dayNo = dates.indexOf(date) + 1;

  el.innerHTML = `
    <nav class="day-strip" aria-label="選擇日期">
      ${dates.map((d, i) => {
        const [md, wd] = shortDate(d).split("（");
        return `<a href="${base}${d}" class="${d === date ? "active" : ""}" ${d === date ? 'aria-current="date"' : ""}>
          <span>${md}</span><small>${d === today() ? "今天" : wd.replace("）", "")}</small></a>`;
      }).join("")}
    </nav>

    <div class="day-head">
      <span class="day-date">${shortDate(date)}・第 ${dayNo} 天</span>
      <h2>${esc(plan.title || "（沒有標題）")}</h2>
      ${plan.summary ? `<p>${esc(plan.summary)}</p>` : ""}
    </div>

    ${plan.alert ? `<div class="alert">${svg("warn")}<span>${esc(plan.alert)}</span></div>` : ""}

    ${list.length
      ? `<ol class="timeline">${list.map((i) => itemHTML(i, trip.rates)).join("")}</ol>`
      : `<p class="empty">這天還沒有行程</p>`}

    ${plan.notes?.length ? `
      <details class="day-notes">
        <summary>其他注意事項（${plan.notes.length}）</summary>
        <ul>${plan.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      </details>` : ""}`;

  // 讓選到的日期按鈕捲到日期列中間
  el.querySelector(".day-strip .active")?.scrollIntoView({inline: "center", block: "nearest"});
}
