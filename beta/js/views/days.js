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
import {esc, today, shortDate, daysBetween, parseDate} from "../util.js";

// ---- 類別 → 圖示與顏色 ----
// 圖示是 24x24 的 SVG 線條；顏色對應 app.css 裡的 --c-xxx 變數
const ICON = {
  fly: '<path d="M3 12.5l17-7-5.5 15-2.8-6.2z"/><path d="M11.7 14.3L20 5.5"/>',
  car: '<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/>',
  bike: '<circle cx="6" cy="17" r="2.6"/><circle cx="18" cy="17" r="2.6"/><path d="M6 17h7l3-8h3"/><path d="M13 17l-2-6H8"/>',
  boat: '<path d="M3 15h18l-2.5 4.5h-13z"/><path d="M6 15V10h12v5"/><path d="M12 10V5"/>',
  sea: '<path d="M3 9h12a3 3 0 010 6h-1.5l-1.5-1.5L10.5 15H6a3 3 0 01-3-3z"/><path d="M20 15V5"/><path d="M3 20c2 0 2-1 4.5-1s2.5 1 4.5 1 2-1 4.5-1 2.5 1 4.5 1"/>',
  see: '<path d="M3 19l6-10 4 6 2-3 6 7z"/><circle cx="17" cy="6" r="1.8"/>',
  eat: '<path d="M7 3v18M5 3v5a2 2 0 004 0V3"/><path d="M16.5 3c-2 2-2 7 0 8.5V21"/>',
  stay: '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.6"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M16 14.5h2"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
  warn: '<path d="M12 4l9.5 16h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  dot: '<circle cx="12" cy="12" r="3"/>'
};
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
const svg = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ICON.dot}</svg>`;

// ---- 價格 ----
// 備註裡的報價長這樣：「2026 年報價：約 ₱150–300」「2026 年報價：US$225」
// 這裡把它拆出幣別和金額，用旅程匯率換算台幣。認不出來的備註就照原文顯示。
const SYMBOL = {"₱": "PHP", "US$": "USD"};
function parsePrice(note) {
  const m = /^2026 年報價：(約 )?(₱|US\$)([\d,]+)(?:–([\d,]+))?$/.exec(note || "");
  if (!m) return null;
  const num = (s) => Number(s.replace(/,/g, ""));
  const min = num(m[3]);
  return {est: !!m[1], symbol: m[2], currency: SYMBOL[m[2]], min, max: m[4] ? num(m[4]) : min};
}
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const range = (a, b) => fmt(a) + (Math.round(b) !== Math.round(a) ? "–" + fmt(b) : "");

function priceHTML(note, rates) {
  if (!note) return "";
  const p = parsePrice(note);
  if (!p) return `<span class="pill">${esc(note)}</span>`;   // 例如「已付」
  const rate = rates?.[p.currency];
  const twd = rate ? `<span class="twd">≈ NT$${range(p.min * rate, p.max * rate)}</span>` : "";
  return `<span class="pill price">${p.est ? "約 " : ""}${p.symbol}${range(p.min, p.max)} ${twd}</span>`;
}

const mapsUrl = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);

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
