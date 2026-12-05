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
- [x] 手機確認功能 5、正式版
- [x] 第二輪 1／5：記帳用當天匯率＋換錢紀錄（只在 beta，sw 2026-11-29-8）：自動抓那天的市場匯率、現金用換錢均價、刷卡加手續費、沒網路先暫估、連網自動校正、手上現金
- [x] 第二輪 2／5：在 App 編輯行程（新增、修改、刪除、↑↓排序、依時間自動排位置、自動對應或新增地點、編輯每天標題與提醒）
- [x] 第二輪 3／5：App 圖示改成 logo A「旅字＋航線」（各尺寸 PNG 用瀏覽器畫出，產生器在 scratchpad，沒放進 repo）
- [x] 第二輪 4／5：清單項目可設提醒時間，「加到日曆」打開 Google 日曆新增活動（不同步打勾）
- [x] 第二輪 5／5：「地點」改成「地圖」分頁：Leaflet＋OpenStreetMap，選日期顯示當天編號路線、Google 地圖導航整天路線、地址、官網、編輯地點（補座標、官網、電話）；初始資料補了 23 個地點的座標與地址
- [x] 第二輪五項搬到正式版（sw 2026-11-30-1），正式版首頁圖示改用 icons/favicon-32.png
- [x] 手機正式版：刪掉舊圖示、重新加入主畫面，確認新圖示與第二輪功能
- [x] 第三輪（只在 beta，sw 2026-11-30-2）：行程頁右下圓形「＋」直接進入編輯（變 ✓ 完成）；記帳改圓形「＋」、捲動時收起、頁面底部留白；旅程名稱旁鉛筆可改名稱、地區、出發／回程日，改出發日可勾「行程跟著移動」
- [x] 第三輪搬到正式版（sw 2026-11-30-2）
- [x] AI 整理（只在 beta，sw 2026-11-30-3）：行程編輯模式「AI 整理」→ 複製給 Claude 的指令（含目前行程、地點 id、格式、規則）→ 手機 Claude App 回 JSON → 貼回、預覽、確認匯入（`js/ai-import.js`）；不用 API 金鑰
- [x] 修正：依時間插入時，沒有更晚的時間就排在最後一個較早時間的後面（12:30 不再排到「下午」後面）
- [x] AI 整理搬到正式版（sw 2026-11-30-3）
- [x] 精簡顯示（正式版＋beta，sw 2026-12-05-1）：行程和地點卡片只顯示圖示、時間、標題、精簡按鈕；超過約 20 字的說明、台幣換算、備註、聯絡號碼、訊息範本收起來，點一下展開（右邊有 ⋯）；說明和備註裡的網址變成顯示網站名稱的按鈕
- [x] AI 整理預覽可編輯（正式版＋beta，sw 2026-12-05-2）：每筆可以修改、略過（可復原），可另外加一筆行程；略過的地點若被行程連到會提醒，匯入時那筆行程不連地點

## 已知問題
- Claude 的內建瀏覽器不支援 service worker，離線和更新提示只能用手機測。
- 台幣換算是從備註「2026 年報價：…」解析出來的；備註格式不同就只顯示原文、不換算。
- 記帳類別名稱（餐飲／交通／活動／雜支）要和旅程預算的 category 一樣才對得上預算。
- 匯率服務：fawazahmed0 currency-api（jsDelivr、pages.dev）為主，open.er-api.com 備援；三個都掛掉時用手機裡存的匯率或旅程預設匯率。
- 地圖要網路：Leaflet 從 unpkg 載入（SRI 檢查），底圖是 tile.openstreetmap.org；沒網路時只顯示清單。
- 地點座標來自 OpenStreetMap（Nominatim／Photon）。Sugbo Sentro、Bilar 人造森林等是 OSM 上的位置，和實際可能有幾十公尺差距。
- Google 地圖導航一條路線最多 9 個中途點；沒裝 Google 地圖 App、用瀏覽器開時只有 3 個。
- 改旅程出發日時，只移動每天的行程（dayPlans、itineraryItems）；記帳和清單提醒不會跟著移。
- AI 整理匯入只會新增／修改行程、地點、每日提醒、清單，不刪資料、不動記帳；同名地點沿用舊的；結果要靠 Claude 回的 JSON 正確，匯入前一定先看預覽。
- 個人資料檔（claude-project/、data/AI整理.txt）已加進 .gitignore，不會 push 到公開 repo。
- 「旅行期間自動跳到今天」還沒實際測過（要等 2/9 或改手機日期）。
- Freedive Academy 的 WhatsApp「+1 555 706 6712」可能是虛構號碼，出發前要查證。
- 專案放在 OneDrive 資料夾：兩台電腦同時開時，OneDrive 同步可能和 git 衝突。建議用 git push/pull 交換進度，不要靠 OneDrive。
- 在這個中文 OneDrive 路徑下，Node 的 `fs.cpSync` 會讓程式直接結束，所以 `tools/release.js` 改用逐檔複製。

## 下一步
1. 補 3 個沒座標的地點：Freedive Academy、Napaling 礁岩、Alona Seaside Grill
2. 以後想在 App 內直接呼叫 AI：要 Anthropic API 金鑰（存手機或 Cloudflare Worker 轉送），可沿用 ai-import.js 的指令與匯入邏輯
3. 第二版其他功能：旅行日記（含照片）、潛水日誌、Firebase 同步

## 手機測試方法
- iPhone：用 Safari 開網址 → 分享 → 加入主畫面
- Android：用 Chrome 開網址 → 右上選單 → 加到主畫面（或安裝應用程式）
- 離線：從主畫面開一次 App → 開飛航模式 → 關掉 App 再打開，旅程列表要還在
- 更新：改 `beta/sw.js` 的 VERSION（搬正式版時一起帶過去）並 push → 等 1–2 分鐘 → App 切到背景再回來，上方會出現「有新版本」
