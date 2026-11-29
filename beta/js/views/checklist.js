// views/checklist.js：「清單」分頁，出發前要準備的事。
//
// 畫面由上到下：
//   進度卡片（完成幾項／共幾項）＋「全部／未完成」切換＋「編輯」按鈕
//   → 依分類分組的勾選清單（每組顯示完成數）
//
// 一般模式：點一項就打勾／取消，馬上存起來。
// 編輯模式：每項變成可以改字的輸入框，旁邊有刪除；下面一行可以設「提醒」日期和時間；
//           每組最下面可以新增項目；最下面可以新增分類。
// 有設提醒的項目，一般模式下會顯示「加到日曆」：打開 Google 日曆的新增活動畫面，
// 標題、時間都填好了，按「儲存」就加進日曆（不會自動同步打勾狀態）。
//
// 網址：#/trip/<id>/checklist 顯示全部；#/trip/<id>/checklist/todo 只顯示未完成
// 資料從哪來：checklistItems（text、category、order、done、remindAt）
//   remindAt："2027-02-07"（整天）或 "2027-02-07T09:00"，沒設提醒是 null

import {getByTrip, put, remove} from "../db.js";
import {esc, shortDate} from "../util.js";
import {svg} from "../icons.js";

let editMode = false;   // 切換分頁再回來時保留編輯狀態

// 提醒時間顯示成「2/7（日）09:00」
function remindText(r) {
  const [d, t] = r.split("T");
  return shortDate(d) + (t ? " " + t : "");
}

// Google 日曆「新增活動」連結（不需要登入設定，打開後按儲存即可）
// 有時間：30 分鐘的活動；沒時間：整天活動
function calendarUrl(trip, item) {
  const [d, t] = item.remindAt.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = (x, withTime) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}` +
    (withTime ? `T${pad(x.getHours())}${pad(x.getMinutes())}00` : "");
  let dates;
  if (t) {
    const [h, mi] = t.split(":").map(Number);
    const start = new Date(y, m - 1, day, h, mi);
    dates = stamp(start, true) + "/" + stamp(new Date(start.getTime() + 30 * 60000), true);
  } else {
    dates = stamp(new Date(y, m - 1, day), false) + "/" + stamp(new Date(y, m - 1, day + 1), false);
  }
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: item.text,
    dates,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    details: `${trip.name}・${item.category}
${location.href.split("#")[0]}`
  });
  return "https://calendar.google.com/calendar/render?" + q.toString();
}

export async function renderChecklist(el, trip, sub) {
  const items = (await getByTrip("checklistItems", trip.id)).sort((a, b) => a.order - b.order);
  const todoOnly = sub === "todo" && !editMode;
  const base = "#/trip/" + encodeURIComponent(trip.id) + "/checklist";

  // 分類照「該分類第一項的順序」排，所以會維持原本的順序
  const groups = [];
  for (const i of items) {
    let g = groups.find((x) => x.name === i.category);
    if (!g) groups.push(g = {name: i.category, items: []});
    g.items.push(i);
  }

  const done = items.filter((i) => i.done).length;
  const pct = items.length ? (done / items.length) * 100 : 0;

  const itemHTML = (i) => {
    const [rd, rt] = (i.remindAt || "").split("T");
    return editMode ? `
      <div class="check-row editing" data-id="${esc(i.id)}">
        <div class="check-edit-main">
          <input class="check-text" value="${esc(i.text)}" aria-label="項目內容">
          <button type="button" class="check-del" aria-label="刪除">刪除</button>
        </div>
        <div class="remind-row">
          <span>提醒</span>
          <input type="date" class="check-date" value="${esc(rd || "")}" aria-label="提醒日期">
          <input type="time" class="check-time" value="${esc(rt || "")}" aria-label="提醒時間（可不填）">
        </div>
      </div>` : `
      <div class="check-row" data-id="${esc(i.id)}">
        <label class="check-main">
          <input type="checkbox" ${i.done ? "checked" : ""}>
          <span>${esc(i.text)}${i.remindAt ? `<small class="remind">提醒 ${remindText(i.remindAt)}</small>` : ""}</span>
        </label>
        ${i.remindAt ? `<a class="cal-btn" href="${esc(calendarUrl(trip, i))}" target="_blank" rel="noopener">${svg("calendar")}加到日曆</a>` : ""}
      </div>`;
  };

  const groupHTML = (g) => {
    const list = todoOnly ? g.items.filter((i) => !i.done) : g.items;
    if (!list.length && !editMode) return "";
    const n = g.items.filter((i) => i.done).length;
    return `
      <section class="check-group" data-category="${esc(g.name)}">
        <div class="check-head"><h2>${esc(g.name)}</h2><span class="muted">${n}/${g.items.length}</span></div>
        <div class="check-list">
          ${list.map(itemHTML).join("")}
          ${editMode ? `
            <form class="check-add">
              <input name="text" placeholder="新增項目" autocomplete="off" aria-label="新增項目到 ${esc(g.name)}">
              <button type="submit" aria-label="加入">${svg("plus")}</button>
            </form>` : ""}
        </div>
      </section>`;
  };

  el.innerHTML = `
    <section class="exp-summary check-summary">
      <div class="exp-total">
        <span class="muted">已完成</span>
        <strong>${done}/${items.length}</strong>
        <button type="button" id="check-edit" class="${editMode ? "primary" : ""}">${editMode ? "完成" : "編輯"}</button>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${editMode ? "" : `
        <nav class="seg" aria-label="顯示範圍">
          <a href="${base}" class="${todoOnly ? "" : "active"}">全部</a>
          <a href="${base}/todo" class="${todoOnly ? "active" : ""}">未完成 ${items.length - done}</a>
        </nav>`}
    </section>

    ${groups.map(groupHTML).join("")}
    ${todoOnly && done === items.length && items.length ? `<p class="empty">全部完成了</p>` : ""}
    ${!items.length && !editMode ? `<p class="empty">還沒有清單，按「編輯」新增</p>` : ""}

    ${editMode ? `
      <form class="check-add check-new-group">
        <input name="category" placeholder="新分類名稱" autocomplete="off" aria-label="新分類名稱">
        <input name="text" placeholder="第一個項目" autocomplete="off" aria-label="第一個項目">
        <button type="submit">新增分類</button>
      </form>` : ""}`;

  const byId = (id) => items.find((i) => i.id === id);
  const rerender = () => renderChecklist(el, trip, sub);
  const nextOrder = () => items.reduce((m, i) => Math.max(m, i.order || 0), 0) + 1;

  // 打勾：只更新這一項和上面的數字，不重畫整頁（畫面不會跳）
  el.onchange = async (ev) => {
    const box = ev.target;
    if (box.type === "checkbox") {
      const row = box.closest(".check-row");
      const item = byId(row.dataset.id);
      Object.assign(item, await put("checklistItems", {...item, done: box.checked}));
      if (todoOnly && box.checked) return rerender();   // 「未完成」模式下打勾的項目要消失
      const total = items.filter((i) => i.done).length;
      el.querySelector(".exp-total strong").textContent = `${total}/${items.length}`;
      el.querySelector(".check-summary .bar i").style.width = (total / items.length) * 100 + "%";
      const g = row.closest(".check-group");
      const gi = items.filter((i) => i.category === g.dataset.category);
      g.querySelector(".check-head .muted").textContent = `${gi.filter((i) => i.done).length}/${gi.length}`;
      el.querySelector(".seg a:last-child").textContent = `未完成 ${items.length - total}`;
      return;
    }
    // 編輯模式：改提醒日期或時間就存（只有時間沒有日期 → 不存）
    if (box.classList.contains("check-date") || box.classList.contains("check-time")) {
      const row = box.closest(".check-row");
      const item = byId(row.dataset.id);
      const d = row.querySelector(".check-date").value;
      const t = row.querySelector(".check-time").value;
      const remindAt = d ? (t ? `${d}T${t}` : d) : null;
      if (remindAt !== (item.remindAt || null)) Object.assign(item, await put("checklistItems", {...item, remindAt}));
      return;
    }
    // 編輯模式：改完字（離開輸入框）就存
    if (box.classList.contains("check-text")) {
      const item = byId(box.closest(".check-row").dataset.id);
      const text = box.value.trim();
      if (!text) { box.value = item.text; return; }
      if (text !== item.text) Object.assign(item, await put("checklistItems", {...item, text}));
    }
  };

  el.onclick = async (ev) => {
    if (ev.target.closest("#check-edit")) {
      editMode = !editMode;
      return rerender();
    }
    const del = ev.target.closest(".check-del");
    if (del) {
      const item = byId(del.closest(".check-row").dataset.id);
      if (!confirm(`刪除「${item.text}」？`)) return;
      await remove("checklistItems", item.id);
      return rerender();
    }
  };

  // 新增項目／新增分類
  el.onsubmit = async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const text = form.elements.text.value.trim();
    const category = form.elements.category
      ? form.elements.category.value.trim()
      : form.closest(".check-group").dataset.category;
    if (!text || !category) return;
    await put("checklistItems", {tripId: trip.id, text, category, order: nextOrder(), done: false});
    await rerender();
    // 游標停在這一組的「新增項目」，可以連續新增
    el.querySelector(`.check-group[data-category="${CSS.escape(category)}"] .check-add input`)?.focus();
  };
}
