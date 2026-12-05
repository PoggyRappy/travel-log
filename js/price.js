// price.js：報價的解析與台幣換算（行程和地點分頁共用）。

import {esc} from "./util.js";
import {svg} from "./icons.js";

// 備註裡的報價長這樣：「2026 年報價：約 ₱150–300」「2026 年報價：US$225」「報價：NT$500」
// 這裡把它拆出幣別和金額，用旅程匯率換算台幣。認不出來的備註就照原文顯示。
export const SYMBOL = {"₱": "PHP", "US$": "USD", "NT$": "TWD"};
export const CURRENCY_SYMBOL = {PHP: "₱", USD: "US$", TWD: "NT$"};
export function parsePrice(note) {
  const m = /^(?:\d{4} 年)?報價：(約 )?(₱|US\$|NT\$)([\d,.]+)(?:–([\d,.]+))?$/.exec(note || "");
  if (!m) return null;
  const num = (s) => Number(s.replace(/,/g, ""));
  const min = num(m[3]);
  return {est: !!m[1], symbol: m[2], currency: SYMBOL[m[2]], min, max: m[4] ? num(m[4]) : min};
}

// 反過來：把幣別、金額組成報價文字（在 App 裡編輯行程時用）
export function formatPrice({currency, min, max, est}) {
  const s = CURRENCY_SYMBOL[currency] || "";
  const n = (v) => Number(v).toLocaleString("en-US");
  return `${new Date().getFullYear()} 年報價：${est ? "約 " : ""}${s}${n(min)}${max && max !== min ? "–" + n(max) : ""}`;
}
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const range = (a, b) => fmt(a) + (Math.round(b) !== Math.round(a) ? "–" + fmt(b) : "");

// 精簡版報價標籤：錢的圖示＋原幣金額（例如「₱300–450」），台幣放到展開後的詳細裡。
// 不是報價的短備註（例如「已付」）照原文；長備註回傳空字串，由詳細區顯示。
export function priceShortHTML(note) {
  if (!note) return "";
  const p = parsePrice(note);
  if (p) return `<span class="pill price">${svg("money")}${p.symbol}${range(p.min, p.max)}</span>`;
  return note.length <= 8 && !note.includes("\n") ? `<span class="pill">${esc(note)}</span>` : "";
}

// 展開後的報價說明：「約 ₱300–450（≈ NT$156–234）」
export function priceDetailText(note, rates) {
  const p = parsePrice(note);
  if (!p) return "";
  const rate = p.currency === "TWD" ? null : rates?.[p.currency];
  return `報價：${p.est ? "約 " : ""}${p.symbol}${range(p.min, p.max)}` +
    (rate ? `（≈ NT$${range(p.min * rate, p.max * rate)}）` : "");
}

export function priceHTML(note, rates) {
  if (!note) return "";
  const p = parsePrice(note);
  if (!p) return `<span class="pill">${esc(note)}</span>`;   // 例如「已付」
  const rate = p.currency === "TWD" ? null : rates?.[p.currency];
  const twd = rate ? `<span class="twd">≈ NT$${range(p.min * rate, p.max * rate)}</span>` : "";
  return `<span class="pill price">${p.est ? "約 " : ""}${p.symbol}${range(p.min, p.max)} ${twd}</span>`;
}
