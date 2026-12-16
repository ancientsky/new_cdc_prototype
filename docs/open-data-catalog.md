# 資料目錄的中繼資料：同步、時效、授權、下載網址（第九十八輪，#203／#204／#205）

> 給資訊室與各資料集權責單位的同事。2026-12-16 外部複審指出 `/data/` 與 `/v1/datasets.json` 的中繼資料有四個問題：目錄停在 2026-10-01、網頁說「逾期」API 卻說沒有、授權互相矛盾、「下載」連結其實是介紹頁。這份文件記錄查到的原因、改了什麼、為什麼這樣改，以及**還需要權責單位提供的資料**（第 6 節）。
>
> 規則集中在 `scripts/lib/dataset-meta.mjs`，網頁、API、後台待辦、建置警告都呼叫同一份。

## 1. 一句話

中繼資料要可信，就得做到三件事：**失敗要看得見、同一件事只有一個判斷規則、不知道的就說不知道**（授權待確認就標待確認，沒有檔案網址就不給 `downloadURL`，不編造）。

## 2. 目錄為什麼停在 2026-10-01（#203）

### 2.1 查到的證據

用 `gh api` 讀 `pages.yml` 最近的排程執行記錄（2026-12-16 02:08 UTC 那次，run 49698821674，build job 的「Fetch live data」步驟）：

```
[fetch] ✓ 國際旅遊疫情建議等級表 246 筆 → country-epid-level.json        ← www.cdc.gov.tw，成功
[fetch] ✓ 疫苗地圖院所與庫存快照（hospitals.json）：5137 家              ← ancientsky.github.io，成功
[fetch] ✗ CKAN 資料集目錄（package_search 精簡版）（fetch failed）→ 沿用既有快照   ← data.cdc.gov.tw，失敗
[fetch] CKAN 未取得 live 資料 → 不同步資料目錄（避免以示意快照覆寫）
```

`data/snapshots/ckan-packages.json` 的 `meta.lastLiveAttempt` 在每次回寫快照的提交裡都是同一個結果：2026-11-05、11-06、11-25、12-16 四次都是 `ok: false, reason: "fetch failed"`。而且這個快照的 `mode` 一直是 `snapshot`、`note` 寫著「原型快照（示意）……非官方 CKAN 實際回傳」——**目錄從來沒有成功自動同步過**，10/1 是手工整理快照的日期。

### 2.2 原因

1. **GitHub Actions 的機器連不到 `data.cdc.gov.tw`。** 同一次執行裡 `www.cdc.gov.tw` 與 `ancientsky.github.io` 都成功，只有 `data.cdc.gov.tw` 失敗；約 10 秒就失敗、不是 HTTP 錯誤碼，是連線層的錯誤（Node 內建 fetch 只回「fetch failed」）。沙箱環境連 `data.cdc.gov.tw` 得到 403（見 [data-refresh-2026-12.md](data-refresh-2026-12.md) §2），推測平臺擋國外或雲端機房的 IP，但**沒有辦法從這裡證實**。這一輪讓錯誤訊息帶上底層原因（`ECONNRESET`、`ENOTFOUND`、`UND_ERR_CONNECT_TIMEOUT`、憑證錯誤……），下一次排程執行後看 `lastLiveAttempt.reason` 或執行摘要就知道是哪一種。
2. **失敗被吞掉。** 抓取步驟設 `continue-on-error: true`（抓不到官方資料不能讓整站停擺，這個設計是對的），但失敗只在記錄裡一行，步驟仍是綠勾，沒有任何地方提醒人。
3. **「每日」重抓實際上很少執行。** `pages.yml` 只在「排程執行剛好落在 UTC 02 時」才重抓；GitHub 的排程常延遲數十分鐘到數小時，12 月上旬的排程執行時間是 00:47、01:21、01:55、03:06、03:13、03:37……幾乎都錯過 02 時。11/1 到 12/16 只重抓了 4 次。這一條在 `pages.yml` 的判斷步驟裡，本輪沒有改（見第 6 節待辦）。
4. **示範時鐘不是原因。** `BUILD_TODAY=demo` 只影響「今天是幾號」（逾期、白名單判斷），不影響抓取；`npm run fetch` 寫的是真實日期。

### 2.3 改了什麼

| 項目 | 做法 | 為什麼 |
| --- | --- | --- |
| Actions 執行摘要 | `npm run fetch`（含 `--denguemap`、`--vaxmap`）結束時把每個來源的成敗寫進 `GITHUB_STEP_SUMMARY`，失敗的來源各發一則 `::warning::`（`scripts/lib/fetch-report.mjs`） | 執行頁面的 Annotations 直接看得到，不必翻記錄。`pages.yml` 不用改：每個 `run` 步驟本來就拿得到 `GITHUB_STEP_SUMMARY`，所以和另一路調整 `pages.yml` 工作結構的修改不衝突 |
| 錯誤原因 | `getJSON` 遇到「fetch failed」時把 `e.cause` 的錯誤碼與訊息接上 | 以前四次都只記「fetch failed」，看不出是被擋、DNS 還是逾時 |
| 成功後清掉失敗紀錄 | `writeSnapshot` 成功時把 `lastLiveAttempt` 改成 `{ at, ok: true }` | 以前 `...prev` 會把舊的 `ok:false` 一直帶著，修好之後後台仍會顯示失敗 |
| 後台待辦 | 治理引擎看到 `lastLiveAttempt.ok === false` 就產生 `catalog-sync-failed`（資訊室，high），也會進每日待辦彙整 | 有人負責、每天被提醒，不靠有人剛好去看 Actions |
| `/data/` 頁首 | 「目錄最後同步：YYYY-MM-DD」；示意快照註明「尚未成功自動同步」；最近一次失敗時加提示「以 data.cdc.gov.tw 為準」 | 讀者知道這份目錄有多舊 |
| API | `v1/datasets.json` 的 `meta.catalogSync`（`syncedAt`、`live`、`lastAttempt`、`failing`） | 程式也能判斷 |

### 2.4 網頁說逾期、API 說沒有：同一個規則

以前 `/data/` 的「逾期」看 `updateFrequency`＋`lastUpdated`，API 的 `governance.overdue` 只看審閱週期（`reviewedAt`＋`reviewPeriodMonths`）。兩者都沒錯，但它們回答的是不同問題，API 又沒有前者，研究者用程式讀不到網頁上的「逾期」。

現在 `datasetFreshness(ds, today)` 一個函式算出：

```json
"dataFreshness": { "updateFrequency": "weekly", "lastUpdated": "2026-09-29", "allowanceDays": 10, "expectedBy": "2026-10-09", "lagDays": 77, "stale": true }
```

- `expectedBy` ＝ `lastUpdated` ＋ 容許天數（每日 2、每週 10、每月 40、每季 100、每年 380 天，含緩衝；不定期不判斷）。
- `/data/` 的「逾期」標籤、API `governance.dataFreshness`、後台 `dataset-overdue` 待辦都讀這個結果，測試逐筆比對三者一致。
- `governance.overdue` 保留原意（內容審閱逾期），不改名、不改義，避免既有使用者誤判。

### 2.5 答案引擎「資料可能過時」（沒做，留待辦）

複審建議引用過時資料集時附「資料可能過時」。答案引擎目前不讀資料集的任何新鮮度欄位（統計答案只讀 `lastUpdated`、`license`、`formats`），要顯示就得改引擎程式，而引擎頁 JS 預算已滿（240.0/240 KB），本輪另有人在改引擎。為了不擠預算，`v1/answer/datasets.json` 這一份**刻意不帶** `dataFreshness`（答案頁資料預算 en 454/460 KB）。之後要做時：在 `forAnswerDataset` 只放回 `dataFreshness.stale` 一個布林，引擎在統計答案的來源列加一行即可。

> 第一百輪（#241）已做：`v1/answer/datasets.json` 帶 `expectedBy`（不是 `stale` 布林——引擎以當天日期判斷，建置後隔幾週才看也正確）與只含驗證過檔案的 `downloads[]`，`resources` 拿掉；統計答案在數字旁標「示意／逾期／日期不明」，正本連結標「資料集介紹頁（非下載檔）」。見 docs/ask-search-llm.md §25.5。

## 3. 授權（#204）

### 3.1 現況

30 筆資料集：26 筆 OGDL-1.0、1 筆 CC-BY-4.0（YouTube 頻道，屬第三方平臺上的影片，合理）、1 筆 CC-BY-3.0-TW（院內感染抗藥性細菌監測年報）、2 筆「未標示」（預算與決算書、疫情分析用人口統計）。後三筆的 `licenseNote` 都是「待權責單位確認授權」。API 外殼卻寫 `meta.license: OGDL-1.0`，看起來像整包都是 OGDL。

### 3.2 改了什麼

| 項目 | 做法 |
| --- | --- |
| `meta.license` 的意思 | 每個 v1 檔的 meta 加 `licenseScope: "response"`：這個授權指**這份 API 回應本身**（中繼資料與本站內容）。`v1/datasets.json` 另有 `meta.licenseNote` 說明「各資料集本身的授權以 `data[].license` 為準」。`/data/` 的 API 說明同步改寫 |
| 授權狀態 | `licenseStatus(ds)`：`ok`（標準授權）、`nonstandard`（非標準但 `licenseNote` 寫明原因，例如第三方著作）、`pending`（沒有授權、「未標示」、或 `licenseNote` 寫待確認）。API `governance.licenseStatus` |
| 頁面 | `pending` 的資料集在 `/data/` 授權欄顯示「授權待確認，暫不建議再利用」 |
| 建置 | 授權待確認 ⇒ 建置警告（`⚠ [資料目錄]`）；已發布資料集 `license` 空白 ⇒ 錯誤（原有規則已擋「非標準授權卻沒寫 licenseNote」） |

**為什麼授權待確認只警告、不擋建置：** 依政府資料開放政策，機關自有資料預設採政府資料開放授權條款第 1 版；但這三筆是否屬機關自有、是否含第三方著作，要權責單位判斷。原型不能替機關決定授權，擋建置只會讓整站停擺；標示「待確認、暫不建議再利用」是在決定之前誠實告訴讀者。

## 4. 「下載」其實是介紹頁（#205）

### 4.1 現況（逐筆核對後的數字）

41 個資源中，39 個的 `url` 等於 `canonicalUrl`／`portalUrl`。其中 4 個本身就是檔案（官網 `CountryEpidLevel/ExportJSON`、`TravelEpidemic/ExportJSON`、登革熱地圖 `summary.json`、疫苗地圖 `hospitals.json`，這幾筆的正本就是檔案），**真正指向介紹頁的是 35 個**。`schemaUrl` 等於介紹頁的有 19 筆（複審寫 18 筆，漏算 `dataset.dengue-daily`）。8 筆完全沒有 `resources`。

### 4.2 改了什麼

| 項目 | 做法 | 為什麼 |
| --- | --- | --- |
| DCAT 對齊 | API 的 `resources[]` 每筆加 `accessURL`（一律有，可能只是介紹頁）、`downloadURL`（**只有確定是檔案才給**，否則 `null`）、`mediaType`（IANA 類型，只在有 `downloadURL` 時給）、`isLandingPage`。`url` 保留，向下相容 | 對應 DCAT 的 `dcat:accessURL`／`dcat:downloadURL`。自動化工具與 AI 代理看 `downloadURL` 是否為 `null` 就知道能不能直接下載 |
| 什麼算檔案 | `isDownloadUrl()`：路徑以已知副檔名結尾（csv、json、xlsx、pdf……）、官網 `ExportJSON`／`ExportCSV`、CKAN 的 `/resource/{id}/download/`、本站 `/v1/*.json`。其他一律當介紹頁 | 寧可少給 `downloadURL`，也不把介紹頁標成檔案（下載到一頁 HTML 比沒有網址更糟） |
| 建置警告 | 資源網址等於介紹頁、`schemaUrl` 等於介紹頁 ⇒ `⚠ [資料目錄]`，每筆資料集一行 | 讓權責單位知道要補什麼；不擋建置，理由同 3.2 |
| `/data/` | 指向介紹頁的資源後面標「（介紹頁，非檔案）」 | 不讓人以為點下去會下載 |
| JSON-LD | `DataDownload.contentUrl` 只放真的檔案；以前沒有檔案時拿 `canonicalUrl` 充數 | 搜尋引擎會把介紹頁當成資料檔 |
| 算出來的欄位不寫回內容檔 | `accessURL`／`downloadURL`／`mediaType`／`isLandingPage` 只在 API 輸出時依 `url`、`format` 算；後台 `preprocess.js` 的 `liveItem` 會拿掉這四個欄位 | 後台修改頁以 API 的一筆為底，版本碼（第五十二輪）要與檔案一致；這四欄若寫回檔案，每次存檔都會被誤判為「別人改過」（全套測試的 round52 版本碼測試當場擋下）。之後若需要特殊編碼（例如 `text/csv; charset=big5`），再在內容 schema 開一個欄位並在 `liveItem` 區分 |

### 4.3 資料字典：建議 Frictionless Table Schema

`schemaUrl` 應指向**機讀的資料字典**，而不是介紹頁。建議用 [Frictionless Table Schema](https://frictionlessdata.io/specs/table-schema/)（JSON，一欄一筆：`name`、`type`、`title`、`description`、`constraints`，代碼表可用 `enum`），理由：

1. 格式簡單，權責單位用試算表整理後轉成 JSON 就好；也有現成工具可以拿 CSV 檢查是否符合。
2. 欄位型別、單位、代碼表都寫得進去，研究者與 AI 代理不必猜「縣市代碼是哪一套」。
3. 與 CSVW 可以互轉，日後若平臺改用 CSVW 不必重寫。

範例（**示意格式，不是任何資料集的真實欄位**；本輪拿不到真實欄位，所以沒有新增任何資料集的 schema 檔）：

```json
{
  "fields": [
    { "name": "year", "type": "integer", "title": "年份" },
    { "name": "week", "type": "integer", "title": "週別", "constraints": { "minimum": 1, "maximum": 53 } },
    { "name": "county_code", "type": "string", "title": "縣市代碼", "description": "內政部行政區代碼" },
    { "name": "cases", "type": "integer", "title": "病例數", "constraints": { "minimum": 0 } }
  ],
  "primaryKey": ["year", "week", "county_code"]
}
```

## 5. 測試

`tests/round98-data.test.mjs`：新鮮度規則與三處一致、同步狀態與待辦、`/data/` 頁首、執行摘要與 `::warning::`、授權狀態與頁面標示、DCAT 欄位、介紹頁警告的筆數（35／19）、JSON-LD 不放介紹頁。`tests/round49-answer-slim.test.mjs` 記下答案副本多拿掉的欄位；`tests/jsonld.test.mjs` 改為檢查沒有檔案的資料集不輸出 `DataDownload`。

## 6. 待辦：需要權責單位或資訊室提供的

**不要自己編網址或授權。** 沙箱連不到 `data.cdc.gov.tw`，下面的真實檔案網址、欄位、授權都要從平臺或權責單位取得。補上後建置警告會自己消失。

### 6.1 資訊室

1. 確認 GitHub Actions 能不能連 `data.cdc.gov.tw`（看下一次 02 UTC 執行的摘要或 `lastLiveAttempt.reason`）。若平臺擋境外或雲端 IP，選項：請平臺開放 GitHub Actions 的 IP 範圍、改由署內可連線的機器排程執行 `npm run fetch` 並提交，或正式站搬到署內環境後自然解決。
2. `pages.yml` 的重抓判斷（「排程執行時 UTC 時 = 02」）因 GitHub 排程延遲而很少命中（11/1–12/16 只有 4 次）。建議改成「當天（臺北日期）還沒有成功重抓過就重抓」，例如比對快照 `fetchedAt`／`lastLiveAttempt.at` 是否早於 20 小時前。本輪另一路工作正在重整 `pages.yml`，這一項請一併處理。
3. `ckanName` 本身也要核對：目前的 CKAN 快照是手工整理的示意資料，`ckanName` 是否對得到平臺上真實的 package，要第一次同步成功後才知道（同步程式對不到的資料集會略過、不覆寫）。

### 6.2 授權待確認（各權責單位）

| 資料集 | 目前 | 權責單位 |
| --- | --- | --- |
| `dataset.antimicrobial-resistance` 院內感染抗藥性細菌監測年報資料 | CC-BY-3.0-TW，待確認 | 檢驗及疫苗研製中心 |
| `dataset.budget-final-accounts` 疾病管制署預算與決算書 | 未標示，待確認 | 主計室 |
| `dataset.population-reference` 疫情分析用人口統計 | 未標示，待確認（人口數可能來自內政部，屬第三方資料） | 主計室 |

決定後在內容檔改 `license`，並把 `licenseNote` 改成原因（例：「人口數引用內政部戶政司資料，依該署授權」）或刪掉。

### 6.3 需要真實檔案網址／資料字典的資料集

「介紹頁資源」欄列出 `url` 目前是介紹頁的資源格式；「schemaUrl」欄為「是」表示要換成資料字典。

| 資料集 | 名稱 | ckanName | 介紹頁資源 | schemaUrl | 權責單位 |
| --- | --- | --- | --- | --- | --- |
| `dataset.antimicrobial-resistance` | 院內感染抗藥性細菌監測年報資料 | `antimicrobial-resistance-annual` | XLSX、PDF | 是 | unit.lab |
| `dataset.budget-final-accounts` | 疾病管制署預算與決算書 | `cdc-budget-final-accounts` | PDF、ODS | 是 | unit.accounting |
| `dataset.covid-severe-weekly` | 新冠併發重症病例週統計 | `covid19-severe-complications-weekly` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.dengue-daily` | 登革熱每日確定病例統計 | `dengue-daily-determined-cases-1998` | （沒有 resources） | 是 | unit.epidemic-intelligence |
| `dataset.dengue-local-weekly` | 登革熱本土病例週統計（縣市別） | `dengue-local-cases-weekly` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.disease-pages` | 疾病介紹頁（八區塊結構化內容） | — | （沒有 resources） | — | unit.pr |
| `dataset.doc-library-guidelines` | 防治工作手冊與指引文件庫 | — | （沒有 resources） | — | unit.oasis |
| `dataset.ev-lab-types` | 腸病毒型別監測 | `enterovirus-typing` | CSV | 是 | unit.lab |
| `dataset.ev-visits-weekly` | 腸病毒門急診就診統計（健保資料） | `nhi-enterovirus-er-opd-visits` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.flu-express` | 流感速訊（每週流感監測報告） | — | （沒有 resources） | — | unit.epidemic-intelligence |
| `dataset.flu-severe` | 流感併發重症病例統計 | `influenza-severe-complications` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.health-education-materials` | 多語衛教素材（海報、單張、懶人包） | — | （沒有 resources） | — | unit.pr |
| `dataset.hiv-monthly` | 人類免疫缺乏病毒感染（愛滋）通報統計 | `hiv-aids-monthly-statistics` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.ili-weekly` | 類流感門急診就診統計（健保資料） | `nhi-ili-er-opd-visits` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.international-epidemics` | 國際重要疫情資訊 | `international-major-epidemics` | JSON、CSV | 是 | unit.epidemic-intelligence |
| `dataset.lab-virus-surveillance` | 病毒性感染症實驗室監測（呼吸道、腸道病毒檢出） | `lab-virus-surveillance-weekly` | CSV | 是 | unit.lab |
| `dataset.measles-yearly` | 麻疹確定病例統計 | `measles-confirmed-cases` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.nidss-notifiable` | 傳染病統計資料查詢系統—法定傳染病病例數（週別、縣市、年齡） | `nidss-notifiable-diseases-weekly` | CSV、JSON、XML | 是 | unit.epidemic-intelligence |
| `dataset.nidss` | 傳染病統計資料查詢系統（NIDSS） | — | （沒有 resources） | — | unit.epidemic-intelligence |
| `dataset.population-reference` | 疫情分析用人口統計（縣市、性別、年齡） | `population-reference-for-epidemiology` | CSV、XLSX | 是 | unit.accounting |
| `dataset.press-rss` | 新聞稿與致醫界通函（RSS） | — | （沒有 resources） | — | unit.pr |
| `dataset.sentinel-physician` | 定點醫師監測資料（類流感、腹瀉、手足口病） | `sentinel-physician-surveillance` | CSV | 是 | unit.epidemic-intelligence |
| `dataset.tb-new-cases` | 結核病新案統計 | `tuberculosis-new-cases` | CSV、JSON | 是 | unit.epidemic-intelligence |
| `dataset.travel-alert-levels` | 國際旅遊疫情建議等級表 | `travel-health-notice-levels` | JSON、CSV、XML | 是 | unit.quarantine |
| `dataset.vaccine-coverage` | 常規疫苗接種完成率 | `routine-vaccination-coverage` | CSV、JSON | 是 | unit.acute-infectious |
| `dataset.youtube-channel` | 疾管署 YouTube 頻道影片 | — | （沒有 resources） | — | unit.pr |

有 `ckanName` 的資料集，CKAN 第一次同步成功時 `syncDatasetsFromCkan` 會用平臺的 resource 網址覆寫 `resources[].url`（CKAN 的 resource URL 多半就是檔案），所以第 6.1 第 1 點解決後，這張表大部分會自動消失；剩下的（沒有 `ckanName` 的站內資產、資料字典）才需要人工補。
