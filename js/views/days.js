// views/days.js：「行程」分頁，每日行程時間軸＋在 App 裡編輯行程。
//
// 畫面由上到下：
//   日期列（可左右滑，點了切換天）→ 當天標題與摘要（右邊「編輯」）→ 紅色提醒 → 時間軸 → 其他注意事項
//
// 編輯模式（按「編輯」打開）：
//   - 「編輯這天」：改當天標題、摘要、提醒、注意事項
//   - 每個項目旁有 ↑ ↓ 調順序；點項目打開表單修改（也能移到別天、刪除）
//   - 最下面「＋ 新增行程」「依時間排序」「AI 整理」（見 ai-import.js）
// 自動的部分：
//   - 新增或改了時間（HH:MM）的項目，會自動插到當天正確的時間位置
//   - 填的地點名稱和「地點」裡已有的一樣 → 自動連結；沒有 → 自動新增一個地點（類型依類別判斷）
//
// 資料從哪來：
//   dayPlans       每天一筆：標題、摘要、提醒、注意事項
//   itineraryItems 每個行程項目一筆，用 date 對應到某一天，用 order 排順序
//   places         地點（自動連結、自動新增）
//
// 網址：#/trip/<id>/days/<日期>，例如 #/trip/cebu-bohol-2027/days/2027-02-10
//   沒有日期時：旅行期間跳到今天，其他時候顯示第一天

import {getByTrip, put, remove} from "../db.js";
import {esc, today, shortDate, daysBetween, parseDate, mapsUrl, extractLinks, isLong, linkLabel} from "../util.js";
import {svg} from "../icons.js";
import {parsePrice, formatPrice, priceShortHTML, priceDetailText} from "../price.js";
import {openAiDialog, timeSlot} from "../ai-import.js";

// ---- 類別 → 圖示、顏色、自動新增地點時的地點類型 ----
const CATEGORY = {
  "航班": {icon: "fly", color: "fly", place: "交通"},
  "交通": {icon: "car", color: "move", place: "交通"},
  "機車": {icon: "bike", color: "move", place: "交通"},
  "船": {icon: "boat", color: "move", place: "交通"},
  "潛水": {icon: "sea", color: "sea", place: "潛水店"},
  "景點": {icon: "see", color: "see", place: "景點"},
  "吃飯": {icon: "eat", color: "eat", place: "餐廳"},
  "住宿": {icon: "stay", color: "stay", place: "住宿"},
  "換錢": {icon: "money", color: "fly", place: "其他"}
};
const catOf = (name) => CATEGORY[name] || {icon: "dot", color: "move", place: "其他"};

let editMode = false;   // 切換日期、分頁時保留編輯狀態

// "08:30" 這種格式才算時間；「晚餐」「下午」不算，排序時保持原位
const isClock = (t) => /^\d{1,2}:\d{2}$/.test(t || "");

// ---- 一個行程項目（精簡顯示）----
// 平常只顯示：類別圖示、時間、標題、短說明，以及一排小按鈕（報價、地圖、連結）。
// 長說明、台幣換算、長備註收在「詳細」裡，點一下這筆才展開（有詳細的會在右邊顯示 ⋯）。
// 說明和備註裡的網址會被拿出來，變成顯示網站名稱的按鈕。
function itemHTML(item, rates, first, last) {
  const cat = catOf(item.category);
  const desc = extractLinks(item.desc);
  const isPrice = !!parsePrice(item.note);
  const note = isPrice ? {text: "", links: []} : extractLinks(item.note);
  const linkPill = (l) => `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">${svg("ext")}${esc(linkLabel(l))}</a>`;
  const actions = [
    priceShortHTML(item.note),
    item.mapQuery
      ? `<a class="pill icon-only" href="${mapsUrl(item.mapQuery)}" target="_blank" rel="noopener" aria-label="Google 地圖">${svg("pin")}</a>` : "",
    ...(item.links || []).map(linkPill),
    ...desc.links.filter((l) => !(item.links || []).some((x) => x.url === l.url)).map(linkPill),
    ...note.links.map(linkPill)
  ].join("");
  const detail = [
    isLong(desc.text) ? desc.text : "",
    isPrice ? priceDetailText(item.note, rates) : "",
    note.text && isLong(note.text) ? note.text : ""
  ].filter(Boolean);
  const more = detail.length > 0 && !editMode;
  return `
    <li class="stop${item.key ? " key" : ""}${editMode ? " editable" : ""}${more ? " has-more" : ""}" data-id="${esc(item.id)}" style="--c: var(--c-${cat.color})">
      <span class="stop-ico" title="${esc(item.category)}">${svg(cat.icon)}</span>
      <div class="stop-body">
        <div class="stop-row">
          <span class="stop-time">${esc(item.time)}</span>
          <span class="stop-title">${esc(item.title)}</span>
          ${item.key ? `<span class="badge">重點</span>` : ""}
        </div>
        ${desc.text && !isLong(desc.text) ? `<div class="stop-desc">${esc(desc.text)}</div>` : ""}
        ${actions && !editMode ? `<div class="stop-actions">${actions}</div>` : ""}
        ${more ? `<div class="stop-detail">${detail.map((d) => `<p>${esc(d)}</p>`).join("")}</div>` : ""}
      </div>
      ${more ? `<span class="more-dot" aria-hidden="true">⋯</span>` : ""}
      ${editMode ? `
        <div class="move">
          <button type="button" data-move="-1" aria-label="往上" ${first ? "disabled" : ""}>↑</button>
          <button type="button" data-move="1" aria-label="往下" ${last ? "disabled" : ""}>↓</button>
        </div>` : ""}
    </li>`;
}

// ---- 列出旅程的每一天 ----
function tripDates(trip) {
  const n = daysBetween(trip.startDate, trip.endDate);
  return Array.from({length: n + 1}, (_, i) => {
    const d = parseDate(trip.startDate);
    d.setDate(d.getDate() + i);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  });
}

// ---- 表單：一個行程項目 ----
function itemFormHTML(dates, places) {
  return `
    <dialog id="item-dialog" class="sheet">
      <form id="item-form" novalidate>
        <h2 id="item-title">新增行程</h2>
        <div class="field-row">
          <label class="field">時間<input name="time" autocomplete="off" placeholder="08:30 或 晚餐"></label>
          <label class="field">日期<select name="date">${dates.map((d) => `<option value="${d}">${shortDate(d)}</option>`).join("")}</select></label>
        </div>
        <div class="chips-choice" role="radiogroup" aria-label="類別">
          ${Object.entries(CATEGORY).map(([name, c]) => `
            <label style="--c: var(--c-${c.color})"><input type="radio" name="category" value="${name}">${svg(c.icon)}${name}</label>`).join("")}
        </div>
        <label class="field">標題<input name="title" autocomplete="off" placeholder="例如：OceanJet 宿霧 → Tagbilaran"></label>
        <label class="field">說明<input name="desc" autocomplete="off" placeholder="例如：約 2 小時，提早 60 分鐘到"></label>
        <label class="field">地點（Google 地圖搜尋用）
          <input name="place" list="place-names" autocomplete="off" placeholder="例如：Alona Beach Panglao">
          <datalist id="place-names">${places.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist>
        </label>
        <p class="hint" id="place-hint"></p>

        <div class="field">費用
          <div class="price-row">
            <select name="priceType" aria-label="費用種類">
              <option value="">沒有</option><option value="quote">報價</option><option value="paid">已付</option><option value="text">其他文字</option>
            </select>
            <select name="priceCur" aria-label="幣別"><option value="PHP">₱</option><option value="USD">US$</option><option value="TWD">NT$</option></select>
            <input name="priceMin" inputmode="decimal" placeholder="最低" aria-label="最低金額">
            <input name="priceMax" inputmode="decimal" placeholder="最高" aria-label="最高金額">
          </div>
          <label class="inline"><input type="checkbox" name="priceEst">大約</label>
          <input name="noteText" autocomplete="off" placeholder="例如：現場付" aria-label="費用文字">
        </div>

        <div class="field-row">
          <label class="field">連結名稱<input name="linkLabel" autocomplete="off" placeholder="官網"></label>
          <label class="field">連結網址<input name="linkUrl" inputmode="url" autocomplete="off" placeholder="https://"></label>
        </div>
        <label class="inline"><input type="checkbox" name="key">標成重點</label>
        <p class="form-error" id="item-error" hidden></p>
        <div class="form-actions">
          <button type="button" id="item-delete" class="danger" hidden>刪除</button>
          <button type="button" data-close>取消</button>
          <button type="submit" class="primary">儲存</button>
        </div>
      </form>
    </dialog>`;
}

// ---- 表單：這一天的標題、摘要、提醒、注意事項 ----
function dayFormHTML() {
  return `
    <dialog id="day-dialog" class="sheet">
      <form id="day-form" novalidate>
        <h2>編輯這天</h2>
        <label class="field">標題<input name="title" autocomplete="off"></label>
        <label class="field">摘要<input name="summary" autocomplete="off"></label>
        <label class="field">提醒（紅框）<textarea name="alert" rows="2"></textarea></label>
        <label class="field">其他注意事項（一行一則）<textarea name="notes" rows="5"></textarea></label>
        <div class="form-actions">
          <button type="button" data-close>取消</button>
          <button type="submit" class="primary">儲存</button>
        </div>
      </form>
    </dialog>`;
}

export async function renderDays(el, trip, wanted) {
  const [plans, items, places] = await Promise.all([
    getByTrip("dayPlans", trip.id),
    getByTrip("itineraryItems", trip.id),
    getByTrip("places", trip.id)
  ]);
  const dates = tripDates(trip);
  const date = dates.includes(wanted) ? wanted : (dates.includes(today()) ? today() : dates[0]);
  const plan = plans.find((p) => p.date === date) || null;
  const dayItems = (d) => items.filter((i) => i.date === d).sort((a, b) => a.order - b.order);
  const list = dayItems(date);
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/days/";
  const dayNo = dates.indexOf(date) + 1;

  el.innerHTML = `
    <nav class="day-strip" aria-label="選擇日期">
      ${dates.map((d) => {
        const [md, wd] = shortDate(d).split("（");
        return `<a href="${base}${d}" class="${d === date ? "active" : ""}" ${d === date ? 'aria-current="date"' : ""}>
          <span>${md}</span><small>${d === today() ? "今天" : wd.replace("）", "")}</small></a>`;
      }).join("")}
    </nav>

    <div class="day-head">
      <div class="day-head-row">
        <span class="day-date">${shortDate(date)}・第 ${dayNo} 天</span>
        ${editMode ? `<span class="edit-badge">編輯中</span>` : ""}
      </div>
      <h2>${esc(plan?.title || "（沒有標題）")}</h2>
      ${plan?.summary ? `<p>${esc(plan.summary)}</p>` : ""}
      ${editMode ? `<button type="button" id="edit-day" class="small">編輯這天的標題、提醒</button>` : ""}
    </div>

    ${plan?.alert ? `<div class="alert">${svg("warn")}<span>${esc(plan.alert)}</span></div>` : ""}

    ${list.length
      ? `<ol class="timeline">${list.map((i, n) => itemHTML(i, trip.rates, n === 0, n === list.length - 1)).join("")}</ol>`
      : `<p class="empty">這天還沒有行程</p>`}

    ${editMode ? `
      <div class="edit-actions">
        <button type="button" id="add-item">${svg("plus")}新增行程</button>
        <button type="button" id="sort-time">依時間排序</button>
      </div>
      <div class="edit-actions">
        <button type="button" id="ai-import" class="ai-btn">${svg("chat")}AI 整理（用 Claude 幫忙排）</button>
      </div>` : ""}

    ${plan?.notes?.length ? `
      <details class="day-notes" ${editMode ? "open" : ""}>
        <summary>其他注意事項（${plan.notes.length}）</summary>
        <ul>${plan.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      </details>` : ""}
    <!-- 右下角固定按鈕：＋ 進入編輯，✓ 完成 -->
    <button type="button" id="edit-toggle" class="fab round${editMode ? " done" : ""}"
      aria-label="${editMode ? "完成編輯" : "編輯行程"}">${editMode ? svg("check") : svg("plus")}</button>
    ${itemFormHTML(dates, places)}
    ${dayFormHTML()}`;

  el.querySelector(".day-strip .active")?.scrollIntoView({inline: "center", block: "nearest"});

  const rerender = () => renderDays(el, trip, date);
  const $ = (s) => el.querySelector(s);

  // 依序寫回 order（1, 2, 3…），只存有變的
  async function saveOrder(arr) {
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].order !== i + 1) Object.assign(arr[i], await put("itineraryItems", {...arr[i], order: i + 1}));
    }
  }

  // 把一個項目放進某天的正確位置：有時間（HH:MM）依時間插（規則見 ai-import.js 的 timeSlot）；沒時間就放最後
  function placeByTime(arr, item) {
    const rest = arr.filter((x) => x.id !== item.id);
    const at = isClock(item.time) ? timeSlot(rest, item.time) : rest.length;
    rest.splice(at, 0, item);
    return rest;
  }

  // 地點：名稱或搜尋文字和已有的地點一樣就連結；沒有就新增一個
  async function linkPlace(text, category) {
    if (!text) return {mapQuery: null, placeId: null};
    const t = text.trim().toLowerCase();
    let p = places.find((x) => x.name.toLowerCase() === t || (x.mapQuery || "").toLowerCase() === t);
    if (!p) {
      p = await put("places", {tripId: trip.id, name: text.trim(), type: catOf(category).place,
        mapQuery: text.trim(), contacts: [], links: [], note: null});
      places.push(p);
    }
    return {mapQuery: p.mapQuery || p.name, placeId: p.id};
  }

  // ---- 行程項目表單 ----
  const dialog = $("#item-dialog");
  const form = $("#item-form");
  const f = form.elements;
  let editing = null;

  function showPriceFields() {
    const t = f.priceType.value;
    for (const n of ["priceCur", "priceMin", "priceMax"]) f[n].hidden = t !== "quote";
    f.priceEst.closest("label").hidden = t !== "quote";
    f.noteText.hidden = t !== "text";
  }
  f.priceType.onchange = showPriceFields;

  function updatePlaceHint() {
    const v = f.place.value.trim().toLowerCase();
    const hit = places.find((x) => x.name.toLowerCase() === v || (x.mapQuery || "").toLowerCase() === v);
    $("#place-hint").textContent = !v ? "" : hit ? `會連到地點「${hit.name}」` : "會自動新增到「地點」";
  }
  f.place.oninput = updatePlaceHint;

  function openItem(item) {
    editing = item || null;
    form.reset();
    $("#item-title").textContent = item ? "修改行程" : "新增行程";
    f.date.value = item?.date || date;
    f.time.value = item?.time || "";
    f.title.value = item?.title || "";
    f.desc.value = item?.desc || "";
    const pl = item?.placeId && places.find((p) => p.id === item.placeId);
    f.place.value = pl ? pl.name : item?.mapQuery || "";
    const cat = form.querySelector(`input[name="category"][value="${item?.category || "景點"}"]`);
    if (cat) cat.checked = true;
    // 費用：拆回表單欄位
    const p = parsePrice(item?.note);
    if (p) {
      f.priceType.value = "quote";
      f.priceCur.value = p.currency;
      f.priceMin.value = p.min;
      f.priceMax.value = p.max !== p.min ? p.max : "";
      f.priceEst.checked = p.est;
    } else if (item?.note === "已付") {
      f.priceType.value = "paid";
    } else if (item?.note) {
      f.priceType.value = "text";
      f.noteText.value = item.note;
    }
    const link = item?.links?.[0];
    f.linkLabel.value = link?.label || "";
    f.linkUrl.value = link?.url || "";
    f.key.checked = !!item?.key;
    $("#item-delete").hidden = !item;
    $("#item-error").hidden = true;
    showPriceFields();
    updatePlaceHint();
    dialog.showModal();
    if (!item) f.time.focus();
  }

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fail = (m) => { $("#item-error").textContent = m; $("#item-error").hidden = false; };
    const title = f.title.value.trim();
    const category = form.querySelector('input[name="category"]:checked')?.value;
    if (!title) return fail("請輸入標題");
    if (!category) return fail("請選類別");
    let note = null;
    if (f.priceType.value === "quote") {
      const min = Number(f.priceMin.value.replace(/,/g, ""));
      const max = f.priceMax.value ? Number(f.priceMax.value.replace(/,/g, "")) : min;
      if (!(min > 0) || !(max >= min)) return fail("報價請填數字，最高要大於等於最低");
      note = formatPrice({currency: f.priceCur.value, min, max, est: f.priceEst.checked});
    } else if (f.priceType.value === "paid") {
      note = "已付";
    } else if (f.priceType.value === "text") {
      note = f.noteText.value.trim() || null;
    }
    let url = f.linkUrl.value.trim();
    if (url && !/^https?:\/\//.test(url)) url = "https://" + url;
    const links = [...(editing?.links || [])];
    if (url) links[0] = {label: f.linkLabel.value.trim() || "連結", url};
    else links.shift();

    const loc = await linkPlace(f.place.value, category);
    const newDate = f.date.value;
    const saved = await put("itineraryItems", {
      ...(editing || {}),
      tripId: trip.id, date: newDate, order: editing?.order ?? 999,
      time: f.time.value.trim() || "—", category, title,
      desc: f.desc.value.trim() || null, ...loc, links: links.filter(Boolean),
      key: f.key.checked, note
    });
    // 自動排位置：新增的、改了時間或換了日期的，依時間插進去
    const timeChanged = !editing || editing.time !== saved.time || editing.date !== newDate;
    const others = items.filter((x) => x.date === newDate && x.id !== saved.id).sort((a, b) => a.order - b.order);
    const arr = timeChanged ? placeByTime(others, saved) : [...others, saved].sort((a, b) => a.order - b.order);
    await saveOrder(arr);
    if (editing && editing.date !== newDate) await saveOrder(dayItems(editing.date).filter((x) => x.id !== saved.id));
    dialog.close();
    if (newDate !== date) location.hash = base + newDate;
    else rerender();
  };

  $("#item-delete").onclick = async () => {
    if (!editing || !confirm(`刪除「${editing.title}」？`)) return;
    await remove("itineraryItems", editing.id);
    await saveOrder(list.filter((x) => x.id !== editing.id));
    dialog.close();
    rerender();
  };

  // ---- 這一天的表單 ----
  const dayDialog = $("#day-dialog");
  const dayForm = $("#day-form");
  dayForm.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = dayForm.elements;
    await put("dayPlans", {
      ...(plan || {id: `${trip.id}-day-${date}`, tripId: trip.id, date}),
      title: d.title.value.trim() || null,
      summary: d.summary.value.trim() || null,
      alert: d.alert.value.trim() || null,
      notes: d.notes.value.split("\n").map((s) => s.trim()).filter(Boolean)
    });
    dayDialog.close();
    rerender();
  };

  // ---- 點擊 ----
  el.onclick = async (ev) => {
    const t = ev.target;
    if (t.closest("[data-close]")) return t.closest("dialog").close();
    if (t.closest("#edit-toggle")) { editMode = !editMode; return rerender(); }
    if (!editMode) {
      // 一般模式：點一筆行程展開／收起詳細（點到按鈕、連結時不算）
      const st = t.closest(".stop.has-more");
      if (st && !t.closest("a, button")) st.classList.toggle("open");
      return;
    }
    if (t.closest("#add-item")) return openItem();
    if (t.closest("#ai-import")) return openAiDialog(trip, () => rerender());
    if (t.closest("#edit-day")) {
      const d = dayForm.elements;
      d.title.value = plan?.title || "";
      d.summary.value = plan?.summary || "";
      d.alert.value = plan?.alert || "";
      d.notes.value = (plan?.notes || []).join("\n");
      return dayDialog.showModal();
    }
    if (t.closest("#sort-time")) {
      // 有時間的依時間排，沒時間的（晚餐、下午）跟在它前一個項目後面
      let arr = [];
      for (const it of list) arr = isClock(it.time) ? placeByTime(arr, it) : [...arr, it];
      await saveOrder(arr);
      return rerender();
    }
    const mv = t.closest("[data-move]");
    if (mv) {
      const id = mv.closest(".stop").dataset.id;
      const i = list.findIndex((x) => x.id === id);
      const j = i + Number(mv.dataset.move);
      if (j < 0 || j >= list.length) return;
      const arr = [...list];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      await saveOrder(arr);
      return rerender();
    }
    const stop = t.closest(".stop.editable");
    if (stop) openItem(items.find((x) => x.id === stop.dataset.id));
  };
}
