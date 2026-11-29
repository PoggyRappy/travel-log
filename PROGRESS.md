# 進度

最後更新：2026-11-29

## 網址
- 正式版：https://poggyrappy.github.io/travel-log/
- beta（測試新功能）：https://poggyrappy.github.io/travel-log/beta/
- repo：https://github.com/PoggyRappy/travel-log（Public）

## 做到哪
- [x] 資料：旅程 JSON 格式 `data/FORMAT.md`；宿霧邦勞初始資料 `data/seed-cebu-bohol.json`（6 天、40 筆行程、26 個地點、21 項清單），對照表 `data/seed-mapping.md`
- [x] PWA 骨架：manifest、service worker（離線、新版提示）、IndexedDB、hash 路由、圖示
- [x] 功能 1：旅程列表 → 點進單趟旅行；匯出／匯入 JSON 備份
- [x] 功能 2：每日行程時間軸（`js/views/days.js`）
- [x] 功能 3：地點清單（`js/views/places.js`）
- [x] 功能 4：記帳（`js/views/expenses.js`）
- [x] 功能 5：出發前清單（`js/views/checklist.js`）
- [x] 手機確認：離線、加到主畫面、功能 2–4
- [x] 搬到正式版（sw 版本 2026-11-29-7）：
  - 正式版和 beta 程式完全一樣，靠網址判斷（`js/config.js`）
  - 正式版 service worker 不碰 `/beta/`，快取名稱分開（tl-main- / tl-beta-）
  - 搬移工具 `tools/release.js`
  - 修正：別的分頁要升級或刪除資料庫時，舊連線主動關閉，避免 App 卡成空白
- [ ] 手機確認功能 5、正式版

## 已知問題
- Claude 的內建瀏覽器不支援 service worker，離線和更新提示只能用手機測。
- 台幣換算是從備註「2026 年報價：…」解析出來的；備註格式不同就只顯示原文、不換算。
- 記帳類別名稱（餐飲／交通／活動／雜支）要和旅程預算的 category 一樣才對得上預算。
- 「旅行期間自動跳到今天」還沒實際測過（要等 2/9 或改手機日期）。
- Freedive Academy 的 WhatsApp「+1 555 706 6712」可能是虛構號碼，出發前要查證。
- 專案放在 OneDrive 資料夾：兩台電腦同時開時，OneDrive 同步可能和 git 衝突。建議用 git push/pull 交換進度，不要靠 OneDrive。
- 在這個中文 OneDrive 路徑下，Node 的 `fs.cpSync` 會讓程式直接結束，所以 `tools/release.js` 改用逐檔複製。

## 下一步
1. 手機加入正式版到主畫面，走一遍全部功能（含飛航模式），匯出一份備份
2. 第二版：旅行日記（含照片）、潛水日誌、Firebase 同步

## 手機測試方法
- iPhone：用 Safari 開網址 → 分享 → 加入主畫面
- Android：用 Chrome 開網址 → 右上選單 → 加到主畫面（或安裝應用程式）
- 離線：從主畫面開一次 App → 開飛航模式 → 關掉 App 再打開，旅程列表要還在
- 更新：改 `beta/sw.js` 的 VERSION（搬正式版時一起帶過去）並 push → 等 1–2 分鐘 → App 切到背景再回來，上方會出現「有新版本」
