# 旅遊疫情建議等級：矩陣批次編輯、預約上架、中英同編、開放資料（第九十一輪）

規格 BE-01（矩陣批次編輯、預約上架、中英同編）、INT-08（等級開放資料）、GOV-04（區域群組）、MIG-11（國家主檔的行政區）。
依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。寫入路徑沿用第七十七輪的 `scripts/lib/travel-level-publish.mjs`（見 [mcp.md](mcp.md)）。

## 1. 為什麼要矩陣與批次

現行作法是一國一國進表單改。同一波疫情（例：東南亞多國登革熱升溫）要重複十幾次，容易漏國，各國說明也常常前後寫得不一樣。
新後台 `/admin/travel-levels/` 把同一疾病的所有國家攤成一張格子：

1. **選疾病**：選單依「目前有建議的國家數」排序，下面是其他疾病。選好後顯示第一、二、三級各幾國。
2. **點選國家**：國家依區域分組（fieldset＋legend），每格寫出現在的等級（文字＋顏色）。可以搜尋（中文、英文、ISO 代碼）、只看某區域、只看目前有建議的國家；一鍵加選「新南向 18 國」「申根區」「移工主要來源國」「東協」、某個區域全部、畫面上全部、目前有建議的全部。第三級的國家無法勾選並寫明原因。
3. **選等級、寫說明**：解除／第一級／第二級三個大按鈕（radio 群組），第三級顯示但停用。中文、英文說明並排；空白就用該等級的標準說明。只選一國且該國有行政區主檔時，可以選分區。內部調整原因另一格，標明不公開。
4. **今天生效或預約**：預約日期限明天起 90 天內。
5. **預覽與送出**：瀏覽器先即時列出每國「現在 → 調整後 → 變化」。連上寫入系統時，送出分兩步：先請系統試算（以伺服器的判斷取代瀏覽器的預覽，退回的項目會寫原因），按鈕變成「確認送出 N 項」，再按才上線。表單任何地方改了，就回到第一步。沒有寫入系統的示範站則下載同格式 JSON。

為什麼送出要兩步而不加一道人審：與第七十七輪同理，疫情中心的決定就是正本，網站做機器把關（第三級鎖定、一次最多 30 國、退回超過 20% 整批保留、個資掃描）加上事後可見的紀錄。兩步是讓承辦人在上線前看到「系統實際會怎麼改」，不是多一個關卡。

## 2. 中英同編（summaryEn）

- 閘道的 `changes[]` 每筆多一個 `summaryEn`（300 字內、不能有中文字、同樣掃個資），寫進等級表的 `SummaryEn`。英文版目的地頁優先顯示它。
- 換等級但沒寫英文時，用等級定義的英文（`levelDefinitions[].descriptionEn`）。為什麼不沿用舊的英文：舊說明是寫給舊等級的，英文頁不能停在舊等級的說法。
- 同等級只改英文說明也算「重發」。
- `scripts/fetch-data.mjs` 重算等級表時會帶著 `SummaryEn`。官方匯出檔沒有這欄，所以排程抓取會蓋掉後台寫的英文。正式環境以新站等級表為正本後這個問題就不存在。過渡期間請疫情中心知道：現行官網改了等級，英文說明會回到標準說明。

## 3. 預約上架

- 預約的批次存在 `data/snapshots/travel-level-scheduled.json`（`pending[]`、`done[]`，`done` 保留 30 筆）。**不直接把未來日期寫進等級表**：前台、API、CSV、疾管家都直接讀等級表，混進未生效的建議，每個讀者都要自己判斷「生效了沒」，漏一個就會提早公告。
- 收預約時用「到期那天」試算一次，只存會改的項目和預覽摘要；全部退回或整批保留的就不收。
- 到期套用：`runDueSchedules()` 依日期先後逐批呼叫 `publishLevelChanges(startDate=預約日)`，與立即送出走同一條路、同一套檢查與版本紀錄（提交者寫「預約上架 tls-…」）。到期時等級表若已經被別人改成同等級，照常判斷成「不變」。
- 失敗的批次（例：版本紀錄失敗）留在預約檔，下一輪再試。等級表已經寫入的話，再試會判斷為不變，不會重複調整。
- 誰來跑：`npm run dev`／`scripts/serve.mjs` 有閘道時每小時檢查一次（啟動一分鐘後先跑一次）。設定 `TRAVEL_LEVEL_SCHEDULER=off` 可以關掉。正式環境由資訊室的排程器每小時跑 `npm run travel-levels:due`（`--list` 只列出不套用）。這支 CLI 直接寫資料檔、不經閘道的版本紀錄，只適用於資料檔就是正本的環境。
- **AI 代理人不能預約**（`X-CDC-Agent` 帶 `scheduledFor` 一律 403）。預約等於替未來的自己先按下送出，只開放本人在後台操作。
- 閘道端點：`GET /api/gateway/travel-levels/scheduled`、`POST /api/gateway/travel-levels/scheduled/{id}/cancel`、`POST /api/gateway/travel-levels` 帶 `scheduledFor`。權限同等級調整（疫情中心或跨單位角色）。稽核事件 `travel-level-schedule`（scheduled／rejected／cancelled）。

## 4. 區域群組與行政區主檔

`content/master/travel-regions.json`（schema：`schemas/master.json#/$defs/travelRegions`，建置時檢查成員都在國家主檔、行政區代碼以國碼開頭且不重複）：

- `groups[]`：新南向 18 國、申根區 29 國、移工主要來源國（越南、印尼、菲律賓、泰國）、東協 10 國。只用來在後台一鍵加選，前台不顯示。
- `subdivisions`：中國 31 個省級行政區、美國 50 州＋華盛頓特區（ISO 3166-2 代碼、中英文名）。閘道的 `area` 可以用中文名、代碼或英文名，寫進等級表一律用主檔的中文名，與現行等級表的 `Area` 一致。測試會檢查現行快照裡出現的分區都在主檔裡。
- `verified: false`：群組名單與行政區譯名是示範整理，請疫情中心確認。要支援其他國家的分區，在 `subdivisions` 加國碼即可。

**限制：同國同病只能有一筆**（全國或一個分區）。等級表重算時同病多區只留最高等級（`aggregateCountryLevels`），所以另一區的同病建議會被退回，請直接調整原本那一筆或先解除。要真正支援一國多區，需要改等級表的資料模型（以疾病＋分區為鍵），也會影響疾管家與開放資料的讀法，留待疫情中心確認需求後另案處理。

## 5. 開放資料 CSV

每次建置輸出（UTF-8 BOM，Excel 可直接開；以 `= + - @` 開頭的文字前置單引號，防 CSV 公式注入）：

| 路徑 | 內容 |
| --- | --- |
| `/travel/levels.csv` | 現行建議，一列一項：ISO2、國家、Country (EN)、區域、疾病、分區、等級、發布日、說明、Summary (EN)、全球背景提醒 |
| `/travel/level-changes.csv` | 近 400 天變化事件：日期、國家、疾病、分區、變化（新增／調升／調降／解除／重發）、原等級、新等級、說明 |

為什麼放在 `/travel/` 而不是 `/v1/`：`/v1/` 一律是 JSON 外殼並在 OpenAPI 描述，CSV 不適用那套契約（與 `/vaccines/schedule.csv` 同理）。前台目的地頁的「資料來源」卡與後台頁都有下載連結。

## 6. 無障礙

- 國家用原生 checkbox，Tab／空白鍵操作；依區域分 fieldset；每格同時寫等級文字（不只靠顏色，WCAG 1.4.1）；勾選時不重畫格子，焦點不會跳走。
- 等級用 radio 群組，外觀做成大按鈕，選中的有勾號與粗框；第三級停用並以 `aria-describedby` 說明原因。
- 已選數量、預覽、送出結果都放在 `role=status`；錯誤放在 `role=alert` 並移入焦點。
- `A11Y_ONLY=travel-levels npm run a11y`：桌機、手機 320、文字 200% 三種視窗 0 阻擋 0 警告，焦點遮蔽走查 0。

## 7. 檔案

- 規則（後台、建置、驗證共用）：`src/client/travel-matrix-rules.js`
- 後台：`src/templates/admin/travel-levels.mjs`、`src/client/admin/travel-levels.js`、`src/styles/travel-admin.css`（只有這頁載入）
- 寫入：`scripts/lib/travel-level-publish.mjs`（summaryEn、area）、`scripts/lib/travel-level-schedule.mjs`、`scripts/travel-levels-due.mjs`
- 測試：`tests/round91-travel-matrix.test.mjs`
