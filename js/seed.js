// seed.js：初始資料（宿霧邦勞）。
//   seedIfEmpty：第一次開 App、資料庫還沒有任何旅程時，自動匯入。
//   patchFromSeed：初始資料之後補了新欄位（例如地點的座標、地址、官網）時，
//                  把它們補進手機裡已經有的資料，不動使用者改過的其他內容。每個版本只補一次。
// 初始資料用固定 id，所以重複匯入只會覆蓋，不會變成兩份。

import {dumpAll, put} from "./db.js";
import {importData} from "./backup.js";
import {SEED_URL, STORAGE_PREFIX} from "./config.js";

const PATCH_KEY = STORAGE_PREFIX + "seed-patch";
const PATCH_VERSION = "geo-1";   // 之後再補別的欄位時，改這個名稱就會再補一次

async function fetchSeed() {
  const res = await fetch(SEED_URL);
  if (!res.ok) throw new Error("讀不到初始資料");
  return res.json();
}

// 資料庫是空的才匯入。回傳 true 表示這次有匯入。
export async function seedIfEmpty() {
  const trips = await dumpAll("trips");   // 含已刪除的：刪掉的旅程不要又自動長回來
  if (trips.length > 0) return false;
  await importData(await fetchSeed());
  localStorage.setItem(PATCH_KEY, PATCH_VERSION);   // 剛匯入的已經是最新，不用再補
  return true;
}

// 不管有沒有資料都重新匯入（之後「重新載入初始資料」按鈕可以用）
export async function loadSeed() {
  return importData(await fetchSeed());
}

// 補座標、地址、官網：只補手機裡「還沒有」的欄位；連結只加沒有的
export async function patchFromSeed() {
  if (localStorage.getItem(PATCH_KEY) === PATCH_VERSION) return 0;
  const seed = await fetchSeed();
  const mine = new Map((await dumpAll("places")).map((p) => [p.id, p]));
  let n = 0;
  for (const s of seed.places || []) {
    const p = mine.get(s.id);
    if (!p) continue;
    const add = {};
    if (p.lat == null && s.lat != null) Object.assign(add, {lat: s.lat, lng: s.lng});
    if (!p.address && s.address) add.address = s.address;
    const links = [...(p.links || [])];
    for (const l of s.links || []) if (!links.some((x) => x.url === l.url)) links.push(l);
    if (links.length !== (p.links || []).length) add.links = links;
    if (Object.keys(add).length) {
      await put("places", {...p, ...add});
      n++;
    }
  }
  localStorage.setItem(PATCH_KEY, PATCH_VERSION);
  return n;
}
