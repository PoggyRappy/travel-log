// db.js：IndexedDB 存取。其他檔案都透過這裡讀寫資料，不直接碰 IndexedDB。
//
// IndexedDB 是瀏覽器內建的資料庫，資料存在手機本機，離線也讀得到。
// 一個資料庫裡有好幾個「資料表」（object store），每筆資料用 id 當鑰匙。
// IndexedDB 原本的寫法是事件回呼，這裡包成 Promise，用的時候可以寫 await。
// 資料庫名稱由 config.js 決定：正式版 travel-log、beta travel-log-beta，兩邊資料互不影響。

import {DB_NAME} from "./config.js";

const DB_VERSION = 1;                // 之後要加資料表或索引時，把這個數字加 1

// 資料表名稱和 data/FORMAT.md 的陣列名稱一樣
export const STORES = ["trips", "dayPlans", "itineraryItems", "places", "expenses", "checklistItems"];

let dbPromise = null;

// 打開資料庫。第一次打開（或版本號變大）時會觸發 onupgradeneeded，在這裡建資料表。
function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, {keyPath: "id"});
        // 除了 trips，都要能「找出某趟旅行的全部資料」，所以建 tripId 索引
        if (name !== "trips") store.createIndex("tripId", "tripId");
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別的分頁（例如新版 App）要升級或刪除資料庫時，這個舊連線要主動關掉，
      // 不然對方會一直卡住、畫面一片空白。關掉後下次讀寫會自動重新打開。
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    // 被別的分頁的舊連線擋住：印出來方便除錯（對方關掉後會自動繼續）
    req.onblocked = () => console.warn("資料庫被其他開著的 App 分頁占用，請關掉其他分頁");
  });
  return dbPromise;
}

// 把 IndexedDB 的 request 轉成 Promise
const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// 取一個資料表，mode 是 "readonly" 或 "readwrite"
async function store(name, mode = "readonly") {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

// 讀一筆
export async function get(name, id) {
  return wrap((await store(name)).get(id));
}

// 讀整個資料表（不含已刪除的）
export async function getAll(name) {
  const rows = await wrap((await store(name)).getAll());
  return rows.filter((r) => !r.deleted);
}

// 讀某趟旅行在這個資料表的全部資料（不含已刪除的）
export async function getByTrip(name, tripId) {
  const s = await store(name);
  const rows = await wrap(s.index("tripId").getAll(tripId));
  return rows.filter((r) => !r.deleted);
}

// 數某趟旅行在這個資料表有幾筆
export async function countByTrip(name, tripId) {
  return (await getByTrip(name, tripId)).length;
}

// 新增或修改一筆：沒有 id 就產生新的，並更新 updatedAt
export async function put(name, row) {
  const data = {
    deleted: false,
    ...row,
    id: row.id || crypto.randomUUID(),
    updatedAt: new Date().toISOString()
  };
  await wrap((await store(name, "readwrite")).put(data));
  return data;
}

// 一次寫入很多筆（匯入用）：保留原本的 updatedAt，同 id 直接覆蓋
export async function putMany(name, rows) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, "readwrite");
    const s = tx.objectStore(name);
    for (const row of rows) s.put(row);
    tx.oncomplete = () => resolve(rows.length);
    tx.onerror = () => reject(tx.error);
  });
}

// 刪除：只把 deleted 改成 true（軟刪除），以後同步時其他裝置才知道這筆被刪了
export async function remove(name, id) {
  const row = await get(name, id);
  if (row) await put(name, {...row, deleted: true});
}

// 讀整個資料表，包含已刪除的（匯出備份用）
export async function dumpAll(name) {
  return wrap((await store(name)).getAll());
}
