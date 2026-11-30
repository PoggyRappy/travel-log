// views/expenses.js：「記帳」分頁。
//
// 畫面由上到下：
//   總計卡片（已花多少台幣、和預算比、各幣別小計、手上現金、匯率設定）
//   → 分類統計（每類花多少，有預算的類別顯示用了幾成）
//   → 依日期分組的明細（點一筆可以修改或刪除）
//   右下角「＋ 記一筆」→ 表單，上方切換「支出」或「換錢」
//
// 兩種紀錄（都存在 expenses 資料表）：
//   支出：amount（原幣金額）、currency、rate（1 原幣 = 多少台幣）、category、payment
//   換錢：kind = "exchange"；付出 fromAmount fromCurrency（以 fromRate 換算台幣），
//         換到 amount currency；rate = 付出的台幣 ÷ 換到的外幣（也就是你實際換到的匯率）。不算進花費。
//
// 每筆支出的匯率怎麼決定（rateSource）：
//   cash     現金付外幣：用「這天以前換錢的平均匯率」（你實際換到的）
//   card     信用卡：那天的市場匯率 ＋ 刷卡手續費（預設 1.5%，可在匯率設定改）
//   market   其他：那天的市場匯率
//   estimate 沒網路抓不到那天的匯率：先用最近一天的暫估，下次連上網自動更新
//   manual   自己改過匯率：之後都不會自動變
// 台幣 = amount × rate

import {getByTrip, put, remove} from "../db.js";
import {esc, today, shortDate} from "../util.js";
import {svg} from "../icons.js";
import {STORAGE_PREFIX} from "../config.js";
import {rateFor, refreshLatest, fetchedRecently} from "../rates.js";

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
const DEFAULT_CARD_FEE = 0.015;

// ---- 數字與換算 ----
const sym = (cur) => SYMBOL[cur] || cur + " ";
const fmt = (n, digits = 2) => Number(n).toLocaleString("en-US", {maximumFractionDigits: digits});
const money = (cur, n) => sym(cur) + fmt(n);
const twd = (n) => "NT$" + fmt(Math.round(n), 0);
const rateText = (r) => fmt(r, r >= 10 ? 2 : 4);
const toNumber = (s) => Number(String(s).replace(/[,\s]/g, ""));
const isExchange = (e) => e.kind === "exchange";
const cardFee = (trip) => trip.cardFee ?? DEFAULT_CARD_FEE;

// 這趟旅行可以用的幣別：主要幣別排第一，其他匯率裡有的幣別，最後是台幣
function currencies(trip) {
  const list = [trip.currency, ...Object.keys(trip.rates || {}), "TWD"].filter(Boolean);
  return [...new Set(list)];
}
const tripRate = (trip, cur) => (cur === "TWD" ? 1 : trip.rates?.[cur] ?? null);
const twdOf = (e) => e.amount * e.rate;

// 這天以前換到某幣別的平均匯率（付出的台幣總額 ÷ 換到的外幣總額）。
// 這天以前沒換過，就用所有換錢紀錄；完全沒換過回傳 null。
function cashRate(list, cur, date) {
  const all = list.filter((e) => isExchange(e) && e.currency === cur);
  const before = all.filter((e) => e.date <= date);
  const use = before.length ? before : all;
  if (!use.length) return null;
  const paid = use.reduce((s, e) => s + e.fromAmount * e.fromRate, 0);
  const got = use.reduce((s, e) => s + e.amount, 0);
  return got > 0 ? {rate: paid / got, count: use.length} : null;
}

// 決定一筆支出該用的匯率。回傳 {rate, rateSource, rateDate, label}
async function autoRate(trip, list, {currency, date, payment}) {
  if (currency === "TWD") return {rate: 1, rateSource: "market", rateDate: date, label: ""};
  if (payment === "現金") {
    const c = cashRate(list, currency, date);
    if (c) return {rate: c.rate, rateSource: "cash", rateDate: date, label: `換錢均價（${c.count} 筆）`};
  }
  const m = await rateFor(currency, date);
  const base = m || {rate: tripRate(trip, currency), rateDate: null, source: "estimate"};
  if (!base.rate) return {rate: null, rateSource: "estimate", rateDate: null, label: "沒有匯率，請手動輸入"};
  const estimate = base.source !== "market";
  const fee = payment === "信用卡" ? cardFee(trip) : 0;
  const when = base.rateDate ? shortDate(base.rateDate) : "預設";
  return {
    rate: base.rate * (1 + fee),
    rateSource: estimate ? "estimate" : fee ? "card" : "market",
    rateDate: base.rateDate,
    label: (estimate ? `暫估（${when}匯率，連網後自動更新）` : `${when}市場匯率`) +
      (fee ? `＋刷卡手續費 ${fmt(fee * 100)}%` : "")
  };
}

// 已存的紀錄自動校正：暫估的改成那天的實際匯率；現金支出跟著最新的換錢均價走。
// 回傳有沒有改到資料。
async function reconcile(trip, list) {
  let changed = false;
  for (const e of list) {
    if (isExchange(e) || e.currency === "TWD") continue;
    if (e.rateSource !== "estimate" && e.rateSource !== "cash") continue;
    if (e.rateSource === "estimate" && navigator.onLine === false) continue;
    const r = await autoRate(trip, list, e);
    if (r.rate && r.rateSource !== "estimate" && Math.abs(r.rate - e.rate) > 1e-9) {
      Object.assign(e, await put("expenses", {...e, rate: r.rate, rateSource: r.rateSource, rateDate: r.rateDate}));
      changed = true;
    } else if (r.rate && e.rateSource === "estimate" && r.rateSource !== "estimate") {
      Object.assign(e, await put("expenses", {...e, rateSource: r.rateSource, rateDate: r.rateDate}));
      changed = true;
    }
  }
  return changed;
}

// ---- 總計卡片 ----
function summaryHTML(trip, spend, exchanges) {
  const total = spend.reduce((s, e) => s + twdOf(e), 0);
  const budget = (trip.budget || []).reduce((acc, b) => {
    const r = tripRate(trip, b.currency) || 0;
    return {min: acc.min + b.min * r, max: acc.max + b.max * r};
  }, {min: 0, max: 0});
  const pct = budget.max ? Math.min(100, (total / budget.max) * 100) : 0;
  const over = budget.max && total > budget.max;

  // 各幣別花了多少（原幣）
  const byCur = {};
  for (const e of spend) byCur[e.currency] = (byCur[e.currency] || 0) + e.amount;

  // 手上現金：換到的外幣 − 換出去的 − 用現金付掉的。
  // 只算在 App 裡「換到過」的幣別（例如在台灣銀行買的美金沒記在這裡，就不顯示美金，免得變負數）
  const cash = {};
  for (const x of exchanges) cash[x.currency] = (cash[x.currency] || 0) + x.amount;
  for (const x of exchanges) if (x.fromCurrency in cash) cash[x.fromCurrency] -= x.fromAmount;
  for (const e of spend) if (e.payment === "現金" && e.currency in cash) cash[e.currency] -= e.amount;

  const rateLine = Object.entries(trip.rates || {}).map(([c, r]) => `${sym(c)}1 = NT$${rateText(r)}`).join("・");

  return `
    <section class="exp-summary">
      <div class="exp-total">
        <span class="muted">已花費</span>
        <strong>${twd(total)}</strong>
        <span class="muted">${spend.length} 筆</span>
      </div>
      ${budget.max ? `
        <div class="bar${over ? " over" : ""}"><i style="width:${pct}%"></i></div>
        <div class="bar-label">
          <span>預算 ${twd(budget.min)}${Math.round(budget.max) !== Math.round(budget.min) ? "–" + twd(budget.max).slice(3) : ""}</span>
          <span>${over ? "超過預算" : "剩 " + twd(budget.max - total)}</span>
        </div>` : ""}
      ${Object.keys(byCur).length ? `<div class="exp-cur">${Object.entries(byCur)
        .map(([c, n]) => `<span>${money(c, n)}</span>`).join("")}</div>` : ""}
      ${Object.keys(cash).length ? `<div class="exp-cur">手上現金：${Object.entries(cash)
        .map(([c, n]) => `<span class="${n < 0 ? "neg" : ""}">${money(c, n)}</span>`).join("")}</div>` : ""}
      <details class="rates">
        <summary>匯率${trip.ratesDate ? `（${shortDate(trip.ratesDate)}）` : "（預設）"}：${esc(rateLine || "未設定")}</summary>
        <form id="rate-form" class="rate-form">
          <button type="button" id="rate-refresh">更新成最新匯率</button>
          <p class="hint" id="rate-msg">記帳時會自動用那天的匯率；這裡的匯率用在預算換算和沒網路時。</p>
          ${Object.entries(trip.rates || {}).map(([c, r]) => `
            <label>${sym(c)}1 = NT$<input name="${esc(c)}" value="${rateText(r)}" inputmode="decimal" required></label>`).join("")}
          <label>刷卡手續費<input name="cardFee" value="${fmt(cardFee(trip) * 100)}" inputmode="decimal" required>%</label>
          <button type="submit">儲存</button>
        </form>
      </details>
    </section>`;
}

// ---- 分類統計 ----
function categoriesHTML(trip, spend) {
  const total = spend.reduce((s, e) => s + twdOf(e), 0);
  const budgetOf = (name) => {
    const b = (trip.budget || []).find((x) => x.category === name);
    return b ? b.max * (tripRate(trip, b.currency) || 0) : 0;
  };
  const rows = CATEGORIES.map((c) => ({
    ...c,
    spent: spend.filter((e) => catOf(e.category) === c).reduce((s, e) => s + twdOf(e), 0),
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
const SOURCE_TAG = {cash: "換錢均價", card: "刷卡", estimate: "暫估", manual: "手動匯率"};

function rowHTML(e) {
  if (isExchange(e)) {
    return `
      <button type="button" class="exp-row exchange" data-id="${esc(e.id)}" style="--c: var(--accent)">
        <span class="stop-ico">${svg("money")}</span>
        <span class="exp-row-main">
          <b>換錢 ${money(e.fromCurrency, e.fromAmount)} → ${money(e.currency, e.amount)}</b>
          <small>${sym(e.currency)}1 = NT$${rateText(e.rate)}${e.note ? "・" + esc(e.note) : ""}</small>
        </span>
        <span class="exp-row-amt"><small>不計入花費</small></span>
      </button>`;
  }
  const c = catOf(e.category);
  const tag = SOURCE_TAG[e.rateSource];
  return `
    <button type="button" class="exp-row" data-id="${esc(e.id)}" style="--c: var(--c-${c.color})">
      <span class="stop-ico">${svg(c.icon)}</span>
      <span class="exp-row-main">
        <b>${esc(e.note || e.category)}</b>
        <small>${esc(e.category)}・${esc(e.payment || "")}${tag ? `・<span class="${e.rateSource === "estimate" ? "warn" : ""}">${tag}</span>` : ""}</small>
      </span>
      <span class="exp-row-amt">
        <b>${money(e.currency, e.amount)}</b>
        ${e.currency !== "TWD" ? `<small>${twd(twdOf(e))}</small>` : ""}
      </span>
    </button>`;
}

function listHTML(list) {
  if (!list.length) return `<p class="empty">還沒有記帳，按右下角「＋」記第一筆</p>`;
  const byDate = {};
  for (const e of list) (byDate[e.date] ||= []).push(e);
  return Object.keys(byDate).sort().reverse().map((date) => {
    const rows = byDate[date].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const sum = rows.filter((e) => !isExchange(e)).reduce((s, e) => s + twdOf(e), 0);
    return `
      <section class="exp-day">
        <div class="exp-day-head"><span>${shortDate(date)}</span><span>${twd(sum)}</span></div>
        <div class="exp-list">${rows.map(rowHTML).join("")}</div>
      </section>`;
  }).join("");
}

// ---- 表單（支出和換錢共用一個面板，上方切換）----
function formHTML(trip) {
  const curOptions = (list) => list.map((c) => `<option value="${esc(c)}">${esc(sym(c).trim())}</option>`).join("");
  const foreign = currencies(trip).filter((c) => c !== "TWD");
  return `
    <dialog id="exp-dialog" class="sheet">
      <form id="exp-form" novalidate>
        <div class="form-top">
          <h2 id="exp-title">記一筆</h2>
          <div class="seg kind-seg" role="radiogroup" aria-label="紀錄種類">
            <label><input type="radio" name="kind" value="spend" checked>支出</label>
            <label><input type="radio" name="kind" value="exchange">換錢</label>
          </div>
        </div>

        <!-- 支出 -->
        <div data-kind="spend">
          <div class="amount-row">
            <select name="currency" aria-label="幣別">${curOptions(currencies(trip))}</select>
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
        </div>

        <!-- 換錢 -->
        <div data-kind="exchange" hidden>
          <span class="field">付出</span>
          <div class="amount-row">
            <select name="fromCurrency" aria-label="付出的幣別">${curOptions(["TWD", ...foreign])}</select>
            <input name="fromAmount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="付出金額">
          </div>
          <span class="field">換到</span>
          <div class="amount-row">
            <select name="toCurrency" aria-label="換到的幣別">${curOptions(foreign)}</select>
            <input name="toAmount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="換到金額">
          </div>
          <div class="twd-preview" id="ex-preview"></div>
        </div>

        <label class="field">備註<input name="note" autocomplete="off" placeholder="例如：Grab 到碼頭"></label>
        <div class="field-row">
          <label class="field">日期<input type="date" name="date"></label>
          <label class="field"><span id="rate-label">匯率（1 外幣 = 台幣）</span><input name="rate" inputmode="decimal" autocomplete="off"></label>
        </div>
        <p class="hint" id="rate-source"></p>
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

let refreshing = false;   // 同一次打開 App 只在背景抓一次最新匯率

export async function renderExpenses(el, trip, _sub, message) {
  const list = await getByTrip("expenses", trip.id);
  const spend = list.filter((e) => !isExchange(e));
  const exchanges = list.filter(isExchange);

  el.innerHTML = `
    ${message ? `<p class="notice">${esc(message)}</p>` : ""}
    ${summaryHTML(trip, spend, exchanges)}
    ${categoriesHTML(trip, spend)}
    ${listHTML(list)}
    <button type="button" class="fab round hide-on-scroll" id="exp-add" aria-label="記一筆">${svg("plus")}</button>
    ${formHTML(trip)}`;

  const dialog = el.querySelector("#exp-dialog");
  const form = el.querySelector("#exp-form");
  const f = form.elements;
  const $ = (s) => el.querySelector(s);
  const error = $("#exp-error");
  const delBtn = $("#exp-delete");
  const rerender = (msg) => renderExpenses(el, trip, _sub, msg);
  let editing = null;      // 正在修改的那筆；新增時是 null
  let rateTouched = false; // 使用者自己改過匯率 → 不再自動帶
  let auto = null;         // 最近一次自動算出的匯率資訊
  let seq = 0;             // 避免慢回來的舊查詢蓋掉新的

  const kind = () => form.querySelector('input[name="kind"]:checked').value;
  const payment = () => form.querySelector('input[name="payment"]:checked')?.value || PAYMENTS[0];

  // 切換「支出／換錢」：顯示對應的欄位
  function showKind() {
    const k = kind();
    form.querySelectorAll("[data-kind]").forEach((d) => (d.hidden = d.dataset.kind !== k));
    $("#rate-label").textContent = k === "exchange" ? "付出幣別匯率（1 = 台幣）" : "匯率（1 外幣 = 台幣）";
    f.note.placeholder = k === "exchange" ? "例如：碼頭兌換所" : "例如：Grab 到碼頭";
  }

  function updatePreview() {
    const r = !rateTouched && auto?.rate ? auto.rate : toNumber(f.rate.value);
    if (kind() === "spend") {
      const a = toNumber(f.amount.value);
      $("#twd-preview").textContent = a > 0 && r > 0 && f.currency.value !== "TWD" ? "≈ " + twd(a * r) : "";
    } else {
      const from = toNumber(f.fromAmount.value), to = toNumber(f.toAmount.value);
      $("#ex-preview").textContent = from > 0 && to > 0 && r > 0
        ? `實際匯率 ${sym(f.toCurrency.value)}1 = NT$${rateText((from * r) / to)}` : "";
    }
  }

  // 依幣別、日期、付款方式自動帶匯率（使用者自己改過就不動）
  async function applyAutoRate() {
    if (rateTouched) return;
    const my = ++seq;
    const src = $("#rate-source");
    src.textContent = "查詢匯率中…";
    let r;
    if (kind() === "spend") {
      r = await autoRate(trip, list.filter((x) => x.id !== editing?.id),
        {currency: f.currency.value, date: f.date.value || today(), payment: payment()});
    } else {
      // 換錢：付出的幣別換成台幣用那天的市場匯率（台幣就是 1）
      const m = await rateFor(f.fromCurrency.value, f.date.value || today());
      const base = m || {rate: tripRate(trip, f.fromCurrency.value), source: "estimate"};
      r = {rate: base.rate, rateSource: base.source, rateDate: base.rateDate,
        label: f.fromCurrency.value === "TWD" ? "" : base.source === "market" ? `${shortDate(base.rateDate)}市場匯率` : "暫估匯率"};
    }
    if (my !== seq) return;
    auto = r;
    f.rate.value = r.rate ? rateText(r.rate) : "";
    src.textContent = r.label;
    updatePreview();
  }

  f.rate.oninput = () => {
    rateTouched = true;
    $("#rate-source").textContent = "手動輸入";
    updatePreview();
  };
  for (const name of ["amount", "fromAmount", "toAmount"]) f[name].oninput = updatePreview;
  for (const name of ["currency", "date", "fromCurrency"]) f[name].onchange = applyAutoRate;
  f.toCurrency.onchange = updatePreview;
  form.querySelectorAll('input[name="payment"]').forEach((x) => (x.onchange = applyAutoRate));
  form.querySelectorAll('input[name="kind"]').forEach((x) => (x.onchange = () => {
    showKind();
    rateTouched = false;
    applyAutoRate();
  }));

  // 打開表單：e 是要修改的那筆，不給就是新增
  function open(e) {
    editing = e || null;
    const last = lastUsed();
    const curs = currencies(trip);
    form.reset();
    $("#exp-title").textContent = e ? "修改" : "記一筆";
    const k = e && isExchange(e) ? "exchange" : "spend";
    form.querySelector(`input[name="kind"][value="${k}"]`).checked = true;
    form.querySelectorAll('input[name="kind"]').forEach((x) => (x.disabled = !!e));   // 修改時不能換種類
    showKind();

    f.date.value = e?.date || today();
    f.note.value = e?.note || "";
    if (k === "spend") {
      f.currency.value = e?.currency || (curs.includes(last.currency) ? last.currency : curs[0]);
      f.amount.value = e ? e.amount : "";
      const check = (name, value) => {
        const r = [...form.querySelectorAll(`input[name="${name}"]`)].find((x) => x.value === value);
        if (r) r.checked = true;
      };
      if (e) check("category", catOf(e.category).name);
      check("payment", e?.payment || last.payment || PAYMENTS[0]);
    } else {
      f.fromCurrency.value = e.fromCurrency;
      f.fromAmount.value = e.fromAmount;
      f.toCurrency.value = e.currency;
      f.toAmount.value = e.amount;
    }

    // 修改舊紀錄：保留原本的匯率；手動輸入過的不再自動帶
    rateTouched = !!e && (k === "exchange" || e.rateSource === "manual" || !e.rateSource);
    auto = null;
    if (e) {
      f.rate.value = rateText(k === "exchange" ? e.fromRate : e.rate);
      $("#rate-source").textContent = k === "exchange" ? "" : (SOURCE_TAG[e.rateSource] || (e.rateSource === "market" ? "市場匯率" : "手動輸入"));
      if (k === "spend") auto = {rate: e.rate, rateSource: e.rateSource, rateDate: e.rateDate};
    } else {
      f.rate.value = "";
      applyAutoRate();
    }
    delBtn.hidden = !e;
    error.hidden = true;
    updatePreview();
    dialog.showModal();
    if (!e) (k === "spend" ? f.amount : f.fromAmount).focus();
  }

  // 點按鈕：新增、點明細修改（用 onclick 指定，重畫時不會重複綁定）
  el.onclick = (ev) => {
    if (ev.target.closest("#exp-add")) return open();
    const row = ev.target.closest(".exp-row");
    if (row) open(list.find((x) => x.id === row.dataset.id));
  };
  $("#exp-cancel").onclick = () => dialog.close();

  delBtn.onclick = async () => {
    if (!editing || !confirm(isExchange(editing) ? "刪除這筆換錢紀錄？" : "刪除這筆記帳？")) return;
    await remove("expenses", editing.id);
    dialog.close();
    rerender();
  };

  const fail = (msg) => {
    error.textContent = msg;
    error.hidden = false;
  };

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    // 沒手動改過：存自動算出的精確匯率（輸入框只顯示 4 位小數）
    const rate = !rateTouched && auto?.rate ? auto.rate : toNumber(f.rate.value);
    const date = f.date.value;
    const note = f.note.value.trim() || null;
    if (!date) return fail("請選日期");

    if (kind() === "spend") {
      const amount = toNumber(f.amount.value);
      const category = form.querySelector('input[name="category"]:checked')?.value;
      if (!(amount > 0)) return fail("請輸入金額");
      if (!category) return fail("請選類別");
      if (!(rate > 0)) return fail("請輸入匯率");
      const src = rateTouched ? {rateSource: "manual", rateDate: null}
        : {rateSource: auto?.rateSource || "manual", rateDate: auto?.rateDate || null};
      await put("expenses", {
        ...(editing || {}),
        tripId: trip.id, date, amount, currency: f.currency.value, rate,
        ...src, category, payment: payment(), note
      });
      localStorage.setItem(LAST_KEY, JSON.stringify({currency: f.currency.value, payment: payment()}));
    } else {
      const fromAmount = toNumber(f.fromAmount.value), amount = toNumber(f.toAmount.value);
      if (!(fromAmount > 0)) return fail("請輸入付出金額");
      if (!(amount > 0)) return fail("請輸入換到金額");
      if (f.fromCurrency.value === f.toCurrency.value) return fail("付出和換到的幣別要不同");
      if (!(rate > 0)) return fail("請輸入付出幣別的匯率");
      await put("expenses", {
        ...(editing || {}),
        tripId: trip.id, kind: "exchange", date, note,
        fromCurrency: f.fromCurrency.value, fromAmount, fromRate: rate,
        currency: f.toCurrency.value, amount, rate: (fromAmount * rate) / amount
      });
    }
    dialog.close();
    // 新增或修改換錢後，現金支出的匯率要跟著重算
    await reconcile(trip, await getByTrip("expenses", trip.id));
    rerender();
  };

  // 匯率設定：手動改預設匯率和刷卡手續費
  $("#rate-form").onsubmit = async (ev) => {
    ev.preventDefault();
    const els = ev.target.elements;
    const rates = {};
    for (const c of Object.keys(trip.rates || {})) {
      const v = toNumber(els[c].value);
      if (!(v > 0)) return alert("匯率要大於 0");
      rates[c] = v;
    }
    const fee = toNumber(els.cardFee.value);
    if (!(fee >= 0 && fee < 20)) return alert("手續費請填 0–20 之間的數字");
    Object.assign(trip, await put("trips", {...trip, rates, cardFee: fee / 100}));
    rerender("已儲存");
  };

  // 「更新成最新匯率」：抓最新匯率寫進旅程預設匯率
  const updateTripRates = async () => {
    const r = await refreshLatest();
    if (!r) return false;
    const rates = {...trip.rates};
    for (const c of Object.keys(rates)) if (r.rates[c]) rates[c] = r.rates[c];
    Object.assign(trip, await put("trips", {...trip, rates, ratesDate: r.date}));
    return true;
  };
  $("#rate-refresh").onclick = async () => {
    $("#rate-msg").textContent = "更新中…";
    rerender((await updateTripRates()) ? "已更新成最新匯率" : "連不上匯率服務，請稍後再試");
  };

  // 背景工作（不擋畫面）：打開記帳時，抓最新匯率、校正暫估和現金匯率
  if (!refreshing && navigator.onLine !== false && !fetchedRecently()) {
    refreshing = true;
    updateTripRates().then(async (ok) => {
      const fixed = await reconcile(trip, list);
      if ((ok || fixed) && el.isConnected && !dialog.open) rerender(fixed ? "已更新暫估的匯率" : undefined);
    }).finally(() => (refreshing = false));
  } else if (!refreshing) {
    reconcile(trip, list).then((fixed) => {
      if (fixed && el.isConnected && !dialog.open) rerender("已更新匯率");
    });
  }
}
