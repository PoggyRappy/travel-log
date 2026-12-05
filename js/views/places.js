// views/places.js：「地圖」分頁（原本的「地點」），OpenStreetMap 路線地圖＋地點清單。
//
// 畫面由上到下：
//   日期列：全部／2/9…2/14
//   地圖：
//     「全部」→ 所有有座標的地點，顏色依類型
//     某一天 → 當天行程依順序編號，用線連起來；下方「用 Google 地圖導航這天路線」
//   清單：
//     「全部」→ 依類型分組的地點卡片
//     某一天 → 當天會去的地點，依行程順序
//   每張卡片：地址、Google 地圖、官網、電話／WhatsApp、報價、備註；點「在地圖上看」會移到那個點；
//   「編輯」可以補地址、座標（貼上 Google 地圖的「緯度, 經度」）、官網、電話。
//
// 地圖程式用 Leaflet（開源，從 unpkg 載入，有 SRI 檢查碼確保檔案沒被改過），底圖用 OpenStreetMap。
// 沒有網路時地圖顯示不出來，清單照常可以用。
//
// 資料從哪來：places（lat、lng、address…）、itineraryItems（用 placeId 對應地點、order 排順序）
// 網址：#/trip/<id>/places 全部；#/trip/<id>/places/2027-02-10 某一天

import {getByTrip, put} from "../db.js";
import {esc, shortDate, mapsUrl, today, daysBetween, parseDate, extractLinks, isLong, linkLabel} from "../util.js";
import {svg} from "../icons.js";
import {parsePrice, priceShortHTML, priceDetailText} from "../price.js";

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

// ---- Leaflet 載入（只載一次）----
const LEAFLET = {
  css: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  cssHash: "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=",
  js: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  jsHash: "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
};
let leafletPromise = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    const css = Object.assign(document.createElement("link"), {rel: "stylesheet", href: LEAFLET.css, integrity: LEAFLET.cssHash, crossOrigin: ""});
    const js = Object.assign(document.createElement("script"), {src: LEAFLET.js, integrity: LEAFLET.jsHash, crossOrigin: ""});
    js.onload = () => resolve(window.L);
    js.onerror = () => { leafletPromise = null; reject(new Error("地圖程式載入失敗")); };
    document.head.append(css, js);
  });
  return leafletPromise;
}
let currentMap = null;   // 換畫面時把舊地圖清掉

// ---- 聯絡方式 → 按鈕 ----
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

// ---- 備註拆解：報價、訊息範本、其他文字 ----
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

const hasGeo = (p) => typeof p.lat === "number" && typeof p.lng === "number";
// Google 地圖：有地址就用「名稱＋地址」搜尋比較準，否則用原本的搜尋文字
const gmapsQuery = (p) => p.mapQuery || p.name;

// ---- 一張地點卡片（no：當天第幾站）----
// 平常只顯示：圖示（或站號）、名稱、會去的日期、一行地址，以及一排小按鈕。
// 備註、聯絡方式的號碼、訊息範本收在「詳細」裡，點卡片才展開（有詳細的右邊會顯示 ⋯）。
// 備註裡的網址會被拿出來，變成顯示網站名稱的按鈕。
function cardHTML(place, days, trip, no) {
  const t = typeOf(place.type);
  const note = splitNote(place.note);
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/places/";
  // 備註每一行的網址都抽出來
  const noteLinks = [];
  const noteLines = note.lines.map((l) => {
    const x = extractLinks(l);
    for (const k of x.links) if (!noteLinks.some((n) => n.url === k.url)) noteLinks.push(k);
    return x.text;
  }).filter(Boolean);
  const allLinks = [...(place.links || [])];
  for (const k of noteLinks) if (!allLinks.some((l) => l.url === k.url)) allLinks.push(k);

  const buttons = [
    note.price ? priceShortHTML(note.price) : "",
    `<a class="pill" href="${mapsUrl(gmapsQuery(place))}" target="_blank" rel="noopener">${svg("pin")}地圖</a>`,
    hasGeo(place) ? `<button type="button" class="pill icon-only" data-focus="${esc(place.id)}" aria-label="在上面的地圖顯示">${svg("see")}</button>` : "",
    ...allLinks.map((l) =>
      `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">${svg("ext")}${esc(linkLabel(l))}</a>`),
    ...(place.contacts || []).map((c) => {
      const l = contactLink(c);
      return l ? `<a class="pill icon-only" href="${esc(l.href)}" ${l.href.startsWith("http") ? 'target="_blank" rel="noopener"' : ""} aria-label="${esc(l.label)}">${svg(l.icon)}</a>` : "";
    })
  ].join("");
  const contacts = (place.contacts || []).map((c) => `
    <div class="contact">
      <span><span class="muted">${esc(c.type)}</span> ${esc(c.value)}</span>
      <button type="button" class="copy" data-copy="${esc(c.value)}">複製</button>
    </div>`).join("");
  const detail = [
    place.address && isLong(place.address) ? `<p>${esc(place.address)}</p>` : "",
    note.price ? `<p>${esc(priceDetailText(note.price, trip.rates))}</p>` : "",
    ...noteLines.map((l) => `<p class="${l.startsWith("（需確認）") ? "check" : ""}">${esc(l)}</p>`),
    contacts,
    ...note.templates.map((tp) => `
      <details class="template">
        <summary>訊息範本：${esc(tp.title)}</summary>
        <button type="button" class="copy" data-copy="${esc(tp.body)}">複製全文</button>
        <pre>${esc(tp.body)}</pre>
      </details>`)
  ].filter(Boolean).join("");

  return `
    <article class="place${detail ? " has-more" : ""}" data-id="${esc(place.id)}" style="--c: var(--c-${t.color})">
      <div class="place-head">
        <span class="stop-ico">${no ? `<b class="stop-no">${no}</b>` : svg(t.icon)}</span>
        <div class="place-title">
          <h3>${esc(place.name)}</h3>
          ${place.address ? `<div class="place-addr one-line">${esc(place.address)}</div>`
            : `<div class="place-addr muted">${hasGeo(place) ? "" : "沒有座標・"}還沒有地址</div>`}
          ${days.length ? `<div class="place-days">${days.map((d) => `<a href="${base}${d}">${shortDate(d)}</a>`).join("")}</div>` : ""}
        </div>
        ${detail ? `<span class="more-dot" aria-hidden="true">⋯</span>` : ""}
        <button type="button" class="small" data-edit="${esc(place.id)}">編輯</button>
      </div>
      <div class="stop-actions">${buttons}</div>
      ${detail ? `<div class="place-detail">${detail}</div>` : ""}
    </article>`;
}

// ---- 編輯地點表單 ----
function editFormHTML() {
  return `
    <dialog id="place-dialog" class="sheet">
      <form id="place-form" novalidate>
        <h2>編輯地點</h2>
        <label class="field">名稱<input name="name" autocomplete="off"></label>
        <label class="field">類型<select name="type">${TYPES.map((t) => `<option>${t.name}</option>`).join("")}</select></label>
        <label class="field">地址<input name="address" autocomplete="off"></label>
        <label class="field">座標（在 Google 地圖長按地點，複製「緯度, 經度」貼上）
          <input name="geo" autocomplete="off" inputmode="decimal" placeholder="9.5484, 123.7734"></label>
        <label class="field">Google 地圖搜尋文字<input name="mapQuery" autocomplete="off"></label>
        <label class="field">官網<input name="website" inputmode="url" autocomplete="off" placeholder="https://"></label>
        <label class="field">電話<input name="phone" inputmode="tel" autocomplete="off" placeholder="+63 …"></label>
        <p class="form-error" id="place-error" hidden></p>
        <div class="form-actions">
          <button type="button" data-close>取消</button>
          <button type="submit" class="primary">儲存</button>
        </div>
      </form>
    </dialog>`;
}

function tripDates(trip) {
  const n = daysBetween(trip.startDate, trip.endDate);
  return Array.from({length: n + 1}, (_, i) => {
    const d = parseDate(trip.startDate);
    d.setDate(d.getDate() + i);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  });
}

// Google 地圖導航連結：起點、終點、中間最多 9 個停靠點（Google 地圖 App 的上限）
function directionsUrl(stops) {
  const q = (p) => gmapsQuery(p);
  const params = new URLSearchParams({api: "1", origin: q(stops[0]), destination: q(stops[stops.length - 1]), travelmode: "driving"});
  const mid = stops.slice(1, -1).slice(0, 9).map(q);
  if (mid.length) params.set("waypoints", mid.join("|"));
  return "https://www.google.com/maps/dir/?" + params.toString();
}

export async function renderPlaces(el, trip, wanted) {
  const [places, items] = await Promise.all([
    getByTrip("places", trip.id),
    getByTrip("itineraryItems", trip.id)
  ]);
  const byId = new Map(places.map((p) => [p.id, p]));
  const dates = tripDates(trip);
  const day = dates.includes(wanted) ? wanted : null;   // null = 全部
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/places";

  // 每個地點出現在哪幾天
  const daysOf = {};
  for (const i of items) if (i.placeId) (daysOf[i.placeId] ||= new Set()).add(i.date);
  const daysList = (p) => [...(daysOf[p.id] || [])].sort();

  // 當天的停靠點：依行程順序，連續重複的地點只算一次
  let stops = [];
  if (day) {
    for (const it of items.filter((x) => x.date === day).sort((a, b) => a.order - b.order)) {
      const p = it.placeId && byId.get(it.placeId);
      if (p && stops[stops.length - 1] !== p) stops.push(p);
    }
  }
  const shown = day ? stops : places;
  const noGeo = shown.filter((p) => !hasGeo(p));

  el.innerHTML = `
    <nav class="day-strip" aria-label="選擇日期">
      <a href="${base}" class="${day ? "" : "active"}"><span>全部</span><small>${places.length}</small></a>
      ${dates.map((d) => {
        const [md, wd] = shortDate(d).split("（");
        return `<a href="${base}/${d}" class="${d === day ? "active" : ""}"><span>${md}</span><small>${d === today() ? "今天" : wd.replace("）", "")}</small></a>`;
      }).join("")}
    </nav>

    <div class="map-wrap">
      <div id="map" class="map" role="region" aria-label="地圖"></div>
      <p class="map-msg" id="map-msg">地圖載入中…</p>
    </div>
    ${day && stops.length >= 2 ? `
      <a class="nav-btn" href="${esc(directionsUrl(stops))}" target="_blank" rel="noopener">${svg("pin")}用 Google 地圖導航這天路線（${stops.length} 站）</a>
      ${stops.length > 11 ? `<p class="hint">Google 地圖最多 9 個中途點，第 11 站以後不會出現在導航裡。</p>` : ""}` : ""}
    ${noGeo.length ? `<p class="hint">${noGeo.map((p) => esc(p.name)).join("、")} 沒有座標，地圖上不會出現，按「編輯」可以補。</p>` : ""}

    ${day
      ? (stops.length ? stops.map((p, i) => cardHTML(p, daysList(p), trip, i + 1)).join("") : `<p class="empty">這天的行程沒有連結到地點</p>`)
      : TYPES.filter((t) => places.some((p) => typeOf(p.type) === t)).map((t) => `
          <section class="place-group">
            <h2>${t.name}</h2>
            ${places.filter((p) => typeOf(p.type) === t)
              .map((p) => ({p, d: daysList(p)}))
              .sort((a, b) => (a.d[0] || "9").localeCompare(b.d[0] || "9") || a.p.name.localeCompare(b.p.name, "zh-Hant"))
              .map(({p, d}) => cardHTML(p, d, trip)).join("")}
          </section>`).join("")}
    ${editFormHTML()}`;

  el.querySelector(".day-strip .active")?.scrollIntoView({inline: "center", block: "nearest"});

  // ---- 地圖 ----
  const markers = new Map();
  const mapEl = el.querySelector("#map");
  const msg = el.querySelector("#map-msg");
  if (currentMap) { currentMap.remove(); currentMap = null; }
  const geoShown = shown.filter(hasGeo);
  if (!geoShown.length) {
    msg.textContent = day ? "這天沒有可以畫在地圖上的地點" : "還沒有地點有座標";
    mapEl.hidden = true;
  } else {
    loadLeaflet().then((L) => {
      if (!mapEl.isConnected) return;
      msg.hidden = true;
      const map = currentMap = L.map(mapEl, {zoomControl: true, attributionControl: true});
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
      const color = (p) => getComputedStyle(document.documentElement).getPropertyValue("--c-" + typeOf(p.type).color).trim() || "#0b6f78";
      const icon = (p, label) => L.divIcon({
        className: "map-pin",
        html: `<span style="background:${color(p)}">${label}</span>`,
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14]
      });
      const popup = (p) => `<b>${esc(p.name)}</b>${p.address ? `<br><small>${esc(p.address)}</small>` : ""}
        <br><a href="${mapsUrl(gmapsQuery(p))}" target="_blank" rel="noopener">Google 地圖</a>
        ${(p.links || []).slice(0, 1).map((l) => `・<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}`;

      if (day) {
        // 當天：依順序編號，用線連起來（沒有座標的站跳過）
        const pts = [];
        stops.forEach((p, i) => {
          if (!hasGeo(p)) return;
          pts.push([p.lat, p.lng]);
          markers.set(p.id, L.marker([p.lat, p.lng], {icon: icon(p, i + 1)}).addTo(map).bindPopup(popup(p)));
        });
        if (pts.length >= 2) L.polyline(pts, {color: "#0b6f78", weight: 4, opacity: 0.75, dashArray: "8 8"}).addTo(map);
      } else {
        // 全部：小圓點，顏色依類型
        for (const p of geoShown) {
          markers.set(p.id, L.marker([p.lat, p.lng], {icon: icon(p, "")}).addTo(map).bindPopup(popup(p)));
        }
      }
      const bounds = L.latLngBounds(geoShown.map((p) => [p.lat, p.lng]));
      if (geoShown.length === 1) map.setView(bounds.getCenter(), 15);
      else map.fitBounds(bounds, {padding: [28, 28], maxZoom: 15});
    }).catch(() => {
      msg.textContent = "沒有網路或地圖載入失敗，下面的清單還是可以用";
      mapEl.hidden = true;
    });
  }

  // ---- 編輯地點 ----
  const dialog = el.querySelector("#place-dialog");
  const form = el.querySelector("#place-form");
  const f = form.elements;
  let editing = null;
  function openEdit(p) {
    editing = p;
    f.name.value = p.name || "";
    f.type.value = typeOf(p.type).name;
    f.address.value = p.address || "";
    f.geo.value = hasGeo(p) ? `${p.lat}, ${p.lng}` : "";
    f.mapQuery.value = p.mapQuery || "";
    f.website.value = (p.links || []).find((l) => l.label === "官網")?.url || "";
    f.phone.value = (p.contacts || []).find((c) => c.type === "電話")?.value || "";
    el.querySelector("#place-error").hidden = true;
    dialog.showModal();
  }
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fail = (m) => { const e = el.querySelector("#place-error"); e.textContent = m; e.hidden = false; };
    const name = f.name.value.trim();
    if (!name) return fail("請輸入名稱");
    let lat = null, lng = null;
    if (f.geo.value.trim()) {
      const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(f.geo.value);
      if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return fail("座標格式：緯度, 經度，例如 9.5484, 123.7734");
      [lat, lng] = [+m[1], +m[2]];
    }
    let site = f.website.value.trim();
    if (site && !/^https?:\/\//.test(site)) site = "https://" + site;
    const links = (editing.links || []).filter((l) => l.label !== "官網");
    if (site) links.unshift({label: "官網", url: site});
    const contacts = (editing.contacts || []).filter((c) => c.type !== "電話");
    if (f.phone.value.trim()) contacts.push({type: "電話", value: f.phone.value.trim()});
    await put("places", {
      ...editing, name, type: f.type.value, address: f.address.value.trim() || null,
      lat, lng, mapQuery: f.mapQuery.value.trim() || name, links, contacts
    });
    dialog.close();
    renderPlaces(el, trip, wanted);
  };

  // ---- 點擊：編輯、在地圖上看、複製、關閉表單 ----
  el.onclick = async (ev) => {
    const t = ev.target;
    if (t.closest("[data-close]")) return t.closest("dialog").close();
    const ed = t.closest("[data-edit]");
    if (ed) return openEdit(byId.get(ed.dataset.edit));
    const fo = t.closest("[data-focus]");
    if (fo) {
      const m = markers.get(fo.dataset.focus);
      if (m && currentMap) {
        mapEl.scrollIntoView({behavior: "smooth", block: "center"});
        currentMap.setView(m.getLatLng(), Math.max(currentMap.getZoom(), 15));
        m.openPopup();
      }
      return;
    }
    const btn = t.closest("button.copy");
    if (!btn) {
      // 點卡片展開／收起詳細（點到按鈕、連結、日期、訊息範本時不算）
      const card = t.closest(".place.has-more");
      if (card && !t.closest("a, button, details, input")) card.classList.toggle("open");
      return;
    }
    if (btn) {
      const old = btn.textContent;
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = "已複製";
      } catch {
        btn.textContent = "請長按選取";
      }
      setTimeout(() => (btn.textContent = old), 1500);
    }
  };
}
