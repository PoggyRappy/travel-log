// rates.js：抓外幣對台幣的市場匯率（當天或指定日期），並存在手機裡給離線時用。
//
// 匯率從哪來（都免費、不用金鑰，只會送出幣別代碼）：
//   1. fawazahmed0 currency-api（jsDelivr）：可以查指定日期，每天更新
//   2. 同一份資料的備用網址（pages.dev）
//   3. open.er-api.com：只有最新匯率，前兩個都連不上時才用
// 抓到的是「1 台幣 = 多少外幣」，這裡換成「1 外幣 = 多少台幣」。
//
// 抓到的匯率存在 localStorage，格式：{"2026-11-29": {"PHP": 0.518, "USD": 32.1, ...}}
// 沒網路時，用離那天最近的一筆當「暫估」。

import {STORAGE_PREFIX} from "./config.js";
import {today} from "./util.js";

const CACHE_KEY = STORAGE_PREFIX + "rates";
const TIMEOUT = 6000;   // 每個來源最多等 6 秒

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}
function writeCache(date, rates) {
  const cache = readCache();
  cache[date] = rates;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* 空間不夠就不存 */ }
}

async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {signal: ctrl.signal, cache: "no-store"});
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// 「1 台幣 = x 外幣」→「1 外幣 = 1/x 台幣」，幣別代碼改成大寫
function invert(perTwd) {
  const out = {};
  for (const [code, v] of Object.entries(perTwd)) if (v > 0) out[code.toUpperCase()] = 1 / v;
  return out;
}

// 抓某一天（"YYYY-MM-DD"）或最新（"latest"）的匯率。回傳 {date, rates}；全部來源都失敗會丟錯。
export async function fetchRates(day = "latest") {
  const sources = [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/twd.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/twd.json`
  ];
  for (const url of sources) {
    try {
      const d = await getJSON(url);
      if (d?.twd) {
        const result = {date: d.date, rates: invert(d.twd)};
        writeCache(result.date, result.rates);
        return result;
      }
    } catch { /* 換下一個來源 */ }
  }
  if (day === "latest") {
    const d = await getJSON("https://open.er-api.com/v6/latest/TWD");
    if (d?.rates) {
      const date = new Date(d.time_last_update_unix * 1000).toISOString().slice(0, 10);
      const result = {date, rates: invert(d.rates)};
      writeCache(date, result.rates);
      return result;
    }
  }
  throw new Error("抓不到匯率");
}

// 從手機裡存的匯率，找離 date 最近的一天（先找之前的，沒有再找之後的）
function nearestCached(cur, date) {
  const cache = readCache();
  const days = Object.keys(cache).filter((d) => cache[d][cur]).sort();
  if (!days.length) return null;
  const before = days.filter((d) => d <= date);
  const d = before.length ? before[before.length - 1] : days[0];
  return {rate: cache[d][cur], rateDate: d};
}

// 某幣別在某一天的匯率。
// 回傳 {rate, rateDate, source}：source 是 "market"（抓到或存過那天的匯率）或 "estimate"（用別天的暫估）。
// 完全沒有資料時回傳 null，由呼叫的地方改用旅程預設匯率。
export async function rateFor(cur, date) {
  if (cur === "TWD") return {rate: 1, rateDate: date, source: "market"};
  const cache = readCache();
  if (cache[date]?.[cur]) return {rate: cache[date][cur], rateDate: date, source: "market"};

  if (navigator.onLine !== false) {
    try {
      // 今天或未來的日期：用最新匯率（當天的資料可能還沒出來）；過去的日期：查那一天
      const r = await fetchRates(date >= today() ? "latest" : date);
      if (r.rates[cur]) return {rate: r.rates[cur], rateDate: r.date, source: "market"};
    } catch { /* 改用暫估 */ }
  }
  const near = nearestCached(cur, date);
  return near ? {...near, source: "estimate"} : null;
}

// 最近 6 小時內有沒有抓過最新匯率（避免每次打開記帳都重抓）
const FETCHED_KEY = STORAGE_PREFIX + "rates-fetched";
export function fetchedRecently() {
  return Date.now() - Number(localStorage.getItem(FETCHED_KEY) || 0) < 6 * 3600 * 1000;
}

// 抓最新匯率並記下時間。回傳 {date, rates}，失敗回傳 null。
export async function refreshLatest() {
  try {
    const r = await fetchRates("latest");
    localStorage.setItem(FETCHED_KEY, String(Date.now()));
    return r;
  } catch {
    return null;
  }
}
