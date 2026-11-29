// config.js：判斷現在是正式版還是 beta，給出各自用的名稱。
//
// 正式版和 beta 的程式檔完全一樣，只靠網址分辨：網址裡有 /beta/ 就是 beta。
// 這樣「搬到正式版」只要複製檔案，不用手動改名稱。
//
//                正式版                    beta
//   資料庫       travel-log                travel-log-beta
//   本機設定     tl-main-…                 tl-beta-…
//   初始資料     ./data/…                  ../data/…
// （service worker 的快取名稱在 sw.js 裡用同樣的方式判斷）

export const IS_BETA = location.pathname.includes("/beta/");

export const DB_NAME = IS_BETA ? "travel-log-beta" : "travel-log";

// localStorage 的鍵名前綴（例如記帳記住的上次付款方式）
export const STORAGE_PREFIX = IS_BETA ? "tl-beta-" : "tl-main-";

// 網站根目錄（/travel-log/），初始資料放在這底下的 data/
const ROOT = new URL(IS_BETA ? "../" : "./", location.href.split("#")[0]);
export const SEED_URL = new URL("data/seed-cebu-bohol.json", ROOT).href;
