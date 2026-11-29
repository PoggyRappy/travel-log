// views/checklist.js：「清單」分頁，出發前要準備的事。
//
// 畫面由上到下：
//   進度卡片（完成幾項／共幾項）＋「全部／未完成」切換＋「編輯」按鈕
//   → 依分類分組的勾選清單（每組顯示完成數）
//
// 一般模式：點一項就打勾／取消，馬上存起來。
// 編輯模式：每項變成可以改字的輸入框，旁邊有刪除；每組最下面可以新增項目；最下面可以新增分類。
//
// 網址：#/trip/<id>/checklist 顯示全部；#/trip/<id>/checklist/todo 只顯示未完成
// 資料從哪來：checklistItems（text、category、order、done）

import {getByTrip, put, remove} from "../db.js";
import {esc} from "../util.js";
import {svg} from "../icons.js";

let editMode = false;   // 切換分頁再回來時保留編輯狀態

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

  const itemHTML = (i) => editMode ? `
      <div class="check-row editing" data-id="${esc(i.id)}">
        <input class="check-text" value="${esc(i.text)}" aria-label="項目內容">
        <button type="button" class="check-del" aria-label="刪除">刪除</button>
      </div>` : `
      <label class="check-row" data-id="${esc(i.id)}">
        <input type="checkbox" ${i.done ? "checked" : ""}>
        <span>${esc(i.text)}</span>
      </label>`;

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
