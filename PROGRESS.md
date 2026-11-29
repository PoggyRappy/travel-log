# 進度

最後更新：2026-11-29

## 做到哪
- [x] CLAUDE.md 更新資料結構與工作規則
- [x] 旅程 JSON 格式：`data/FORMAT.md`
- [x] 宿霧邦勞初始資料：`data/seed-cebu-bohol.json`（6 天、40 筆行程、26 個地點、21 項清單），對照表 `data/seed-mapping.md`
- [x] git 初始化（分支 main）
- [x] `/beta/` PWA 骨架：manifest、service worker、IndexedDB、hash 路由、圖示
- [x] 功能 1：旅程列表 → 點進單趟旅行（4 個分頁目前是佔位畫面）
- [x] 匯出／匯入 JSON 備份（在旅程列表下方）
- [x] 接上 GitHub remote（https://github.com/PoggyRappy/travel-log，Public）、push
- [x] 開啟 GitHub Pages → https://poggyrappy.github.io/travel-log/beta/（手機打得開）
- [x] 手機實測：加到主畫面、飛航模式離線可用
- [x] 決定 repo 維持 Public（個人行程照樣放在 repo）
- [x] 功能 2：每日行程時間軸（`beta/js/views/days.js`），sw 版本 2026-11-29-2
- [x] 功能 2 已部署（sw 2026-11-29-2）
- [x] 功能 3：地點清單（`beta/js/views/places.js`），sw 版本 2026-11-29-3；圖示、報價抽成共用的 `icons.js`、`price.js`
- [x] 功能 3 已部署（sw 2026-11-29-3）
- [x] 功能 4：記帳（`beta/js/views/expenses.js`），sw 版本 2026-11-29-4：新增／修改／刪除、多幣別、每筆存當下匯率、分類統計對預算、可改旅程匯率
- [x] 功能 3、4 已部署，手機確認正常
- [x] 功能 5：出發前清單（`beta/js/views/checklist.js`），sw 版本 2026-11-29-5：打勾、只看未完成、編輯模式（改字、刪除、新增項目、新增分類）
- [ ] 手機確認功能 5

## 已知問題
- Claude 的內建瀏覽器不支援 service worker，離線和更新提示只能用手機測。
- 台幣換算是從備註「2026 年報價：…」解析出來的；備註格式不同就只顯示原文、不換算。
- 「複製」按鈕在 Claude 的內建瀏覽器測不到（剪貼簿權限），要用手機確認。
- 記帳類別名稱（餐飲／交通／活動／雜支）要和旅程預算的 category 一樣才對得上預算。
- 「旅行期間自動跳到今天」還沒實際測過（要等 2/9 或改手機日期）。
- Freedive Academy 的 WhatsApp「+1 555 706 6712」可能是虛構號碼，出發前要查證。
- 專案放在 OneDrive 資料夾：兩台電腦同時開時，OneDrive 同步可能和 git 衝突。建議用 git push/pull 交換進度，不要靠 OneDrive。
- 根目錄 `index.html` 目前只會導向 `/beta/`，正式版還沒上線。

## 下一步
1. 手機確認功能 5
2. 功能 6 收尾：離線、加到主畫面、JSON 備份都已做，剩整體在手機上走一遍
3. 把 beta 搬到正式版（根目錄），正式版用 IndexedDB「travel-log」

## 手機測試方法
- iPhone：用 Safari 開 https://poggyrappy.github.io/travel-log/beta/ → 分享 → 加入主畫面
- Android：用 Chrome 開同一個網址 → 右上選單 → 加到主畫面（或安裝應用程式）
- 離線：從主畫面開一次 App → 開飛航模式 → 關掉 App 再打開，旅程列表要還在
- 更新：改 `beta/sw.js` 的 VERSION 並 push → 等 1–2 分鐘 → App 切到背景再回來，上方會出現「有新版本」
