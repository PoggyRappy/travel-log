// ai-import.js：「AI 整理」——用手機上的 Claude 聊天幫忙排行程，再把結果貼回 App。
//
// 流程：
//   1. 「複製給 Claude 的指令」：把目前的行程（每天去哪、地點 id）、資料格式、規則整理成一段文字
//   2. 你到 Claude App 貼上這段指令，再附上截圖、連結或想法；Claude 回一段 JSON
//   3. 把 JSON 貼回來 →「預覽」列出每一筆（可以編輯、略過、另外加一筆行程）→「確認匯入」才寫進資料庫
//
// 匯入時的保護：
//   - 只接受行程項目、地點、每日標題提醒、清單；不會刪資料、不動記帳和旅程設定
//   - tripId 一律改成這趟旅行；沒有 id 的自動產生
//   - Claude 新增的地點如果和已有的同名，改用已有的那個（不會重複）
//   - 新行程沒給順序時，依時間插到當天正確的位置
//   - 日期不在旅程範圍內、找不到地點 id 的，預覽時會列出警告

import {getByTrip, put} from "./db.js";
import {esc, shortDate, daysBetween, addDays} from "./util.js";

const CATEGORIES = ["航班", "交通", "機車", "船", "潛水", "景點", "吃飯", "住宿", "換錢"];
const PLACE_TYPES = ["住宿", "餐廳", "潛水店", "景點", "交通", "其他"];
const isClock = (t) => /^\d{1,2}:\d{2}$/.test(t || "");
const clockKey = (t) => t.padStart(5, "0");

// 依時間找插入位置：插在第一個比它晚的時間前面；沒有更晚的，就插在最後一個比它早的時間後面
// （這樣 12:30 會排在 12:00 後面，而不是排到「下午」「晚上」這種文字時間的後面）
export function timeSlot(day, time) {
  const later = day.findIndex((x) => isClock(x.time) && clockKey(x.time) > clockKey(time));
  if (later >= 0) return later;
  let last = -1;
  day.forEach((x, i) => { if (isClock(x.time)) last = i; });
  return last >= 0 ? last + 1 : day.length;
}

// ---- 1. 產生給 Claude 的指令 ----
export async function buildPrompt(trip) {
  const [plans, items, places] = await Promise.all([
    getByTrip("dayPlans", trip.id), getByTrip("itineraryItems", trip.id), getByTrip("places", trip.id)
  ]);
  const placeName = new Map(places.map((p) => [p.id, p.name]));
  const n = daysBetween(trip.startDate, trip.endDate);
  const days = Array.from({length: n + 1}, (_, i) => addDays(trip.startDate, i)).map((d) => {
    const plan = plans.find((p) => p.date === d);
    const list = items.filter((x) => x.date === d).sort((a, b) => a.order - b.order);
    return `${d}（${plan?.title || "沒有標題"}）\n` + (list.length
      ? list.map((x) => `  - [${x.id}] order ${x.order}｜${x.time}｜${x.category}｜${x.title}` +
          (x.placeId ? `｜地點 ${x.placeId}（${placeName.get(x.placeId) || "?"}）` : "")).join("\n")
      : "  （還沒有行程）");
  }).join("\n");
  const placeList = places.map((p) =>
    `- [${p.id}] ${p.name}｜${p.type}｜${p.lat != null ? `${p.lat}, ${p.lng}` : "沒有座標"}｜${p.address || "沒有地址"}`).join("\n");

  return `你是我的旅行規劃助理。請把我在最後提供的資訊（文字、截圖、連結）整合進我的旅行 App 行程，最後只回傳一段 JSON。

<旅程>
名稱：${trip.name}
地區：${trip.region || ""}
日期：${trip.startDate} 到 ${trip.endDate}
tripId：${trip.id}
匯率：${Object.entries(trip.rates || {}).map(([c, r]) => `1 ${c} = ${r} TWD`).join("、")}
</旅程>

<目前行程>
${days}
</目前行程>

<已有地點>
${placeList || "（沒有）"}
</已有地點>

<步驟>
1. 從我提供的資訊找出要加入的店家、景點或活動。截圖裡的文字要仔細讀；影片連結如果看不到內容，就用標題和說明欄。
2. 上網查每個地點的正式名稱、地址、座標、營業時間、價格、官網。查不到的欄位填 null，不要猜。
3. 依照目前行程的地點位置、時間空檔、營業時間，決定放在哪一天、幾點最順，並在 desc 說明理由（例如：離 Alona Beach 步行 5 分鐘，這天中午有空）。
4. 只輸出 JSON，放在一個 \`\`\`json 程式碼區塊裡，前後可以有一兩句說明。
</步驟>

<JSON 格式>
{
  "format": "travel-log/v1",
  "itineraryItems": [
    {"id": "新項目用 ${trip.id}-ai-英文短名；修改舊項目沿用它的 id", "tripId": "${trip.id}",
     "date": "YYYY-MM-DD", "time": "HH:MM 或「晚餐」「下午」", "category": "${CATEGORIES.join("／")} 其中一個",
     "title": "標題", "desc": "說明（含放這天的理由）或 null", "mapQuery": "Google 地圖搜尋文字",
     "placeId": "地點 id（已有地點用上面的 id，新地點用 places 裡你新增的 id）",
     "links": [{"label": "官網", "url": "https://..."}], "key": false,
     "note": "報價寫成「${new Date().getFullYear()} 年報價：約 ₱150–300」（幣別用 ₱、US$、NT$），沒有就 null"}
  ],
  "places": [
    {"id": "${trip.id}-p-英文短名", "tripId": "${trip.id}", "name": "名稱", "type": "${PLACE_TYPES.join("／")} 其中一個",
     "mapQuery": "Google 地圖搜尋文字", "address": "地址或 null", "lat": 緯度數字或 null, "lng": 經度數字或 null,
     "contacts": [{"type": "電話", "value": "+63 ..."}], "links": [{"label": "官網", "url": "https://..."}],
     "note": "營業時間、價格、注意事項；最後一行寫「資料來源：網址」"}
  ],
  "dayPlans": [ {"id": "要改的那天原本的 id", "date": "YYYY-MM-DD", "alert": "要加的提醒", "notes": ["..."]} ],
  "checklistItems": [ {"id": "${trip.id}-ai-c-英文短名", "text": "出發前要做的事", "category": "分類", "done": false, "remindAt": "YYYY-MM-DD 或 null"} ]
}
</JSON 格式>

<規則>
- 只放「新增」或「要修改」的資料；沒變的不要放。不用的陣列可以省略。
- 修改舊項目時沿用原本的 id，並寫出該筆的所有欄位。
- 日期必須在 ${trip.startDate} 到 ${trip.endDate} 之間。
- 已經在「已有地點」裡的地點，不要重複新增，直接用它的 id。
- 不要刪除任何東西。
- 價格、營業時間要寫查到的日期，並附上來源網址。
</規則>

我的需求：
（在這裡寫你的想法，或附上截圖、連結）`;
}

// ---- 2. 解析 Claude 回的文字 ----
// 接受：整段回覆（裡面有 ```json 區塊）、或純 JSON
export function parseReply(text) {
  const block = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  let raw = block ? block[1] : text;
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0) throw new Error("找不到 JSON，請把 Claude 的整段回覆貼上");
  if (b < a) throw new Error("JSON 不完整，請確認有複製到最後的 }");
  raw = raw.slice(a, b + 1);
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("JSON 格式不完整，請確認有複製到最後的 }");
  }
}

// ---- 3. 整理成要寫入的資料＋預覽清單 ----
export async function prepareImport(trip, obj) {
  const [plans, items, places, checks] = await Promise.all([
    getByTrip("dayPlans", trip.id), getByTrip("itineraryItems", trip.id),
    getByTrip("places", trip.id), getByTrip("checklistItems", trip.id)
  ]);
  const has = {
    dayPlans: new Map(plans.map((x) => [x.id, x])), itineraryItems: new Map(items.map((x) => [x.id, x])),
    places: new Map(places.map((x) => [x.id, x])), checklistItems: new Map(checks.map((x) => [x.id, x]))
  };
  const writes = {places: [], itineraryItems: [], dayPlans: [], checklistItems: []};
  const preview = [];
  const status = {};   // 每筆是「新增」「修改」或「更新」，預覽卡片用
  const info = [];     // 不需要處理、只是告知的事（例如同名地點沿用舊的）
  const warnings = [];
  const inRange = (d) => d >= trip.startDate && d <= trip.endDate;
  const newId = (prefix) => `${trip.id}-ai-${prefix}-${Math.random().toString(36).slice(2, 8)}`;

  // 地點：同名的改用已有的
  const idMap = new Map();   // Claude 給的地點 id → 實際使用的 id
  for (const p of obj.places || []) {
    if (!p || !p.name) continue;
    const same = places.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    if (same && !has.places.has(p.id)) {
      idMap.set(p.id, same.id);
      preview.push(`地點「${p.name}」已經有了，沿用原本的`);
      info.push(`地點「${p.name}」已經有了，沿用原本的`);
      continue;
    }
    const id = p.id || newId("p");
    idMap.set(p.id, id);
    const old = has.places.get(id);
    writes.places.push({
      ...(old || {contacts: [], links: [], note: null}), ...p, id, tripId: trip.id,
      type: PLACE_TYPES.includes(p.type) ? p.type : "其他",
      lat: typeof p.lat === "number" ? p.lat : old?.lat ?? null,
      lng: typeof p.lng === "number" ? p.lng : old?.lng ?? null
    });
    status[id] = old ? "修改" : "新增";
    preview.push(`${old ? "修改" : "新增"}地點：${p.name}${typeof p.lat === "number" ? "" : "（沒有座標）"}`);
  }
  const knownPlace = (id) => has.places.has(id) || writes.places.some((p) => p.id === id);

  // 行程項目
  for (const it of obj.itineraryItems || []) {
    if (!it || !it.title || !it.date) { warnings.push("有一筆行程缺少標題或日期，略過"); continue; }
    const old = it.id && has.itineraryItems.get(it.id);
    const placeId = it.placeId ? (idMap.get(it.placeId) || it.placeId) : null;
    if (placeId && !knownPlace(placeId)) warnings.push(`「${it.title}」的地點 id ${placeId} 找不到，地圖上不會連到`);
    if (!inRange(it.date)) warnings.push(`「${it.title}」的日期 ${it.date} 不在旅程範圍內，會看不到`);
    const rec = {
      ...(old || {}), ...it, id: old ? old.id : (it.id || newId("i")), tripId: trip.id,
      category: CATEGORIES.includes(it.category) ? it.category : "景點",
      time: it.time || "—", placeId: placeId && knownPlace(placeId) ? placeId : null,
      links: Array.isArray(it.links) ? it.links.filter((l) => l?.url) : old?.links || [],
      key: !!it.key, order: old && old.date === it.date ? old.order : null
    };
    writes.itineraryItems.push(rec);
    status[rec.id] = old ? "修改" : "新增";
    preview.push(`${old ? "修改" : "新增"}行程：${shortDate(it.date)} ${rec.time} ${rec.title}`);
  }

  // 每日標題、提醒、注意事項（只改有給的欄位）
  for (const d of obj.dayPlans || []) {
    const old = (d.id && has.dayPlans.get(d.id)) || plans.find((p) => p.date === d.date);
    if (!old && !d.date) continue;
    const rec = {...(old || {id: `${trip.id}-day-${d.date}`, tripId: trip.id, date: d.date})};
    for (const k of ["title", "summary", "alert"]) if (d[k] !== undefined) rec[k] = d[k];
    if (Array.isArray(d.notes)) rec.notes = [...new Set([...(old?.notes || []), ...d.notes])];
    writes.dayPlans.push(rec);
    status[rec.id] = "更新";
    preview.push(`更新 ${shortDate(rec.date)} 的標題／提醒／注意事項`);
  }

  // 清單
  let maxOrder = checks.reduce((m, c) => Math.max(m, c.order || 0), 0);
  for (const c of obj.checklistItems || []) {
    if (!c?.text) continue;
    const old = c.id && has.checklistItems.get(c.id);
    writes.checklistItems.push({
      ...(old || {}), ...c, id: old ? old.id : (c.id || newId("c")), tripId: trip.id,
      category: c.category || "AI 建議", done: !!c.done, order: old?.order ?? ++maxOrder, remindAt: c.remindAt || null
    });
    status[writes.checklistItems[writes.checklistItems.length - 1].id] = old ? "修改" : "新增";
    preview.push(`${old ? "修改" : "新增"}清單：${c.text}`);
  }

  if (!preview.length) throw new Error("JSON 裡沒有可以匯入的行程、地點或清單");
  return {writes, preview, warnings, items, status, info, existingPlaces: places};
}

// ---- 4. 寫入 ----
export async function applyImport(trip, prepared) {
  const {writes, items} = prepared;
  for (const p of writes.places) await put("places", p);
  for (const d of writes.dayPlans) await put("dayPlans", d);
  for (const c of writes.checklistItems) await put("checklistItems", c);

  // 行程：依日期分組，沒有順序的依時間插進去，最後整天重新編號
  const byDate = new Map();
  for (const it of items) {
    if (writes.itineraryItems.some((w) => w.id === it.id)) continue;   // 被修改的先拿出來
    (byDate.get(it.date) || byDate.set(it.date, []).get(it.date)).push(it);
  }
  for (const day of byDate.values()) day.sort((a, b) => a.order - b.order);
  for (const w of writes.itineraryItems) {
    const day = byDate.get(w.date) || byDate.set(w.date, []).get(w.date);
    let at = day.length;
    if (w.order != null) at = Math.min(day.length, Math.max(0, w.order - 1));
    else if (isClock(w.time)) at = timeSlot(day, w.time);
    day.splice(at, 0, w);
  }
  const changed = new Set(writes.itineraryItems.map((w) => w.id));
  for (const day of byDate.values()) {
    for (let i = 0; i < day.length; i++) {
      if (changed.has(day[i].id) || day[i].order !== i + 1) await put("itineraryItems", {...day[i], order: i + 1});
    }
  }
}

// ---- 畫面：AI 整理面板 ----
// 預覽後，每一筆是一張小卡片：可以「編輯」（展開小表單改內容）、「✕」略過（可復原），
// 最下面可以「＋ 另外加一筆行程」。按「確認匯入」時，寫進 App 的是修改後的版本。
export function openAiDialog(trip, onDone) {
  const dlg = document.createElement("dialog");
  dlg.className = "sheet";
  dlg.innerHTML = `
    <form id="ai-form" novalidate>
      <h2>AI 整理</h2>
      <ol class="ai-steps">
        <li>複製指令，貼到手機的 Claude App</li>
        <li>在 Claude 附上截圖、連結或想法，送出</li>
        <li>把 Claude 的整段回覆貼回下面</li>
      </ol>
      <button type="button" id="ai-copy" class="primary">複製給 Claude 的指令</button>
      <p class="hint" id="ai-copy-msg"></p>
      <textarea id="ai-fallback" rows="4" hidden readonly></textarea>
      <label class="field">Claude 的回覆<textarea name="reply" rows="6" placeholder="貼上整段回覆（有 json 區塊就可以）"></textarea></label>
      <div id="ai-preview"></div>
      <p class="form-error" id="ai-error" hidden></p>
      <div class="form-actions">
        <button type="button" data-close>取消</button>
        <button type="button" id="ai-check">預覽</button>
        <button type="submit" class="primary" id="ai-apply" hidden>確認匯入</button>
      </div>
    </form>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const fail = (m) => { $("#ai-error").textContent = m; $("#ai-error").hidden = false; };
  let prepared = null;
  let entries = [];   // 預覽卡片：{key, kind, rec, label, skip, editing}

  dlg.addEventListener("close", () => dlg.remove());
  $("[data-close]").onclick = () => dlg.close();

  // 先把指令準備好：iPhone Safari 要求「複製」在點下去的當下就執行，中間不能先去讀資料庫
  let promptText = "";
  const ready = buildPrompt(trip).then((t) => (promptText = t));
  $("#ai-copy").onclick = async () => {
    if (!promptText) await ready;
    try {
      await navigator.clipboard.writeText(promptText);
      $("#ai-copy-msg").textContent = "已複製，打開 Claude App 貼上";
    } catch {
      const ta = $("#ai-fallback");
      ta.hidden = false;
      ta.value = promptText;
      ta.select();
      $("#ai-copy-msg").textContent = "請長按下面的文字，全選後複製";
    }
  };

  // 貼上的內容一改，就要重新預覽
  $("textarea[name=reply]").oninput = () => {
    prepared = null;
    entries = [];
    $("#ai-apply").hidden = true;
    $("#ai-preview").innerHTML = "";
  };

  // ---- 卡片 ----
  const n = daysBetween(trip.startDate, trip.endDate);
  const dates = Array.from({length: n + 1}, (_, i) => addDays(trip.startDate, i));
  const KIND = {item: "行程", place: "地點", day: "每日提醒", check: "清單"};
  let keySeq = 0;
  const newPlaceIds = () => entries.filter((e) => e.kind === "place" && !e.skip).map((e) => e.rec.id);
  const placeName = (id) => entries.find((e) => e.kind === "place" && e.rec.id === id)?.rec.name ||
    prepared.existingPlaces.find((p) => p.id === id)?.name || "";

  function summary(e) {
    const r = e.rec;
    if (e.kind === "item") return `${shortDate(r.date)} ${r.time || ""}　${r.title || "（沒有標題）"}`;
    if (e.kind === "place") return `${r.name}${typeof r.lat === "number" ? "" : "（沒有座標）"}`;
    if (e.kind === "day") return `${shortDate(r.date)}　${r.alert || "注意事項"}`;
    return `${r.text}${r.remindAt ? `（提醒 ${shortDate(r.remindAt)}）` : ""}`;
  }

  const opt = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(t)}</option>`).join("");
  function editFormHTML(e) {
    const r = e.rec;
    const input = (name, label, value, attrs = "") =>
      `<label class="field">${label}<input name="${name}" value="${esc(value ?? "")}" autocomplete="off" ${attrs}></label>`;
    const area = (name, label, value) =>
      `<label class="field">${label}<textarea name="${name}" rows="3">${esc(value ?? "")}</textarea></label>`;
    let body = "";
    if (e.kind === "item") {
      const placeOpts = [["", "（不連地點）"],
        ...newPlaceIds().map((id) => [id, `新：${placeName(id)}`]),
        ...prepared.existingPlaces.map((p) => [p.id, p.name])];
      body = `
        <div class="field-row">
          <label class="field">日期<select name="date">${opt(dates.map((d) => [d, shortDate(d)]), r.date)}</select></label>
          ${input("time", "時間", r.time, 'placeholder="08:30 或 晚餐"')}
        </div>
        <label class="field">類別<select name="category">${opt(CATEGORIES.map((c) => [c, c]), r.category)}</select></label>
        ${input("title", "標題", r.title)}
        ${area("desc", "說明", r.desc)}
        <label class="field">地點<select name="placeId">${opt(placeOpts, r.placeId || "")}</select></label>
        ${input("note", "費用／備註", r.note, 'placeholder="2026 年報價：約 ₱150–300"')}`;
    } else if (e.kind === "place") {
      body = `
        ${input("name", "名稱", r.name)}
        <label class="field">類型<select name="type">${opt(PLACE_TYPES.map((t) => [t, t]), r.type)}</select></label>
        ${input("address", "地址", r.address)}
        ${area("note", "備註", r.note)}`;
    } else if (e.kind === "day") {
      body = `${area("alert", "提醒（紅框）", r.alert)}${area("notes", "注意事項（一行一則）", (r.notes || []).join("\n"))}`;
    } else {
      body = `${input("text", "內容", r.text)}${input("category", "分類", r.category)}
        <label class="field">提醒日期<input type="date" name="remindAt" value="${esc(r.remindAt || "")}"></label>`;
    }
    return `<div class="ai-edit" data-key="${e.key}">${body}
      <div class="ai-edit-actions"><button type="button" data-done="${e.key}" class="primary">好</button></div></div>`;
  }

  // 依目前的卡片狀態，重新算警告（日期超出範圍、連到被略過的地點）
  function currentWarnings() {
    const w = [];
    const skipped = new Set(entries.filter((e) => e.kind === "place" && e.skip).map((e) => e.rec.id));
    for (const e of entries) {
      if (e.kind !== "item" || e.skip) continue;
      if (e.rec.date < trip.startDate || e.rec.date > trip.endDate) w.push(`「${e.rec.title}」的日期不在旅程範圍內，會看不到`);
      if (e.rec.placeId && skipped.has(e.rec.placeId)) w.push(`「${e.rec.title}」連到的地點被略過了，匯入後不會連到地點`);
    }
    return w;
  }

  function render() {
    const active = entries.filter((e) => !e.skip).length;
    $("#ai-preview").innerHTML = `
      <div class="ai-preview">
        <b>會匯入 ${active} 筆（可以先修改或略過）</b>
        ${prepared.info.length ? `<ul>${prepared.info.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        <div class="ai-cards">
          ${entries.map((e) => `
            <div class="ai-card${e.skip ? " skipped" : ""}">
              <div class="ai-card-row">
                <span class="ai-tag">${e.label}${KIND[e.kind]}</span>
                <span class="ai-sum">${esc(summary(e))}</span>
                ${e.skip
                  ? `<button type="button" class="small" data-undo="${e.key}">復原</button>`
                  : `<button type="button" class="small" data-edit="${e.key}">${e.editing ? "收起" : "編輯"}</button>
                     <button type="button" class="small icon-x" data-skip="${e.key}" aria-label="略過這筆">✕</button>`}
              </div>
              ${e.skip ? `<span class="hint">已略過</span>` : e.editing ? editFormHTML(e) : ""}
            </div>`).join("")}
        </div>
        <button type="button" id="ai-add" class="small">＋ 另外加一筆行程</button>
        ${(() => { const w = currentWarnings(); return w.length ? `<ul class="warn">${w.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""; })()}
      </div>`;
    $("#ai-apply").hidden = active === 0;
  }

  // 把展開中小表單的值寫回卡片資料
  function saveEdit(key) {
    const e = entries.find((x) => x.key === key);
    const box = dlg.querySelector(`.ai-edit[data-key="${key}"]`);
    if (!e || !box) return true;
    const v = (name) => box.querySelector(`[name="${name}"]`)?.value.trim() ?? "";
    const r = e.rec;
    if (e.kind === "item") {
      if (!v("title")) { fail("行程要有標題"); return false; }
      const oldTime = r.time, oldDate = r.date;
      Object.assign(r, {date: v("date"), time: v("time") || "—", category: v("category"), title: v("title"),
        desc: v("desc") || null, note: v("note") || null, placeId: v("placeId") || null});
      if (r.time !== oldTime || r.date !== oldDate) r.order = null;   // 時間或日期改了 → 重新依時間排
      const p = r.placeId && (entries.find((x) => x.kind === "place" && x.rec.id === r.placeId)?.rec ||
        prepared.existingPlaces.find((x) => x.id === r.placeId));
      r.mapQuery = p ? (p.mapQuery || p.name) : r.mapQuery;
    } else if (e.kind === "place") {
      if (!v("name")) { fail("地點要有名稱"); return false; }
      Object.assign(r, {name: v("name"), type: v("type"), address: v("address") || null, note: v("note") || null});
    } else if (e.kind === "day") {
      Object.assign(r, {alert: v("alert") || null, notes: v("notes").split("\n").map((x) => x.trim()).filter(Boolean)});
    } else {
      if (!v("text")) { fail("清單項目要有內容"); return false; }
      Object.assign(r, {text: v("text"), category: v("category") || "AI 建議", remindAt: v("remindAt") || null});
    }
    $("#ai-error").hidden = true;
    return true;
  }

  $("#ai-preview").onclick = (ev) => {
    const t = ev.target;
    const key = (attr) => Number(t.closest(`[${attr}]`)?.getAttribute(attr));
    const find = (k) => entries.find((x) => x.key === k);
    if (t.closest("[data-edit]")) {
      const e = find(key("data-edit"));
      if (e.editing && !saveEdit(e.key)) return;
      e.editing = !e.editing;
      return render();
    }
    if (t.closest("[data-done]")) {
      const e = find(key("data-done"));
      if (!saveEdit(e.key)) return;
      e.editing = false;
      return render();
    }
    if (t.closest("[data-skip]")) { const e = find(key("data-skip")); e.skip = true; e.editing = false; return render(); }
    if (t.closest("[data-undo]")) { find(key("data-undo")).skip = false; return render(); }
    if (t.closest("#ai-add")) {
      entries.push({key: ++keySeq, kind: "item", label: "新增", skip: false, editing: true,
        rec: {id: `${trip.id}-ai-i-${Math.random().toString(36).slice(2, 8)}`, tripId: trip.id, date: dates[0],
          time: "", category: "景點", title: "", desc: null, mapQuery: null, placeId: null, links: [], key: false, note: null, order: null}});
      render();
      dlg.querySelector(`.ai-edit[data-key="${keySeq}"] [name="title"]`)?.focus();
    }
  };

  $("#ai-check").onclick = async () => {
    $("#ai-error").hidden = true;
    try {
      prepared = await prepareImport(trip, parseReply($("textarea[name=reply]").value));
      const {writes, status} = prepared;
      const toEntries = (list, kind) => list.map((rec) => ({key: ++keySeq, kind, rec, label: status[rec.id] || "新增", skip: false, editing: false}));
      entries = [...toEntries(writes.itineraryItems, "item"), ...toEntries(writes.places, "place"),
        ...toEntries(writes.dayPlans, "day"), ...toEntries(writes.checklistItems, "check")];
      render();
    } catch (err) {
      prepared = null;
      entries = [];
      $("#ai-apply").hidden = true;
      $("#ai-preview").innerHTML = "";
      fail(err.message);
    }
  };

  $("#ai-form").onsubmit = async (ev) => {
    ev.preventDefault();
    if (!prepared) return fail("請先按「預覽」");
    // 還開著的小表單先存起來
    for (const e of entries) if (e.editing && !e.skip && !saveEdit(e.key)) return;
    const keep = (kind) => entries.filter((e) => e.kind === kind && !e.skip).map((e) => e.rec);
    const skippedPlaces = new Set(entries.filter((e) => e.kind === "place" && e.skip).map((e) => e.rec.id));
    const items = keep("item").map((r) => (r.placeId && skippedPlaces.has(r.placeId) ? {...r, placeId: null} : r));
    if (!items.length && !keep("place").length && !keep("day").length && !keep("check").length) return fail("全部都略過了，沒有要匯入的");
    await applyImport(trip, {...prepared, writes: {itineraryItems: items, places: keep("place"), dayPlans: keep("day"), checklistItems: keep("check")}});
    dlg.close();
    onDone?.(prepared);
  };

  dlg.showModal();
}
