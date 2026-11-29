// seed.js：第一次開 App、資料庫還沒有任何旅程時，自動匯入宿霧邦勞的初始資料。
// 初始資料用固定 id，所以重複匯入只會覆蓋，不會變成兩份。

import {dumpAll} from "./db.js";
import {importData} from "./backup.js";

const SEED_URL = "../data/seed-cebu-bohol.json";

// 資料庫是空的才匯入。回傳 true 表示這次有匯入。
export async function seedIfEmpty() {
  const trips = await dumpAll("trips");   // 含已刪除的：刪掉的旅程不要又自動長回來
  if (trips.length > 0) return false;
  await loadSeed();
  return true;
}

// 不管有沒有資料都重新匯入（之後「重新載入初始資料」按鈕可以用）
export async function loadSeed() {
  const res = await fetch(SEED_URL);
  if (!res.ok) throw new Error("讀不到初始資料");
  return importData(await res.json());
}
