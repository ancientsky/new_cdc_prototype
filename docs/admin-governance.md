# 後台治理：稽核查詢、首次登入同意、ODS 匯出、批次操作、裝置預覽、每日待辦彙整（第九十二輪）

規格 SEC-20（稽核查詢）、BE-05（首次登入同意）、BE-04（ODS 匯出、每日彙整）、BE-02（批次下架、延長審閱、裝置預覽）。
依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

## 1. 稽核紀錄查詢 `/admin/audit/`

- **誰能查**：平台管理、治理幕僚（`PAGE_RULES.audit`；閘道用同一條規則 `canQueryAudit`）。總編輯管內容，不管帳號與存取紀錄，所以不在名單內。
- **查什麼**：閘道的稽核檔（`.local/gateway-audit.jsonl`，正式環境另送資訊室集中式日誌）。可以依台北日期區間、事件、結果、帳號或姓名、細節文字篩選，每頁 50 筆，新到舊。
- **雜湊鏈**：每次查詢都重新驗證整條鏈（`verifyAudit`）。斷開時頁面用 `role=alert` 寫出斷在第幾筆，並請管理者通報資安窗口。
- **查詢也留紀錄**：`audit-query` 事件會記下誰、用什麼條件、查到幾筆。被拒的查詢也記。為什麼：稽核紀錄裡有帳號與操作軌跡，屬於敏感資料，查閱本身也要可追溯。
- **只能查**：閘道沒有修改或刪除稽核的 API，頁面也沒有。
- **保存**：回應帶 `retentionDays: 400`（至少一年，加上一個月緩衝）。實際的保存與輪替由資訊室的集中式日誌負責。
- **示範站**：沒有閘道時查這台電腦的示範登入紀錄（登入、登出、拒絕存取、同意規範），頁首會寫明來源。
- 閘道 API：`GET /api/gateway/audit?from=&to=&action=&result=&actor=&q=&offset=&limit=`（limit 上限 200）。

## 2. 首次登入同意使用規範

- 第一次登入，或規範改版（`CONSENT_VERSION` 往前推）後再登入，會先跳出原生 `<dialog>`，列出五點規範：帳號只限本人、操作都會留紀錄、保護個資、依權責發布、AI 內容要人工確認。
- 要勾「我已閱讀並同意」才能按「同意並開始使用」。沒勾就按，會在框內顯示提示並把焦點移到勾選框。按「不同意，登出」或按 Esc，會登出並寫稽核「未同意後台使用規範」。
- 同意紀錄存在本機（`cdc.admin.consent`），並寫本機稽核 `consent`。有閘道時同時送 `POST /api/gateway/consent {version, agree:true}`，寫進正式稽核。AI 代理人不能代為同意（403）。
- 為什麼只在登入時檢查、不在每一頁擋：正式環境的入口是 SSO 回呼，閘道應該在那裡檢查並擋住。前端每頁都擋，只會讓測試與示範工作階段失效，沒有增加安全性。

## 3. ODS 匯出

- `src/client/admin/ods.js`：ODS 本質上是一個 ZIP。`mimetype` 必須是第一個檔而且不壓縮，`zip-store.js` 本來就只做 store，正好符合這個規定。數字存成數值，其他存成文字；換行拆成多個段落。
- 目前提供 ODS 的地方：資料目錄 `/admin/catalog/`、稽核紀錄 `/admin/audit/`（匯出目前條件的全部結果）。其他清單要加，只要呼叫 `downloadOds(檔名, [{ name, rows }])`。
- 為什麼要 ODS：機關之間交換文件以 ODF 為標準格式。用 Excel 開 CSV 時，中文、前導零（例：郵遞區號）和日期常會走樣，ODS 沒有這個問題。

## 4. 批次重新審閱與封存 `/admin/due/`

- 每列多一個勾選框（螢幕閱讀器念「選取「標題」」），每組有「全選」按鈕。選取後，下方會黏著一條批次列，顯示「已選 N 筆」。
- **送出重新審閱（延長審閱期限）**：逐筆呼叫 `POST /rereview`。審核人核准後，最後審閱日更新為核准當天，等於把期限延一個週期。
- **封存（下架）**：要先填原因。逐筆讀現行版 → `status: archived` → `POST /submit`，原因以 `note` 寫進送審件的意見串（`kind: note`），審核人看得到。核准後頁面保留網址，但標示「已封存，僅供查閱」、不被搜尋引擎收錄、退出 AI 引用範圍。要讓網址完全消失（回 410）要另請資訊室。
- 為什麼不做「批次核准」：批次只是替承辦人省去一筆一筆按，審核人仍然一筆一筆看（四眼原則不變）。已有進行中送審的項目會略過並寫明原因。
- 示範站：重新審閱只記在本機；封存會下載一份清單（JSON）。

## 5. 每日待辦彙整 `npm run digest:daily`

- 每個單位一則 Google Chat 訊息，內容包括：已逾期審閱、7 日內到期、連動待辦（含逾期數）、等待審核（讀閘道狀態檔）、最急的 5 件，以及「審閱到期／連動待辦／複核區」按鈕。
- **沒有待辦的單位不發。** 為什麼：每天固定一則、只列重點，同事才會看。即時通知（送審、退回、核准）照舊走 `notify.mjs`。
- 預設只寫檔（`.local/outbox/gchat/digest-日期-單位.json`）。加 `--send` 才真的送出。網址來自環境變數：`GOOGLE_CHAT_DIGEST_WEBHOOKS`（JSON：單位 ID → 該單位聊天室的 webhook），沒設的單位改送 `GOOGLE_CHAT_WEBHOOK`。網址格式不對會直接報錯，不會送到別的主機。
- 正式環境：資訊室排程器每個上班日早上 8:30 執行，`--admin-base` 帶後台網址。

## 6. 三種裝置預覽 `/admin/publish/`

- 右側「頁面預覽」上方有「預覽寬度」選項：桌機（跟著面板）、平板 768、手機 390。平板與手機會加上裝置外框，超出面板時可以左右捲動（region＋tabindex，鍵盤可捲）。選擇記在本機，下次沿用。
- 只是示意寬度。正式樣式仍以建置結果為準，送審前可在預覽環境用實機確認。

## 7. 檔案與測試

- `src/client/admin/audit-rules.js`、`audit.js`、`src/templates/admin/audit.mjs`
- `src/client/admin/ods.js`
- `src/client/admin/auth-rules.js`（`CONSENT_VERSION`、`CONSENT_TERMS`、`hasConsent`、`PAGE_RULES.audit`）、`login.js`、`login.mjs`
- `src/client/admin/due.js`、`due.mjs`；`scripts/lib/gateway/workflow.mjs`（submit 的 `note`）
- `scripts/lib/admin-digest.mjs`、`scripts/admin-digest.mjs`
- 閘道：`scripts/lib/gateway/index.mjs`（`GET /audit`、`POST /consent`）
- 測試：`tests/round92-admin-governance.test.mjs`；`A11Y_ONLY=admin/audit|admin/due|admin/login|admin/publish npm run a11y` 都是 0 阻擋 0 警告

## 8. 核准之後：分清核准、合併、部署、通知（第一百輪，#234）

**問題**：以前核准一按、合併到網站版本庫，送審件就標成「已上線」，畫面說「承辦人已收到通知」。但合併之後還要等 CI 建置、部署才會真的出現在網站上（可能延遲或失敗）；通知在原型裡只寫進本機送件匣，正式環境的 Google Chat 是非同步送出、可能失敗，就算送到也不代表對方讀了。承辦人或新聞聯絡人看到「已上線」就去引用網址，會引用到還沒出現的內容。

**現在只說做得到證明的狀態**（`scripts/lib/gateway/workflow.mjs`；送審件的 `delivery` 與 `notice`，`view()` 回傳 `delivery: { inSiteVersion, deploy, notice }`，對同事的回應不帶 merge 這類 Git 字眼）：

| 階段 | 狀態 | 畫面文字 |
|---|---|---|
| 合併 | `delivery.merged`（時間、合併提交） | 已核准並併入網站版本 |
| 部署 | `pending` | 等待部署確認（狀態欄：「已核准，待部署」） |
| | `success` | 已部署上線（狀態欄：「已上線」） |
| | `failure` | 部署失敗（內容已併入網站版本，尚未出現在網站上） |
| | `scheduled` | 已核准，排程上線（排程時間到之前的部署不算） |
| 通知 | `none` | 沒有收件人，未通知 |
| | `outbox` | 已寫入通知送件匣（原型不會真的寄出） |
| | `queued` | 通知已排入傳送（Google Chat 非同步） |
| | `failed` | 通知傳送失敗（核准不受影響，請另行告知） |

- **通知失敗不撤銷核准**：以前 `notifier.send` 若丟例外（例如送件匣磁碟滿），合併已經做完，核准請求卻回錯誤，畫面看起來像沒核准。現在通知包在 `notify()` 裡：丟例外或之後 Google Chat 非同步失敗，都只把通知狀態改成 `failed` 並記稽核 `notify-failed`。
- **部署回報**：CI 部署完成或失敗後呼叫 `POST /api/gateway/deploy-status`，`Authorization: Bearer <GATEWAY_DEPLOY_TOKEN>`，本文 `{ "sha": "<部署的合併提交>", "state": "success" | "failure" }`。合併提交就是它、或是它的祖先（本機版本庫用 `git merge-base --is-ancestor`）的送審件都更新，歷程記一筆「部署回報」，稽核記 `deploy`。沒設 `GATEWAY_DEPLOY_TOKEN` 時端點不存在，後台核准後一律顯示「待部署確認」——寧可說不知道，也不說已上線。
- 第一百輪以前就上線、沒有部署紀錄的送審件，狀態仍顯示「已上線」（沒有資料可以推翻）。

**待資訊室決定**：GitLab CI 部署工作最後一步呼叫部署回報（token 放 CI 祕密變數）；GitLab 轉接器目前只比對完全相同的提交（沒有實作 `isAncestor`），若部署的是較新的合併提交，需在 CI 回報時列出包含的合併提交，或在轉接器補上 GitLab compare API。部署失敗要不要另外通知承辦人，也請資訊室與公關室決定。

測試：`tests/round100-review-delivery.test.mjs`（同一版修訂：部署延遲、失敗、較新版本成功、只寫送件匣、通知丟例外、Google Chat 非同步失敗、部署回報端點的 token）。
