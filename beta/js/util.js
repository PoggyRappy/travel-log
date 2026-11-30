// util.js：各畫面共用的小工具（跳脫文字、日期計算）。

// 把文字放進 HTML 前先跳脫，避免資料裡的 < > 被當成標籤
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
  {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]
));

// "2027-02-09" → 本地時間當天 00:00 的 Date（直接 new Date("2027-02-09") 會變成 UTC，時區會差一天）
export function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// 今天的 "YYYY-MM-DD"
export function today() {
  const t = new Date();
  return [t.getFullYear(), t.getMonth() + 1, t.getDate()].map((n, i) => i ? String(n).padStart(2, "0") : n).join("-");
}

// 兩個 "YYYY-MM-DD" 相差幾天
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

// "2027-02-09" → "2/9（二）"
const WD = "日一二三四五六";
export function shortDate(s) {
  const d = parseDate(s);
  return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`;
}

// Google 地圖搜尋連結（不需要 API 金鑰）
export const mapsUrl = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);

// "2027-02-09" 加 n 天（n 可以是負的）→ "YYYY-MM-DD"
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
