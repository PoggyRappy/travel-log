// views/expenses.js：「記帳」分頁。
//
// 畫面由上到下：
//   總計卡片（已花多少台幣、和預算比、各幣別小計、匯率設定）
//   → 分類統計（每類花多少，有預算的類別顯示用了幾成）
//   → 依日期分組的明細（點一筆可以修改或刪除）
//   右下角「＋ 記一筆」按鈕 → 跳出記帳表單
//
// 換算規則：每筆帳存「原幣金額 amount」和「記帳當下的匯率 rate」，台幣 = amount × rate。
//   之後改旅程匯率，只會影響新記的帳，已經記過的不會變。
//
// 資料從哪來：expenses（記帳）、trips（匯率 rates、預算 budget）

import {getByTrip, put, remove} from "../db.js";
import {esc, today, shortDate} from "../util.js";
import {svg} from "../icons.js";
import {STORAGE_PREFIX} from "../config.js";

// 類別：名稱要和旅程預算（trip.budget）的 category 一樣，才能對應預算
const CATEGORIES = [
  {name: "餐飲", icon: "eat", color: "eat"},
  {name: "交通", icon: "car", color: "move"},
  {name: "活動", icon: "sea", color: "sea"},
  {name: "住宿", icon: "stay", color: "stay"},
  {name: "購物", icon: "bag", color: "see"},
  {name: "雜支", icon: "money", color: "fly"}
];
const catOf = (name) => CATEGORIES.find((c) => c.name === name) || CATEGORIES[CATEGORIES.length - 1];
const PAYMENTS = ["現金", "信用卡", "其他"];
const SYMBOL = {PHP: "₱", USD: "US$", TWD: "NT$", JPY: "¥", EUR: "€"};
const LAST_KEY = STORAGE_PREFIX + "expense-last";   // 記住上次用的幣別和付款方式

// ---- 數字與換算 ----
const sym = (cur) => SYMBOL[cur] || cur + " ";
const fmt = (n, digits = 2) => Number(n).toLocaleString("en-US", {maximumFractionDigits: digits});
const money = (cur, n) => sym(cur) + fmt(n);
const twd = (n) => "NT$" + fmt(Math.round(n), 0);
const toNumber = (s) => Number(String(s).replace(/[,\s]/g, ""));

// 這趟旅行可以用的幣別：主要幣別排第一，其他匯率裡有的幣別，最後是台幣
function currencies(trip) {
  const list = [trip.currency, ...Object.keys(trip.rates || {}), "TWD"].filter(Boolean);
  return [...new Set(list)];
}
const rateOf = (trip, cur) => (cur === "TWD" ? 1 : trip.rates?.[cur] ?? null);
const twdOf = (e) => e.amount * e.rate;

// ---- 總計卡片 ----
function summaryHTML(trip, list) {
  const total = list.reduce((s, e) => s + twdOf(e), 0);
  const budget = (trip.budget || []).reduce((acc, b) => {
    const r = rateOf(trip, b.currency) || 0;
    return {min: acc.min + b.min * r, max: acc.max + b.max * r};
  }, {min: 0, max: 0});
  const pct = budget.max ? Math.min(100, (total / budget.max) * 100) : 0;
  const over = budget.max && total > budget.max;

  // 各幣別小計（原幣）
  const byCur = {};
  for (const e of list) byCur[e.currency] = (byCur[e.currency] || 0) + e.amount;

  const rateText = Object.entries(trip.rates || {}).map(([c, r]) => `${sym(c)}1 = NT$${r}`).join("・");

  return `
    <section class="exp-summary">
      <div class="exp-total">
        <span class="muted">已花費</span>
        <strong>${twd(total)}</strong>
        <span class="muted">${list.length} 筆</span>
      </div>
      ${budget.max ? `
        <div class="bar${over ? " over" : ""}"><i style="width:${pct}%"></i></div>
        <div class="bar-label">
          <span>預算 ${twd(budget.min)}${Math.round(budget.max) !== Math.round(budget.min) ? "–" + twd(budget.max).slice(3) : ""}</span>
          <span>${over ? "超過預算" : "剩 " + twd(budget.max - total)}</span>
        </div>` : ""}
      ${Object.keys(byCur).length ? `<div class="exp-cur">${Object.entries(byCur)
        .map(([c, n]) => `<span>${money(c, n)}</span>`).join("")}</div>` : ""}
      <details class="rates">
        <summary>匯率：${esc(rateText || "未設定")}</summary>
        <form id="rate-form" class="rate-form">
          ${Object.entries(trip.rates || {}).map(([c, r]) => `
            <label>${sym(c)}1 = NT$<input name="${esc(c)}" value="${r}" inputmode="decimal" required></label>`).join("")}
          <button type="submit">儲存匯率</button>
          <p class="hint">只影響之後新記的帳。</p>
        </form>
      </details>
    </section>`;
}

// ---- 分類統計 ----
function categoriesHTML(trip, list) {
  const total = list.reduce((s, e) => s + twdOf(e), 0);
  const budgetOf = (name) => {
    const b = (trip.budget || []).find((x) => x.category === name);
    return b ? b.max * (rateOf(trip, b.currency) || 0) : 0;
  };
  const rows = CATEGORIES.map((c) => ({
    ...c,
    spent: list.filter((e) => catOf(e.category) === c).reduce((s, e) => s + twdOf(e), 0),
    budget: budgetOf(c.name)
  })).filter((r) => r.spent > 0 || r.budget > 0);
  if (!rows.length) return "";

  return `
    <section class="exp-cats">
      ${rows.map((r) => {
        // 有預算：長條是「花了預算的幾成」；沒預算：長條是「占總花費的幾成」
        const pct = r.budget ? (r.spent / r.budget) * 100 : total ? (r.spent / total) * 100 : 0;
        return `
          <div class="exp-cat" style="--c: var(--c-${r.color})">
            <span class="stop-ico">${svg(r.icon)}</span>
            <div class="exp-cat-body">
              <div class="exp-cat-row">
                <span>${r.name}</span>
                <span><b>${twd(r.spent)}</b>${r.budget ? `<span class="muted"> / ${twd(r.budget)}</span>` : ""}</span>
              </div>
              <div class="bar${r.budget && r.spent > r.budget ? " over" : ""}"><i style="width:${Math.min(100, pct)}%"></i></div>
            </div>
          </div>`;
      }).join("")}
    </section>`;
}

// ---- 明細（依日期分組，新的在上）----
function listHTML(list) {
  if (!list.length) return `<p class="empty">還沒有記帳，按右下角「＋」記第一筆</p>`;
  const byDate = {};
  for (const e of list) (byDate[e.date] ||= []).push(e);
  return Object.keys(byDate).sort().reverse().map((date) => {
    const rows = byDate[date].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const sum = rows.reduce((s, e) => s + twdOf(e), 0);
    return `
      <section class="exp-day">
        <div class="exp-day-head"><span>${shortDate(date)}</span><span>${twd(sum)}</span></div>
        <div class="exp-list">
          ${rows.map((e) => {
            const c = catOf(e.category);
            return `
              <button type="button" class="exp-row" data-id="${esc(e.id)}" style="--c: var(--c-${c.color})">
                <span class="stop-ico">${svg(c.icon)}</span>
                <span class="exp-row-main">
                  <b>${esc(e.note || e.category)}</b>
                  <small>${esc(e.category)}・${esc(e.payment || "")}</small>
                </span>
                <span class="exp-row-amt">
                  <b>${money(e.currency, e.amount)}</b>
                  ${e.currency !== "TWD" ? `<small>${twd(twdOf(e))}</small>` : ""}
                </span>
              </button>`;
          }).join("")}
        </div>
      </section>`;
  }).join("");
}

// ---- 記帳表單（新增和修改共用）----
function formHTML(trip) {
  return `
    <dialog id="exp-dialog" class="sheet">
      <form id="exp-form" novalidate>
        <h2 id="exp-title">記一筆</h2>
        <div class="amount-row">
          <select name="currency" aria-label="幣別">
            ${currencies(trip).map((c) => `<option value="${esc(c)}">${esc(sym(c).trim())}</option>`).join("")}
          </select>
          <input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="金額">
        </div>
        <div class="twd-preview" id="twd-preview"></div>

        <div class="chips-choice" role="radiogroup" aria-label="類別">
          ${CATEGORIES.map((c) => `
            <label style="--c: var(--c-${c.color})"><input type="radio" name="category" value="${c.name}">${svg(c.icon)}${c.name}</label>`).join("")}
        </div>
        <div class="chips-choice" role="radiogroup" aria-label="付款方式">
          ${PAYMENTS.map((p) => `<label><input type="radio" name="payment" value="${p}">${p}</label>`).join("")}
        </div>

        <label class="field">備註<input name="note" autocomplete="off" placeholder="例如：Grab 到碼頭"></label>
        <div class="field-row">
          <label class="field">日期<input type="date" name="date"></label>
          <label class="field">匯率（對台幣）<input name="rate" inputmode="decimal" autocomplete="off"></label>
        </div>
        <p class="form-error" id="exp-error" hidden></p>

        <div class="form-actions">
          <button type="button" id="exp-delete" class="danger" hidden>刪除</button>
          <button type="button" id="exp-cancel">取消</button>
          <button type="submit" class="primary">儲存</button>
        </div>
      </form>
    </dialog>`;
}

function lastUsed() {
  try { return JSON.parse(localStorage.getItem(LAST_KEY)) || {}; } catch { return {}; }
}

export async function renderExpenses(el, trip) {
  const list = await getByTrip("expenses", trip.id);

  el.innerHTML = `
    ${summaryHTML(trip, list)}
    ${categoriesHTML(trip, list)}
    ${listHTML(list)}
    <button type="button" class="fab" id="exp-add">${svg("plus")}記一筆</button>
    ${formHTML(trip)}`;

  const dialog = el.querySelector("#exp-dialog");
  const form = el.querySelector("#exp-form");
  const f = form.elements;
  const preview = el.querySelector("#twd-preview");
  const error = el.querySelector("#exp-error");
  const delBtn = el.querySelector("#exp-delete");
  let editing = null;   // 正在修改的那筆；新增時是 null

  // 金額或匯率變動時，即時顯示台幣
  const updatePreview = () => {
    const a = toNumber(f.amount.value), r = toNumber(f.rate.value);
    preview.textContent = a > 0 && r > 0 && f.currency.value !== "TWD" ? "≈ " + twd(a * r) : "";
  };
  f.amount.oninput = updatePreview;
  f.rate.oninput = updatePreview;
  f.currency.onchange = () => {
    f.rate.value = rateOf(trip, f.currency.value) ?? "";
    updatePreview();
  };

  // 打開表單：e 是要修改的那筆，不給就是新增
  function open(e) {
    editing = e || null;
    const last = lastUsed();
    const cur = e?.currency || (currencies(trip).includes(last.currency) ? last.currency : currencies(trip)[0]);
    form.reset();
    el.querySelector("#exp-title").textContent = e ? "修改" : "記一筆";
    f.currency.value = cur;
    f.amount.value = e ? e.amount : "";
    f.rate.value = e ? e.rate : rateOf(trip, cur) ?? "";
    f.date.value = e?.date || today();
    f.note.value = e?.note || "";
    const check = (name, value) => {
      const r = [...form.querySelectorAll(`input[name="${name}"]`)].find((x) => x.value === value);
      if (r) r.checked = true;
    };
    if (e) check("category", catOf(e.category).name);
    check("payment", e?.payment || last.payment || PAYMENTS[0]);
    delBtn.hidden = !e;
    error.hidden = true;
    updatePreview();
    dialog.showModal();
    if (!e) f.amount.focus();
  }

  const rerender = () => renderExpenses(el, trip);

  // 點按鈕：新增、點明細修改（用 onclick 指定，重畫時不會重複綁定）
  el.onclick = (ev) => {
    if (ev.target.closest("#exp-add")) return open();
    const row = ev.target.closest(".exp-row");
    if (row) open(list.find((x) => x.id === row.dataset.id));
  };
  el.querySelector("#exp-cancel").onclick = () => dialog.close();

  delBtn.onclick = async () => {
    if (!editing || !confirm("刪除這筆記帳？")) return;
    await remove("expenses", editing.id);
    dialog.close();
    rerender();
  };

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const amount = toNumber(f.amount.value);
    const rate = toNumber(f.rate.value);
    const category = form.querySelector('input[name="category"]:checked')?.value;
    const payment = form.querySelector('input[name="payment"]:checked')?.value || PAYMENTS[0];
    const problem = !(amount > 0) ? "請輸入金額"
      : !category ? "請選類別"
      : !(rate > 0) ? "請輸入匯率"
      : !f.date.value ? "請選日期" : "";
    if (problem) {
      error.textContent = problem;
      error.hidden = false;
      return;
    }
    await put("expenses", {
      ...(editing || {}),
      tripId: trip.id,
      date: f.date.value,
      amount,
      currency: f.currency.value,
      rate,
      category,
      payment,
      note: f.note.value.trim() || null
    });
    localStorage.setItem(LAST_KEY, JSON.stringify({currency: f.currency.value, payment}));
    dialog.close();
    rerender();
  };

  // 儲存匯率：寫回旅程資料
  el.querySelector("#rate-form").onsubmit = async (ev) => {
    ev.preventDefault();
    const rates = {};
    for (const c of Object.keys(trip.rates || {})) {
      const v = toNumber(ev.target.elements[c].value);
      if (!(v > 0)) return alert("匯率要大於 0");
      rates[c] = v;
    }
    Object.assign(trip, await put("trips", {...trip, rates}));
    rerender();
  };
}
