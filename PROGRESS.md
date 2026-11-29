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
- [ ] 開啟 GitHub Pages → https://poggyrappy.github.io/travel-log/beta/
- [ ] 手機實測：加到主畫面、飛航模式、版本更新提示

## 已知問題
- service worker 只在電腦的 Claude 內建瀏覽器測過註冊失敗（這個瀏覽器不支援）；離線快取要等部署到 GitHub Pages 後用手機實測。
- Freedive Academy 的 WhatsApp「+1 555 706 6712」可能是虛構號碼，出發前要查證。
- 專案放在 OneDrive 資料夾：兩台電腦同時開時，OneDrive 同步可能和 git 衝突。建議用 git push/pull 交換進度，不要靠 OneDrive。
- 根目錄 `index.html` 目前只會導向 `/beta/`，正式版還沒上線。

## 下一步
1. 在 GitHub 的 Settings → Pages 開啟 GitHub Pages（main、/ (root)）
2. 手機測試 beta（方法見下）
3. 功能 2：每日行程時間軸（Claude 寫，附白話說明）

## 手機測試方法
- iPhone：用 Safari 開 `https://<帳號>.github.io/<repo>/beta/` → 分享 → 加入主畫面
- Android：用 Chrome 開同一個網址 → 右上選單 → 加到主畫面（或安裝應用程式）
- 離線：從主畫面開一次 App → 開飛航模式 → 關掉 App 再打開，旅程列表要還在
- 更新：改 `beta/sw.js` 的 VERSION 並 push → 等 1–2 分鐘 → App 切到背景再回來，上方會出現「有新版本」
