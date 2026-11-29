// price.js：報價的解析與台幣換算（行程和地點分頁共用）。

import {esc} from "./util.js";

// 備註裡的報價長這樣：「2026 年報價：約 ₱150–300」「2026 年報價：US$225」
// 這裡把它拆出幣別和金額，用旅程匯率換算台幣。認不出來的備註就照原文顯示。
const SYMBOL = {"₱": "PHP", "US$": "USD"};
export function parsePrice(note) {
  const m = /^2026 年報價：(約 )?(₱|US\$)([\d,]+)(?:–([\d,]+))?$/.exec(note || "");
  if (!m) return null;
  const num = (s) => Number(s.replace(/,/g, ""));
  const min = num(m[3]);
  return {est: !!m[1], symbol: m[2], currency: SYMBOL[m[2]], min, max: m[4] ? num(m[4]) : min};
}
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const range = (a, b) => fmt(a) + (Math.round(b) !== Math.round(a) ? "–" + fmt(b) : "");

export function priceHTML(note, rates) {
  if (!note) return "";
  const p = parsePrice(note);
  if (!p) return `<span class="pill">${esc(note)}</span>`;   // 例如「已付」
  const rate = rates?.[p.currency];
  const twd = rate ? `<span class="twd">≈ NT$${range(p.min * rate, p.max * rate)}</span>` : "";
  return `<span class="pill price">${p.est ? "約 " : ""}${p.symbol}${range(p.min, p.max)} ${twd}</span>`;
}
