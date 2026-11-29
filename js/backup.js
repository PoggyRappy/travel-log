// backup.js：匯入與匯出 JSON（格式見 data/FORMAT.md）。
// 初始資料、新旅程、備份都走這裡的 importData，所以只有一套匯入邏輯。

import {STORES, putMany, dumpAll} from "./db.js";

const FORMAT = "travel-log/v1";

// 匯入：檢查格式後，把每個陣列寫進同名的資料表。同 id 會覆蓋。
// 回傳每個資料表匯入了幾筆，例如 {trips: 1, itineraryItems: 40, ...}
export async function importData(obj) {
  if (!obj || obj.format !== FORMAT) {
    throw new Error("檔案格式不對（需要 " + FORMAT + "）");
  }
  const result = {};
  for (const name of STORES) {
    const rows = Array.isArray(obj[name]) ? obj[name] : [];
    const bad = rows.find((r) => !r || typeof r.id !== "string" || (name !== "trips" && !r.tripId));
    if (bad) throw new Error(name + " 有資料缺少 id 或 tripId");
    result[name] = rows.length ? await putMany(name, rows) : 0;
  }
  return result;
}

// 匯出：把所有資料表（含已刪除的）打包成一個物件
export async function exportData() {
  const out = {format: FORMAT, exportedAt: new Date().toISOString()};
  for (const name of STORES) out[name] = await dumpAll(name);
  return out;
}

// 匯出並下載成檔案，檔名例如 travel-log-2026-11-29.json
export async function downloadBackup() {
  const data = await exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: "application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "travel-log-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// 從使用者選的檔案匯入
export async function importFile(file) {
  const text = await file.text();
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error("不是有效的 JSON 檔");
  }
  return importData(obj);
}
