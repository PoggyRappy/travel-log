# 旅程 JSON 格式（travel-log/v1）

初始資料、新旅程匯入、備份匯出都用這個格式。範例：`seed-cebu-bohol.json`。

## 最外層

```json
{
  "format": "travel-log/v1",
  "exportedAt": "2026-11-29T00:00:00.000Z",
  "trips": [],
  "dayPlans": [],
  "itineraryItems": [],
  "places": [],
  "expenses": [],
  "checklistItems": []
}
```

- 每個陣列對應 IndexedDB 的一個資料表，名稱相同。
- 匯入時用 `id` 比對：已有同 id 的資料就覆蓋，沒有就新增。
- 不需要的陣列可以省略或給空陣列。

## 每筆都有的欄位

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | 文字 | 唯一。初始資料用固定 id（例如 `cebu-d1-01`）；App 裡新增的用隨機 UUID |
| tripId | 文字 | 屬於哪趟旅行（trips 本身沒有這欄） |
| updatedAt | 文字 | ISO 時間，例如 `2026-11-29T00:00:00.000Z` |
| deleted | true / false | 刪除時改成 true，不真的刪掉（以後同步用） |

## trips

| 欄位 | 型別 | 說明 |
|---|---|---|
| name | 文字 | 旅程名稱 |
| region | 文字 | 國家／地區 |
| startDate / endDate | 文字 | `YYYY-MM-DD` |
| currency | 文字 | 主要幣別代碼，例如 `PHP` |
| rates | 物件 | 各幣別對台幣，例如 `{"PHP": 0.52, "USD": 32}` |
| budget | 陣列 | `{category, desc, min, max, currency}` |
| notes | 文字陣列 | 整趟旅行的注意事項、資料來源 |
| cover | 文字或 null | 封面圖片（之後再做） |

## dayPlans

| 欄位 | 型別 | 說明 |
|---|---|---|
| date | 文字 | `YYYY-MM-DD` |
| title | 文字 | 當天標題 |
| summary | 文字 | 一句話摘要 |
| alert | 文字或 null | 當天最重要的提醒 |
| notes | 文字陣列 | 其他注意事項 |

## itineraryItems

| 欄位 | 型別 | 說明 |
|---|---|---|
| date | 文字 | `YYYY-MM-DD`，對應 dayPlans 的 date |
| order | 數字 | 當天的排序，從 1 開始 |
| time | 文字 | `HH:MM`，也可以寫「晚餐」「下午」「—」 |
| category | 文字 | 航班／交通／機車／船／潛水／景點／吃飯／住宿／換錢 |
| title | 文字 | 標題 |
| desc | 文字或 null | 說明（怎麼去、要多久） |
| mapQuery | 文字或 null | Google 地圖搜尋文字，App 會組成地圖連結 |
| placeId | 文字或 null | 對應 places 的 id |
| links | 陣列 | `{label, url}` |
| key | true / false | 是否為重點 |
| note | 文字或 null | 備註；報價寫成「2026 年報價：₱300–500」 |

## places

| 欄位 | 型別 | 說明 |
|---|---|---|
| name | 文字 | 名稱 |
| type | 文字 | 住宿／餐廳／潛水店／景點／交通／其他 |
| mapQuery | 文字或 null | Google 地圖搜尋文字 |
| address | 文字或 null | 地址 |
| lat / lng | 數字或 null | 座標（緯度、經度），地圖分頁用；查不到填 null |
| contacts | 陣列 | `{type, value}`，type 例如 電話、WhatsApp、Email、Instagram |
| links | 陣列 | `{label, url}` |
| note | 文字或 null | 備註，可多行 |

## expenses

| 欄位 | 型別 | 說明 |
|---|---|---|
| date | 文字 | `YYYY-MM-DD` |
| amount | 數字 | 原幣金額 |
| currency | 文字 | 幣別代碼 |
| rate | 數字 | 1 單位原幣 = 多少台幣；台幣 = amount × rate |
| rateSource | 文字或 null | 匯率怎麼來的：market（那天市場匯率）、card（市場匯率＋刷卡手續費）、cash（換錢均價）、estimate（暫估，連網後自動更新）、manual（手動） |
| rateDate | 文字或 null | 匯率是哪一天的 |
| category | 文字 | 類別（換錢沒有） |
| payment | 文字 | 付款方式：現金／信用卡／其他（換錢沒有） |
| note | 文字或 null | 備註 |
| kind | 文字或沒有 | 換錢紀錄填 `exchange`；一般支出不用填 |
| fromCurrency / fromAmount / fromRate | 文字／數字／數字 | 換錢才有：付出的幣別、金額、那天對台幣的匯率 |

換錢紀錄的 currency／amount 是換到的外幣，rate = fromAmount × fromRate ÷ amount（實際換到的匯率），不算進花費。

trips 另有兩個欄位：`cardFee`（刷卡手續費，0.015 = 1.5%）、`ratesDate`（rates 是哪天抓的）。

## checklistItems

| 欄位 | 型別 | 說明 |
|---|---|---|
| text | 文字 | 項目內容 |
| category | 文字 | 分類 |
| order | 數字 | 排序 |
| done | true / false | 是否完成 |
| remindAt | 文字或 null | 提醒時間：`YYYY-MM-DD`（整天）或 `YYYY-MM-DDTHH:MM` |

## 請 AI 整理新旅程時

把這份檔案和原始行程一起給 AI，要求它：
- 只輸出符合本格式的 JSON
- id 用「旅程代號-類型-編號」，例如 `tokyo-d2-03`、`tokyo-p-hotel`
- 原始資料沒有的欄位填 null，不要自己編
