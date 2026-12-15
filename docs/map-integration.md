# 新官網 × 登革熱地圖 × 疫苗地圖：一次選縣市、不離站、不迷路（第八十輪）

給同事（OASIS、急性傳染病組、疫情中心、公關室）與資訊室、未來的維運廠商看。前兩份方案
（[denguemap-integration.md](denguemap-integration.md)、[vaxmap-integration.md](vaxmap-integration.md)）
把「連得過去」做完了；這一份處理「連過去之後體驗斷掉」的問題，並回答「疫苗地圖的院所資料該從哪裡來」。

## 0. 現在哪裡不順（2026-12-14 盤點）

| 斷點 | 現況 | 民眾感受 |
| --- | --- | --- |
| 選了兩次縣市 | 登革熱地圖用 `county=64000`，疫苗地圖用 `city=高雄市`，本站不記得你住哪 | 每個入口都要重選 |
| 一按就離站 | 所有地圖入口都「開新視窗 ↗」 | 分頁越開越多，回不來原本讀到的段落 |
| 疫苗頁看不到答案 | 「附近哪裡能打、今天有沒有開、有沒有貨」要進地圖才知道 | 多一次跳轉才得到最想要的資訊 |
| 數字只有全國 | 登革熱小卡只有全國數字 | 「我這裡要不要緊張」答不出來 |
| 問答不懂縣市 | 「臺北哪裡打流感疫苗」→ 給全國地圖 | 還要自己再篩一次 |
| 院所資料靠爬 | vaxmap 每天兩次從現站分頁打 API（約 280 次請求、97 MB），只能在國內機器跑 | 資料品質無人負責、隨時可能斷 |

## 1. 目標體驗（一句話）

**選一次縣市，本站每個地圖入口、接種點清單、登革熱小卡都已經是你那裡的資料；要看地圖時，地圖在本站裡滑出來，關掉就回到原本讀的地方。**

## 2. 原型端做了什麼（本輪實作）

| 功能 | 說明 | 位置 |
| --- | --- | --- |
| 我的縣市 | `content/master/counties.json`（22 縣市：5 碼代碼、疫苗地圖用名、英文、別名）＋ `src/client/county-pref.js`（只存縣市代碼於 localStorage，不存座標；同頁所有元件與其他分頁即時同步） | 主檔＋共用模組 |
| 附近接種點 | 流感／新冠／肺鏈疫苗頁與抗病毒藥劑入口直接列出「你縣市裡今天有看診、有庫存」的前 5 家（可選「用我的位置」改依距離排序，座標只在瀏覽器記憶體計算），每家有撥號、在地圖上看；下方「看全部 N 家」帶縣市、品項、今日、有庫存深連結。資料時間與免責同時顯示，超過 36 小時不顯示清單只留按鈕 | 疫苗頁 |
| 接種點快照 | 建置時抓 vaxmap 發布的 `hospitals.json`（Pages → data 分支 raw 備援），白名單驗證後切成每縣市一個小檔 `v1/vaccine-sites/{縣市代碼}.json` 與 `v1/vaccine-sites/summary.json`；失敗沿用前次、從無快照則元件退回只顯示按鈕 | `scripts/lib/vaxmap.mjs` |
| 地圖滑出面板 | 地圖連結加 `data-map-sheet`：點擊在本站開全螢幕面板載入地圖（登革熱地圖用嵌入模式），Esc／返回鍵關閉並回到原捲動位置；Ctrl／⌘ 點擊、中鍵、沒有 JS 時維持開新視窗 | 共用元件 |
| 縣市版登革熱小卡 | 登革熱頁小卡多一行「你的縣市：今年本土 N 例、境外 M 例」，數字取自同一份建置時快照（`byCounty`），並帶縣市深連結 | `_denguemap.mjs` |
| 問答懂縣市 | 「臺北哪裡打流感疫苗」行動鈕帶 `city=臺北市`；「高雄登革熱」地圖鈕帶 `county=64000`；「嘉義」「新竹」這類同名縣市不猜，給全國 | 答案引擎 |
| 資料目錄 | 登錄 `dataset.vaccine-sites`（Owner 急性傳染病組，`twice-daily`＝36 小時門檻） | `content/datasets/` |

為什麼本站可以列院所，卻不違反 vaxmap 方案「本站不自己列院所」的原則：那條原則擔心的是**把庫存寫死在內容裡**（審閱、翻譯、快取會把舊庫存固化）。本輪的清單不進內容檔、不進答案引擎索引，是建置時從 vaxmap 正本切出的唯讀快照，每 2 小時隨建置更新、帶資料時間、超時就收起來；院所與庫存的正本仍只有 vaxmap 一份。

為什麼用滑出面板而不是在頁面裡直接嵌地圖：地圖在頁面中段會吃掉捲動手勢（手機尤其明顯），且每頁載入地圖圖磚太重。面板只在使用者要看地圖時才載入，關掉即釋放。

### 2.1 接種點快照與 `v1/vaccine-sites/` 的資料契約

| 檔案 | 內容 |
| --- | --- |
| `data/snapshots/vaccine-sites.json` | `node scripts/fetch-data.mjs --vaxmap` 寫入（`pages.yml` 每次建置前跑、不 commit；02 UTC 完整 fetch 一起回寫）。`{ schema, mode: live\|missing, fetchedAt, sourceUrl, generatedAt（vaxmap meta.generatedAt）, count, dropped, droppedSample[], lastLiveAttempt?, sites[] }`，sites 一列一行、依 id 排序（git diff 看得懂） |
| `v1/vaccine-sites/summary.json` | `data`：`{ mode: live\|kept\|missing, state: ok\|stale\|missing, generatedAt, fetchedAt, maxAgeHours: 36, source, sourceUrl, count, groups{群組→品項}, offer{flu,covid,pcv,antiviral}, inStock{…}, byCounty{5 碼: { name, nameEn, count, offer, inStock, center[lat,lng], path\|null }} }` |
| `v1/vaccine-sites/{5 碼縣市碼}.json` | `data`：`{ code, name, nameEn, generatedAt, count, sites[{ id, code, name, nameEn?, dist, distEn?, addr, tel, lat, lng, hours[7], stock{品項:0\|1}, apptTel?, apptUrl? }] }`；精簡 JSON；沒有院所的縣市不出檔（`path: null`） |

驗證（`scripts/lib/vaxmap.mjs`）：串流大小上限 4 MB；欄位型別與長度、座標在臺澎金馬外框內、縣市必須是 22 縣市主檔的名稱、品項 id 白名單、`apptUrl` 只收 https；不合格的列丟掉（計數＋前 10 個原因），有效列少於 4,000 整份拒收、沿用前次。醫事機構代碼是 10 碼，分院區另加 1 個英文字母（`0101090517a`、`0433050018B`）。

時效：元件以**瀏覽器的真實時間**比對 `generatedAt`，超過 36 小時收起清單、只留地圖按鈕（建置時的 `state` 只供參考——靜態檔可能被 CDN 快取很久）。資料目錄 `twice-daily`＝1.5 天，`lastUpdated` 只到日，所以治理待辦是「落後 2 個日曆日」。

### 2.2 嵌入的登革熱地圖與「我的縣市」雙向同步（第八十二輪）

地圖那邊（denguemap PR #21，`docs/embedding.md` §3）提供 `postMessage` 訊息，本站由 `src/client/denguemap-sync.js` 接上。地圖面板（`map-sheet.js`）與登革熱地圖專區的內嵌地圖都會同步。

| 方向 | 訊息 | 本站怎麼處理 |
| --- | --- | --- |
| 本站 → 地圖 | `{ type: 'denguemap:set', county: '64000' \| null }` | 讀者在本站換縣市（頁首選單、小卡、別的分頁）時，對已回報過、且正在看有縣市篩選視圖（map／vector／trends）的地圖送出；地圖不重載就切換 |
| 地圖 → 本站 | `{ type: 'denguemap:state', view, county, caseType }` | 地圖載入後的第一則：iframe 網址沒帶縣市、而讀者已選縣市 ⇒ 送 `set` 讓地圖跟上。之後的：讀者在地圖裡換縣市 ⇒ 寫入「我的縣市」，本頁小卡、連結、接種點清單一起更新 |
| 地圖 → 本站 | `{ type: 'denguemap:height', px }` | 忽略（面板全螢幕、內嵌高度由 CSS 決定） |

病例類別欄位叫 `caseType`（`type` 已是訊息類型）。

為什麼這樣定：

- **只信任自己放的 iframe**：只認標了 `data-dm-sync` 的 iframe，訊息必須 `event.source` 是該 iframe、`event.origin` 是該 iframe 網址的來源；送出時 `targetOrigin` 也指定該來源，不用 `'*'`。別的網站或頁面上其他 iframe 改不了讀者的偏好，也收不到讀者選的縣市。
- **等地圖說「好了」才送**：地圖載入完成前收到的訊息會被丟掉，所以每個 iframe 都等第一則 `state` 才送 `set`。
- **iframe 網址本來就指定縣市就不覆蓋**：例如指向某鄉鎮的連結，尊重連結的意圖。
- **地圖選「全國」不清除偏好**：「我的縣市」是讀者在本站設定的，看一下全國不代表要取消；同理，在本站清除偏好也不把地圖拉回全國。
- **referrer 只送來源**：登革熱地圖 iframe 改用 `referrerpolicy="strict-origin"`（只送 `https://ancientsky.github.io`，不含路徑）。Firefox 沒有 `location.ancestorOrigins`，地圖要靠 referrer 才知道父頁是誰、能不能回報。第八十三輪起疫苗地圖也改 `strict-origin`（見 §2.3）。
- **防迴圈**：與地圖最後回報的縣市相同就不送，與目前偏好相同就不寫。

載入：`county-boot.js` 只在頁面有登革熱地圖面板連結或 `iframe[data-dm-sync]` 時才動態載入 `denguemap-sync.js`，不進 `ui.js`，答案引擎頁 JS 預算不變。測試：`tests/round82-denguemap-sync.test.mjs`（端到端用 Playwright 攔截真實地圖網域、放一個照協定運作的假地圖）。

### 2.3 嵌入的疫苗地圖：嵌入模式與「我的縣市」雙向同步（第八十三輪）

地圖那邊（vaxmap-next PR #17，`docs/EMBEDDING.md`）做了嵌入模式與 `postMessage`；本站由 `src/client/vaxmap-sync.js` 接上，規則與 §2.2 登革熱地圖**刻意一致**（同一套信任、等第一則、不覆蓋網址指定、全部縣市不清偏好、防迴圈）。

| 方向 | 訊息 | 本站怎麼處理 |
| --- | --- | --- |
| 本站 → 地圖 | `{ type: 'vaxmap:set', city: '高雄市' }` | 讀者在本站換縣市時，對已回報過的面板地圖送出；地圖不重載就切換 |
| 地圖 → 本站 | `{ type: 'vaxmap:state', city, dist, groups, products, today, stock, id }` | 只取 `city`（主檔正式名稱或 `''`＝全部縣市，其他整則不收）。第一則：網址沒帶 `city`、讀者已選縣市 ⇒ 送 `set`；之後讀者在地圖裡換縣市 ⇒ 寫入「我的縣市」 |

為什麼這樣定（與登革熱不同之處）：

- **欄位是縣市名不是代碼**：疫苗地圖的深連結本來就用 `city=高雄市`（臺字寫法），與 `content/master/counties.json` 的 `name` 相同；本站收到後用主檔換回 5 碼再寫偏好。別名（台北市）不收——地圖送的一定是正式名稱，收別名只會多一個被誤用的入口。
- **嵌入模式放在 hash**：面板載入時在網址 hash 加 `embed=1`（`vaxmap-embed.js`），因為疫苗地圖的狀態（`g`、`city`、`lang`）全在 hash；地圖只剩搜尋、篩選、地圖、清單，底部有「開完整版 ↗」。面板的「開新視窗」仍是原連結（完整版）。
- **另寫一支而不併進 `denguemap-sync.js`**：兩邊訊息格式不同，硬併要在每個判斷裡分支，反而難讀；兩支開頭都註明「改一邊請對照另一邊」。
- **兩邊都要放行**：地圖端只對白名單網域（vaxmap `public/js/config.js`，目前 `https://ancientsky.github.io`）回報與接受 `set`；正式上線時兩邊的網域設定要一起改（本站 CSP `frame-src`、地圖端白名單與 `frame-ancestors`）。

載入：`county-boot.js` 只在頁面有 `a[data-map-sheet="vaxmap"]` 或 `iframe[data-vx-sync]` 時才載入 `vaxmap-sync.js`，答案引擎頁 JS 預算不變。測試：`tests/round83-vaxmap-sync.test.mjs`（純函式＋假疫苗地圖端到端）。

#### 院所資訊有誤回報（`/vaccines/sites/report/`）

**決定（Yulun，2026-12-15）：「先由資訊室收」。** 回報只送一個單位，目前是資訊室（`content/master/units.json` 的 `unit.it`）。日後要改由轄區衛生局或業務組室收，只要改 `site.config.mjs` 的 `forms.siteReport.receiver`（頁面上的收件單位跟著變）與建置時的 `FORM_SITE_REPORT_ENDPOINT`（送到哪個系統），**不必改程式**。

地圖端院所卡片的「資訊有誤？」連到 `{新官網}{語言路徑}/vaccines/sites/report/?code={醫事機構代碼}`，只帶代碼。本頁七種語言都產生（vaxmap 有七語連結，韓文連英文），所以不會連到 404。

| 項目 | 做法 | 為什麼 |
| --- | --- | --- |
| 欄位 | 院所代碼（`?code=` 預填）、錯誤類型（地址或位置錯誤／電話錯誤／看診時段錯誤／已歇業或未提供此疫苗／庫存與現場不符／其他）、說明（≤ 500 字，選「其他」時必填） | 處理的人要的是「哪一家、哪裡錯、正確是什麼」 |
| 不收個資 | 沒有姓名、電話、email 欄；頁面明寫「請不要在說明寫個人資料」；說明裡出現 email、身分證／居留證號會擋下（電話不擋：「電話錯誤」本來就要寫正確的院所電話） | 回報對象是院所資料，不是回報者；不收就不必管保存期限、查閱更正、外洩通報，也不必登入 |
| 代碼規則 | `^[0-9A-Za-z]{10}[A-Za-z]?$`，與 vaxmap `public/js/links.js` 的 `CODE_RE` 逐字相同（測試鎖住）；預填時全形轉半形、去空白與連字號，不合格的 `?code=` 不預填 | 兩邊判斷不一致時，地圖會產生本站不收的連結 |
| 確認是哪一家 | 建置時從接種點快照算「代碼前 4 碼 → 縣市」（2026-12 快照 216 組、每組只對應一個縣市），放進頁面資料島；瀏覽器只抓那一個縣市的 `/v1/vaccine-sites/{縣市}.json`（與接種點清單同一檔、同一個快取），找到就顯示名稱與地址。找不到、快照不存在都**不擋送出** | 讓回報者確認沒選錯院所，又不必載整份 2 MB 院所資料；快照可能比地圖舊，存在的院所不能因此送不出去 |
| 原型（沒有端點） | `mock`：不連任何網路，送出後在頁面上顯示「正式上線後會送出的 JSON」 | GitHub Pages 原型不能也不該收資料 |
| 正式（有端點） | `post`：用 `form-post.js` 的 `sendToEndpoint` 送 JSON（契約同報名、署長信箱，見 deploy.md §13.2，`form: 'site-report'`），端點來源自動進 CSP；fetch 送不出去時退回一般表單 POST | 與其他表單同一套設定、同一份契約，資訊室只要準備一個端點 |
| 急事 | 頁首提醒「急事請撥 1922」，頁尾連回疫苗地圖、疫苗專區、接種時程、聯絡我們 | 表單沒有回覆機制，急事不能卡在這裡 |

後續（正式上線前）：收件系統把回報轉成轄區衛生局的待辦、處理結果寫回 §4 的衛生局修正層；如何分派由資訊室與急性傳染病組決定。程式在 `src/templates/public/vaccine-site-report.mjs`、`src/client/site-report.js`、`src/client/site-report-rules.js`；測試 `tests/round83-site-report.test.mjs`。地圖端只要把 `REPORT_FORM_PATH` 改成 `'/vaccines/sites/report/'` 就會出現連結。

## 3. 兩個地圖 repo 要做的事（已開 issue：vaxmap-next #14、#15、#16，denguemap #20）

詳見各 repo 的 issue；摘要：

- **vaxmap-next**：嵌入模式 `?embed=1`（比照 denguemap）、`postMessage` 回報所選院所與高度、發布 `summary.json` 與每縣市小檔（格式與本站 `v1/vaccine-sites/` 相同，日後本站改讀它）、反向連結回本站疫苗頁、資料來源改為第 4 節的正式管線。
- **denguemap**：接受 `county` 由宿主以 `postMessage` 切換（不重載 iframe）、回報目前縣市與篩選讓本站同步、`summary.json` 增加縣市近 14／30 天與鄉鎮名，方便本站縣市小卡。已由 denguemap PR #21 實作，本站接收端見 §2.2；`byCounty[code].last14／last30` 待該 PR 合併、快照更新後，縣市小卡可改說「近 14 天」。

## 4. 疫苗地圖院所資料：建議的正式來源與管線

### 4.1 原則

1. **院所基本資料與庫存分開來源、分開更新頻率。** 名稱、地址、電話、看診時段一天變一次就很多；庫存一天變好幾次。
2. **以醫事機構代碼（10 碼）為唯一鍵。** vaxmap 現站的內部 Id 不能當鍵（換系統就變）。
3. **每個欄位記來源與時間（provenance）。** 地址從健保署來、座標從 TGOS 來、庫存從接種系統來；民眾回報錯誤時才知道該找誰改。
4. **不靠爬網頁。** 爬取只是概念原型的權宜作法（vaxmap `docs/HARVEST.md`）。

### 4.2 來源對照

| 欄位 | 建議正本 | 取得方式 | 頻率 | 備註 |
| --- | --- | --- | --- | --- |
| 院所名單、名稱、地址、電話、特約類別 | 健保署「健保特約醫事機構」開放資料（醫學中心／區域／地區醫院、診所、藥局分檔） | 政府資料開放平臺 API（OAS 文件 `info.nhi.gov.tw/IODE0000/openapi.json`），政府資料開放授權第 1 版 | 每日 | 以醫事機構代碼合併；歇業、停約由名單消失偵測 |
| 固定看診時段 | 健保署「全民健康保險特約院所固定服務時段」 | 同上；「看診星期」21 碼（週一至週日 × 上午／下午／晚上） | 每日 | 直接換算成 vaxmap 的 `hours` 位元遮罩，比現站更完整 |
| 連假看診 | 健保署「特約院所特定假期服務時段」 | 同上 | 院所自行登錄、不定期 | 春節、連假時特別有用（流感高峰） |
| 是否為疫苗合約院所、提供哪些品項 | 疾管署預防接種資訊系統（NIIS）合約院所檔 | 署內資料庫排程匯出（資訊室） | 每日 | **待資訊室確認**實際系統與欄位 |
| 庫存（有／無） | 疾管署疫苗與防疫藥品配撥／庫存系統 | 署內排程匯出或事件推送 | 每 15–60 分鐘 | 只發布有／無，不發布數量（與 vaxmap 現行一致）；**待確認**現站庫存從哪個系統來 |
| 座標 | 內政部 TGOS 門牌定位（或國土測繪中心） | 地址變更時才重新定位，結果快取 | 隨地址變更 | 檢查座標落在該縣市行政界內 |
| 預約電話、預約網址、備註 | 各縣市衛生局 | 本站後台（審核流程同其他內容，衛生局帳號只改轄區） | 隨時 | 網址限白名單網域 |
| 英文轉寫 | vaxmap `romanize.mjs` | 匯出時產生 | 隨名稱、地址變更 | 機器轉寫，標示非官方譯名 |

### 4.3 管線

```
健保署開放資料（每日） ┐
NIIS 合約院所（每日）   ├→ 合併（醫事機構代碼）→ 品質閘門 → vaccine-sites 正本（含每欄位來源）
庫存系統（每 15–60 分）  │                         │
衛生局後台修正（隨時）  ┘                         ├→ hospitals.json（vaxmap 前端契約，不變）
TGOS 定位（地址變更時）                            ├→ summary.json＋每縣市小檔（本站、LINE 疾管家）
                                                   └→ 異動紀錄（新增／歇業／改時段，給衛生局核對）
```

品質閘門（任何一項不過就沿用上一版、通知維運，不發布）：總筆數較前版減少超過 5%（比照 denguemap 的 `allow_shrink`）、座標不在縣市界內、電話格式、同一代碼重複、提供品項的院所數單日掉超過 20%（多半是來源出錯，不是院所真的不打了）。

民眾回報錯誤：vaxmap 院所卡片加「資訊有誤？」→ 本站表單（不收個資，只收院所代碼＋錯誤類型＋說明；第八十三輪已做，§2.3）→ 目前先由資訊室收（Yulun 2026-12-15），之後轉給轄區衛生局的待辦，處理結果寫回衛生局修正層。

### 4.4 誰維運

依 Yulun 2026-12-14 決定：疫苗地圖子系統納入新官網契約，由廠商維運，資訊室要能接手。所以上面的管線要求：排程與合併程式在署內 GitLab、設定與金鑰在環境變數、每一步可以單獨重跑、文件寫到資訊室同仁照做就能接手（與 vaxmap 現有 `docs/HARVEST.md` 同樣的寫法）。

## 5. 驗收

- 選一次縣市後，疫苗頁清單、登革熱小卡、所有地圖入口的深連結都帶同一縣市（e2e 測試）。
- 沒有 JS：所有地圖入口仍是可用的新視窗連結；疫苗頁仍有「查附近接種點」按鈕。
- 快照壞掉或超過 36 小時：清單收起、只留按鈕，不顯示舊庫存。
- 面板：鍵盤可開關、焦點回到觸發的連結、Esc 與瀏覽器返回都能關閉。
