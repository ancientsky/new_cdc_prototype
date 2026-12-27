# 採購公告自動同步（政府電子採購網 → 新站 /procurement/）

> 第一百零二輪（2026-12-17）。給誰看：秘書室（採購承辦）、資訊室、維護 CI 的同事。
> 程式：`scripts/lib/pcc-tenders.mjs`（解析與合併，純函式）、`scripts/lib/pcc-sync.mjs`（抓取與寫快照）、`scripts/fetch-data.mjs --tenders`。
> 測試：`tests/round102-tender-sync.test.mjs`（固定資料為 2026-12-17 官網上 6 份真實公告，承辦人姓名與電子郵件已遮）。

## 1. 現在秘書室怎麼做，為什麼要改

現行作法（Yulun，2026-12-17 說明）：

1. 秘書室在**政府電子採購網**（web.pcc.gov.tw）上架招標公告。
2. 到採購網依機關名稱查詢，挑出公告日在**等標期內**的案件。
3. 把每案的公告頁**列印成 PDF**，貼到現行官網「[採購公告](https://www.cdc.gov.tw/Bulletin/List/VlzFKm-2NMec6nl5vg0qrw)」。

同一份資料要手動搬兩次，官網上只有 PDF：民眾或廠商要看截止時間、要不要押標金、能不能電子投標，都得一份一份打開 PDF 找；搜尋與智慧問答也讀不到。採購網更正、展延時，官網的 PDF 也不會跟著改。

新站的作法：**程式每天自己去抓，解析成欄位，排成好讀的頁面；PDF 與採購網連結都保留**。秘書室在採購網上架以後，新站不需要再做任何事。

## 2. 資料從哪裡來

採購網的每案公告都有一個「文字列印」版（`searchTenderDetail?pkPmsMain=…&method=text`），內容是固定格式的「[欄位名稱] 值」，例如：

```
公開取得報價單或企劃書公告
公告日:115/12/16
[單位名稱]預防醫學辦公室/秘書室
[標案案號]HP115057
[預算金額] 908,093元
[截止投標] 115/12/21 17:00
…
```

秘書室貼到官網的 PDF，正是這一頁的瀏覽器列印（PDF 頁尾就印著這個網址）。所以兩條來源解析的是**同一份文字**，共用同一支解析器：

| 來源（`TENDER_SYNC_SOURCE`） | 怎麼抓 | 什麼時候用 |
| --- | --- | --- |
| `cdc-pdf`（預設） | 官網採購公告列表 → 每則 PDF → pdf.js 抽文字 | **過渡期**：秘書室還在官網貼 PDF。原型沙箱與 GitHub Actions 都連得到 www.cdc.gov.tw，已用 12/17 的 6 案實測 |
| `pcc` | 採購網依機關名稱、近 30 天公告日查詢 → 每案文字列印頁 → 去 HTML 標籤 | **正式上線**：之後秘書室不必再列印 PDF。查詢結果頁已依 2026-12-17 實際頁面寫測試（§8.6）；文字列印頁從境外被擋，由**國內桌機排程**（§8）或國內主機執行 |
| `auto` | 先試 `pcc`，失敗或 0 筆退回 `cdc-pdf` | 兩條都開放時的過渡設定 |

**為什麼解析「文字列印」而不是一般網頁版面**：文字列印頁是採購網給人存檔用的固定格式，欄位名稱就是法定公告欄位，版面改版機率最低；而且兩條來源能共用解析器與測試，換來源時不必重寫。

**為什麼過渡期先讀官網 PDF**：它是秘書室「已經挑過、確定要公告」的清單（等標期內的案件），而且網域在機關內、連線條件單純。缺點是要等秘書室貼上才有；改用 `pcc` 後就沒有這段延遲。

## 3. 抽出哪些欄位、怎麼排版

| 新站欄位 | 公告欄位 | 說明 |
| --- | --- | --- |
| `tenderNo`、`title` | 標案案號、標案名稱 | 案號小寫成為網址：`/procurement/hp115057/` |
| `announcedAt` | 公告日（頁首） | 民國年轉西元 |
| `deadlineAt` ＋ `pcc.deadlineTime` | 截止投標 | 「115/12/21 17:00」拆成日期與時間；階段（招標中／已截止…）照舊由日期推導 |
| `openingAt` ＋ `pcc.openingTime`、`pcc.openingPlace` | 開標時間、開標地點 | 公開取得案件常是空白＋「另行通知」，頁面顯示「另行通知」 |
| `budgetNtd` | 預算金額 | |
| `method`、`pcc.tenderWay` | 招標方式 | `method` 對應本站四類（篩選用）；頁面顯示原文 |
| `awardRule`、`pcc.awardRuleText` | 決標方式 | 「參考最有利標精神」不在本站列舉，只留原文 |
| `category`、`pcc.subject` | 標的分類 | 「財物類 47 - …」取「財物」 |
| `requestingUnit` | 單位名稱 | 「預防醫學辦公室/秘書室」取斜線前的需求單位，比對單位主檔；對不到就記秘書室 |
| `contact` | 單位名稱、聯絡電話 | **只留「疾管署秘書室：總機#分機」**，不放承辦人姓名與電子郵件（與手動建檔規則一致，guide-staff §17.2） |
| `pcc.eBid`、`pcc.eDocs`、`pcc.docFeeNtd`、`pcc.bidDeliveryPlace` | 是否提供電子投標／領標、總計、收受投標文件地點 | 「怎麼投標」區塊 |
| `pcc.deposit`、`pcc.performanceBond` | 押標金、履約保證金 | |
| `contractPeriod`、`pcc.deliveryPlace` | 履約期限、履約地點 | |
| `pcc.qualifications[]` | 廠商資格摘要 | 第一層編號為一項，下層併入 |
| `pcc.notes` | 附加說明 | 原文保留給廠商看，但「陳小姐」遮成「○小姐」、電子郵件刪除；預設收合 |
| `attachments[]`、`pccUrl` | — | 官網 PDF 與採購網該案連結（`pkPmsMain` 取自 PDF 頁尾網址） |

標案頁的排列（`src/templates/public/procurement.mjs`）：**重點一覽**（截止日期時間＋倒數、開標、預算、招標與決標方式、紙本或電子投標、押標金、履約期限）→ 標案資訊 → **怎麼投標** → 廠商資格摘要 → 履約地點 → 附加說明（收合）→ 公告原始欄位與資料來源 → 時程 → 決標 → 附件（PDF）。列表卡多一個「採購網同步」標籤，截止日加上時間。

**為什麼這樣排**：廠商點進來第一個問題是「還來得及嗎、要準備什麼」，所以截止時間、投標方式、押標金放最上面；採購網上幾十個是／否欄位（是否屬統包、是否適用 WTO…）多數人不需要，只留在採購網原文與 PDF。

## 4. 同步、上架與審核

```
每日（pages.yml 每日完整重抓）＋每次建置前（--tenders，只用於該次建置）
  → data/snapshots/pcc-tenders.json（每日那次經 snapshot-writeback job 回寫 main）
  → 建置時與 content/tenders/ 依案號合併 → /procurement/、/v1/tenders.json、RSS、搜尋
```

- **快照，不是內容檔**：同步結果寫在 `data/snapshots/`，與旅遊疫情等級、登革熱地圖同一套回寫機制（docs/deploy.md §41），不必給同步程式寫 `content/` 的權限，也不經發布閘道。
- **不開上線後複核待辦**：沒有手動檔的同步案件，內容是秘書室已在採購網發出的法定公告整理，不是本站承辦人寫的稿，治理引擎標 `postPublishReview.status = synced`（`governance.mjs`）。
- **要補白話說明時**：秘書室照舊在 `/admin/tenders/edit/` 建一個**同案號**的手動檔，寫 `summary`、`scope[]`、英文翻譯、決標資訊等。建置時兩者合併：**官方事實（日期、預算、招標方式、案名、`pcc` 欄位）以同步為準**，白話內容、決標、流標／取消、異動紀錄、附件以手動檔為準，網址沿用手動檔。這樣採購網展延後本站自動跟上，不會停在手打的舊日期。
- **更正與展延**：同案號再次出現且內容不同 ⇒ 以新的為準，網址不變，舊截止日記在 `pcc.previousDeadlineAt`，頁面顯示「採購網公告已更正截止投標日」。
- **等標期結束**：官網列表撤下的案件仍保留在快照，頁籤移到「已截止／已開標」；截止 400 天後才從快照移除。
- **把關**：列表有資料但一半以上解析失敗 ⇒ 整批不寫、沿用舊快照，只在 `meta.lastLiveAttempt` 記錄原因，並出現在 Actions 執行摘要（`fetch-report.mjs`）。個別失敗的案件列在 `meta.rejected`。
- **失敗要看得見（第一百一十五輪，issue #277）**：快照記 `meta.lastSuccessAt`（最後成功）、`meta.consecutiveFailures`（連續失敗次數）與 `meta.lastLiveAttempt`（最近一次嘗試）。最近一次嘗試失敗時，`/procurement/` 與每個同步標案頁頂端顯示「自動同步失敗，本頁資料停在 ○○」並附疾管署現行採購公告與政府電子採購網連結；`/v1/tenders.json` 的 `meta.sync.stale` 為 `true`；RSS 頻道說明加註。成功時列表頁只顯示「最後同步：○○」。判斷只看快照自己的時間，**不拿建置時間當資料時間**（建置每兩小時成功一次，不代表資料新）。

## 5. 手動執行

```bash
npm run sync:tenders                                  # 預設 cdc-pdf，寫 data/snapshots/pcc-tenders.json
TENDER_SYNC_SOURCE=pcc npm run sync:tenders           # 直接查採購網（網路要放行 web.pcc.gov.tw）
node scripts/fetch-data.mjs --tenders --dry           # 只抓、只印結果，不寫檔
```

## 6. 還沒做、要確認的事

1. **採購網擋境外連線（2026-12-17 實測，第一百零六輪更正）**：境外雲端瀏覽器開查詢網址被採購網防火牆擋下（「Web Page Blocked」）；原型沙箱可以取得**查詢結果列表頁**，但**每案的文字列印頁**同樣被擋。GitHub Actions 的主機在境外，所以 GitHub 上只能讀官網 PDF。解法是在國內的電腦跑排程（§8），或正式環境放在機關內網／Azure 台灣區時設 `TENDER_SYNC_SOURCE=pcc`（或 `auto`）。被擋時不換 User-Agent、不改連線方式繞過；採購網若再加驗證碼或流量限制，改用工程會的資料交換或政府資料開放平臺的採購資料集。
2. **決標公告**：目前只同步招標公告；決標仍由秘書室在手動檔補 `award`（決標逾期待辦照舊）。採購網的決標公告也有文字列印版，日後可用同一支解析器補上。
3. **示意資料已移除（第一百零三輪）**：`content/tenders/` 原有 8 筆示意標案（案號 CDC-115-…）已移到 `tests/fixtures/tenders-demo/`，網站上只剩採購網同步的真實標案。測試透過 `CDC_TEST_TENDERS_DIR`（`tests/pin-env.mjs` 自動設定）載入它們，所以決標、流標、異動、決標逾期待辦、後台編輯表單與閘道的測試仍有覆蓋。舊站採購欄目移轉清單（`content/migration/procurement.json`）改為依實際讀到的列表撰寫，不再指向示意標案；評估題 NC005 改問真實標案的截止日。
4. **示範時鐘**：同步案件的公告日是真實日期，可能晚於示範日（`DEMO_TODAY`），仍照常顯示。

## 7. 學到的事

- **pdf.js 抽出的字不一定是一般漢字**：這批 PDF 的「文、日、金、人」是康熙部首（U+2F00 區），「民」是部首補充（U+2EA0），肉眼一樣，但「[預算⾦額]」比對不到「預算金額」。修法是只把這兩個區段換回一般漢字（`normalizeCjk`）；**不要對整段做 NFKC**，那會把全形「，（）：」也換成半形，中文排版變難看。pdftotext 抽同一份 PDF 沒有這個問題，所以換抽取工具時要重跑測試。
- **同一份公告，兩條來源，一支解析器**：先找出「PDF 其實是哪一頁的列印」，就不必為 PDF 另寫版面還原；正式上線換來源時，測試與欄位對應都不用動。
- **原文要保留、結構化欄位要守規則**：公告原文本來就公開承辦人姓氏與信箱，但本站結構化資料比照手動建檔不放姓名；附加說明遮蔽後保留，完整原文以採購網為準。

## 8. 在自己的 Ubuntu 桌機排程直連採購網（第一百零六輪）

> 給誰看：想在正式主機到位前，先用國內的電腦讓原型讀採購網的同事（Yulun 用 Ubuntu 26.04 桌機）。

### 8.1 它做什麼

`scripts/local/cdc-tender-sync.sh` 每兩小時（07:10–21:10）執行一次：

1. 在專用資料夾 `~/.local/share/cdc-tender-sync/repo` 對齊 GitHub 上最新的 `main`（第一次會 clone；這個資料夾只給排程用，不要在裡面改東西）。
2. `package-lock.json` 變了才 `npm ci --ignore-scripts`。
3. 跑同一支同步程式 `node scripts/fetch-data.mjs --tenders`，來源預設 `auto`：先直連採購網，失敗或 0 筆再讀官網 PDF。
4. 只有 `data/snapshots/pcc-tenders.json` 有變（案件資料變了，或直連資料超過 12 小時沒推）才 commit，用部署金鑰推回 `main`；別的檔案被動到就整批放棄。推送被拒（`main` 剛好有新 commit）會對齊後重跑，最多三次。
5. 失敗跳桌面通知；紀錄在 `~/.local/state/cdc-tender-sync/sync.log` 與 `journalctl --user -u cdc-tender-sync`，採購網原始頁面存在同一層的 `debug/`。

GitHub 上每次建置仍會跑 `--tenders`（來源 `cdc-pdf`），但**快照是 36 小時內的直連資料時就不覆寫**（`PCC_FRESH_HOURS`，環境變數 `TENDER_SYNC_PCC_FRESH_HOURS` 可調，0 表示關掉）。桌機關機超過 36 小時，GitHub 自動改回讀官網 PDF，不會停在舊資料。

**需要**：Node.js 22.13 以上（建議 26）、git、systemd（Ubuntu 桌面版都有）。Ubuntu 套件庫的 `nodejs` 若版本不夠，用 NodeSource 或 nvm 安裝；安裝程式會檢查版本。

### 8.2 安裝

```bash
git clone https://github.com/ancientsky/new_cdc_prototype.git
cd new_cdc_prototype
bash scripts/local/install-tender-sync.sh
```

安裝程式（不需要 sudo，可重複執行）會：把執行程式複製到 `~/.local/bin/cdc-tender-sync`、建立設定檔 `~/.config/cdc-tender-sync/env`（預設 `PUSH=no`）、產生一把部署金鑰、建立並啟用 systemd 使用者計時器 `cdc-tender-sync.timer`。已有的設定檔與金鑰不會被覆寫。

裝好後先手動試一次（只抓、只印，不寫檔不推送）：

```bash
~/.local/bin/cdc-tender-sync --dry
```

看到「✓ 採購公告同步（pcc）：列表 N 則…」就表示直連成功；如果是「（cdc-pdf）」代表採購網沒抓到、退回官網 PDF，原因在上面幾行，原始頁面在 `~/.local/state/cdc-tender-sync/debug/`。

### 8.3 讓它推回 GitHub

1. 到 repo 的 Settings → Deploy keys → Add deploy key（安裝程式會印出網址與公鑰）：Title 填「desktop tender sync」，貼上 `~/.config/cdc-tender-sync/deploy_key.pub`，勾 **Allow write access**。
2. 把 `~/.config/cdc-tender-sync/env` 的 `PUSH=no` 改成 `PUSH=yes`。下一次排程就會推。
3. 想登出後也照跑：`sudo loginctl enable-linger $USER`（只要做一次）。

**為什麼用部署金鑰而不是個人帳號**：`main` 的規則集只准經 PR 合併，繞過名單只有部署金鑰（deploy §29、§41）。部署金鑰只對這一個 repo 有效，隨時可以在 Deploy keys 頁刪掉，不會碰到個人帳號的其他權限。代價：規則集是「所有有寫入權的部署金鑰」都能繞過，所以多一把就多一個能直推 `main` 的鑰匙——私鑰只放在這台桌機（權限 600），換電腦或不用了就把 Deploy keys 上那把刪掉。也可以維持 `PUSH=no`：排程照跑、只在本機留結果，不推。

**排程跑的是 `main` 上的程式**：和 GitHub Actions 一樣，合併進 `main` 的程式會在這台桌機執行（`npm ci` 不跑套件安裝腳本）。持有金鑰的執行程式是安裝時複製的那份，不會隨 `main` 自動更新；改了腳本要重新跑一次安裝程式。

### 8.4 常用指令

```bash
systemctl --user list-timers cdc-tender-sync.timer   # 下次什麼時候跑
systemctl --user start cdc-tender-sync.service       # 現在跑一次
journalctl --user -u cdc-tender-sync -n 50           # 最近的紀錄
bash scripts/local/install-tender-sync.sh --uninstall # 移除（保留設定、金鑰、紀錄）
```

設定檔可調：`TENDER_SYNC_SOURCE`（auto／pcc／cdc-pdf）、`PUSH`、`HEARTBEAT_HOURS`（資料沒變時多久仍推一次，預設 12；要小於 GitHub 端的 36 小時）、`NOTIFY`。時間表改 `~/.config/systemd/user/cdc-tender-sync.timer` 的 `OnCalendar` 後執行 `systemctl --user daemon-reload`。

### 8.5 沒有 systemd 的電腦

用 cron：`crontab -e` 加一行 `10 7-21/2 * * * $HOME/.local/bin/cdc-tender-sync >/dev/null 2>&1`（先跑一次安裝程式取得設定檔與金鑰，再 `systemctl --user disable --now cdc-tender-sync.timer` 或忽略它的錯誤訊息）。

### 8.6 採購網列表頁實際長相（2026-12-17）

- 結果表格是 `table#tpam`，每列連到 `/prkms/urlSelector/common/tpam?pk=<base64>`，**不是**原本假設的 `pkPmsMain=`；這個 `pk` 與文字列印頁的 `pkPmsMain` 是同一個值（官網 6 份 PDF 頁尾印的網址逐一比對相同），所以照樣組出 `searchTenderDetail?pkPmsMain=…&method=text`。
- 案名不在 HTML 文字裡，而是頁面腳本 `pageCode2Img("案名")` 畫成圖；解析器從腳本參數取案名，只用於紀錄，完整欄位仍以文字列印頁為準。
- 列表另有「傳輸次數」（第幾次公告，更正會加 1）、公告日、截止投標日、預算。同一次查詢同案號出現多次時只留公告日最新的一筆（`latestPerTender`），避免列表順序讓舊公告蓋掉更正。
- 查詢的結束日用**台灣日期**（`taipeiDate`）：早上 7 點跑時 UTC 還是前一天。
- 當天採購網列出 **8 案**，官網 PDF 只有 6 案（YJ115084、YJ115090 兩案在 12/18 公告、官網還沒貼）——這正是直連的好處：不必等秘書室列印。
- 列表有回應但一筆案件連結都沒有、也沒有「查無資料」字樣 ⇒ 視為被擋或改版，整次失敗、沿用舊快照，並把原始頁面存在除錯資料夾。

### 8.7 學到的事

- **先在境外試到的是「部分被擋」**：列表頁過得了、每案頁面被擋，同一個網站不同路徑的防火牆規則不同。只看列表頁會誤以為直連可行；只看雲端瀏覽器會誤以為全擋。結論以「真正要抓的那一頁」為準。
- **排程程式只准動一個檔**：持有能直推 `main` 的金鑰，所以推送前檢查工作目錄只有快照變更，任何意外變更都整批放棄；不用 `git add -A`、不強制推送。
- **資料沒變就不推**：每兩小時一次 commit 會觸發每次重新部署、灌滿歷史；只有案件資料變了才推，另外每 12 小時推一次「定時確認」讓 GitHub 知道直連資料仍新鮮（36 小時內不被官網 PDF 覆寫）。

### 7.1 官網改了附件路徑大小寫，同步停了四天（第一百一十五輪，issue #277）

- **發生什麼事**：2026-12-24 起官網採購公告的 PDF 連結從 `/Uploads/files/…` 變成 `/uploads/files/…`，title 也改成 HTML entity 編碼。原本的解析是一條固定 regex（寫死大寫路徑、寫死 `href` 在 `title` 前面），於是每次都「解析到 0 則」。把關機制有作用（沒有把 0 筆當成「沒有標案」而清空），但頁面、API、RSS 都沒說資料停了，12/24 新公告的 CY115034、HP115054、KA115127 三案沒上架。
- **修法**：逐個 `<a>` 讀屬性（`tagAttrs`：不依順序、單雙引號或不加引號都可、值先解碼 entity），網址用 `URL` 解析後只收**同源** `www.cdc.gov.tw` 的 `/uploads/files/*.pdf`（大小寫都接受、不帶查詢字串），並保留官網實際的 href，不自行改寫。檔名前綴「（更正公告）」標成 `correction`，案號照取；同案原公告與更正公告同時在列表上時，依公告日 → `更正序號` → `新增公告傳輸次數` 留新的（LA115031 實例：更正公告的傳輸次數仍是 01，真正的差別在公告日與更正序號）。
- **為什麼比較好**：解析對象是別人的網頁，大小寫、屬性順序、編碼方式都不是契約；只把「真正不能變的」寫成條件（同源、附件目錄、PDF），其他都容忍。同時把「失敗看得見」做到使用者面前，而不只在 Actions 摘要：資料過期時，要投標的人立刻知道該去哪裡查正本。
- **測試**：`tests/round115-tender-sync-robust.test.mjs` 用 12/17（大寫）與 12/27（小寫、entity、兩則更正）兩份真實列表、屬性順序／引號／非同源／非 PDF 的合成案例、0 則失敗→恢復的流程，以及頁面／API／RSS 的過期標示。

