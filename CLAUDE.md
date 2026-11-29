# 旅行記錄 PWA（travel-log）

## 這是什麼
Poggy 的個人旅行平台：每趟旅行都能在這裡查行程與資訊、記帳、寫日記、記潛水日誌。
第一趟是 2027/2/9–2/14 宿霧＋邦勞潛水之旅（資料在 `reference/` 裡的舊版行程網頁）。
第一版必須在 2027/1/31 前能在手機上穩定使用。

## 使用情境
- 主要在 iPhone / Android 手機上用，直式畫面，單手操作
- 旅途中網路常常不穩 → 所有功能都要能離線使用
- 開發者會在兩台電腦之間切換，也會用手機測試

## 技術選擇
- 純 HTML + CSS + JavaScript，不用框架、不需要 build，直接部署到 GitHub Pages
- PWA：manifest.json + service worker（離線快取，更新版本時要讓使用者拿到新版）
- 資料存在手機本機的 IndexedDB；提供「匯出／匯入 JSON 備份」
- 之後（第二階段）才接 Firebase 做跨裝置同步，現在先不要做，但資料結構要方便以後同步（每筆資料有 id、updatedAt）
- 介面文字一律繁體中文

## 資料結構
每筆資料都有 id、updatedAt（ISO 時間）、deleted（軟刪除）；除了 Trip，都有 tripId。
- Trip：名稱, 國家/地區, 開始日, 結束日, 主要幣別, 匯率 rates（對台幣，可多種，例如 {PHP:0.52, USD:32}）, 預算 budget[類別, 說明, 最低, 最高], 注意事項 notes[], 封面
- DayPlan：日期, 標題, 摘要, 提醒 alert, 注意事項 notes[]
- ItineraryItem：日期, 順序 order, 時間（文字，可填「晚餐」「下午」）, 類別（航班/交通/機車/船/潛水/景點/吃飯/住宿/換錢）, 標題, 說明, 地圖搜尋文字, placeId（可空）, 連結[], 重點 key, 備註
- Place：名稱, 類型（住宿/餐廳/潛水店/景點/交通/其他）, 地圖搜尋文字, 地址 address, 座標 lat／lng（OpenStreetMap 查的，查不到填 null）, 聯絡方式 contacts[種類, 值], 連結[], 備註
- Expense：日期, 金額, 幣別, 匯率 rate（那天的匯率）, 匯率來源 rateSource（market／card／cash／estimate／manual）, 匯率日期 rateDate, 類別, 付款方式, 備註 → 台幣 = 金額 × rate
  - 換錢也存在 Expense：kind = "exchange", 付出 fromCurrency／fromAmount／fromRate, 換到 currency／amount, rate = 付出台幣 ÷ 換到外幣；不算花費
  - 現金付外幣用換錢均價；刷卡用市場匯率 ＋ 手續費 trip.cardFee（預設 1.5%）；匯率來源見 `js/rates.js`
- ChecklistItem：項目, 分類, 順序, 是否完成, 提醒時間 remindAt（"2027-02-07" 或 "2027-02-07T09:00"，可加到 Google 日曆）
- JournalEntry：tripId, 日期, 文字, 照片(壓縮後存本機)
- DiveLog：tripId, 日期, 潛點, 最大深度, 潛水時間, 水溫, 能見度, 看到的生物, 備註

資料轉換規則：
- 價格寫進備註，前面加「2026 年報價：」，不建立成記帳資料
- 潛水店的詢價訊息範本放進該店的備註；資料來源連結放進旅程注意事項
- 原始資料沒有的欄位填 null，不要自己編（座標也一樣，查不到就留 null，讓使用者在 App 裡補）
- 初始資料之後補新欄位時，`js/seed.js` 的 patchFromSeed 會補進手機裡的舊資料（改 PATCH_VERSION 觸發）

## 功能優先順序
第一版（1/31 前）：
1. 旅程列表 → 進入單趟旅行
2. 每日行程時間軸（從 reference 資料匯入宿霧邦勞行程）
3. 地點清單（點擊開 Google 地圖）
4. 記帳（披索↔台幣、分類統計）
5. 出發前清單
6. 離線可用 + 加到主畫面 + JSON 備份
第二版：旅行日記（含照片）、潛水日誌、Firebase 同步、新增其他旅程的流程優化

## 工作規則
- 動手前先說明打算怎麼做，等我確認再改大範圍的東西
- 一次只做一個功能；做完告訴我怎麼在手機上測試
- 正式版在根目錄，新功能先做在 `/beta/` 測試，確認沒問題再搬到正式版
- 每完成一個功能就 commit，commit 訊息用中文簡短描述
- 每次收工前更新 `PROGRESS.md`：做到哪、已知問題、下一步
- 開工時先 `git pull`，並讀 `PROGRESS.md`
- 畫面上的說明文字要簡短
- beta 版用 IndexedDB「travel-log-beta」、快取名稱開頭「tl-beta-」；正式版用「travel-log」、「tl-main-」。程式靠網址有沒有 `/beta/` 自動判斷（`js/config.js`、`sw.js`），兩邊程式檔完全一樣
- 只改 `beta/` 裡的程式；搬到正式版用 `node tools/release.js`（複製 css、js、icons、sw.js 到根目錄）。`index.html`、`manifest.json` 兩邊各自維護，只差 App 名稱
- 每次要讓手機拿到新版，都要改 `beta/sw.js` 的 VERSION
- 初始資料和新旅程都用 `data/FORMAT.md` 的 JSON 格式；初始資料用固定 id，重複匯入時覆蓋
- 分工：程式全部由 Claude 寫；Poggy 負責看懂。每個功能做完要附白話說明：改了哪些檔、每個檔在做什麼、資料怎麼流動
- push 到 GitHub 前要先問過
