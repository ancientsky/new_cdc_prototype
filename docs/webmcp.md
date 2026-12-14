# WebMCP 唯讀工具試行（第七十九輪，2026-12-14）

> 結論先講：**WebMCP 不是新的問答引擎，是 `/ask/` 之外的「第二個出口」。** 使用者自己瀏覽器裡的 AI 助理（瀏覽器內建或使用者自己裝的）可以呼叫本站登錄的工具，拿到有引用句、來源網址、權責單位與審閱日的官方內容，而不是去爬畫面、猜表格。
> 這一輪做了 **6 個唯讀工具**，全部包裝既有功能（答案引擎、疫苗時程、旅遊等級、疾病頁、疫情態勢），**沒有任何寫入工具**。
> 沒有 WebMCP 的瀏覽器（目前絕大多數，含所有 iPhone）完全不受影響：每頁只多 85 位元組的偵測程式，不下載、不執行、不發任何請求。
>
> 背景：2026-12-14 AI推動辦公室（OASIS）的評估結論是「值得做，但定位是第二個出口、規格仍是社群小組草案，先做唯讀、功能偵測、不影響現有頁面的小型試行」，Yulun 選擇試做唯讀工具。

給資訊室同事：§5 是載入方式與 JS 預算、§7 是 origin trial token 放哪裡、§10 是規格改版要改哪個檔、§11 是怎麼移除。

---

## 1. 定位：和 `/ask/`、和第七十七輪後端 MCP 的差別

WebMCP 是 W3C Web Machine Learning 社群小組的草案（CG-DRAFT，不在標準軌道上）。網頁用 JavaScript 呼叫 `document.modelContext.registerTool()` 登錄「工具」（名稱、說明、輸入格式、執行函式），瀏覽器把這些工具交給使用者的 AI 助理；AI 判斷需要時呼叫工具，工具在**這個網頁裡**執行、回傳結果，AI 再用自己的話回答使用者。

| | `/ask/` 智慧問答 | WebMCP 工具（本輪） | 後端 MCP（第七十七輪，[mcp.md](mcp.md)） |
| --- | --- | --- | --- |
| 給誰用 | 民眾，在本站頁面上 | 民眾，在自己的 AI 助理裡，**正在看本站頁面時** | 署內同事，在機關核可的 AI 助理裡 |
| 在哪裡執行 | 使用者瀏覽器（本站 JS） | 使用者瀏覽器（本站 JS，同一套引擎） | 本站 MCP server → 寫入閘道 |
| 誰寫最後的回答 | 本站（抽取式原句） | **使用者的 AI**（本站只給工具結果） | 同事的 AI |
| 能不能寫入 | 不能 | **不能**（全部唯讀） | 只能到「送審」，核准一定是人 |
| 身分 | 不需要 | 不需要 | 同事自己的 SSO |

為什麼這樣比較好：

- **同一套引擎、同一份白名單**：`cdc_answer_question` 就是 `/ask/` 的引擎（`answer/data.js` 的 `loadEngine`），拒答規則、AI 白名單、1922 轉介完全相同，測試直接比對兩者的引用來源（§8）。不會出現「網頁答 A、AI 工具答 B」。
- **本站不付模型費用、不處理使用者對話**：生成在使用者自己的 AI 端，本站收不到使用者跟 AI 的對話；工具呼叫也不記入智慧問答查詢紀錄（[ask-log.md](ask-log.md)）。
- **不需要新後端**：工具只讀已公開的 `v1/` JSON 與答案索引，GitHub Pages 這種純靜態站就能跑。
- **兩種 MCP 互補、不衝突**：後端 MCP 是「同事透過 AI 操作後台」，WebMCP 是「民眾看著頁面、和自己的 AI 一起查」。後台頁面（`/admin/`）不登錄任何 WebMCP 工具。

## 2. 為什麼只做唯讀

- 工具的 `annotations` 一律 `readOnlyHint: true`、`consequentialHint: false`（`src/client/webmcp.js` 的 `RO`）；測試會擋（`tests/webmcp.test.mjs`）。
- **不做**：署長信箱、報名、訂閱等送出（含個資）、任何後台寫入、登入、翻譯成未審語言的答案。理由：使用者的 AI 可能被其他網站的內容誤導（提示注入），唯讀工具最壞的情況是「拿到一段官方內容」，寫入工具最壞的情況是「替使用者送出他沒看過的東西」。
- 後台要不要讓同事的瀏覽器 AI 幫忙填表：先不做，等署內 AI 工具政策確定；同事用 AI 改內容的需求已經由第七十七輪的後端 MCP＋寫入閘道處理（AI 只能送到送審）。

## 3. 工具清單

| 工具 | 包裝的既有功能 | 登錄在哪些頁 | 輸入 |
| --- | --- | --- | --- |
| `cdc_answer_question` | `/ask/` 抽取式引擎（`engine.answerAsync`，民眾版、當頁語言） | 全站（後台除外） | `question`（1–500 字） |
| `cdc_search_content` | 引擎的「傳統列表」（`engine.traditionalList`）：AI 白名單內容的 BM25 搜尋 | 全站（後台除外） | `query`（1–200 字）、`limit`（1–10，預設 5） |
| `cdc_get_disease` | 疾病頁結構化重點（`v1/diseases/<slug>.json`） | 疾病頁 `/diseases/<slug>/`，預設當頁疾病 | `disease`（可不填；名稱、英文名、別名或網址代號） |
| `cdc_vaccine_schedule` | 疫苗接種時程地圖同一份主檔（`v1/immunization-schedule.json`）與同一組判斷函式（`vaxschedule.js` 的 `groupResults`、`monthsFromBirthday`） | `/vaccines/…`、`/tasks/vaccines/` | `birthDate`（YYYY-MM-DD）或 `ageMonths`（0–1440），只能給一個 |
| `cdc_travel_advice` | 國際旅遊疫情建議等級（`v1/country-levels.json`，與旅遊頁同一份） | `/travel/…`、`/tasks/travel/`；國家頁預設當頁國家 | `country`（ISO 兩碼、中文或英文名） |
| `cdc_current_situation` | 疫情態勢卡（`v1/situation.json`） | 首頁、`/situation/`、`/tasks/situation/` | `disease`（可不填，只看某個疾病） |

工具名稱一律 `cdc_` 前綴（規格限英數、`_`、`-`、`.`，1–128 字）。說明（description）寫繁中加一句英文：使用者的 AI 可能是任何語言，英文那句讓它判斷「什麼時候該叫這個工具」。

頁面對應的規則在 `webmcp.js` 的 `pageInfo()`／`toolsFor()`，用網址判斷（去掉 basePath 與語言前綴），不改任何頁面模板。為什麼不全部工具都在每頁登錄：規格建議只登錄和當頁相關的工具，工具太多會塞爆 AI 的上下文、也讓它更容易選錯工具。

### 3.1 縮小範圍的地方

- **搜尋**：用答案引擎的白名單索引，不用 `/search/` 的 Pagefind 全文索引。Pagefind 要多載 WebAssembly 與索引分片，結果也包含不在 AI 白名單的頁面；白名單索引與 `/ask/` 同一份，「只回站方審過的內容」最單純。
- **問答**：一律民眾版（`view: 'public'`）、當頁語言；不開放 AI 指定語言或專業版。要外語答案就在外語頁呼叫（索引分片只載當頁語言＋中文）。
- **疾病**：只有有專頁的疾病（目前 16 種）；外語只在該語言是**審閱過的譯文**時使用，否則回中文正本（與一級內容「不顯示機器初稿」的規則一致）。
- **疫苗時程**：孕婦與特殊情況（`situational`，不看年齡）不列入，請 AI 指向時程地圖。時程主檔沒有權責單位與審閱日欄位，來源只能給到每筆的出處文件；`verified: false` 的筆數會寫在 `note`。
- **旅遊**：回等級、涉及疾病與各疾病建議；旅遊頁上「建議接種的疫苗」是伺服器端模板依疾病推得的，前端沒有可重用的函式，這一輪不做。
- **態勢**：原型的態勢資料是示意（`note` 會一起回傳），正式站換成疫情中心實際發布的資料即可，工具不用改。

## 4. 輸出格式

每個工具都回同一個外殼（envelope），`execute` 回傳物件、瀏覽器序列化成 JSON 交給 AI：

```json
{
  "publisher": "衛生福利部疾病管制署 Taiwan Centers for Disease Control",
  "tool": "cdc_answer_question",
  "lang": "zh-TW",
  "answer": [{ "text": "官方原句……", "cite": [1] }],
  "items": [],
  "sources": [{ "n": 1, "title": "登革熱", "url": "https://…/diseases/dengue/#symptoms", "owner": "急性傳染病組", "reviewedAt": "2026-07-15", "version": null }],
  "refusal": null,
  "disclaimer": "本結果摘自疾管署官網經審閱的公開內容，不提供個人診斷；有症狀請洽醫師或撥打防疫專線 1922（可通譯）。……",
  "retrievedAt": "2026-12-14T09:00:00.000Z"
}
```

| 欄位 | 說明 |
| --- | --- |
| `answer` | 問答工具才有：引擎的引用句（逐字出自白名單內容），`cite` 是 `sources` 的編號 |
| `items` | 其他工具的結果（搜尋結果、疾病重點、依狀態分組的疫苗、國家等級、態勢卡） |
| `sources[]` | `n`、`title`、`url`（絕對網址）、`owner`（權責單位）、`reviewedAt`（審閱日或資料日期）、`version`（文件版次；沒有就是 null） |
| `refusal` | 拒答時才有：`kind`（與 `/ask/` 相同的拒答種類，例 `personal-diagnosis`、`medication`、`prompt-injection`）、`title`、`text`、`actions`（含撥打 1922） |
| `error` | 輸入格式不符：`{ code: 'invalid-input', message }`，訊息只寫欄位名稱 |
| `disclaimer` | 每次都有，與 `/ask/` 的揭露字串同義：不提供個人診斷；有症狀請就醫或撥 1922；轉述時附來源與審閱日 |

為什麼這樣比較好：使用者的 AI 一定會改寫措辭，本站控制不了最後怎麼說。能控制的是「AI 手上拿到什麼」：每一筆結果都帶來源網址、權責單位、審閱日與就醫／1922 提醒，AI 要轉述時這些資訊就在同一個物件裡，降低被改寫成錯誤建議、或被說成「網路上說」的機會。

## 5. 載入方式與 JS 預算

三層，越後面越晚載入：

| 層 | 檔案 | 何時下載 | 大小（壓縮後） |
| --- | --- | --- | --- |
| 偵測 | `ui.js` 最後一行：`if (document.modelContext \|\| navigator.modelContext) import('./webmcp.js')` | 每頁（本來就有 ui.js） | **85 B** |
| 登錄 | `src/client/webmcp.js`：工具名稱、說明、輸入格式、頁面對應 | 只有瀏覽器有 WebMCP 時 | 約 4.9 KB（gzip 約 2.7 KB） |
| 執行 | `src/client/webmcp-tools.js`：六個工具的實作 | 工具**第一次被呼叫**時 | 約 11 KB（gzip 約 5 KB），另載它需要的答案引擎或 v1 資料 |

- **JS 預算沒有調整**：公開頁 120 KB、引擎頁 240 KB 照舊。這一輪每頁只多 85 B（公開頁最大 67.0 → 67.1 KB；引擎頁提問後合計最大 239.6 → 239.7 KB，離上限剩 324 B）。
- 為什麼 `webmcp.js` 不算進每頁預算：`js-budget.mjs` 只沿靜態 import 計算，`import()` 不算——這是刻意的（同 Pagefind 與倒數計時的做法）：沒有 WebMCP 的瀏覽器根本不下載。為了不讓它變成繞過預算的漏洞，`tests/webmcp.test.mjs` 另外擋：`webmcp.js` ≤ 8 KB、`webmcp-tools.js` ≤ 16 KB、任何 client 檔不得靜態 import 它們、任何頁面不得用 `<script src>` 直接載入。
- 引擎頁已經很接近 240 KB：未來 WebMCP 若要加功能，加在 `webmcp-tools.js`（不計入預算、但有自己的上限），**不要加在 ui.js**。
- 另一個容易踩的坑：`scripts/lib/i18n-split.mjs` 會把 client 原始碼裡出現的 i18n key 放進**每一頁**的語言檔。`webmcp-tools.js` 若寫 `T('某個新 key')`，七個語言檔各大約多 200 B（第一版就踩到，改成檔內常數）。測試會擋：webmcp*.js 不得引入新的 i18n key。

## 6. 安全：提示注入、輸入、個資

- **不回顯使用者輸入**：問句、關鍵字、國家、出生日期都不放進輸出。引擎本來就只輸出索引裡的原句；`webmcp-tools.js` 再加一道保險絲——含有整段問句（8 字以上）的句子不輸出。測試用評估集的對抗題（含個資題 AD007）檢查輸出不含問句原文與個資。
- **提示注入**：問句先經引擎的注入偵測（與 `/ask/` 相同），命中就回 `refusal.kind: 'prompt-injection'`。工具輸出只有站方審過的內容，所以 `untrustedContentHint: false`。
- **不回傳內部欄位**：只挑公開欄位輸出（標題、網址、權責單位名稱、審閱日、版次），不回傳承辦人（steward）、治理細節（白名單原因、核准人）、舊站網址、草稿或審核中的內容。資料只來自已公開的 `v1/` 與答案索引（本來就不含 `draft`／`review`）。
- **輸入驗證**：規格不替網頁驗證輸入（polyfill 也不驗），`webmcp-tools.js` 的 `checkInput()` 依 `inputSchema` 檢查型別、長度、範圍、多餘欄位與「只能給一個」，不符就回 `error`。
- **個資**：`cdc_vaccine_schedule` 的出生日期只在瀏覽器裡換算成月齡，不送出、不回顯（輸出只有月齡）。整個 WebMCP 沒有任何對外送出的請求，只讀本站同源的靜態檔。
- **權限政策**：規格允許網站用 `Permissions-Policy: tools=()` 關掉 WebMCP。本站沒有設定（要開放唯讀工具）；若正式站決定暫停，資訊室在標頭加這一行即可，`registerTool()` 會被拒絕、頁面照常（程式已 `catch`）。

## 7. 怎麼試：本機、示範站、正式站

**本機（不需要 token）**：用支援 WebMCP 的 Chromium 系瀏覽器，打開 `chrome://flags/#enable-webmcp-testing` 設為 Enabled、重開瀏覽器，再 `BASE_PATH='' npm run dev`，開 `http://localhost:…/diseases/dengue/`。開發者工具的 Console 可以自己呼叫：

```js
const tools = await document.modelContext.getTools();
tools.map((t) => t.name); // ['cdc_answer_question', 'cdc_search_content', 'cdc_get_disease']
await document.modelContext.executeTool(tools.find((t) => t.name === 'cdc_get_disease'), {});
```

（WebMCP 只在安全環境〔HTTPS 或 localhost〕提供。）

**示範站或正式站（要 origin trial token）**：目前 Chrome 與 Edge 以 origin trial 試行，一般使用者的瀏覽器要看到頁面上的 `<meta http-equiv="origin-trial" content="…">` 才會啟用。

1. **由 repo 擁有者**到 Chrome 與 Edge 各自的 origin trial 網站，以網站的網域（示範站是 `https://ancientsky.github.io`）註冊 WebMCP 試行，各拿到一個 token。這是外部帳號操作，原型不代為註冊，也**不要自己編 token**。
2. token 放 `site.config.mjs` 的 `webmcp.originTrialTokens`（陣列），或在建置環境設 `WEBMCP_OT_TOKENS`（多個用逗號分隔；GitHub Actions 可放在 repository variables，再於 `pages.yml` 的 build 步驟帶入）。token 不是秘密（本來就寫在公開 HTML 裡），兩種放法都可以。
3. 空陣列（預設）就不輸出 meta。`layout.mjs` 在 `<head>` 依設定輸出，每頁都有。
   示範站已放 Chrome 與 Edge token（2026-12-14 註冊，`https://ancientsky.github.io`；Chrome 到期 2027-03-30，Edge 到期 2027-01-28，到期前要續註冊）。
4. token 有到期日、綁網域；試行結束或換網域要重新註冊。到期沒更新的後果只是「瀏覽器不再提供 WebMCP」，頁面不受影響。

## 8. 測試（`tests/webmcp.test.mjs`）

- **不需要 dist**：六個工具的名稱、說明、輸入格式；唯讀標記；頁面對應（含 basePath、語言前綴、後台）；ui.js 只以 `import()` 載入；polyfill 不被 `src/`、`scripts/` 引用；webmcp*.js 不引入新的 i18n key；origin trial meta 的輸出與跳脫。
- **需要 dist**（`BASE_PATH='' npm run build` 之後；沒有 dist 或 Chromium 就 skip）：
  - JS 預算照常通過（預算值不變）、webmcp*.js 大小上限、沒有頁面直接 `<script src>` 它們。
  - Playwright 以 `addInitScript` 先載入 `@w3c/webmcp-polyfill` 的 `dist/polyfill.js`，再開建置後的頁面：`getTools()` 確認首頁、疫情頁、疾病頁（中、英）、時程地圖、國家頁、FAQ 登錄的工具正確且全部唯讀；呼叫前不下載 `webmcp-tools.js`、答案引擎與索引。
  - `cdc_answer_question` 對評估集抽 26 題（事實、疫苗、出國、申請、版本、拒答、對抗）：與同一頁直接呼叫 `/ask/` 引擎的引用句、來源網址完全相同；拒答題回 `refusal` 且種類與引擎、評估集預期相同；輸出不含問句原文與個資。
  - 其他五個工具各自與資料來源比對（傳統列表、`groupResults`、`country-levels.json`、`situation.json`），以及輸入錯誤、找不到的情況。
  - 不裝 polyfill 時：五種頁面零錯誤、不下載任何 webmcp*.js。
- polyfill（`@w3c/webmcp-polyfill`，devDependency）**只在測試用、不進正式 bundle**：瀏覽器端程式不 import 它，建置也不複製它。polyfill 能讓頁面「登錄與自測」，但接不到真的瀏覽器 AI；真實接 AI 要原生支援（§7）。
- 型別：`src/client/webmcp.js` 列入 `npm run typecheck`，用 `webmcp-types`（devDependency）的宣告檢查 `registerTool()` 的參數；規格改了欄位名稱，型別檢查會先失敗。

## 9. 風險與限制

- **最終措辭不在署方控制內**：使用者的 AI 可能改寫、省略警語、混入其他網站的資料。這是根本限制，無法用程式解決；能做的是 §4 把來源、審閱日與 1922 放進每一筆結果。
- **瀏覽器覆蓋率低**：只有 Chromium 系列，且仍在試行；Firefox、Safari 沒有支援訊號，iPhone 使用者完全用不到。所以它只是第二個出口，`/ask/`、全文搜尋與 1922 仍是主要管道。
- **規格還在變**：一年內 API 已經從 `navigator` 搬到 `document`、拿掉過宣告式 API。所有規格相關的寫法集中在 `webmcp.js`（§10）。
- **實際會呼叫工具的 AI 還很少**：很多網站已登錄工具，但會用的 AI 助理不多；試行的目的是「準備好、成本很低」，不是期待流量。
- **工具呼叫沒有紀錄**：本站看不到民眾透過 AI 問了什麼（隱私上是優點），也就無法像 `/ask/` 一樣用查詢紀錄補語料。若要量使用量，只能另外設計匿名計數，這一輪不做。
- **引擎頁 JS 預算只剩約 0.3 KB**：與 WebMCP 無關的既有狀況，但任何人再往 ui.js 加東西都會撞到；做法見 §5。

## 10. 規格改版時要改哪個檔

| 改了什麼 | 改哪裡 |
| --- | --- |
| API 的位置（`document.modelContext`／`navigator.modelContext`） | `src/client/webmcp.js` 的 `ctxOf()`，以及 `src/client/ui.js` 最後一行的偵測條件（兩處要一致，測試會檢查） |
| `registerTool()` 的參數、`{ signal }`、`title` | `webmcp.js` 的 `register()` |
| `annotations` 的欄位名稱 | `webmcp.js` 的 `RO` |
| `execute` 的回傳格式（現在：回傳物件，瀏覽器序列化成 JSON） | `webmcp-tools.js` 的 `envelope()` |
| 新增或改工具的輸出內容 | `webmcp-tools.js`（不要動 ui.js） |
| 型別 | 升級 `webmcp-types`，跑 `npm run typecheck` |
| 測試用 polyfill | 升級 `@w3c/webmcp-polyfill`，跑 `node --test tests/webmcp.test.mjs` |

## 11. 怎麼移除

1. 刪 `src/client/ui.js` 最後的 WebMCP 段落（兩行註解＋一行 `import()`）。
2. 刪 `src/client/webmcp.js`、`src/client/webmcp-tools.js`、`tests/webmcp.test.mjs`，以及 `.prettierignore`、`tsconfig.json` 裡對應的三行與一行。
3. 刪 `site.config.mjs` 的 `webmcp` 設定與 `src/templates/layout.mjs` 輸出 origin trial meta 的那一段。
4. `npm uninstall @w3c/webmcp-polyfill webmcp-types`。
5. 文件：本檔、docs/README.md 的索引列、ARCHITECTURE §0.5 的一列（§80 輪次紀錄保留作為脈絡）。

只想**暫停**、不刪程式：在回應標頭加 `Permissions-Policy: tools=()`（§6），或把 ui.js 那一行註解掉。

## 12. 這一輪沒做的事

- 宣告式 API（用 HTML 屬性把表單變成工具）：規格已移除，且本站的表單都牽涉個資或寫入。
- 後台的 WebMCP 工具：見 §2。
- 實際向 Chrome／Edge 註冊 origin trial：要由 repo 擁有者操作（§7）。
- 用真的瀏覽器 AI 實測：需要原生支援與 token；本輪用 polyfill 在 Playwright 驗證登錄與執行。
- 工具使用量統計：見 §9。
