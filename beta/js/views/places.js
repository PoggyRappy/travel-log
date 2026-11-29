// views/places.js：「地點」分頁，這趟旅行的住宿、餐廳、潛水店、景點、交通。
//
// 畫面由上到下：
//   類型篩選列（全部／住宿／餐廳…，只列出有資料的類型）→ 依類型分組的地點卡片
//
// 每張卡片：
//   名稱、類型圖示、「哪幾天會去」（點了跳到那天的行程）
//   按鈕：地圖、撥電話、WhatsApp、Email、Instagram、Facebook、官網等連結
//   備註：報價會換算台幣；潛水店的「訊息範本」可以一鍵複製
//
// 資料從哪來：
//   places          地點本身
//   itineraryItems  用 placeId 找出這個地點出現在哪幾天
//
// 網址：#/trip/<id>/places/<類型>，例如 #/trip/cebu-bohol-2027/places/餐廳；沒有類型就是「全部」

import {getByTrip} from "../db.js";
import {esc, shortDate, mapsUrl} from "../util.js";
import {svg} from "../icons.js";
import {parsePrice, priceHTML} from "../price.js";

// 類型的顯示順序、圖示、顏色（顏色對應 app.css 的 --c-xxx）
const TYPES = [
  {name: "住宿", icon: "stay", color: "stay"},
  {name: "潛水店", icon: "sea", color: "sea"},
  {name: "餐廳", icon: "eat", color: "eat"},
  {name: "景點", icon: "see", color: "see"},
  {name: "交通", icon: "car", color: "move"},
  {name: "其他", icon: "money", color: "fly"}
];
const typeOf = (name) => TYPES.find((t) => t.name === name) || TYPES[TYPES.length - 1];

// ---- 聯絡方式 → 按鈕 ----
// 電話號碼只留數字和 +，WhatsApp 連結只要數字
const digits = (s) => s.replace(/[^\d+]/g, "");
function contactLink(c) {
  const v = c.value.trim();
  switch (c.type) {
    case "電話": return {href: "tel:" + digits(v), icon: "phone", label: "撥打"};
    case "WhatsApp": return {href: "https://wa.me/" + digits(v).replace("+", ""), icon: "chat", label: "WhatsApp"};
    case "Email": return {href: "mailto:" + v, icon: "mail", label: "Email"};
    case "Instagram": return {href: "https://instagram.com/" + v.replace(/^@/, ""), icon: "ext", label: "Instagram"};
    case "Facebook": return {href: /^https?:/.test(v) ? v : "https://" + v, icon: "ext", label: "Facebook"};
    default: return null;
  }
}

// ---- 備註拆解 ----
// 備註一行一段。這裡把它分成三種：
//   報價（「2026 年報價：…」）→ 換算台幣的標籤
//   訊息範本（「訊息範本（自潛）：」之後到下一個「（需確認）」或結尾）→ 可展開、可複製
//   其他文字 → 照原文顯示；「（需確認）」開頭的用醒目顏色
function splitNote(note) {
  const out = {price: null, templates: [], lines: []};
  if (!note) return out;
  const tpl = /訊息範本（(.+?)）：\n([\s\S]*?)(?=\n（需確認）|$)/g;
  const rest = note.replace(tpl, (_, title, body) => {
    out.templates.push({title, body: body.trim()});
    return "";
  });
  for (const line of rest.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (!out.price && parsePrice(line)) out.price = line;
    else out.lines.push(line);
  }
  return out;
}

// ---- 一張地點卡片 ----
function cardHTML(place, days, trip) {
  const t = typeOf(place.type);
  const note = splitNote(place.note);
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/days/";

  const buttons = [
    note.price ? priceHTML(note.price, trip.rates) : "",
    place.mapQuery
      ? `<a class="pill" href="${mapsUrl(place.mapQuery)}" target="_blank" rel="noopener">${svg("pin")}地圖</a>` : "",
    ...(place.contacts || []).map((c) => {
      const l = contactLink(c);
      return l ? `<a class="pill" href="${esc(l.href)}" ${l.href.startsWith("http") ? 'target="_blank" rel="noopener"' : ""}>${svg(l.icon)}${esc(l.label)}</a>` : "";
    }),
    ...(place.links || []).map((l) =>
      `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">${svg("ext")}${esc(l.label)}</a>`)
  ].join("");

  // 聯絡方式的原始文字，旁邊附「複製」（號碼要貼到別的 App 時用）
  const contacts = (place.contacts || []).map((c) => `
    <div class="contact">
      <span><span class="muted">${esc(c.type)}</span> ${esc(c.value)}</span>
      <button type="button" class="copy" data-copy="${esc(c.value)}">複製</button>
    </div>`).join("");

  return `
    <article class="place" style="--c: var(--c-${t.color})">
      <div class="place-head">
        <span class="stop-ico">${svg(t.icon)}</span>
        <div class="place-title">
          <h3>${esc(place.name)}</h3>
          ${days.length ? `<div class="place-days">${days.map((d) =>
            `<a href="${base}${d}">${shortDate(d)}</a>`).join("")}</div>` : ""}
        </div>
      </div>
      ${buttons ? `<div class="stop-actions">${buttons}</div>` : ""}
      ${note.lines.length ? `<div class="place-note">${note.lines.map((l) =>
        `<p class="${l.startsWith("（需確認）") ? "check" : ""}">${esc(l)}</p>`).join("")}</div>` : ""}
      ${contacts}
      ${note.templates.map((tp) => `
        <details class="template">
          <summary>訊息範本：${esc(tp.title)}</summary>
          <button type="button" class="copy" data-copy="${esc(tp.body)}">複製全文</button>
          <pre>${esc(tp.body)}</pre>
        </details>`).join("")}
    </article>`;
}

export async function renderPlaces(el, trip, wanted) {
  const [places, items] = await Promise.all([
    getByTrip("places", trip.id),
    getByTrip("itineraryItems", trip.id)
  ]);

  // 每個地點出現在哪幾天（不重複、依日期排）
  const daysOf = {};
  for (const i of items) {
    if (!i.placeId) continue;
    (daysOf[i.placeId] ||= new Set()).add(i.date);
  }

  const present = TYPES.filter((t) => places.some((p) => typeOf(p.type) === t));
  const filter = present.find((t) => t.name === decodeURIComponent(wanted || "")) || null;
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/places";
  const shown = filter ? [filter] : present;

  el.innerHTML = `
    <nav class="day-strip chips" aria-label="篩選類型">
      <a href="${base}" class="${filter ? "" : "active"}">全部<small>${places.length}</small></a>
      ${present.map((t) => {
        const n = places.filter((p) => typeOf(p.type) === t).length;
        return `<a href="${base}/${encodeURIComponent(t.name)}" class="${t === filter ? "active" : ""}">${t.name}<small>${n}</small></a>`;
      }).join("")}
    </nav>

    ${places.length ? shown.map((t) => `
      <section class="place-group">
        <h2>${t.name}</h2>
        ${places.filter((p) => typeOf(p.type) === t)
          .map((p) => ({p, days: [...(daysOf[p.id] || [])].sort()}))
          // 依第一次去的日期排；行程裡沒用到的地點排最後，再依名稱排
          .sort((a, b) => (a.days[0] || "9").localeCompare(b.days[0] || "9") || a.p.name.localeCompare(b.p.name, "zh-Hant"))
          .map(({p, days}) => cardHTML(p, days, trip)).join("")}
      </section>`).join("") : `<p class="empty">還沒有地點</p>`}`;

  // 「複製」按鈕：複製成功顯示「已複製」；瀏覽器不允許時請使用者長按選取
  el.addEventListener("click", async (e) => {
    const btn = e.target.closest("button.copy");
    if (!btn) return;
    const old = btn.textContent;
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = "已複製";
    } catch {
      btn.textContent = "請長按選取";
    }
    setTimeout(() => (btn.textContent = old), 1500);
  });
}
