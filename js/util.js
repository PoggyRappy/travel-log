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

// ---- 精簡顯示用 ----
// 文字「長」的定義：超過 20 個字或有換行 → 預設收起來，點了才展開
export const isLong = (s) => !!s && (s.length > 20 || s.includes("\n"));

// 從文字裡抽出網址：網址變成按鈕，文字裡拿掉；「資料來源：」這種只剩標題的行也一起拿掉
// 回傳 {text, links:[{label, url}]}，label 是網站名稱（例如 jollibee.com.ph）
const URL_RE = /https?:\/\/[^\s<>"'）)」，、]+/g;
export function extractLinks(text) {
  const links = [];
  if (!text) return {text: "", links};
  const cleaned = text.replace(URL_RE, (url) => {
    url = url.replace(/[.,;:]+$/, "");
    if (!links.some((l) => l.url === url)) links.push({label: hostOf(url), url});
    return "";
  });
  const lines = cleaned.split("\n")
    .map((l) => l.replace(/[\s，,]*(資料)?來源\s*[：:]?\s*$/, "").trim())   // 句尾剩下的「來源：」拿掉
    .filter((l) => l && !/^(資料)?來源\s*[：:]?\s*$/.test(l));
  return {text: lines.join("\n").replace(/[ \t]+([，。、）])/g, "$1").trim(), links};
}

// 網址 → 網站名稱（拿掉 www.）
export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "連結"; }
}

// 連結按鈕的文字：短的（官網、查最新價）照用，太長就改用網站名稱
export const linkLabel = (l) => (l.label && l.label.length <= 6 ? l.label : hostOf(l.url));
