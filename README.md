# 疾管署 AI-ready 新官網原型

**一句話：內容與資料只存一份（`content/`），網頁、API、機讀版、AI 檢索索引與治理儀表板都是它的「消費者」，由 `npm run build` 一次算出來。**

- 線上網址：<https://ancientsky.github.io/new_cdc_prototype/>
- 對應規劃文件：《疾管署官網 AI 應用與資料治理導入：盤點、規格與路線圖》（2026-09-22）與 11 頁 wireframe
- 狀態：**原型**。架構與規則是真實結構，疫情數字、通函、核准紀錄等為示意資料（見下方〈資料來源與示意聲明〉）

| 首頁（流感高峰 → 情境式首屏） | 答案頁（每句附來源編號） |
| --- | --- |
| ![首頁](docs/screenshots/home.png) | ![答案頁](docs/screenshots/answer.png) |

| 疾病頁（八區塊＋一分鐘重點＋三層露出） | 失效版文件（自動警示、noindex、版本鏈） |
| --- | --- |
| ![登革熱](docs/screenshots/disease-dengue.png) | ![失效版](docs/screenshots/document-superseded.png) |

| 專業人員專區 | 後台：連動待辦（MMR 事件自動產生） |
| --- | --- |
| ![專業專區](docs/screenshots/pro.png) | ![連動待辦](docs/screenshots/admin-todos.png) |

| 影音頁：過時影片自動加註（MMR 事件） | 通報專區：時限表由主檔自動產生 |
| --- | --- |
| ![過時影片](docs/screenshots/media-outdated.png) | ![通報專區](docs/screenshots/report.png) |

| 關於疾管署：組織圖自主檔產生 | 宣導專區：Banner 有權責與上下架 |
| --- | --- |
| ![組織](docs/screenshots/about-org.png) | ![宣導專區](docs/screenshots/campaigns.png) |

更多：[治理儀表板](docs/screenshots/admin.png)、[手機首頁](docs/screenshots/home-mobile.png)、[越南文首頁](docs/screenshots/home-vi.png)。

## 這個原型示範什麼

1. **治理是欄位，不是另一個系統。** 每筆內容必填權責單位、最後審閱日、審閱週期、對象、狀態、授權。缺一個，建置失敗，上不了線。
2. **人只填一次，機器算其餘。** 下次審閱日、逾期、失效版本、衍生內容待辦、AI 白名單資格、翻譯是否過期、KPI、季報，全部由欄位在建置時推導。
3. **AI 只轉述、不創作。** 預設答案引擎是「抽取式」：每句話就是白名單內容的一句原文並附來源編號；可選接 LLM（自備金鑰），輸出每句必須對得到檢索片段，對不上就刪。

## 規模與功能清單

- **規模**：內容 300 筆（疾病、疫苗、FAQ、新聞與公告、文件、澄清、資料集、影音、專區、申請服務、出版品、檢驗項目、研究計畫、職缺、標案）；七語靜態頁 2,605 頁（含 231 個目的地頁）；後台 18 頁；評估集 195 題（版本題 19）；治理測試 357 項。
- **內容型別（16 種）**：疾病、Q&A、新聞稿／通函／澄清、文件（版本鏈）、疫苗、資料集、Banner、一般頁，加上第二輪新增的**影音、專區、申請服務、出版品、檢驗項目、研究計畫**，以及第七輪獨立出的**人才招募（`job`）、採購公告（`tender`）**。
- **民眾端**：一句話提問、六任務、疫情態勢、疾病與疫苗、旅遊、謠言查證、影音庫、專區、申請專區、公告、署長信箱。
- **專業端**：版本異動對照、檢驗專區、通報專區（時限表自動產生）、研究計畫、出版品、訂閱。
- **後台**：上架預處理（十五種型別，含發布車道徽章、排程與緊急發布、模擬送出）、複核、審閱到期、資料目錄（含影音、專區、申請、出版品、檢驗、研究）、**公告管理、影音管理、外部連結健康**、連動待辦（含影音過時、無逐字稿、連結失效、檢驗不一致）、疫情發布、AI 開關、評估、儀表板。
- **出國與入境（第四輪）**：以目的地為主：231 個國家／地區各有目的地頁（針對性等級、持續時間、長期建議標籤、旅程三階段建議由疾病主檔規則生成、該國近 30 天疫情資訊）；`/travel/` 依序為查目的地、近 30 天變化、世界地圖（三級三色、點國家進頁）、全球背景提醒、針對性等級表；API 新增 `/v1/country-changes.json`、`/v1/country-background.json`。
- **新增的自動化**：公告截止自動標示並退出首頁；影片製作日早於正本現行版生效日自動標過時；逐字稿參與反向稽核；外部連結每日 `npm run fetch -- --check-links` 檢查，失效自動變待辦；通報時限表由主檔產生。

## 第五輪：舊網址不 404，結核病專區移轉示範

舊網站的內容不會因為改版而不見，舊網址也不該變成 404。第五輪用**結核病專區**走完一整套「舊頁 → 新頁」的流程，做法可以套到其他 98 種疾病與所有欄目：

- **移轉清單**：`content/migration/tuberculosis.json` 逐筆列出舊頁（標題、舊網址、類型）、處理方式（已移轉／已併入／已封存／待確認／已移除）、對應的新內容與段落。權責單位在後台 `/admin/migration/` 逐筆確認（`verified`）；舊網址 ID 取不到者以 `{id}` 佔位，確認時補上。
- **新擺法、新要求**：結核病疾病頁加上專區導覽（民眾／專業各一套），指引與手冊走文件版本鏈，另有 Q&A、專區、補助與潛伏結核感染治療服務；頁首治理列有「本頁取代舊網站 N 個頁面」，展開看每筆舊網址與移轉後新增的治理要求。
- **舊網址不 404**：建置自動輸出 `v1/redirects.json`、`v1/legacy-map.json`，以及三種伺服器轉址檔 `redirects/nginx.map`、`redirects/web.config.rewritemap.xml`、`redirects/_redirects`；404 頁自動帶往新頁，`/legacy/` 可貼舊網址查新頁。靜態主機的 404 頁只是示範與備援，**正式站必須由伺服器回 301**。
- **上線後監測**：`node scripts/analyze-404-log.mjs access.log --map dist/v1/legacy-map.json --migration content/migration` 把 404 log 分成「可直接 301」「待補對照」「真的不存在（建議 410）」三類，待補對照附可貼進清單的草稿。
- **規劃回補**：整理了 39 項「規劃文件沒寫到、原型做了」的作法，見 [docs/plan-supplement.md](docs/plan-supplement.md)（第 29–39 項為後四輪新增）；完整移轉與轉址手冊見 [docs/migration-playbook.md](docs/migration-playbook.md)；同事操作步驟見 [docs/guide-staff.md](docs/guide-staff.md) 第 15 節。

> 限制：開發環境連不到 `www.cdc.gov.tw`，結核病專區的舊頁清單依規劃文件的 URL 模式重建，每筆標 `verified: false`，等權責單位確認。

## 第六輪：移轉套用到全部疾病、國際合作區塊、內容來源語言

第五輪證明「一個專區走完整套」可行；第六輪回答「99 種疾病怎麼辦」，並補上舊站只有英文版的國際合作區塊：

- **移轉套用全部疾病（推導清單 → 只寫例外）**：舊站每個疾病頁的子頁結構相同，所以標準子頁樹寫成一份模板 `content/migration/_disease-template.json`，治理引擎對主檔**每一種疾病**推導一份移轉清單（原型主檔 72 種：16 種已有疾病頁，其餘標 `no-page`）；有疾病頁且新站有對應內容就算已移轉／已併入，沒有就是待移轉。人工清單**只寫模板沒有的例外**（疾病特有專區頁、專屬指引與公告），同 `key` 覆蓋推導結果。待辦每份清單只開一則，優先度依法定類別。結核病之外，登革熱、流感、麻疹、腸病毒也回補了防治計畫（`professional.programs`）、文件、Q&A 與例外清單。後台 `/admin/migration/` 看 72 份清單進度，`/v1/migration/{slug}.json` 可下載當人工清單的起點。
- **國際合作區塊**：舊英文站的 International Cooperation 移到新站（IHR 國家聯絡窗口、多邊與雙邊合作、國際訓練與申請、英文出版品與新聞），入口為 `/international/`，主選單不增項，放在研究與媒體入口與頁尾。
- **內容來源語言 `sourceLang`**：國際合作內容以**英文為來源語言**、中文為必備的審核譯文：頂層欄位是英文，中文放 `i18n['zh-TW']`；缺中文譯文建置失敗；頁首標示「本頁以英文為準，中文為譯文」。逾期、譯文過期、白名單等治理規則照常運作。
- **規劃回補與手冊**：[docs/plan-supplement.md](docs/plan-supplement.md) 新增第 29–31 項（推導清單、sourceLang、國際合作雙語）；[docs/governance-model.md](docs/governance-model.md) 新增規則 17、18；[docs/migration-playbook.md](docs/migration-playbook.md) 新增第 10 節「規模化：99 種疾病怎麼做」；[docs/guide-staff.md](docs/guide-staff.md) 第 15 節改為「推導清單 → 只寫例外」流程。

> 限制：推導清單的舊網址一律以 `{id}` 佔位（標 `pattern`），不進伺服器轉址檔；要讓 301 真的生效，需向資訊室取得舊站 ID 對照（見 playbook 第 10.5 節）。英文站 `/En` 同樣連不到，國際合作的舊頁清單依既有認識重建，全部 `verified: false`。

## 第七輪：人才招募與採購公告分家、招募生命週期、模擬報名

第二輪把人才招募與採購公告放在新聞稿底下，只有一個截止日。第七輪把兩者拆開，各有權責單位與自己的生命週期：

- **人才招募與採購公告分家**：人才招募成為獨立的 `job` 型別（`/careers/`，權責**人事室**，新單位 `unit.personnel`），採購公告成為 `tender` 型別（`/procurement/`，權責秘書室）。`news` 不再有招募與採購兩種；舊 `/news/{slug}/` 網址 301 到新路徑。頁尾「更多服務」也拆成「人才招募」「採購公告」兩個入口。
- **招募生命週期（日期推導，不靠人記）**：即將開放 → 報名中 → 已截止 → 審查與甄試中 → 結果公布 → 90 天後進歷史；人工只有「取消」「已補實」兩種覆蓋。職缺頁有**時間軸**標示目前階段，已截止頁寫明「結果預計 {日期} 公布」。三個待辦：結果逾期、備取將到期、外部報名網址失效。備取名單過有效期後自動不顯示。
- **模擬報名「不送出任何資料」**：`/careers/{slug}/apply/` 是三步驟的示範表單（即時驗證、草稿、收執可列印、可下載 JSON 與 `.ics`），**資料只存在你的瀏覽器 localStorage，不送出任何資料**，頁面明示為原型示範。正式站的報名系統在站外或後端（職缺填 `applyUrl`），本站只公布職缺、時程與結果。
- **個資遮罩閘門**：甄選結果與遞補公告只公布**報名編號與遮罩姓名**；`nameMasked` 必須含遮罩字（○）且不得有完整姓名樣式、`candidateNo` 不得像身分證字號、正取數不得超過名額，**違反即建置失敗**。AI 白名單排除名單，答案引擎問「誰錄取」只給結果頁連結。
- **採購公告狀態化**：招標中 → 已截止 → 已開標 → 已決標（或流標、取消），決標逾期自動開待辦；本站只做入口與狀態，**正式公告以政府電子採購網為準**。
- **文件**：[docs/careers-privacy.md](docs/careers-privacy.md)（招募個資處理原則）；[docs/guide-staff.md](docs/guide-staff.md) 新增第 16 節（人才招募 SOP，人事室）與第 17 節（採購公告 SOP，秘書室）；[docs/governance-model.md](docs/governance-model.md) 新增規則 19–21；[docs/plan-supplement.md](docs/plan-supplement.md) 新增第 32–34 項；[docs/migration-playbook.md](docs/migration-playbook.md) 新增 10.8「欄目型清單：人才招募、採購」。
- **輸出**：`/v1/jobs.json`、`/v1/tenders.json`（含階段）、RSS `feeds/careers.xml`、`feeds/procurement.xml`、JSON-LD `JobPosting`；後台 `/admin/jobs/`（人事室：職缺與階段、待辦、結果上架檢核）、`/admin/tenders/`（秘書室）。

> 限制：連不到 `www.cdc.gov.tw`，舊站「人才招募」「採購公告」欄目的移轉清單（`content/migration/careers.json`、`procurement.json`）依既有認識重建，全部 `verified: false`。示範資料中的職缺、錄取名單（報名編號與遮罩姓名）與決標廠商皆為虛構，不可當作真實公告引用。

## 第八輪：上架功能補完：所見即所得編輯、附件與圖片的放法

前幾輪的上架流程要同事「貼 Markdown、手寫附件網址」。第八輪補上兩個缺口：不會 Markdown 的人怎麼寫內文，以及附件與內文圖片放哪裡、建置時檢查什麼。**正本仍是 Markdown＋JSON**（可 diff、可機讀、可給 AI），所見即所得只是輸入方式。

- **三頁籤內文編輯**：`/admin/publish/` 內文欄有**所見即所得／Markdown／預覽**三個頁籤，同一份資料、即時轉換；工具列有標題、粗斜體、清單、連結、表格、圖片、引用；貼上 Word 或網頁內容時自動清成支援的子集。**存檔一律是 Markdown**。
- **附件與圖片面板**：拖放多檔；檔名自動正規化（中文檔名要自己改）、選 `kind`（附件／內文圖片／資料檔）、填 label 與 alt、授權與來源、PDF 是否有文字層、算 SHA-256；一鍵把圖片插進內文。
- **上架包**：「產生上架包」下載 **ZIP**（內含 `content/{型別}/{id}.json` 與 `content/assets/{id}/…` 原檔），畫面列出放哪裡與 PR 指引；解壓到 repo、開 PR、CI 檢查即可。
- **檔案放哪裡**：`content/assets/{內容 id}/` → 公開網址 `/files/{內容 id}/{檔名}`（七語共用，不帶語言前綴）；內容用 `assets[]` 宣告每個檔。檔名只能小寫英數、連字號、底線與點。
- **建置閘門**：檔案存在、`sha256`／`bytes` 相符、格式與大小在限制內（PDF ≤ 20 MB、圖片 ≤ 2 MB、資料檔 ≤ 50 MB）、SVG 無腳本、內文 `/files/` 引用都有宣告；**圖片沒有 alt 或授權直接建置失敗**；孤兒檔開待辦。hash 不符時訊息印出實際值，`npm run build -- --fix-assets` 可自動補寫 `bytes`／`sha256`／`mime`／寬高。
- **PDF 可及性**：PDF 沒有文字層又沒附 `.md`／`.docx` 替代版 ⇒ 待辦 `attachment-no-accessible-version`。
- **文件**：[docs/assets-policy.md](docs/assets-policy.md)（新）；[docs/guide-staff.md](docs/guide-staff.md) 第 2 節重寫為完整上架 SOP（三種編輯方式、附件與圖片、上架包、常見錯誤）；[docs/governance-model.md](docs/governance-model.md) 新增規則 22–24 與共同欄位 `assets`；[docs/plan-supplement.md](docs/plan-supplement.md) 新增第 35–36 項；ARCHITECTURE §16。

> 限制：原型的建置檢查不做**病毒掃描**與**個資偵測**，PDF 文字層只有簡易偵測（宣告 `machineReadable: true` 卻偵測不到時警告；標籤與閱讀順序無法判斷，`machineReadable` 是承辦人聲明，由複核者抽查）；這些列為正式站待辦，見 [docs/assets-policy.md](docs/assets-policy.md) 第 10 節。範例檔案皆為本輪由 `scripts/gen-sample-assets.mjs` 產生的示意檔。

## 第九輪：發布車道與自動合併、預覽網址、預定與緊急發布、舊站匯出批次轉換

目標：承辦人感受到的流程**跟舊後台一樣簡單**（登入 → 選型別 → 填標題 → 貼內文 → 拖附件 → 送出，一樣 6 步），治理在背後自動發生；並示範舊站匯出一鍵轉成內容草稿。原型沒有後端，所以後台的「送出」是**模擬**（產生上架包 → 開 PR 的時間軸展示），**但 PR 之後的一切在 GitHub Actions 上真的會跑**。

- **三條發布車道**（`content/governance/lanes.json`，由系統依型別判定）：**快車道**（新聞稿、通函、澄清、職缺、採購、Banner）CI 通過就自動合併，約 3 分鐘上線，公關室 24 小時內複核；**一般車道**（疾病、疫苗、文件、Q&A、專區…）CI 通過還要 1 位審核人核准（疾病與疫苗為公關室＋OASIS），SLA 2 個工作天；**緊急發布**（疫情態勢，以及標了 `urgent` 的新聞稿／通函／澄清）10 分鐘內上線。一個 PR 含多種內容時取最嚴格的車道。**CI 是第一位審核者**；多語不擋中文。
- **後台 `/admin/publish/`**：型別一選就顯示**車道徽章**與一句說明；新增「**排程發布**」（`publishAt`，臺北時間）與「**緊急發布**」（`urgent`，只對新聞稿／通函／澄清顯示）；預檢加「urgent 只能用於允許型別」「`publishAt` 必須晚於現在」；預處理結果最下面「**模擬送出**」展開時間軸：建立分支 → 開 PR → CI 檢查（schema、治理規則、評估集、檔案資產、連結）→ 車道判定 → 自動合併／等待審核（列審核人與 SLA）→ 部署 → 預覽網址，每步附「正式環境由系統代做」。模擬送出**不呼叫任何 API**。

  ![發布車道與模擬送出](docs/screenshots/admin-lanes.png)

- **PR 預覽網址**：每個 PR 有專屬預覽 `https://ancientsky.github.io/new_cdc_prototype/preview/pr-{N}/`（`previews` 分支，主站部署時複製進 `dist/preview/`），PR 關閉自動清除。**預覽目錄在 GitHub Pages 上是公開的**，只能示範，正式環境必須放內網或加存取控制。
- **排程發布與上線後複核**：`publishAt` 未到點的內容不渲染、不進索引、sitemap、API、RSS、`llms.txt`（以真實時間判斷，不受 `BUILD_TODAY` 影響）；主站改為**每 2 小時重建**，到點後最晚 2 小時內上線。快車道與緊急發布的內容上線後，治理引擎自動開 `post-publish-review` 待辦（公關室，24 小時內，逾期升為高優先）。
- **工作流程**：`content-pr.yml`（檢查、車道判定、預覽、PR 留言與標籤、自動合併）、`preview-cleanup.yml`、`lane-sla.yml`（逾期加 `sla:breach`）、`pages.yml`（每 2 小時）；`.github/CODEOWNERS` 以註解標示單位對應。`node scripts/lane.mjs <變更檔案…>` 可在本機試車道判定。
- **舊站匯出批次轉換**：`node scripts/import-legacy.mjs <匯出目錄> --out <輸出目錄>` 讀舊站匯出（每頁 `.html`＋`.json` 側檔），依規則檔 `content/migration/import/_import-rules.json` 轉成內容**草稿**（`status: review`、信心 0–1、問題清單）、搬附件並宣告 `assets`、輸出批次報告與移轉清單更新建議；信心 < 0.6 一定人工檢視；後台 `/admin/import/` 看報告。第一批實測是結核病 40 個舊頁（**模擬匯出**，整合者補實測數字）。
- **文件**：[docs/publishing-lanes.md](docs/publishing-lanes.md)（**建議書**，給主管與各單位：問題、原則、車道表、時程、預覽、預定與緊急、複核、權限、SLA、試行計畫、按鍵數對照、風險）；[docs/legacy-import.md](docs/legacy-import.md)（匯出格式、規則檔、信心分級、三級處理、結核病首批）；[docs/guide-staff.md](docs/guide-staff.md) 第 2.8、2.9 節與第 15.14 節；[docs/governance-model.md](docs/governance-model.md) 新增規則 25–27 與欄位 `publishAt`、`urgent`、`postPublishReview`、`conversion`；[docs/plan-supplement.md](docs/plan-supplement.md) 新增第 37–39 項；[docs/deploy.md](docs/deploy.md) 補工作流程與注意事項；ARCHITECTURE §17。

> 限制：(1) 後台的「送出」是**展示**，原型不能代承辦人開 PR，交件仍是下載 ZIP；(2) GitHub 工作流程**無法在本機驗證**，是否如預期運作以開一個真實測試 PR 的結果為準（見 [docs/publishing-lanes.md](docs/publishing-lanes.md) 附錄 B）；(3) 排程發布受每 2 小時重建限制，延遲最多 2 小時；(4) 開發環境連不到舊站，結核病首批用的是**依既有內容反推的模擬匯出**，真實匯出的版型與品質可能不同，規則要用真實樣本校準。

## 第九十輪：影音上架自動取得逐字稿與摘要；上傳圖片時模型建議替代文字

Yulun 2026-12-15：影音上架可能是原始影片，也可能是 YouTube 連結，希望上架時能從逐字稿或影片內容自動產生摘要；同日追加：上傳圖片時也用模型協助產生圖片說明，降低配合無障礙要求的焦慮。

- **逐字稿三條路**（影音上架表單逐字稿欄上方）：上傳字幕檔（.srt／.vtt／.sbv，瀏覽器直接解析、不用模型、示範站可用）、從 YouTube 取字幕（閘道以本署頻道授權下載，人工字幕優先）、上傳影片自動聽寫（瀏覽器只抽出 16 kHz 聲音、分段送語音辨識，影片不上傳）。結果轉成站上既有的「**[mm:ss] 章節**」逐字稿格式。
- **摘要**：預設多句抽取式（不用模型，13 支示範影片都能產生）；可選「以模型改寫」，數字不在逐字稿就退回抽取式。
- **校對是規則**：新增 `transcriptSource`／`transcriptProofread`；自動聽寫與 YouTube 自動字幕未勾「已逐句校對」不能送出，建置也擋；辨識結果有簡體字會點出。
- **圖片替代文字**：附件面板「✨ AI 建議替代文字」，參考頁面標題與圖說；建議先放在建議卡，按「採用這段」才填入；複雜圖另給長描述。
- **介面**（Yulun：方便、美觀、吸引人，也要顧無障礙）：「逐字稿小幫手」三張來源卡片（標示這個環境能不能用）、三步驟指示、拖放、進度條可取消、結果卡可復原（不跳確認視窗）；卡片都是鍵盤可操作的按鈕，拖放只是捷徑。設計與無障礙對照見 docs/media-ai-assist.md §5.1。
- **閘道**：新端點 `/api/gateway/ai/*`（金鑰與服務設定只在伺服器、稽核只記大小）；語音辨識走 OpenAI 相容 API（自架 whisper.cpp／faster-whisper 或 Azure OpenAI 都能接），本機 `npm run dev` 預設示範回應。設定見 [docs/media-ai-assist.md](docs/media-ai-assist.md) §6。
- 文件：docs/media-ai-assist.md、guide-staff §64、ARCHITECTURE §85；測試 `tests/round90-media-ai-assist.test.mjs`（16 項）。

> 教訓：先問「資料是不是本來就有」再用模型。委製影片本來就附字幕檔（無障礙規範要求），它就是最準的逐字稿，零成本、不用送資料出去；模型只補沒有字幕的缺口。
>
> 教訓：只送需要的資料。語音辨識只用聲音，所以在瀏覽器抽音軌（3 分鐘 1080p 影片 100 MB 以上，聲音只剩約 5.8 MB），尚未公開的影片畫面不離開同事電腦。
>
> 教訓：機器產出的文字要在內容裡記「誰寫的、有沒有人看過」，並在建置時檢查；只靠後台提醒，換一個上架管道（MCP、直接改 JSON）就會漏。
>
> 未實測：真正的 YouTube 頻道授權、語音辨識服務、模型回應（沙盒沒有憑證）；請求格式以假回應測過，上線前請資訊室各實測一次。

## 第九十二輪：後台治理——稽核查詢、首次登入同意、ODS、批次操作、裝置預覽、每日待辦

規格 SEC-20、BE-02、BE-04、BE-05。依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

- **稽核紀錄** `/admin/audit/`（平台管理、治理幕僚）：依日期、事件、結果、帳號查詢，每次驗證雜湊鏈，匯出 CSV 或 ODS；查詢本身也留紀錄。
- **首次登入同意**：第一次登入或規範改版時，先閱讀五點使用規範並勾選同意，不同意就登出；同意寫進稽核。
- **ODS 匯出**：資料目錄與稽核紀錄可下載 OpenDocument 試算表。
- **審閱到期批次操作**：勾選多筆後一次送出重新審閱（延長期限），或填原因後一次送審封存（下架）。審核人仍逐筆核准。
- **上架頁預覽寬度**：桌機、平板 768、手機 390。
- **每日待辦彙整** `npm run digest:daily`：每個單位一則 Google Chat 訊息，沒有待辦就不發。
- 說明：[docs/admin-governance.md](docs/admin-governance.md)。

> 教訓：「首次登入同意」只在登入時檢查。若放在每一頁的閘門擋，所有直接種工作階段的測試與示範都會失效，而真正的安全邊界在 SSO 回呼與閘道，不在前端。

## 第九十一輪：旅遊疫情等級的矩陣批次編輯——一次多國、預約上架、中英同編

規格 BE-01、INT-08、GOV-04、MIG-11。依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

- **後台** `/admin/travel-levels/`：選疾病 → 在國家格子上點選（可搜尋、依區域篩選，一鍵加選新南向、申根、移工來源國、東協）→ 選等級、中英文說明並排 → 今天生效或預約日期 → 即時預覽「現在 → 調整後」→ 先請系統試算、再確認送出。第三級一律鎖定。
- **預約上架**：存在獨立的預約檔，到期由每小時的排程套用（`npm run travel-levels:due`），走與立即送出相同的檢查；可取消；AI 代理人不能預約。
- **英文說明** `summaryEn` 寫進等級表，英文目的地頁優先顯示。
- **區域群組與行政區主檔** `content/master/travel-regions.json`（中國省份、美國州），分區建議要在主檔裡。同國同病只能有一筆的限制寫在文件裡。
- **開放資料** `/travel/levels.csv`、`/travel/level-changes.csv`。
- 說明：[docs/travel-levels-admin.md](docs/travel-levels-admin.md)。

> 教訓：後台寫進等級表的新欄位（英文說明），等級表一重算就不見了。原因是重算會從頭重建每一筆，只帶已知欄位。新增欄位時要一起改重算的程式，並用「寫入後重算」的測試驗證。

## 第九十輪：受聘僱外國人定期健檢日期查詢——七語、時間軸、加入行事曆

規格 FE-30。依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

- **前台** `/foreign-workers/health-check/`（七語，外語為機器翻譯並標示）：選身分別（第二類外國人、外國技術人力國外引進／境內聘僱）→ 輸入起計日 → 三張時間軸卡片，標「期間已過／現在就是健檢期間／下一次」與倒數天數；一鍵加入行事曆（提前 14 天提醒）、列印，結果可存成書籤。
- **規則**取自現行官網查詢頁：滿 6、18、30 個月之日前後 30 日內；外國技術人力滿三年後與境內聘僱的規定寫在頁面上。月底起計日取月末（舊站會溢位到下月），待檢疫組確認。
- 應用專區新增「院所名單、定期報告與工具」一段；舊網址列入移轉清單。
- 說明：[docs/foreign-worker-health-check.md](docs/foreign-worker-health-check.md)。

> 教訓：交給瀏覽器端代入的翻譯字串要保留 `{n}` 佔位符，伺服器端 `t()` 沒給變數會換成空字串。規則測試全過、畫面卻是「滿 個月」，是靠瀏覽器截圖才抓到的。

## 第八十九輪：定期報告與公開揭露——每週放一個 PDF，其餘自動

規格 FE-35、FE-37、MIG-09。依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

- **新型別 `reportseries`**（`content/reports/`）：一個系列一筆內容、每期一列。定期報告（週報、速訊）與公開揭露（捐款徵信、基金出國計畫執行情形）共用。
- **前台** `/reports/` 與 `/reports/<slug>/`：最新一期大卡片與下載鈕、「找某一天的報告」、一年一格一週的週格子（沒出刊的週顯示灰格）、黏在上方的年份跳轉列、每系列 RSS 與 JSON。
- **後台** `/admin/periodic-reports/`：選系列後下一期的期別與期間已預填，拖進 PDF 就能送審；可一次補好幾期；暫停／停刊要寫原因。出刊中的系列逾期未出刊會標紅。
- **真實資料**：從現行官網解析 7 個系列共 1,574 期（疫情監測速訊 918、腸病毒疫情週報 517、疫苗基金捐款徵信 40、疫苗捐贈 24、兩個基金出國計畫各 21、COVID-19 捐贈 33），全部待權責單位核對，不轉錄金額。政府資訊公開頁加了連結。
- 說明：[docs/reports.md](docs/reports.md)。

> 教訓：後台模板依檔名自動註冊，`/admin/reports/` 早已是「錯答回報」，本輪第一版差點把它蓋掉。新增頁面前先確認路徑沒人用。另見 docs/reports.md 的疫情週推算驗證。

## 第八十八輪：院所名單——上傳 CSV 就有可篩選、可下載的名單頁

規格 FE-31、FE-36、MIG-07。依 Yulun 2026-12-15「操作方便、美觀吸引人，同時注意無障礙」設計。

- **新型別 `facilitylist`**（`content/facilities/`）：一份名單一筆內容，有權責單位與審閱週期。
- **前台** `/facilities/<slug>/`：打字找院所、縣市與服務篩選（帶入「我的縣市」）、手機卡片版、列印／存 PDF、CSV 與 JSON 下載；沒有 JS 也是完整表格。axe 三種視窗 0 阻擋 0 警告。
- **後台** `/admin/facilities/`：三步驟——上傳 CSV、逐列檢查（指出第幾列哪裡錯）並以數字卡顯示新增／移除／修改、送審。
- **示範**：旅遊醫學門診合約醫院 33 家（現行官網公開頁面，待檢疫組核對）。移轉清單 F 節卡住的流感、腸病毒、結核病院所名單，現在有地方放了，等各組給 CSV。
- `npm run a11y` 新增 `A11Y_ONLY=子字串` 只掃部分頁面。
- 說明：[docs/facilities.md](docs/facilities.md)。

> 教訓：手機上的表格要變卡片時，在 `th`／`td` 明寫 `role`。只改 CSS `display` 會讓部分瀏覽器把表格當成一堆段落，螢幕閱讀器就念不出「第幾列、哪一欄」。另見 docs/facilities.md 的電話格式教訓。

## 第八十七輪：每個疾病都能用 RSS 追蹤，英文、澄清專區也有頻道，舊 RSS 網址不斷

規格 FE-32、FE-33。

- **每個疾病一個頻道** `/feeds/diseases/{slug}.xml`：掛這個疾病的疾病頁、新聞稿、通函、Q&A、指引新版、澄清都在裡面（目前 27 個疾病有頻道）。疾病頁側欄多一個「訂閱這個疾病的更新（RSS）」，訂閱頁多一段「更多頻道」。
- **英文頻道** `/feeds/en/news.xml`、`/feeds/en/diseases.xml`：只收有英文版的內容，機器翻譯標 `Machine translation`。
- **澄清專區** `/feeds/clarifications.xml`：最新 20 則，結構比照現行官網公開的澄清專區 RSS，方便衛福部轉載；link 指到每則實際頁面。
- **舊 RSS 網址 301**：從現行官網 RSS 頁讀到 6 個頻道網址＋說明頁，進移轉清單與伺服器轉址檔。
- 說明：[docs/deploy.md](docs/deploy.md) §37。

> 教訓：RSS 網址和網頁網址一樣要列進移轉清單。閱讀器與轉載網站不會自己改網址，舊網址 404 時訂閱者只會以為頻道停更。另外，舊站的 RSS 網址帶 `?type=1` 參數，轉址比對若只看路徑會全部對不到；本站的 `legacyKey()` 本來就保留參數，這次是第一批真的用上的舊網址。

## 第八十六輪：審核通知改走 Google Chat，致醫界通函有推播短版

依 Duet 的舊站搬遷缺口盤點排序後的第一輪（規格 INT-03、INT-05）。

- **通知改 Google Chat**：署內沒有 Teams。寫入閘道的送審、退回、核准通知改成 Google Chat 卡片（`cardsV2`），同一件送審用 `threadKey` 串在同一個討論串。設 `GOOGLE_CHAT_WEBHOOK` 才真的送，沒設只寫 `.local/outbox/gchat/`；網址主機不對直接拒絕啟動；送失敗記稽核 `notify-failed`、不擋送審。
- **通函推播短版**：`news` 新增選填 `push.title`（≤ 40 字）、`push.body`（≤ 200 字），後台通函表單多兩格。新端點 `/v1/letters-push.json` 給 LINE 疾管家：近 30 則通函，沒填短版的自動去掉「致醫界通函第 N 號：」再截短，並標 `pushSource: auto`。第 621、622 號已寫好示範短版。
- 說明：[docs/deploy.md](docs/deploy.md) §36。

> 教訓：通知管道寫在一個模組裡（`notify.mjs`），流程程式只呼叫 `notifier.send(kind, …)`，所以從 Teams 換到 Google Chat 只動一個檔、流程與測試幾乎不用改。外部通道的「祕密」常常就是網址本身（Google Chat webhook 的 key／token），要當密碼看待：只放環境變數、驗證主機、錯誤紀錄只記狀態碼。

## 第八十五輪：加強型流感疫苗——宣導重點放進疫苗頁、Q&A、首頁 Banner 與智慧問答

Yulun 2026-12-15：加強型流感疫苗是目前宣導重點，請放進原型適當位置與智慧問答。來源是官網三頁：12/15 新聞稿「2027年1月5日起擴大加強型流感疫苗公費對象至全國 65 歲以上尚未接種本季流感疫苗之長者」、流感新冠疫苗專區、季節性流感疫苗 Q&A。

- **放在哪裡**：疫苗頁 `/vaccines/influenza/` 新增「加強型流感疫苗（65 歲以上）」段落、115 年度五個廠牌（標準型／加強型）對照表與一列公費對象（2027-01-05 起）；流感疾病頁「疫苗」段一句；首頁流感 Banner 副標改成「1 月 5 日起 65 歲以上長者可公費接種加強型流感疫苗」；接種時程地圖新增一列 `sched.influenza-older-enhanced`（43 列）；新聞稿一則。
- **三則 Q&A**：什麼是加強型（和一般差在哪）、誰能打與何時開始（含「本季已打過不必再打」）、副作用與同時接種。
- **智慧問答**：詞彙主檔新增「加強型流感疫苗」（高劑量、含佐劑、加強版…導到同一組內容）；評估集 +8 題（R85-01～08）全過；挑戰集每則 Q&A 4 題（dev 6 題全過、無既有題目退步；holdout 6 題過 2 題，照規則不拿來調；沒說「流感」「疫苗」的長輩說法如「加強版的」「高劑量的」會查無）。
- **順手修**：「高劑量流感疫苗」裡的「劑量」被用藥劑量拒答規則（`ref.med.dose`）攔下，改成「高劑量」「抗原劑量」不算；「克流感劑量多少」照樣拒答。
- **示範時鐘** 12/14 → 12/15（`npm run demo:clock`，0 筆狀態改變），新聞稿日期才不會晚於示範日。
- **答案頁資料預算** 445 → 460 KB（理由見 docs/deploy.md §15.3 調整紀錄）。

> 教訓：新內容的關鍵詞只放「只有這則才有」的詞（加強型、高劑量、佐劑、民國 51 年），不要放「公費」「65 歲以上」「差別」這類泛用詞。第一版放了，「流感 感冒 差別」「流感疫苗幾號開打」「老人家流感疫苗去哪打」都被新 Q&A 搶走；拿掉泛用詞後三題回到原本的答案。
>
> 教訓：新聞稿摘要不要整段搬週報數字。週報數字每週都不同，說法一致性檢查會把它和每一則舊新聞的數字配成「待判定」，衝突紀錄還會被寫進答案索引（這則新聞一個段落就多了約 10 KB）。疫情數字已有疫情態勢卡，新聞摘要只寫「另報告第 49 週疫情，見原文」。
>
> 教訓（Grokbot 審 PR 時指出）：Banner 副標是很多人唯一會看到的一句話，資格限制要寫在這一句裡，不能只寫在 Q&A。第一版副標寫「65 歲以上長者可公費接種加強型」，漏了「尚未接種本季流感疫苗」，已經打過的長輩會以為還能再打一劑。改完後用手機 200% 文字大小檢查過，副標完整換行、沒有截字。另外，「查詢接種點」連到的是一般的流感地圖，看不到加強型疫苗的庫存，所以 Q&A 有提醒先打電話向院所確認。
>
> 教訓：產品名稱可能踩到拒答規則。「高劑量」是疫苗種類，「劑量」卻是用藥拒答的關鍵字；加新主題時，先用主題名稱本身問一次智慧問答，看會不會被規則誤攔。
>
> 待權責單位確認：Q&A 比較表寫重症保護力「提升 24.2%」，同一天的新聞稿寫「約 25% 至 30%」；兩份都是官網原文，本站各照原文引用，建議急性傳染病組統一說法。

## 第八十四輪：首頁「現在的疫情」登革熱卡和其他三張對齊

Yulun 2026-12-15 回報：登革熱卡主數字「282 例（境外移入 250 例）」換成三行、趨勢箭頭獨占一行，又多一行「登革熱地圖」連結，使「建議」位置和另外三張不同。

- 主數字只顯示「282 例」；結尾括號補充自動移到指標名稱後面（`splitMetricValue`，src/templates/public/_partials.mjs）。不改資料，填法不變；外語頁同樣適用。
- 「登革熱地圖 ↗」移到「建議」上方，四張卡的「建議」都貼齊卡片底部、橫向對齊。
- 填寫說明見 [docs/guide-staff.md](docs/guide-staff.md) 第 4 節。

> 教訓：卡片並排時，「哪一塊貼底」決定能不能對齊：只有最後一個元素能用 `margin-top:auto` 貼底，額外的連結要放在它前面。長字串則在模板拆，比要求每位填表人記得字數上限可靠——資料照填，版面由程式守。

## 第八十三輪：疫苗地圖面板只剩地圖本身，縣市也與本站雙向同步

延續第八十、八十二輪。疫苗地圖那邊（vaxmap-next PR #17）做了嵌入模式與 `postMessage`，本站接上：方案 [docs/map-integration.md](docs/map-integration.md) §2.3；工程契約 ARCHITECTURE §84。

- **嵌入模式**：疫苗頁「查附近接種點」滑出的面板改載入 `embed=1` 版，不再重複出現地圖網站的標題列、導覽、公告；手機上單指捲頁不會被地圖吃掉。
- **雙向同步**：讀者在本站換縣市，已開著的地圖直接切換；在地圖裡換縣市，本站「我的縣市」與接種點清單一起換。規則與登革熱地圖相同。
- **安全**：只信任本站自己放的 iframe，送出時指定地圖網域；地圖端另有白名單，兩邊都放行才通。
- **院所資訊有誤回報**（`/vaccines/sites/report/`，七種語言）：疫苗地圖院所卡片的「資訊有誤？」帶醫事機構代碼過來，頁面預填代碼並顯示院所名稱與地址讓人確認，只收錯誤類型與說明，**不收任何個資**。依 Yulun 2026-12-15 決定「先由資訊室收」（`forms.siteReport.receiver: 'unit.it'`）；要換收件單位或收件系統，改 `receiver` 與 `FORM_SITE_REPORT_ENDPOINT` 即可。原型不連網，只顯示會送出的內容。詳見 [docs/map-integration.md](docs/map-integration.md) §2.3。

> 教訓：兩張地圖的訊息格式不同（登革熱用 5 碼代碼、疫苗用縣市名），同步規則卻應一致；分兩支小檔、在開頭互相註明，比一支到處分支的通用模組好維護。
>
> 教訓：「回報去向未定」不必等到流程全定才做頁面——把收件單位與端點做成設定，先由一個單位收，之後改設定就能換；表單本身不收個資，換單位時也不必重做個資告知與保存規定。

## 第八十二輪：登革熱地圖跟著「我的縣市」走，在地圖裡換縣市也會回到本站

延續第八十輪。地圖那邊（denguemap PR #21）加了 `postMessage` 訊息，本站接上：方案 [docs/map-integration.md](docs/map-integration.md) §2.2；工程契約 ARCHITECTURE §83。

- **本站 → 地圖**：已開著的地圖面板或專區內嵌地圖，會在讀者於本站換縣市時直接切換，不重新載入。面板網址沒帶縣市時，地圖一載好就跟上讀者已選的縣市。
- **地圖 → 本站**：讀者在地圖裡換縣市，本站的「我的縣市」、登革熱小卡、地圖連結、接種點清單一起換；地圖選「全國」不會清掉讀者的設定。
- **安全**：只信任本站自己放的地圖 iframe（比對 `event.source` 與來源網域），送出時指定地圖網域，不用 `'*'`；登革熱地圖 iframe 的 referrer 改成只送網域。
- 同步程式只在有登革熱地圖的頁面載入，答案引擎頁 JS 預算不變。

> 教訓：地圖回報的病例類別欄位不能叫 `type`（已是訊息類型），雙方改用 `caseType`；跨 repo 的訊息格式要先在兩邊文件寫定欄位名，再各自實作。

## 第八十一輪：示範時鐘換到 2026-12-14——日期只寫一處，模擬審查跟著重排

Yulun 認為示範資料偏舊，請把示範站與模擬審查更新到 12/14（取代 10/14「維持 10/1」的決定）。詳見 [docs/demo-clock.md](docs/demo-clock.md)。

- **一個來源**：凍結日期只寫在 `scripts/lib/demo-clock.mjs`（`DEMO_TODAY`）；Pages、PR 檢查、PR 預覽都寫 `BUILD_TODAY=demo`，測試的 `govern()` 預設也讀它。換日用 `npm run demo:clock -- --to=…`，工具列出哪些示範案例會改變、分成自動／不必處理／人工三類。
- **模擬審查**：10/1 沒逾期、12/14 會逾期的 28 筆，模擬權責單位在到期日當天重新審閱（不改寫更早的審閱歷史，舊站模擬匯出因此仍對得上）；AI 白名單 284 筆、83%，與 10/1 相同。刻意保留的兩筆逾期案例照舊逾期，10/10 之後才寫的「待確認」內容照實逾期提醒。
- **職缺與採購**：報名中、即將開放、招標中等 10 筆的欄位與內文日期一起往後搬 74 天（跨年補年份、英文翻譯一起改，合約期間不搬），階段組合與 10/1 相同。流感疫苗 Banner 延到 1 月底並改成「接種中」，M痘疫苗 Banner 終於出現在示範站。
- **順手修**：只放人事系統連結的甄選結果過了下架日，職缺表單匯出會靜靜少掉連結與備註（換日後才看得到），已改成畫面明說。

## 第八十輪：登革熱地圖、疫苗地圖不離站——選一次縣市，附近接種點直接列在疫苗頁

Yulun（2026-12-14）：用新的登革熱地圖與疫苗地圖，讓新官網「很絲滑」地介接，並想更好的院所資料更新與來源系統。方案：[docs/map-integration.md](docs/map-integration.md)；工程契約 ARCHITECTURE §81。

- **我的縣市**：`content/master/counties.json`（22 縣市：登革熱地圖用的 5 碼代碼、疫苗地圖用的中文名、英文、別名）＋ `src/client/county-pref.js`。只在瀏覽器存縣市代碼，不存座標；選一次後，頁面上兩個地圖的連結都自動帶上縣市（`county-links.js`），其他分頁同步。
- **附近接種點**：流感、新冠、肺鏈疫苗頁直接列出「你縣市裡今天有看診、有庫存」的前 5 家（流感頁可切到抗病毒藥劑），可按「用我的位置」改依距離排序（座標只在瀏覽器裡算）。每家有撥號鈕、「在地圖上看」，下方「看全部 N 家」帶縣市與篩選。資料時間與免責句一定一起顯示；超過 36 小時就收起清單，只留按鈕。
- **接種點快照**：`node scripts/fetch-data.mjs --vaxmap` 抓 vaxmap-next 發布的 `hospitals.json`（Pages，失敗改 data 分支 raw），白名單驗證後切成 `v1/vaccine-sites/summary.json` 與每縣市一檔；`pages.yml` 每次建置（每 2 小時）前重抓，失敗沿用上一版。資料目錄登錄 `dataset.vaccine-sites`，新增 `twice-daily`（36 小時）頻率。
- **地圖滑出面板**：地圖按鈕一般點擊時在本站滑出全螢幕面板（登革熱地圖用嵌入模式），Esc 或瀏覽器返回鍵關閉、回到原本讀的位置；Ctrl／⌘ 點擊、中鍵、沒有 JS 時照舊開新視窗。
- **登革熱縣市一行**：登革熱頁與登革熱地圖專區的小卡多一行「高雄市：今年本土 27 例、境外移入 43 例」並帶縣市深連結；資料過期時不顯示數字。
- **問答懂縣市**：「臺北哪裡打流感疫苗」行動鈕帶 `city=臺北市`，「高雄登革熱」帶 `county=64000`；「嘉義」「新竹」這種市、縣同名的不猜，給全國。評估集加 3 題，holdout 與 challenge 結果不變。
- **院所資料來源建議**（方案 §4）：不再爬現站。院所名單、地址、電話、看診時段改以健保署開放資料為正本，用醫事機構代碼合併；合約與庫存由署內接種系統排程匯出（實際系統待資訊室確認）；座標用 TGOS；預約資訊由衛生局在後台修正；全部經品質閘門才發布。
- **兩個地圖 repo 要做的事**已在各自 repo 開 issue（vaxmap 嵌入模式、postMessage、發布縣市小檔、正式資料管線；denguemap 宿主切換縣市、回報狀態）。

> 教訓：(1) 答案引擎頁的 JS 預算提問後合計已到 240.0／240 KB。縣市選單、地圖面板、連結改寫三支程式都改由版面依「伺服器端輸出的內文有沒有對應標記」才加 `<script>`（`layout.mjs` `autoScripts`），不放每頁都載的 `ui.js`。下一個功能要進引擎頁，得先拆檔或調預算。(2) 醫事機構代碼不一定是 10 碼：分院區多一個英文字母（`0101090517a`），白名單要先對真實資料剖析再寫。(3) 個資掃描把 09 開頭的機構代碼當手機號碼，改用 `pii-allowlist.json` 的 `fields`，只對指定檔案的指定欄位放行指定類別，不整檔放行。(4) `components.css` 離 120 KB 預算只剩約 170 B，新樣式放 `maps.css`，只在用到的頁載入。

## 第七十九輪：WebMCP 唯讀工具試行——讓民眾瀏覽器裡的 AI 助理呼叫本站工具

AI推動辦公室（OASIS）評估 WebMCP（W3C 社群小組草案）能不能當下一代智慧問答，結論是「不是更準的問答引擎，而是 /ask/ 之外的第二個出口」；Yulun 選擇試做唯讀工具（2026-12-14）。

- **做法**：瀏覽器有 `document.modelContext`（或舊寫法 `navigator.modelContext`）時，`ui.js` 才載入 `webmcp.js` 登錄 6 個唯讀工具：`cdc_answer_question`（就是 /ask/ 的引擎，拒答與 1922 轉介相同）、`cdc_search_content`、`cdc_get_disease`（疾病頁）、`cdc_vaccine_schedule`（與時程地圖同一份主檔）、`cdc_travel_advice`（旅遊頁）、`cdc_current_situation`（首頁、疫情頁）。工具第一次被呼叫才載入執行程式與答案引擎；輸出固定附來源網址、權責單位、審閱日與「有症狀請就醫或撥 1922」。沒有任何寫入工具。
- **成本**：每頁多 85 位元組，JS 預算不變；沒有 WebMCP 的瀏覽器（含所有 iPhone）零請求。Chrome／Edge 目前是 origin trial，示範站要由 repo 擁有者註冊 token 後放進 `site.config.mjs`（[docs/webmcp.md](docs/webmcp.md) §7）。
- **測試**：用 `@w3c/webmcp-polyfill` 在 Playwright 呼叫 `getTools()`／`executeTool()`，評估集 26 題與 /ask/ 引擎的引用來源逐題相同（`tests/webmcp.test.mjs`）。
- **限制**：最後的措辭由使用者的 AI 寫，不在署方控制內；瀏覽器覆蓋率低、規格仍在變，所以只是第二個出口。

## 第七十八輪：短網址 at.cdc.gov.tw——舊碼不失效、同事自己產生新碼、頁面直接附 QR code

現行官網有 at.cdc.gov.tw/{6 碼} 短網址服務，已印在衛教單張、海報、QR code 上。新站接手同一個網域與同一批碼（2026-12-14）。

- **做法**：每個短網址是一筆內容（`content/shortlinks/*.json`），存的是**內容 id** 而不是網址，建置時換成這筆內容現在的網址；頁面改網址、文件出新版，印出去的 QR code 不用重印。建置輸出 at 網域專用的對照檔（`/redirects/at/`：nginx、IIS、`_redirects`）、`/v1/shortlinks.json` 與每個碼的 QR code（`/qr/{碼}.svg`）。部署時 Front Door 把 at 網域路由到只讀對照表的轉址原站。
- **規則**：轉址用 302（目標會改，301 會被永久快取）；未知與退役的碼回 410「這個短網址已失效」（有搜尋框與首頁連結）。碼分大小寫；新碼不用 `0 O o 1 l I`，也不和既有碼只差大小寫。站外網址只限 `*.gov.tw`，防止被拿去包裝釣魚網站。目標失效、對不到新頁開待辦給權責單位，不擋建置；碼重複、撞退役碼才擋。
- **同事**：後台 `/admin/shortlinks/` 選一筆內容就產生不衝突的碼，走快車道上線；內容頁的「本頁的資料」顯示短網址與「下載 QR code」（純 HTML，沒有第三方分享按鈕）。
- **舊碼匯入**：`node scripts/import-shortlinks.mjs --csv <檔案>` 把舊碼分成已對到／對不到／已退役／不匯入，報告依單位列出對不到的碼；舊碼經舊網址對照一跳轉到新頁，不先回舊站。
- **文件**：[docs/shortlinks.md](docs/shortlinks.md)（為什麼保留 at 網域、為什麼 302、為什麼存內容 id、為什麼不用第三方、匯入、部署、上線前資訊室工作）；[guide-staff](docs/guide-staff.md) §63；[migration-playbook](docs/migration-playbook.md) §12；ARCHITECTURE §79。

> 限制：看不到點擊次數（要由轉址原站的存取紀錄統計）；nginx／IIS 設定沒有實機驗證，資訊室要在測試環境實測；後台只產生新碼，改指向或退役要直接改 JSON。
## 第七十七輪：同事從自己的 AI 助理（MCP）查詢、修改、送審，疫情中心發布國際疫情與旅遊等級，上架疫情報導

Yulun 問（2026-12-05）：改版討論中有人建議 AI 的操作（查詢、起草、修改、送審）以 MCP 提供，原型做得到嗎？也請實測；疫情中心更新旅遊疫情建議等級、上架國際疫情能不能用 MCP？疫情報導能不能讓同事從自己的 Claude、ChatGPT 上架？

- **做法**：`scripts/mcp/server.mjs` 是一個 MCP server，每個工具都呼叫既有的寫入閘道 API，身分是同事本人。閘道認得 `X-CDC-Agent` 標頭，只加限制：AI 起草一律一般車道、要另一位同事核准、送審件標「AI 協助起草」；核准、退回、交接、重新審閱一律拒絕。國際疫情與旅遊等級沒有第二位同事審，改成「試算 → 同事說好 → 用伺服器簽發的確認碼寫入」，模型沒辦法在確認後換內容。旅遊等級新增寫入路徑，第三級（調入、調降、解除）不開放。疫情報導 PDF 在同事電腦上用與後台相同的解析器處理。
- **實測**：用 Claude Code 命令列連本站 MCP server 跑五段對話（[docs/mcp.md](docs/mcp.md) §7）：改 Q&A 並送審、要求 AI 直接核准被拒、國際疫情上架＋泰國登革熱等級調升（伊波拉調降被擋）、疫情報導 42(18) PDF 讀取→草稿→確認後送審。
- **ChatGPT**：只支援遠端 MCP（HTTPS＋OAuth），要在機關內網架設；原型示範的是本機版（Claude Desktop／Claude Code）。正式環境做法與給採購規格的驗收標準在 docs/mcp.md §5、§6。
- **教訓**：（1）工具回空結果時模型不會懷疑工具壞了，會改用猜的——第一次實測搜尋全部落空就是這樣發現的，要有對真實資料形狀的測試；（2）「同事確認」若只發生在對話裡就無法驗證，要做成綁內容的確認碼；（3）只擋「調到第三級」不夠，調降也是正式決策；（4）單次指令裡預先寫好「好，請發布」，確認就形同虛設，這要靠使用規範。

## 第七十四輪：Node.js 升到 26（Active LTS）

問（2026-11-12）：Node.js 能不能升到 26.x 最新版？

- **能，而且已升**：官方 `index.json`／`schedule.json` 查到 26.13.1（2026-11-10）是 Active LTS「Lithium」（2026-10-28 進 LTS，支援到 2029-04-30）。CI 四個 workflow、`.nvmrc`／`.node-version`、閘道與答案服務的部署說明都改為 26。
- **驗證**：Node 26 上 lint／format／typecheck 全過；`npm test` 1280 項 1278 過、0 失敗、2 略過，與 Node 24 完全相同（含 Playwright 端到端）；`build`、`--check`、`audit:dist` 全過；Node 24 與 26 各建一次 `dist/` 逐檔比對，189 個差異全是時間戳，內容零差異。
- **最低版本只動一點**：`engines.node` 從 `>=22` 改 `>=22.13.0`（pdfjs-dist 的真正下限）。不提到 24 或 26，因為程式沒用到新 API，而 Node 22 支援到 2027-04-30；門檻是給同事機器的，不是跟 CI 走的。
- **看到的新事物**：npm 11.20 預設不跑未列允許清單的安裝腳本（`esbuild` 的 postinstall 只是備援，不要 approve）；Node 26 的 `localStorage` 是全域 getter，讀一次印一次 ExperimentalWarning，`round23-security` 測試改用屬性描述子存還原值。
- **規則**：CI 跟 Active LTS，每年 10 月升；Node 27 起每年一個大版、每版都進 LTS，不再跳奇數版。文件：[docs/node-upgrade.md](docs/node-upgrade.md)、[docs/deploy.md](docs/deploy.md) §9.2、[architecture-decisions](docs/architecture-decisions.md) §56、ARCHITECTURE §72。
## 第七十三輪：全站安全稽核——一個路徑穿越、一個跨單位接管，和基礎工程為什麼算紮實

Yulun 要求（2026-11-12）詳細檢查整個網站有沒有安全、漏洞、被攻擊的疑慮。白箱稽核：讀全部程式，並實際啟動網站與寫入閘道去打。找到 1 個嚴重、5 個高、8 個中、約 20 個低與資訊級；嚴重、高、中全部在本輪修掉。

- **嚴重：本機預覽伺服器 `scripts/serve.mjs` 路徑穿越。** `decodeURIComponent` 之後才 `path.join`，`/..%2f..%2fproc%2fself%2fenviron` 回 200，讀得到全部環境變數裡的祕密。它是開發用伺服器，但 deploy.md 把它列為閘道主機候選、DAST 也拿它當目標，所以當真的漏洞修：解碼後 `resolve`＋`realpath` 必須在 `dist/` 底下、只服務一般檔案、讀檔錯誤不再讓整個 process 結束。
- **高：寫入閘道的跨單位接管。** 授權看的是「送來的 `owner` 是不是你單位」，沒比對網站上現行版的 owner；甲單位承辦人把乙單位的頁面改成甲送審、甲單位科長核准就能覆寫。修法：以 main 上的 owner 為權威，改權責單位只有原單位或跨單位角色可送、原單位或車道審核單位核准，並記 `owner-change`。
- **高：Markdown 淨化器是正規表示式黑名單**，`jav&#x61;script:`、`<meta refresh>`、`<base>`、未閉合的 `<iframe srcdoc>` 都穿過；連結欄位 schema 沒限協定、模板直接輸出。改用 `sanitize-html` 白名單（建站前後 HTML 零差異）、14 份 schema 加協定 `pattern`、`html\`\`` 模板對 href／src 插值一律過 `safeHref()`。
- **高：`/api/dev/*` 永遠開著**，「只限本機」在同機反向代理後面失效，訂閱者信箱與 token 全部可讀；閘道的 dev 認人同理。有正式環境跡象就關，loopback 判斷加上「沒有代理標頭」。
- **中：** `ipMatcher` 接受 `/33`（信任半個 IPv4，而且那是 header 登入的信任清單）、XFF 全信任時取最左邊、Host 標頭污染通知信連結、國際疫情 feed 額外欄位進公開 JSON、CSV 解析 O(n²)、答案引擎長字串二次方、同 repo PR 可讀 repo 層級祕密（改走 `environment: production`，祕密要搬到只綁 main 的 Environment）。
- **查過沒問題的要說清楚**：CSRF、Origin、JWT、PKCE、路徑組成（送審者寫不進 CI 設定檔）、Actions 釘 SHA、fork 隔離、artifact 驗證、模板跳脫、BYOK 金鑰、個資掃描。清單在 [docs/security-audit.md](docs/security-audit.md) §3.5。
- **教訓**：「只接受本機連線」不是認證；請求裡的欄位是資料不是權威；黑名單只擋想得到的寫法；解碼後要再檢查一次仍在根目錄下；設定值也要驗證；DAST 排程寫好不等於跑過（第六十三輪的 ZAP 到本輪沒跑過，而它的目標正是有洞的 `serve.mjs`）；授權測試要有「另一個單位的人」。
- **要在 GitHub／主機上動手的事**（程式改不了）：建 `production` Environment 並搬兩個祕密、規則集對程式路徑要求 code owner 審核、檢討部署金鑰的規則集繞過、手動跑一次 DAST。見 [docs/security-audit.md](docs/security-audit.md) §5、[docs/deploy.md](docs/deploy.md) §9.3–9.4。
- 文件：[docs/security-audit.md](docs/security-audit.md)（方法、全部發現、修法、待辦）、[docs/content-html-safety.md](docs/content-html-safety.md)（內容 HTML 白名單）、deploy.md §14.10、§35；測試 `tests/round73-*.test.mjs`；[ARCHITECTURE](ARCHITECTURE.md) §74、[architecture-decisions](docs/architecture-decisions.md) §58。實作由 Opus 工作者分三個 worktree 完成，本串驗收。

## 第七十二輪：Lighthouse 效能檢測——分數已滿，真正要看的是答案頁的 perf:ask、CSS 與結果出現時的跳動

同事請我們用 Chrome Lighthouse 詳細檢測全站效能（2026-11-12）。

### 做了什麼

- **量：** Lighthouse 13.6.0 對本機建置（模仿 GitHub Pages 的 gzip 與 10 分鐘快取）量 15 個代表頁 × 手機／桌機 × 3 次取中位數。一般頁面效能 99–100、帶問題的答案頁手機 92／桌機 93、無障礙 100、最佳實務 100；SEO 在原型模式 61–66（本輪修正後首頁 69），是刻意的 `noindex`，正式模式建置後疾病頁與新聞頁 100。
- **改四件小事：** (1) 建置時壓縮 CSS（擋住首次繪製的三支 CSS gzip 後 30.4 → 23.1 KB，每頁少下載 7–8 KB；分數本來就滿，FCP 不變，`MINIFY=off` 可關）；(2) 首頁隱藏的「從其他語言來的提示」連結補上 `href`（正式模式首頁 SEO 唯一的扣分；原型模式首頁 61 → 69）；(3) `dist/headers/` 多輸出快取規則：`headers.json` 的 `cache` 區塊與對應的 nginx `location`、`_headers`、IIS 片段——HTML 與資料每次驗證、`/assets` 1 小時、Pagefind 雜湊檔一年；(4) 帶 `?q=` 的答案頁與搜尋頁在結果載入中先撐一個視窗高，結果出現時下方內容不再被推走（`/ask/?q=` 桌機 93 → 99、`/search/?q=` 桌機 95 → 100）。
- **工具：** `npm run perf:lighthouse`（`scripts/perf-lighthouse.mjs`）與手動＋每月的 `.github/workflows/lighthouse.yml`，**只回報、不擋合併**。

### 為什麼這樣做

- 分數已經滿了，所以只改「Lighthouse 每頁都指出、改了沒有副作用」的項目；`components.css` 每頁有 85–90% 用不到但**刻意不拆**——一支共用檔快取後 3,300 多頁都不用再抓，比每區一支划算。
- `/assets` 不設一年快取：檔名沒有內容雜湊、JS 的 `import` 路徑也沒有版本，快取一年會讓改版後的讀者拿新 HTML 配舊 JS；檔名雜湊等正式主機定案再做。
- 效能分數在共用 runner 上會跳 ±30%，放進必要 CI 只會讓無關的 PR 隨機紅燈，所以只做手動與每月排程。

### 結果與還沒解的

- **答案頁是全站最重的頁：** `/ask/?q=登革熱` 在 Lighthouse 手機 92 分（TBT 約 340 ms、516 KB），本專案自己的 `perf:ask` 量到答案畫出來為止是 TBT 690 ms、答案 1.4 秒——Lighthouse 的 TBT 只算到 TTI，延後載入的工作只算到一部分。答案頁請看 `npm run perf:ask`（第四十輪寫的就是這個）。
- **新發現並已修：** 答案與搜尋結果插入時把下方區塊往下推，`/ask/?q=登革熱` 桌機 CLS 0.152（超過建議的 0.1），是答案頁桌機 93 分的主因。修法：網址帶 `?q=` 時首次繪製前就在 `<html>` 標 `data-q`，CSS 讓載入中的答案區／結果區先撐一個視窗高，結果畫完放開。重量：`/ask/?q=登革熱` 桌機 93 → 99（CLS 0.152 → 0.000）、手機 CLS 0.033 → 0.000；`/search/?q=登革熱` 桌機 95 → 100（CLS 0.135 → 0.037）。代價：查無結果時放開預留高度，桌機 CLS 約 0.10（97 分），比結果頁常見得少。
- **量測本身出過錯：** 第一次基準量測的臨時腳本把 `/ask/?q=登革熱` 截成 `/ask/?q`，答案頁誤得 100 分；改成正式腳本、報告記實際網址後才量到 92。
- 觀察項：`/travel/` 6,482 個元素、疫苗時程表有一個 373 ms 的版面計算，分數仍滿，內容再增加時先考慮預設收合。主執行緒的時間主要花在樣式與版面，不是 JS。
- 開發環境連不到 GitHub Pages，**沒有量線上站**；線上多的是網路往返，資源大小相同。
- 文件：[docs/performance-lighthouse.md](docs/performance-lighthouse.md)（怎麼量、全部數字、逐項處置與理由、前後對照、怎麼自己再跑、教訓）；[docs/deploy.md](docs/deploy.md) §12.2、§15；ARCHITECTURE §75；[architecture-decisions](docs/architecture-decisions.md) §59。測試 `tests/round72-lighthouse.test.mjs`。

## 第七十一輪：架構與 UI/UX 全面檢視——哪裡穩、接手會卡在哪、介面改了什麼

Yulun 要求（2026-11-12）：對整個原型的架構設計做完整檢視，包含詳細的 UI/UX 建議。同日另有 Lighthouse 效能（第七十二輪）、資安與弱點（第七十三輪）、Node.js 26 升級（第七十四輪）三個平行檢視。

- **結論**：架構方向正確、落實程度高（內容只存一份、治理由建置計算、答案只轉述不創作都已經做成可以動的東西，axe 21 頁 × 兩種螢幕 0 違規）；主要風險不在設計，而在**可接手性**——文件按輪次而不是按現況組織、CSS 與測試檔沒有預算與命名規則、前端資產沒有檔名雜湊。
- **介面改了什麼**：手機首屏的原型橫幅壓成兩行並標「示範資料凍結於 2026-10-01」、開發者用的預覽列預設隱藏；第二個 skip link「跳到主選單」，鍵盤到主選單由 22 個 Tab 停留點降為 2 個；首頁影音卡沒有縮圖時改文字卡；傳染病索引民眾版預設先列有完整頁的 16 種疾病，法定類別留給專業版；旅遊頁國家 chip 放大到手機 44 px；最小字級 token 由 12.5 px 改為 13 px；頁尾「服務」欄分「民眾申辦」「機關資訊」兩小組。
- **架構與文件**：加 CSS 預算測試（不拆現有 `components.css`，與第七十二輪一致）；ARCHITECTURE 頂部加 §0.5「現況地圖」（15 個子系統的規則、程式、測試、文件位置與最後修改輪次），輪次章節保留作為變更脈絡；新增 [docs/README.md](docs/README.md)（39 份文件索引）與 [tests/README.md](tests/README.md)（測試檔主題對照），新測試檔改以主題命名。
- **沒做、待決定**：資產檔名雜湊與答案句去重留到之後的獨立一輪；桌機語言列折疊、「民眾」鈕改狀態標示、首頁六任務手機兩欄、i18n 原始檔改每語 JSON 四項等 Yulun 決定。
- 文件：[docs/architecture-ux-review.md](docs/architecture-ux-review.md)（量測方法、發現表 U1–U12、本輪八項實作與理由、教訓）、[docs/a11y.md](docs/a11y.md) §11、[docs/deploy.md](docs/deploy.md) §12.2（自家資產不要設 immutable）、ARCHITECTURE §0.5 與 §73、[architecture-decisions](docs/architecture-decisions.md) §57。

## 第七十輪：Gitea 是不是比 GitLab 更輕量更好

同事問（2026-11-06）：正式環境的 Git 平台，Gitea 是不是比 GitLab 更輕量、更好？

- **更輕量是真的**：單一 Go 執行檔對 Omnibus 的十多個元件與 8 GB 起跳的記憶體建議。但「更好」取決於資訊室已經在維運什麼：已有 GitLab／GHES 就沿用（兩套輕量加起來不會比一套重的輕）；什麼都沒有時 Gitea 或 Forgejo 可選；要搬 Azure 並考慮 GitHub 時併入 #130 一起評估。
- **為什麼平台不重要**：四眼原則、單位權限、稽核都在寫入閘道與建置，平台只要 API、保護分支、CI；換平台只是閘道多一個轉接器（`git-gitea.mjs`／`git-github.mjs`），CI 三個平台都要移植一次。
- **要留紀錄的兩點**：Gitea／Forgejo 社群版沒有平台管理操作的稽核紀錄（企業版才有），A 級機關要用管理員人數與日誌補；廠牌認定依「各機關對危害國家資通安全產品限制使用原則」由機關自行做，Gitea Ltd 的登記地本輪查不到官方資料。
- **Actions 相容性被高估**：原型工作流程的 YAML 骨架可搬，但車道判斷、沿用檢查結果、自動合併都是 GitHub API 呼叫，Gitea 一樣要重寫；Gitea 的 `concurrency` 等同「取消進行中」，第六十八輪的部署排隊會倒退，要在部署腳本加鎖。
- 文件：[docs/git-platform-choice.md](docs/git-platform-choice.md)（需求對照、相容性表、稽核差異、資安與採購核對清單、資訊室要回答的四題）；[docs/deploy.md](docs/deploy.md) §14.8 第 5 題、[docs/ci-cd-overview.md](docs/ci-cd-overview.md) §5、[architecture-decisions](docs/architecture-decisions.md) §55。本輪只有文件，沒有程式變更。

## 第六十九輪：國際疫情上架，用 API 還是 MCP

同事（2026-11-06）：國際疫情系統（疫情中心資料庫）把資料上架到新官網，用 API 還是 MCP 比較好？

- **用 API，就是第四十三輪已經做好的三條路**（排程拉、核定時推、後台貼上），同一個匯入器、同一套機器把關。
- **MCP 不是 API 的替代品**：它是讓語言模型代理人「找到並呼叫工具」的協定，工具內部幾乎都還是在呼叫 API。上架這條路沒有模型、全是確定性規則，放進模型只會把可測試變成大概會對，還在正本與網站之間多一個轉述版本。
- **MCP 什麼時候才有意義**：有人要讓 AI 助理替自己用本站——值班同事問「今天哪些被退回」（唯讀）、請助理把 WHO 公告代擬成本站格式後**由人在後台送出**（dry-run）、外部 AI 助理查公開警示（開發者入口）。都在人與 API 之間，不在系統與系統之間；寫入永遠不經模型。
- **若將來要做**：只包既有 API、放閘道後面用同一套登入稽核、工具描述從 `openapi.json` 產生、沒有 `publish` 工具。招標規格該寫的是交換契約與把關規則，不是「提供 MCP 介面」。
- 文件：[docs/intl-epidemic.md](docs/intl-epidemic.md) §9、[architecture-decisions](docs/architecture-decisions.md) §54。

## 第六十八輪：幾個組室同時上架，最晚的那位要等多久

Yulun（2026-10-27）：好幾個組室的同事同時各上架一筆、審核人也很快都審過，照現在的 CI／CD 流程，最晚送出的會不會等到一小時才看到上線？

- **算出來不是一小時，是 7–8 分鐘**：各 PR 的檢查平行（concurrency group 以 PR 編號區分）；`main` 的規則集不要求分支更新到最新，A 合併後 B 不必重跑；部署只有一個 group，最後一次建置包含所有人的內容。80 次 `pages.yml` 執行都在 3.0–4.8 分鐘。
- **但有一條會餓死的路**：部署 group 原本「新的來就取消舊的」，只要每隔不到 4 分鐘就有人合併，建置永遠被取消。改成**排隊不取消**：最多一個在跑＋一個排隊，再來的只取代排隊中的那次；任何人從合併到上線最多兩次建置（約 9–10 分鐘），不論多密集都收斂。比「取消舊的」好：那在低頻最省，在高頻會讓所有人一起等到出現空檔。
- **審核後不重跑**：一般車道按 Approve 後原本整套重跑 2.5–6 分鐘，而 commit 沒變。新增只有唯讀權限的 `reuse` job 找同一 commit 已成功的執行，`lane` job 沿用它的結果（仍過同一套不信 artifact 的驗證）；找不到才重跑。PR 留言多一列「檢查結果來源」。
- **留給正式環境**：GitLab 用 `resource_group` 做同樣的排隊；部署完成時清 CDN 快取，否則民眾可能再看 10 分鐘舊頁。
- 文件：[docs/deploy.md](docs/deploy.md) §34（計算、設定、為什麼安全）、[docs/ci-cd-overview.md](docs/ci-cd-overview.md) §3／§5 新增數字與問答、ARCHITECTURE §71、[architecture-decisions](docs/architecture-decisions.md) §53。測試 `tests/round40-ci-isolation.test.mjs` 的 `#68`。

## 第六十七輪：同事離職或調動怎麼交接；上架與審核能不能同一人；誰做了什麼記在哪

同事問：「上架者與審核者可以是同一人嗎？」「誰改了什麼、誰核准的記在哪？」「承辦人離職或調單位，手上幾百筆內容要怎麼交接？」

- **已上線的內容不用交接**：`owner` 是單位 id，不是人；審閱到期、待辦、上線後複核都按單位；後台權限來自 AD 群組。離職停 AD、調動改群組就完成了，一筆內容都不用改。比「內容掛在個人名下」好：那種做法每次人事異動都要整批改，漏改的就沒人收提醒。
- **進行中的送審件按「接手」**：寫入閘道新增 `POST /api/gateway/items/:id/handover`。同單位的編輯接手草稿／退回／審核中的送審件，之後的退回與核准通知只寄給新承辦人；原承辦人留在紀錄裡（`Edited-by:` 照記），**仍不能核准這一件**（四眼原則不因交接失效）；稽核記 `handover`（從誰、到誰）。後台「我的內容」多一塊「單位進行中的送審件」，可依承辦人篩選（`view=all&editor=`）；沒有閘道（GitHub Pages）時隱藏。
- **單位改組用 `npm run reassign-owner`**：`--from unit.a --to unit.b [--type …] [--dry-run] [--report …]`，只改 `owner`（不碰審閱日、發布日），印表並寫 Markdown 報告；拒絕不上架或已裁撤的新單位。`units.json` 新增選填 `retiredAt`／`successor`：裁撤日起還指到舊單位的內容建置失敗，改組不會只做一半。這類 PR 走一般車道，OASIS 與公關室審。
- **上架與審核同一人**：一般車道不行，閘道直接擋（四眼原則）；快車道是「授權名單＋先上線、公關室 24 小時內複核」。
- **誰做了什麼**：公開 JSON 只有單位與審閱日；`postPublishReview.reviewedBy` 新增建置檢查，只能寫單位或職稱（「公關室承辦人」），寫人名或帳號建置失敗（規則 30）。姓名與 AD 帳號只在機關 GitLab 的提交訊息（`Edited-by:`／`Approved-by:`）與閘道稽核紀錄。
- **發布名單的個人帳號**：`lanes.json` 的 `allowedAuthors` 等名單有不是 `team:` 開頭的帳號 ⇒ 建置印一行警告「發布名單含個人帳號，正式環境請改用 team:<AD 群組>」（原型的 `ancientsky` 會一直觸發，正式環境換成群組後消失）。
- 文件：[docs/guide-staff.md](docs/guide-staff.md) §61（同事版）、[docs/admin-auth.md](docs/admin-auth.md) §5 第 6 點（離職／調動清單）、[docs/deploy.md](docs/deploy.md) §33、[docs/publishing-lanes.md](docs/publishing-lanes.md) §3.0.2、[docs/governance-model.md](docs/governance-model.md) §1.6 與規則 30、31、ARCHITECTURE §70、[architecture-decisions](docs/architecture-decisions.md) §52。測試 `tests/round67-handover.test.mjs`。

## 第六十六輪：「什麼時候要戴保險套」為什麼拒答；「進階」揭露表手機跑版

Yulun（2026-10-26）手機實測：「這題看看為什麼不能回答？另外，下面說明模型的部分，手機會跑版。」

- **拒答原因不是缺內容，是斷詞**：問句端只拿掉「什麼」，剩下的「時候」「麼時」是語料裡很少見的雙字詞，把檢索拉去「30 日從什麼時候開始算」的資料申請 FAQ，涵蓋率 0.23 過不了門檻。改法兩行：「什麼時候」整個當疑問詞（`text.js` `STOP_BIGRAMS`、`rules.js` `QUERY_FUNC_RE`）。評估集加 R66-01；挑戰集 dev／holdout、封存題組分數全部不變。
- **手機跑版**：「進階」`details` 在手機版仍是 `flex:0 0 auto`（寬度＝內容 max-content），揭露表長句把整塊撐出畫面；≤720px 改佔滿一列、允許縮小。
- 教訓寫在 [docs/ask-search-llm.md](docs/ask-search-llm.md) §20：拒答先印問句 token 與前三個片段再判斷是缺內容還是斷詞；拿功能詞要看「剩下什麼」；沒拒答不等於答對（「發燒什麼時候要就醫」原本答偏卻過門檻）。測試 `tests/round66-ask-when.test.mjs`。

## 第六十五輪：智慧問答四個弱項的補法——讀音容錯、長輩說法與台語、模型改寫問句

Yulun（2026-10-26）問盲測弱項「錯字、長輩說法、情境題、外語」有沒有解：「能不能用 JavaScript 處理同音字、注音文？長輩說法能不能增列詞庫（如台語說法）？」評估後要求全部實作。

- **錯字**：讀音比對（`route-phonetic.js`）。問句和病名都轉成注音比，認得出選錯同音字（登格熱、麻診、流行姓腮線炎）、打注音（ㄉㄥ革熱、ㄉㄥ ㄍㄜˊ ㄖㄜˋ）、忘了切中文（2/ ek6bk4）、句尾注音文（會傳染ㄇ）。只在答不好或問句帶注音時才下載讀音表（5,419 字，gzip 約 18 KB）；站上寫過的詞不改（結合≠結核）；畫面寫明「以下依『登革熱』回答」。**盲測錯字 2/7 → 5/7，整體 69.6% → 70.8%（+3 題）**，評估集與挑戰集沒有一題退步。
- **長輩說法、台語**：詞彙主檔新增 `folk` 欄位（出麻、寒熱仔、瘋狗病、痟狗病、百日嗽、癩病、虎列拉…12 個候選詞，**待權責單位確認**），只用來聽懂問題，不公開、不進索引；台語「漏屎」「蠓仔」與「打預防針」放問句端改寫。盲測長輩題沒有變動：要補哪些詞，要看試營運的提問紀錄。
- **情境題、外語**：答不好時請模型把問題改寫成站內用語（「懷孕時出疹又發燒」→ 德國麻疹、孕婦、出疹），只加進檢索，答案仍由引擎從官網原文摘句；原型只在 BYOK 模式。`npm run eval:rewrite` 拿封存盲測比較有無改寫，需要金鑰，**這一輪還沒量**。試補的十組外語對照詞三套題目 0 變化，沒有留下。
- 文件：[docs/ask-search-llm.md](docs/ask-search-llm.md) §19、[docs/eval-challenge.md](docs/eval-challenge.md) §14、[docs/guide-staff.md](docs/guide-staff.md) §60（候選詞怎麼確認）、ARCHITECTURE §68、[architecture-decisions](docs/architecture-decisions.md) §51。JS 預算提問後合計 238.8／240 KB。

## 第六十四輪：再加兩個互動模組——抗生素保衛戰決策模擬、愛滋真的假的測驗

Yulun（2026-10-26）：「幫我多做兩個互動模組，一個是抗生素抗藥性，一個是愛滋病防治的。」做法：都是第六十二輪 `interactive` 型別的內容檔，程式只多一個種類 `quiz`（一般民眾衛教測驗，與兒童版共用題目格式、驗證、模板與腳本，只有標籤與滿分結語不同）。`/play/policy-sim-antibiotics/`「抗生素保衛戰：換你當基層診所醫師」（感染管制及生物安全組；四回合：感冒要抗生素、吃三天想停藥、家長拿大人的藥、流感季；量表抗藥性壓力／病人安全／民眾信任；每個選項綁「防疫一體」專區、流感頁、抗藥性結核病問答）。`/play/hiv-myths/`「愛滋真的假的？12 題破解迷思」（慢性傳染病組；真的／假的題，依據 HIV 疾病頁、PrEP／PEP 問答、匿名篩檢專區）。兩個都標示範內容待權責單位確認，後台可一鍵關閉或排檔期（抗生素模擬適合配合 11 月世界抗微生物製劑認知週）。教訓：對象不同就不要共用標籤（`docs/interactives.md` §8 第 6 點；決策 §50）。

## 第六十三輪：grokbot 第五批——ARTEX 之後的產物白名單、速率限制與探測偵測、資安測試流程

Yulun（2026-10-25）：「Grokbot 有針對最近一連串的 ARTEX 攻擊手法給網站一些建議，寫在 issue 中。」三題（#140–#142）都成立，拆成「程式做」「規格給資訊室」「已經有」三類；評估表在專案檔案 `grokbot-batch5/assessment.md`，取捨在 [architecture-decisions §49](docs/architecture-decisions.md)，契約在 ARCHITECTURE §67。

- **#141 攻擊面**：`SITE_MODE=production` 建置把後台、後台 JS、source map、標頭設定檔、第三方函式庫搬進自足的 `dist-internal/`，公開樹再過禁止路徑＋副檔名白名單稽核，違規就建置失敗；`npm run audit:dist` 給 CD 與資訊室對部署產物再跑一次；`ADMIN_ORIGIN` 讓「同事修改這頁」指到內部站；標頭檔多了 Server／X-Powered-By 移除指令。對外資產清冊的可機讀一半由建置產出（`exposure.json`），網域、憑證那一半的每月比對流程在 [docs/attack-surface.md](docs/attack-surface.md)。
- **#140 自動化探測**：共用限流器（鍵是信任代理後的 IP 與帳號，記憶體滿了淘汰不清空）接進閘道與三個模擬後端，429 通用訊息＋`Retry-After`、稽核只記開始被擋那一筆；前端 429 有專屬訊息；`analyze-404-log.mjs` 新增「自動化探測跡象」（爆量、掃描器路徑特徵、可疑 UA 為弱訊號），特徵清單與告警 KQL 在 [docs/abuse-protection.md](docs/abuse-protection.md)，WAF 需求表留給 #130 的決定。
- **#142 測試流程**：每週一＋手動的 OWASP ZAP baseline 工作流程（不擋、報告進 artifact；沙盒無 docker，第一次要在 GitHub 上觸發）；[docs/security-testing.md](docs/security-testing.md) 定滲透測試範圍與頻率、AI 輔助滲透的條件、修補時限（示意），`/policy/security/` 加「弱點通報與修補」節。
## 第六十二輪：彩蛋與互動模組——歷史上的今天、兒童衛教小測驗、防疫決策模擬，後台一鍵開關

Yulun 問（2026-10-26）：網站要有彩蛋或民眾覺得好玩的互動（歷史上的今天、給小孩的衛教遊戲、像「政策島」那種互動）會建議怎麼做？放哪裡不破壞版面？後台要有開關。做法：新內容型別 `interactive`（`content/interactives/`），一個模組一筆，`enabled` 開關＋選填檔期＋放置位置白名單＋權責單位；疫情中心 `alertLevel=emergency` 時全部隱藏（與節慶主題同一條規則）。四個示範模組：首頁右側欄「歷史上的今天」小卡（每條有出處，未核對標「待確認」）、`/play/kids-quiz/` 兒童衛教小測驗（每題綁站內疾病頁／Q&A，依據下架就隱藏）、`/play/policy-sim-dengue/` 登革熱防疫決策模擬（四回合、三個量表，標「教學用簡化模型」）、站名圖示連點 5 下或輸入 1922 的洗手 20 秒計時彩蛋。首頁最下方多一區「互動與遊戲」，沒有模組開著時整區不存在；外語首頁沒有譯文就完全不出現。後台 `/admin/interactives/` 切開關、排檔期、送審（快車道）。沒有 JS 也有純文字版；沒有動畫；axe 代表頁已加。說明與教訓：`docs/interactives.md`；`ARCHITECTURE.md` §66；`docs/architecture-decisions.md` §48；`docs/guide-staff.md` §59。

## 第六十一輪：「研究與媒體」身分入口不再是開發者入口

同事反應（Yulun 轉述，2026-10-25）：首頁身分鈕「研究與媒體」點進去是 API 文件，不是記者與研究者要看的東西。做法：新入口頁 `/research-media/`（七語；給媒體／給研究者／資料與引用三組九卡，內容由新聞稿、《疫情報導》、資料集、單位主檔推導），身分鈕改連它；開發者入口不刪、退到該頁最後一張卡與頁尾，頁首加回連。理由與「身分鈕的落地頁要回答這種人來做什麼」的教訓在 [docs/navigation.md §7](docs/navigation.md)。

## 第六十輪：grokbot 第四批——發布鏈補強、節慶主題、security.txt；Azure 託管待決

Yulun（2026-10-25）：「Grok Bot 對 prototype 有一些建議，寫在 issues，你研究評估一下，哪些可以採用，哪些可以反駁。」10 題（#124–#133）：5 題做了、5 題（Azure／Git 平台 ADR）等機關確認前提。做法在 [docs/deploy.md §29](docs/deploy.md)、§10.4，取捨在 [architecture-decisions §46–47](docs/architecture-decisions.md)，契約在 ARCHITECTURE §63–64。

- **#124 `main` 沒有分支保護**：repo 放可匯入的規則集 `.github/rulesets/main.json`（只能經 PR、必過 `test` 檢查、核准人數交給車道機器人、Actions app 可繞過以回寫快照）。簽章 commit 原型期做不到（雲端工作階段無法簽章），列正式環境；2FA GitHub 已強制。
- **#125 車道由 PR 自己算**：`lane` job 依 API 檔案清單核對——不是純內容、或改到治理設定／主檔，一律覆寫為一般車道、不自動合併。「改車道規則的 PR」從此有答案：一般車道、OASIS 審。
- **#126 純內容合併又跑 2 分 18 秒程式測試**：`pages.yml` 純內容只跑內容測試（約 25 秒）就建置部署，完整測試平行跑、不擋部署（取捨見 deploy.md §29.3）。
- **#127 節慶主題**：新內容型別 `theme`（公關室快車道、`publishAt`／`unpublishAt` 自動上下架、只准動三個裝飾 token＋一張 ≤50 KB 的內嵌 SVG、建置驗對比度）；疫情中心在態勢發布的 `alertLevel` 設 `emergency` 就全部關掉。示範：萬聖節（現在生效）、2027 農曆新年（排程）。
- **#128 security.txt 與辨識官方網站**：建置輸出 `/.well-known/security.txt` 與 `/security.txt`；新頁 `/about/official-site/`（只有 `*.cdc.gov.tw`、疾管署不會做什麼、165／1922 怎麼通報）；資訊室待填通報信箱、DNSSEC、CAA、相似網域監控（deploy.md §10.4）。
- **#129–#133 Azure 託管、Git 平台（GHES／GitLab）、個資位置、OIDC 部署、轉址 Function**：前提「A 級、已取得 Azure Taiwan North」與「改署內 GitLab 的規劃」要 Yulun 與資訊室確認；反駁 #131「驗證轉址目標存在」已有、#133 OIDC 已在用。

## 第五十九輪：PageIndex（樹索引＋模型翻目錄）對新架構有沒有幫助？

Yulun 問（2026-10-19）：「有一個 pageindex 的技術，不知對新的架構有沒有幫助？」這一輪只有文件與一次實測，沒有改程式：[docs/pageindex-evaluation.md](docs/pageindex-evaluation.md)。

- **它是什麼**：把一份長 PDF 建成「章／節／頁碼」樹，查詢時不算相似度，把看樹、讀頁的工具交給模型代理自己翻。解的是「幾百頁的財報、法規怎麼翻到對的那一節」。
- **不拿來換智慧問答**：它每題要模型呼叫好幾次、需要後端與金鑰、數秒；本站在瀏覽器本機 4.7 ms、每句有出處、有硬門檻與拒答規則、有治理欄位。
- **不拿來換 PDF 匯入**：用它不需模型的 Flash 建樹跑 10 份真實《疫情報導》PDF，沒有一份的樹能直接用（抓不到與內文同字級的「前言／結果／討論」，把「一、」條列與內文句子當標題）；本站的編號規則切法加權責單位校對比較適合中文公文。
- **借概念**：專業版 LLM 模式的第二階段可以多一條「把文件 JSON 既有的章節樹給模型選 1–3 節整段讀」的路，補「要讀整節」與「跨節綜合」兩種題；本站已有樹與頁碼錨點，不必裝套件。先不做，等正式站代理上線後用查詢紀錄量需求、用盲測集比較。
- **不用雲端版**（文件外送）；要用套件只用本地版、模型走署內代理。

## 第五十八輪：智慧問答不用 embedding 為什麼還能又快又準，限制在哪裡

同事問 Yulun（2026-10-19）：「能否再整理一遍目前原型使用的智慧搜尋技術，是怎麼不用 embedding 但又能那麼快和精準？限制是什麼？」這一輪只有文件，沒有改程式：[docs/ask-engine-explainer.md](docs/ask-engine-explainer.md)。

- **快**：切單元、詞典、白名單、說法衝突全在建置時算好；瀏覽器只下載一份 gzip 後 211 KB 的索引（民眾版 822 個答案單元）在本機算 BM25。本輪實測（Node，與瀏覽器同一份 `core.js`）：引擎建立 33 ms、第一題 46 ms、之後每題中位數 4.7 ms。
- **準**：不靠「懂語意」，靠十道看得見的工序：遮個資、擋注入、錯字修正、認實體、判意圖、拒答、同義詞走詞彙主檔、bigram＋詞典詞界＋BM25 加權排序、相關度門檻寧可查無、每句附出處。評估集 454 題六指標 100%。
- **限制**：完全沒見過的 240 題盲測只有 69.6%，錯字 28.6%、長輩說法 36.4%、情境題 55.9%；不會推論、不會跨文件綜合、詞典沒有的口語要人補；答案頁資料預算已用八成（369／445 KB）、引擎 JS 剩約 5 KB；依失敗類型補規則已到天花板，下一步是真實問句或「LLM 只改寫問句」並用盲測比較。
- 第三十二輪比較之後改了什麼（說法衝突、拆檔壓縮、正規式預篩、分片載入、同義詞通則、主題錨點、錯字、FAQ 優先、三層評估、精選結果）整理在該文件第 7 節。

## 第五十七輪：登革熱地圖接進來：深連結、疾病頁疫情小卡、專區嵌入

Yulun（2026-10-17）：把登革熱地圖（ancientsky/denguemap，概念原型）接進新官網：深連結、建置時的「疫情小卡」、iframe 嵌入，另寫一份比照 vaxmap 的整合方案給資訊室與防疫醫師室。細節：[docs/denguemap-integration.md](docs/denguemap-integration.md)；工程契約 ARCHITECTURE §60。

### 做了什麼

- **深連結**：`site.config.mjs` 加 `denguemapUrl`（與資料、raw 備援網址、48 小時門檻）；`_partials.mjs` 加 `denguemapLink()`／`denguemapButton()`，視圖、縣市碼、本土／境外、國碼都走白名單；地圖只有中英，本站繁中不帶、其他語言一律 `lang=en`。入口：登革熱頁、屈公病頁（蚊媒地圖）、疫情態勢頁、有登革熱建議的出國目的地頁（境外移入帶國碼）、答案頁行動鈕、開發者入口與使用指南。
- **疫情小卡**：登革熱頁「目前疫情與統計」區塊（說明文字之後、趨勢圖之前），建置時的 HTML（不需 client JS）：今年本土／境外移入與去年同期、近 14 天、最新發病日、近 14 天有本土病例的鄉鎮數、資料時間（臺北時間）與來源卡（疫情中心、非官方站）。病例資料（最後一次成功抓取）超過 48 小時、從未成功取得、或今年有上游資料短缺警示 ⇒ 不顯示數字，只請讀者開地圖；只是最近一次抓取失敗（stale）但仍在 48 小時內 ⇒ 照常顯示並加註資料時間。去年有短缺警示時，該類型的「去年同期」改顯示「去年同期資料不完整」。
- **快照**：`fetch-data.mjs --denguemap` 先抓 Pages 版、再抓 raw 版，嚴格驗證後寫 `data/snapshots/denguemap-summary.json`；失敗保留既有快照。`pages.yml` 每次建置前都重抓一次（地圖每 3 小時更新）。
- **專區嵌入**：新專區 `/topics/denguemap/`（中英），用新的 `embed` 欄位嵌入地圖的嵌入模式，可在病例地圖、聚集警示、蚊媒地圖、境外移入之間切換（沒有 JS 也能切）；CSP `frame-src` 改由設定推出並去重。
- **資料目錄**：`dataset.denguemap-summary`（Owner 疫情中心，`daily`＝容許 2 天，與小卡 48 小時同一門檻）。

### 為什麼這樣做

- 病例點位每天在變，本站不自己畫地圖；疾病頁只需要「幾個數字＋資料時間」，建置時快照就夠，零 client JS、零 CSP 變更。
- 上游後端會間歇回傳截斷的歷史資料，地圖已會保留上一版並標警示；小卡照這些旗標降級，**寧可不顯示也不顯示錯的數字**。
- 嵌入只放專區頁：疾病頁嵌整張地圖太重、手機捲動會卡；專區頁用地圖的嵌入模式（隱藏頁首、兩指操作）。

### 結果與還沒解的

- 原型的地圖與本站同在 `ancientsky.github.io`（同源）：`sandbox` 沒有隔離效果、CSP 字串不變；正式站建議把地圖放到專用網域並設 `frame-ancestors`（整合方案 3.3）。
- 之後的決定（2026-10-17）：Owner 疫情中心、授權 OGDL-1.0 確認；防疫醫師室＝`unit.preventive-medicine`；地圖的 `summary.json` 新增 `townNames`，小卡改列前 3 個本土鄉鎮（每個連到地圖該縣市），沒有名稱時退回只列鄉鎮數；首頁態勢卡與主選單「傳染病 → 找法」加「登革熱地圖 ↗」（面板上限 9 個，近期疾病由 4 個減為 3 個）。專區英文審稿仍待疫情中心。
- 開發環境連不到 `*.github.io`：第一份快照經 raw 版取得，專區頁的 iframe 在本機看不到地圖（只看得到備援連結），要在可連線的環境或部署後確認。

## 第五十六輪：內容 PR 只跑內容閘門、一個 PR 只建一次站、程式變更由 OASIS 審

Yulun（2026-10-15）：第五十五輪列的四項加速「要，請派 Opus 實做」；另外整理一份 CI／CD 流程、測試基準與對傳統上架方式的比較；PR 留言一直把審核人寫成公關室，要改。細節：[docs/deploy.md](docs/deploy.md) 第 28 節、[docs/publishing-lanes.md](docs/publishing-lanes.md) 第 8 節、[docs/ci-cd-overview.md](docs/ci-cd-overview.md)；工程契約 ARCHITECTURE §59，取捨 architecture-decisions §44。

### 做了什麼

- **內容 PR 與程式 PR 分流**：每個變更檔都在 `content/` 或 `data/snapshots/` 的 PR 只跑個資掃描、`build --check`、內容測試子集（`npm run test:content`，21 個檔約 22 秒）、車道判定與一次預覽建置；lint、型別、完整測試、axe 都略過，留言顯示「略過（純內容變更）」。改到程式、測試、文件、工作流程的 PR 照舊全跑。
- **一個 PR 只建一次站**：無障礙掃描改掃預覽建置那一份（同樣的 `BASE_PATH`），不再另建一份；掃描多了兩道保險：主頁不是 2xx、同站靜態檔 404 都算失敗，避免路徑接錯卻顯示通過。
- **Chromium 快取**：`pages.yml` 在 main 上存，PR 只還原；鍵是 package-lock 裡的 Playwright 版本。
- **審核人**：一般車道新增 `codeReviewers`（OASIS）。只改程式／文件／治理設定／主檔的 PR 審核人是 AI推動辦公室；同時改內容則公關室＋OASIS；純內容 PR 照舊。
- **CI／CD 流程總覽**（docs/ci-cd-overview.md）：流程圖、關卡、基準數字、比較表、常見質疑、反問廠商的題目。

### 為什麼這樣做

- **純內容 PR 沒有改程式，程式檢查的結果和 main 一樣**，再跑一次只是等。合併後 main 的建置仍跑全部測試，沒過就不部署，所以錯誤最晚在部署前被擋。
- **能不能合併只看 lane job 自己算的閘門**：它用 PR 的 API 檔案清單（含改名前路徑）重新判定是否純內容，artifact 寫什麼都不能讓程式 PR 免檢；合併加 `--match-head-commit`，檢查期間又推的 commit 不會被一起合進去。
- **公關室是內容總編輯，不審程式**；程式、治理規則與文件歸 OASIS，與 CODEOWNERS 的註解一致。

### 結果與還沒解的

- 預估（依第五十五輪 run #77 的逐步時間）：純內容 PR 從 5.7 分鐘降到約 1.3 分鐘，程式 PR 約 5 分鐘；**實際數字要看合併後的第一個內容 PR 與程式 PR**，請在 Actions 核對。
- 已知取捨：純內容 PR 不跑答案引擎與盲測題組的測試，改了內容讓那些測試失敗時會在 main 的建置才發現（不部署、後續程式 PR 變紅）；內文裡的無障礙問題（例如標題層級跳號）要到下一個程式 PR 才會被掃到。
- 快取要等 main 上 `pages.yml` 跑過一次才有。

## 第五十五輪：內容越來越多，Git＋CI 會不會慢到爆炸？

Yulun（2026-10-15）：廠商質疑用 Git 做 CI，內容越來越多會不會慢到爆炸；原型的 CI 最近也越來越久；Anthropic 的 Scion 文章有沒有幫助。這一輪只做分析與文件，不改程式。細節：[docs/ci-scaling.md](docs/ci-scaling.md)；工程摘要 ARCHITECTURE §58，取捨 architecture-decisions §43。

### 查了什麼

- GitHub Actions 十天 334 次執行的每一步起訖時間：checkout 一直是 2–3 秒；整站建置部署從 1.3 分鐘變 3.8 分鐘，PR 車道從 1.2 分鐘變 8 分鐘。
- 同一段時間內容從 332 筆變 369 筆（+11%），測試檔從 32 個變 93 個（+190%），測試步驟從 17 秒變 104 秒；PR 車道一半的時間是無障礙掃描，而且一個 PR 建了三次站。**變慢的是測試與掃描，不是內容，更不是 Git。**
- 本機把內容複製到 4 倍與 10 倍：每頁成本不變（整次建置約 18 ms／頁），沒有平方成長。第一個撐不住的是智慧問答頁的答案資料預算（內容 2 倍就超過 445 KB），與 CI 無關。
- 以舊站規模（頁面數千）推估：全翻 7 種語言的最壞情況整站建置約 8–15 分鐘，只翻重點內容約 3–5 分鐘。

### 結論

- Git 不是瓶頸：內容是小 JSON 檔，CI 用淺層 checkout，歷史再長 checkout 都不變；大檔已由 assets-policy 擋在外面。
- 建置與內容成正比，對策都加在建置腳本與 CI 設定上：內容 PR 只跑內容閘門（4 秒）、一個 PR 只建一次站、索引增量更新、自架 runner、必要時內容與程式分倉；目標是內容 PR 閘門 1 分鐘內、合併到上線 5 分鐘內，在試點期實測。
- Anthropic 的 Scion 解的是「一天 3 萬次合併、100 GB 歷史」的 Git 協定成本，文章自己說只對極大的 monorepo 有意義；我們的協定成本已經是秒級。能借的是「CI 要什麼拿什麼」的觀念（PR 車道改用平台 API 的變更檔案清單、改淺層 checkout），不是自製版本控制。

### 還沒做的

- 第 6.1 節的四項（內容 PR 與程式 PR 分流、單次建置、快取 Chromium、axe 只掃改到的版型）是原型期就能做的，待 Yulun 決定要不要排進下一輪。

## 第五十四輪：人事室、秘書室送出即上線，兩則 Q&A 視為已重審，版本碼的就緒檢查

Yulun（2026-10-15）對第五十三輪的三個待決事項都說「ok」。細節：[docs/deploy.md](docs/deploy.md) 第 26 節、[docs/publishing-lanes.md](docs/publishing-lanes.md) 第 3.0.1 節、[docs/guide-staff.md](docs/guide-staff.md) 第 57 節；工程契約 ARCHITECTURE §57，取捨 architecture-decisions §42。

### 做了什麼

- **人事室的職缺、秘書室的採購公告**：承辦人送出就上線，不必等核准。系統仍會先檢查格式、日期與個資（甄選結果只能公布報名編號），上線後公關室 24 小時內複核。只對這兩種內容有效，其他單位的人改職缺或採購仍要核准。
- **結核咳嗽兩週、M痘疫苗兩則 Q&A**：比照屈公病、日本腦炎視為已重新審閱。只改審閱日（2026-10-15），內容與譯文不動，同事手冊提醒兩個組真的看一次。
- **版本碼**：照建議，等稽核紀錄連續約兩週沒有漏帶再要求。新增 `npm run gateway:basehash`，會直接回答「可以打開了沒有」，還不行時列出是誰、哪一筆內容沒帶。

### 為什麼這樣做

- **授權只給決定的範圍**：最省事的做法是把兩個單位加進快車道名單，但那份名單也管新聞稿和澄清稿。改成「按內容型別授權」，人事室只能讓職缺免審、秘書室只能讓採購免審。
- **「兩週沒有漏帶」要能重跑**：靠人翻紀錄容易看漏，也說不清楚是哪兩週。檢查只算同事從頁面送來的存檔，並要求這段期間真的有人用過，紀錄沒被改過。

### 結果與還沒解的

- 原型沒有正式環境的稽核紀錄，所以「必須帶版本碼」的開關仍是關的，正式上線後照檢查結果打開。
- 示範站凍結在 10/1，兩則 Q&A 那天本來就還沒逾期，所以示範站上看不出差別。
- 仍待決定：新外語詞彙的母語審稿；智慧問答的下一步（真實問句或 LLM 改寫問句）。

## 第五十三輪：屈公病、日本腦炎回到 AI 回答，新的盲測題組，五個編輯頁都走送審

Yulun（2026-10-14）：「屈公病和日本腦炎先假設權責組室已重新審過，其他繼續」。這一輪分三路平行處理後合併。細節：[docs/eval-challenge.md](docs/eval-challenge.md) 第 11–13 節、[docs/ask-search-llm.md](docs/ask-search-llm.md) 第 18 節、[docs/deploy.md](docs/deploy.md) 第 25 節、[docs/guide-staff.md](docs/guide-staff.md) 第 56 節；工程契約 ARCHITECTURE §56，取捨 architecture-decisions §41。

### 做了什麼

- **屈公病、日本腦炎**：依 Yulun 的決定視為已重新審閱，回到 AI 回答。只改審閱日、內容不動，紀錄註明是「依決定假設審過」，同事手冊提醒急性傳染病組真的審一次。兩則逾期 Q&A 不在範圍內，維持逾期。
- **智慧問答**：病名錯一個字（例如「被苟咬」）會先更正並告訴使用者「以下依某某回答」；名詞解釋、兩種疫苗間隔、接觸者、看什麼門診、3HP 這類代碼都改由正確的頁回答。
- **新的盲測題組**：240 題，由沒看過答案引擎的人寫，七種語言都有。只報總分，不拿來調引擎。
- **職缺、採購、接種時程**也接上送審流程和版本檢查，現在「修改這頁」、疫情報導、職缺、採購、接種時程五個編輯頁都是同一套：存草稿、送審、另一人核准、別人先改過會擋下。
- **慢性傳染病組**補上示範帳號，結核病等內容可以實際走一次修改與審核。

### 為什麼這樣做

- **盲測題組才看得出真實能力**：同一批改動，舊挑戰集 dev 到 97%，新盲測扣掉兩頁回到索引的影響後只多 1 題（70.0% → 70.5%）。依失敗類型逐類補的做法已到天花板，下一步要用真實民眾問句，或改用「LLM 只改寫問句、答案仍附引用」的方法再比較。

### 結果與還沒解的

- 測試 1139 通過、無障礙 0 問題；評估集 454／454；答案頁提問後 JS 235.0／240 KB。
- 盲測 69.6%（扣掉兩頁 70.5%），弱項是錯字、長輩說法、情境題。
- 待決定：人事室、秘書室的職缺與採購要不要開放免審上線；何時要求所有存檔都帶版本碼；兩則逾期 Q&A 的重新審閱。

## 第五十二輪：兩人同時改同一頁不再互蓋、四個編輯頁只改動過的欄位、換句話說再進步

Yulun 回覆第五十一輪的五個問題（2026-10-14）：同時修改要擋下（並問審核的科長會不會看到兩份）；改了中文後已複核的譯文繼續顯示並加註；檢查另外四個編輯頁；一級內容重新審閱維持一人核准；公開示範站維持 10/1。這一輪分三路平行處理，合併後再派一路專查接縫。細節：[docs/deploy.md](docs/deploy.md) 第 23–24 節、[docs/eval-challenge.md](docs/eval-challenge.md) 第 10 節、[docs/ask-search-llm.md](docs/ask-search-llm.md) 第 17 節、[docs/guide-staff.md](docs/guide-staff.md) 第 54–55 節；工程契約 ARCHITECTURE §55，取捨 architecture-decisions §40。

### 做了什麼

- **兩人同時改同一頁**：科長本來就不會看到同一頁的兩份送審（一頁只能有一件進行中）。真正的風險是 A 先開修改頁、B 的修改先上線，A 才存檔時會把 B 的內容悄悄改回去。現在存檔會帶「依哪一版改的」，版本不同就擋下，說明誰改了哪些欄位，並提供「載入最新版（保留我的修改）」。送審期間網站版本變了，科長的審核頁會提示並暫停核准，退回後承辦人重新開啟時系統自動把網站的更新併進來。
- **四個編輯頁**：疫情報導、職缺、採購、接種時程都有「什麼都沒改，存檔還是改了東西」的問題，例如一筆職缺的錄取名單被清成「無人錄取」、疫情報導的舊分類被改寫、接種時程整份重新排序。現在比照「修改這頁」只改動過的欄位，不改就存只差審閱日。
- **疫情報導**：接上版本檢查；新增的分類也一起送審，不再只進上架包。
- **智慧問答換句話說**：依失敗類型修（點名疾病又問某個面向、民眾描述情境、中英混打病名、外語常用詞）。沒看過的 holdout 題從 69.3% 進步到 74.2%。

### 為什麼這樣做

- **用版本碼擋下，不用上鎖**：上鎖遇到同事開了不存就會卡住；悄悄互蓋則會遺失已核准上線的內容。
- **挑戰集照實記錄**：holdout 進步幅度是前兩輪的兩倍多，但 dev 進步更多，兩者差距反而變大（7.0 → 13.2 個百分點），這輪「縮小差距」的目標沒有達成。

### 結果與還沒解的

- 測試 1098 通過、無障礙 0 問題；評估集 443／443；答案頁提問後 JS 234.2／240 KB。
- 職缺、採購、接種時程還沒接上寫入服務，接上時要一起帶版本碼；之後是否拒收沒帶版本碼的存檔，待決定。
- 屈公病、日本腦炎疾病頁審閱逾期（12 題答不出來的原因），需權責組室重新審閱。

## 第五十一輪：「修改這頁」只改動過的欄位、搜尋點名疾病或疫苗時主題頁固定第一

Yulun 問（2026-10-14）：「修改這頁」存檔會把摘要、關鍵詞和翻譯狀態蓋掉，請幫忙修；另外前面留下的問題解了沒有（挑戰集 dev／holdout 落差、英文搜「dengue」疾病頁排第 10 且不穩）。這一輪分兩路平行處理後合併。細節：[docs/deploy.md](docs/deploy.md) 第 22 節、[docs/ask-search-llm.md](docs/ask-search-llm.md) 第 16 節、[docs/guide-staff.md](docs/guide-staff.md) 第 52–53 節；工程契約 ARCHITECTURE §54，取捨 architecture-decisions §39。

### 做了什麼

- **「修改這頁」不再蓋掉沒動的欄位**：用真的頁面逐筆測，13 種型別、33 筆每一筆都有欄位被換掉，不只摘要、關鍵詞、翻譯狀態（20 筆的英文「已複核」變回「待翻譯」），還有結構化欄位、相關國家、敏感等級、申請對象、專區連結的外語標題等，而畫面還說「目前與現行版相同」。現在存檔以現行版為底，只改同事動過的欄位；什麼都不改就存，結果只差「狀態」和「最後審閱日」。全部 274 筆已上架內容都這樣驗證過。
- **「目前改動的欄位」列出全部差異**：修改頁與審核人看到的差異不再略過任何欄位。
- **改了中文、譯文不會被清掉**：既有譯文保留，標「中文已更新，譯文待複核」，請譯者複核。
- **全文搜尋「精選結果」**：查詢點名疾病或疫苗（正名、別名、俗稱、各語言譯名，例如「天狗熱」「dengue」「sốt xuất huyết」「流感疫苗」）時，主題頁固定在最上面，清單不重複列。英文 dengue 從第 9 變第一、英文 measles 從第 12（不在第一頁）變第一；印尼文、泰文還沒有審閱過的疾病頁，就連到中文頁並標「此語言無此頁」。「性病」「禽流感」這類字藏在別的詞裡的查詢不會誤觸。
- **修好一直被略過的上架頁端到端測試**：`tests/admin-editor.test.mjs` 寫死舊路徑，好幾輪都安靜地略過；現在 34 項全過。

### 為什麼這樣做

- **修改應該送「改了什麼」，不是整份重寫**：一個內容檔有很多人在寫（譯者、治理幕僚、移轉工具），表單只認得一部分。整份重寫會悄悄毀掉別人的工作；審核人核准的差異也和實際寫進去的不一樣，四眼就失去意義。
- **不再調搜尋權重**：前幾名的分數幾乎打平，內容多幾個字名次就跳。點名主題時用名稱比對直接放第一，名稱來自大家本來就在維護的疾病、疫苗、詞彙主檔，不另立清單。

### 結果與還沒解的

- 測試 1042 通過、無障礙 0 問題；評估集 419／419；答案頁提問後 JS 228.3／240 KB；`/search/` 多約 3 KB。
- 挑戰集 dev／holdout 落差仍在（holdout 69.3%），這輪沒動引擎，下一輪再處理。
- 待決定：同時修改的覆寫（建議閘道比對載入版本、回 409）；一級內容的過期已複核譯文要加註顯示還是隱藏；疫情報導、職缺、採購、接種時程的編輯頁還沒檢查；新加的越南文、印尼文別名需母語確認。

## 第五十輪：Yulun 的四個決定——補譯、開放專業版服務、疾病頁用藥段落算數、重新審閱能真的跑

第四十九輪結束時列了四件需要決定的事，Yulun 回覆（2026-10-14）：專業限定的服務頁開放給民眾版；標了「機器翻譯」卻沒有譯文的內容先補譯；疾病頁的用藥段落也算數；並問「目前原型網站重新審閱的流程可以實際運作嗎？」。這一輪分六路平行處理（引擎、重新審閱、四路翻譯）後合併。細節：[docs/ask-search-llm.md](docs/ask-search-llm.md) 第 15 節、[docs/deploy.md](docs/deploy.md) 20.3 與第 21 節、[docs/eval-challenge.md](docs/eval-challenge.md) 第 9 節、[docs/guide-staff.md](docs/guide-staff.md) 第 50–51 節；工程契約 ARCHITECTURE §53，取捨 architecture-decisions §38。

### 做了什麼

- **重新審閱能真的跑了**：原本「審閱到期」頁的按鈕只記在瀏覽器，不會改任何東西；後台寫入服務其實已能在核准時更新審閱日，但沒有入口，而且同仁唯一能走的「修改這頁」會在存檔時把摘要、關鍵詞、翻譯狀態蓋掉。現在「審閱到期」頁有「送出重新審閱」：內容不用改，另一位審核人核准後審閱日改成當天，下次建置就回到 AI 回答；稽核紀錄、通知信都標明是「重新審閱」。GitHub Pages 展示站沒有後台服務，頁面會明說那是示範。建置時若 `BUILD_TODAY` 早於今天，會列出「以今天計已逾期」的內容（只警告）。
- **疾病頁的用藥段落也算數**：「水痘可以吃阿斯匹靈嗎」現在用水痘疾病頁「診斷與治療」段落回答（不要給兒童吃阿斯匹靈），仍附 1922。只認那一段、而且段落要明寫問句裡的藥名；問劑量、急症、沒點名疾病、段落沒寫那個藥，照舊拒答。
- **5 個專業限定服務開放民眾版**：應變醫院／負壓隔離病床、檢驗委託、個案資料申請（IRB）、研究資料申請、法定傳染病通報。「診所要怎麼送檢體」這類流程問題改由檢驗委託服務頁回答；各疾病的檢體容器、保存溫度等細節仍只在專業版。
- **補譯 417 筆**：119 則內容（FAQ 194 筆、疾病頁 59、新聞 66、疫苗 43、澄清 25 等）補了機器翻譯初稿，全部標「機器翻譯」、不進答案索引；一級內容（疾病、疫苗、澄清）的機器初稿照舊不顯示，等母語審稿。現在「標了機器翻譯卻沒有譯文」的剩 0 筆。
- **答案頁不因補譯變重**：答案頁改讀 FAQ、疫苗、澄清的精簡副本；澄清副本只留已審閱的譯文（順便堵住機器初稿出現在謠言查證答案裡的漏洞）。

### 為什麼這樣做

- **重新審閱不必改內容，但一定要兩個人**：期限到了不代表內容錯了，多半只是該再看一次；但 AI 只引用「有人在期限內確認過」的內容，所以要留下誰確認、誰核准的紀錄。
- **疾病頁只認「診斷與治療」段落**：16 個疾病頁的藥名都在這一段；其他段落提到藥（例如百日咳「使用抗生素 5 天後」講的是傳染期）不是在回答能不能吃。
- **開放服務頁、但檢體細節留在專業版**：流程（送到哪、附什麼、多久）民眾與診所都需要；某個疾病的採檢容器與溫度是給檢驗人員的操作指示。

### 結果

- 評估集 419／419（新增 R50-01～27），版本題 19／19；引擎 JS 228.1／240 KB；答案頁資料 zh-TW 365、en 404、專業版 486 KB。
- 挑戰集 holdout 67.4% → 69.3%、dev 73.9% → 76.3%（兩邊一起動：這輪改的是政策上本來就該答的題）。

> 限制與待決定：一級內容（疾病、疫苗）重新審閱目前一人核准即可，是否要兩人；公開站建置是否改用真實日期（逾期才看得到，但展示截圖會隨時間變）；「修改這頁」存檔仍會蓋掉摘要、關鍵詞與翻譯狀態，需要另外修；慢性傳染病組沒有示範帳號；「3HP要吃多久」第二句混進服務頁的「多久」；417 筆機器初稿與上一輪的 tl／vi／id／th 初稿都需要母語審稿。

## 第四十九輪：先瘦身再修題、換句話說挑戰集、官方 FAQ 優先於安全拒答、外語頁不再夾雜中文

這一輪沒有新的 grokbot issue，Yulun 請 Claude「先思考再派工」。規劃從第四十八輪留下的問題出發，分四路平行處理後合併：答案引擎（先瘦身、再修四個答錯題、FAQ 優先）、換句話說挑戰集、外語頁、工具與量測。細節與理由：[docs/ask-search-llm.md](docs/ask-search-llm.md) 第 14 節、[docs/eval-challenge.md](docs/eval-challenge.md)、[docs/i18n.md](docs/i18n.md) 第 8 節、[docs/deploy.md](docs/deploy.md) 第 18–20 節、[docs/guide-staff.md](docs/guide-staff.md) 第 48–49 節；工程契約 ARCHITECTURE §52，取捨 architecture-decisions §37。

### 做了什麼

- **先瘦身才能加規則**：第四十八輪結束時答案引擎 JS 只剩 1.6 KB 餘裕。這輪把只有少數意圖才用到的八段回答程式（統計、謠言查證、通報時限、時程彙整、職缺、標案、公告、旅遊近況）搬到用到才載入的 `route-*.js`，程式碼一字未改，並用 1,635 筆答案的快照證明前後逐位元相同。提問後合計 238.4 → 221.1 KB；加完本輪規則後 227.1 KB（預算 240 KB）。
- **四個答錯題**：「被鼬獾咬」改答處置步驟、印尼／泰文「登革熱症狀」答症狀而不是警示徵象、「被狗咬」不再引用蛇咬、「補打疫苗」三句都出自補接種 FAQ。做法是看「這則內容在回答什麼問題」（FAQ 題目），不是一個動物一個動物加同義詞。
- **官方 FAQ 優先於用藥／法律／媒體拒答（Yulun 2026-10-14 決定）**：「登革熱可以吃布洛芬嗎」原本拒答，現在用官方 FAQ「不要吃阿斯匹靈或布洛芬」回答，仍附 1922。三個條件都成立才改答（同一疾病、FAQ 寫到問句點名的藥或用語、同一類問題）；急症永不改答，問個人劑量、沒點名藥名、站上沒有對應 FAQ 的照舊拒答。
- **換句話說挑戰集**：520 題民眾說法（口語、俗稱、錯字、長輩說法、五種外語），分成可以拿來修引擎的 dev 與只看分數的 holdout，`npm run eval:challenge`，**不擋建置**。基準：評估集 100% 時挑戰集只有 64.6%。修好的 34 題 dev 升格進評估集並移出挑戰集。
- **外語頁中文夾雜 49 頁 → 0 頁**：清單頁改顯示頁面語言或英文標題、只有中文的項目收進標示過的區塊；申請服務、新聞、影音、資料集補機器翻譯初稿（標「機器翻譯」、不進答案索引）；檢驗專區用語集中成 `lab-terms.json`。
- **答案頁不下載用不到的譯文**：補譯文後答案頁資料量一度漲到 en 441 KB（預算 445）。建置另出不含譯文的精簡副本給答案頁讀，降到 en 411 KB；對外 API 不變。
- **全文搜尋：機器翻譯初稿排在審閱過的內容後面**：英文搜「dengue」時，機器初稿一度把人工審閱的疾病頁擠出第一頁。機器初稿整頁在 Pagefind 降權（仍搜得到）。
- **工具**：連結檢查不再把同主機的接種點地圖當站內斷鏈；`npm test` 與呼叫端的 `BASE_PATH` 等環境變數無關；專業版索引改成「民眾版分片＋差異分片」（第一次載入沒有變小，好處是切換民眾版／專業版時共用快取）。

### 為什麼這樣做

- **先瘦身再修題**：預算只剩 1.6 KB 時，任何新規則都會讓建置紅燈。先把罕見分支拆出去，修題才有空間；拆的時候不改一個字，才能用快照證明行為不變。
- **挑戰集不擋建置**：它的價值在於「沒有人為了讓它通過而調整」。holdout 只看分數，dev 進步而 holdout 不動就是過度擬合的警訊。
- **FAQ 優先但有護欄**：拒答「請洽醫師」反而把官方已寫好的安全提醒藏起來；但只認官方 FAQ 與服務頁、只在三個條件都成立時改答，AI 仍不替民眾判斷劑量或個案。

### 結果

- 評估集 392／392（新增 R49-01～66 與升格題），版本題 19／19；a11y 三種視窗 0 阻擋；外語超標頁 0。
- 挑戰集 holdout 65.2% → **67.4%**；dev（同一批題）64.1% → 77.3%。dev 進步遠大於 holdout，代表這輪的修法只有一部分能類化到沒見過的說法，下一輪要以 holdout 為準。
- 答案頁資料量 zh-TW 372、en 411、專業版 499 KB；引擎 JS 227.1／240 KB。

> 限制與待決定：屈公病、日本腦炎疾病頁與兩則 FAQ 審閱逾期，已自動退出 AI 白名單（挑戰集有 21 題因此答不出來），請權責組室重新審閱。約 400 筆內容標了「機器翻譯」卻沒有譯文；tl／vi／id／th 機器初稿與檢驗用語需要母語審稿。「水痘可以吃阿斯匹靈嗎」因站上沒有對應 FAQ 仍拒答。只在專業版的服務頁（負壓隔離病房、應變醫院等）民眾版查無。英文搜「dengue」時疾病頁排在第一頁最後一名，全文搜尋的排序仍要改進。

## 第四十八輪：grokbot 第三批 13 個 issue（#93–#105）——換句話就答錯、待確認沒標、倒數算死、外語介面沒翻

grokbot 以民眾、校護、長者、移工等人設再測一輪（2026-10-14），開了 13 個 issue。全部在 main 上重現（沒有一個是誤報或已修），分四路平行處理後合併：答案引擎（#93、#94、#95、#96、#101、#102）、內容（#95、#96、#101）、介面與無障礙（#97、#98、#99、#100）、基礎設施（#103、#104、#105）。各路的細節與理由分別在 [docs/ask-search-llm.md](docs/ask-search-llm.md) 第 13 節、[docs/guide-staff.md](docs/guide-staff.md) 第 46–47 節、[docs/a11y.md](docs/a11y.md) 第 9–10 節、[docs/i18n.md](docs/i18n.md) 第 7 節、[docs/deploy.md](docs/deploy.md) 15.3 與第 17 節；工程契約在 ARCHITECTURE §51，取捨在 architecture-decisions §36。

### 做了什麼

- **待確認的內容在答案裡也要看得到（#93）**：引用 `verification.status: pending` 內容的句子句尾加「（待確認）」、來源卡摘要列加「內容待確認」標籤——和時程表句子一致。建置另列出「待確認但審閱日等於建立日」的內容（目前 19 筆，只警告）。
- **換個說法也要答對（#94）**：問句裡只屬於少數幾份內容的詞（鼬獾、呼吸道融合病毒、補接種…）變成「主題錨點」，錨定的片段優先；「晚了才打」「打過什麼疫苗去哪查」兩種口語補進改寫規則；「去哪裡查」先分清受詞是紀錄還是疫苗。每則被改到的 FAQ／服務在評估集各加 3–5 種民眾說法（R48-01～36）。
- **指名的疫苗不能用近親頂替（#95）**：問「皮蛇疫苗」時站上若沒有任何片段提到它，直接說「本站尚無帶狀疱疹疫苗專頁，請撥 1922」並附時程表連結，不再拿水痘疫苗回答。同時新增帶狀疱疹疫苗頁與「是公費嗎」FAQ（待預防醫學辦公室確認）。
- **「但…」開頭的句子不再單獨出現（#96）**：連接詞開頭的句子，前一句也選入就接成一句，否則不選。新增「學校多人得流感要停課嗎」FAQ（急性傳染病組待確認，所有門檻都放在待確認清單，不寫成事實）。
- **切題就不標「相關程度較低」（#102）**：門檻不動，改判斷——第一句出自同一疾病的 FAQ／片段、且問句與片段在同一面向（費用、就醫、疫苗…）就視為切題。評估集新增 `lowRelevance` 期望值。
- **外語回退一致（#101）**：印尼、泰、菲律賓語問登革熱症狀、被狗咬，現在都回到中文原文並加說明，不再一下答、一下查無；詞彙多語名與疾病主檔別名用來對應主題。狂犬病咬傷與結核病費用 FAQ 補了 id／th／tl 機器初稿進審核隊列（依既有政策：機器翻譯會顯示並標「機器翻譯」，不進答案索引）。
- **「剩 N 天」改由瀏覽器算（#97）**：HTML 保留建置時文字與絕對日期當無 JS 備援（`data-deadline`），有 JS 時依瀏覽器當天（台北日界線）重算；後台表格註明「以建置日計」。
- **放大 200% 不橫向捲動、標題不跳級（#98、#99）**：採購公告側欄、問答框、訂閱格、首頁格子改成可縮可換行；`npm run a11y` 新增「文字 200%／390 px」視窗並把橫向捲動列為阻擋，頁面清單加入採購與招募；頁籤的列印用 h2 改為讀屏可讀，axe 不再回報 heading-order。
- **答案頁介面七語齊備（#100）**：約 150 個字串搬到 `src/client/i18n.ask.js`，依語言拆檔只給答案頁載入；「（另開視窗）」、來源卡單位名稱改走 i18n（英文頁顯示單位英文名）；疫情卡語言欄位不齊時整張改英文；`/<lang>/` 與 `/<lang>/ask/` 的中文比例超標改為建置失敗。
- **專業版資料也要有預算（#103）**：專業版答案資料另訂 565 KB 預算（489 KB × 1.15），超過即建置失敗；`npm run perf:ask` 實測寫進文件；主題分片評估後**暫不做**（省約 20–25% 傳輸但 TBT 幾乎不變），先做便宜的兩步。
- **人工走查腳本（#104）**、**Node 22 宣告（#105）**。

### 為什麼這樣做

- **修判斷不降門檻**：把 `lowBelow` 從 0.6 降到 0.5 也能讓這三題不標低相關，但會讓真正離題的答案也不標。切題判斷看的是「第一句出自哪裡、問的是不是同一面向」，離題答案過不了。
- **錨點只取自問句，不取詞彙展開**：若把詞彙主檔展開後的所有同義詞都當錨點，常見詞會造出假錨點，反而把對的片段擠下去。
- **近親疫苗寧可說沒有**：答成水痘疫苗是誤導；「本站尚無專頁」加 1922 是誠實的答案，也讓缺口進入待辦。
- **倒數不能算死**：靜態站的「剩 N 天」從建置那天起每天都少算；絕對日期永遠正確，倒數是加值，所以 HTML 放絕對日期、JS 才算倒數。
- **JS 預算差 0.6 KB 仍守住**：這輪引擎加規則一度 243.8 KB，靠「拒答文案依語言拆檔」與「答案頁字串搬出 render.js 依語言拆檔」壓回 238.4 KB——使用者只下載自己語言的字串，是正確的方向而不是權宜。

### 怎麼驗證

`tests/round48-engine.test.mjs`、`round48-ui.test.mjs`、`round48-ask-i18n.test.mjs`；評估集 326 題全過（含 R48-01～36）；`npm run a11y` 三種視窗 0 阻擋；建置 JS 預算 238.4／240 KB。合併四路工作後重跑了全部 26 個 grokbot 問句並逐題核對。

> 限制：仍沒答好的——「被鼬獾咬」答的是疫情說明不是處置步驤；印尼、泰文「登革熱症狀」答的是警示徵象；中文「被狗咬了怎麼辦」第二句仍引用蛇咬。ja／tl／vi／id／th 的答案頁字串與倒數字串為機器初稿。NVDA／VoiceOver 實機走查與標章申請仍待同事執行（腳本在 a11y.md 第 9 節）。

## 第四十七輪：主選單要不要 mega menu？不要整面的，加三個點擊展開的小面板

Yulun 問（2026-10-13）：現行官網是 mega menu，新原型的主選單要不要也做？評估結論是**不要照搬那種滑鼠移過去展開整面的**；但 mega menu 沒有退流行，只是做法換成「點擊展開、每項最多 9 個連結、手機改手風琴」。Yulun 核准後這一輪實作了最小版本。完整評估與設計理由見 [docs/navigation.md](docs/navigation.md)，工程契約 ARCHITECTURE §50，無障礙對照 [docs/a11y.md](docs/a11y.md) 第 8 節。

> 註記：現行 cdc.gov.tw 的選單結構是從搜尋快取與衛福部頁面推斷，沒有直接連線確認，項目數與順序請以官網為準。

### 做了什麼

- **主選單仍是八項扁平**，只在「傳染病、疫苗、出國與入境」三項旁邊加一個 ▾ 鈕，點了展開一個小面板（兩欄，4–9 個連結，最後一個永遠是「前往○○專區 →」；傳染病面板的疾病最多 4 個，因為 4 + 欄二 4 個 + 前往專區 = 9 的上限；疫苗面板略過本語言沒有版本的項目，外語頁選單才不會夾雜中文）。疫情、闢謠、資料、新聞、常見問答五項不變。
- **手機**併入既有的「選單」面板，面板變成手風琴（在文件流中展開，不浮動）。
- **內容不另維護**：疫苗面板與 `/vaccines/` 的 `.vx-hub` 共用同一個函式；傳染病面板依序取「目前疫情」對應的已發布疾病頁（不足才補最新審閱的）；出國面板只連到 `travel.mjs` 真的輸出的錨點（沒有獨立的疫情列表路由，列表就是 `#tv-nw-h` 區塊，所以不另放連結）。
- **七語齊備**，後台不受影響。

### 為什麼這樣做

- **用 `<details>/<summary>`，不自己寫 button**：無 JS 也能開合，鍵盤與讀屏原生支援，與第二十四輪手機語言選單同一套；JS 只做 Esc、點外面關閉、一次只開一個（ui.js 原始碼增加 1,057 bytes，建置後 20.5 KB；公開頁 JS 最大 64.5 KB，預算 120 KB）。`focusout` 只在焦點確定移到面板外時才關，否則點面板內的純文字就會把面板收起來。
- **不 hover**：觸控與鍵盤沒有 hover、滑鼠誤觸會遮內容、WCAG 1.4.13 最常失分；CSS 裡不准有 `:hover` 開面板的規則，測試會掃。
- **內容由資料推導**：選單與入口頁不同步是最常見的壞法；錨點被改掉時建置就失敗，不會變成悄悄壞掉的連結。
- **每面板 ≤ 9 個**：再多就是把網站導覽頁塞進頁首。
- **一個 CSS 陷阱**：`.c-nav__in` 有 `overflow-x:auto`，面板若定位在它裡面會被裁掉；所以面板的 containing block 設在 `.c-nav`，各層 item／details／summary 都不設 `position:relative`。

### 怎麼驗證

`tests/round47-nav-panels.test.mjs`（9 個測試）：七語首頁各恰好 3 個 `details[data-nav-dd]`、summary 無 `aria-*`／`role`、面板 id 唯一、每面板 4–9 個連結且全部指向存在的輸出檔與錨點、疫苗面板每個連結都在 `.vx-hub` 內、傳染病面板依序含目前疫情的已發布疾病頁且 ≤ 4、`/pro/` 與 `/` 都含 `c-pro-only` 連結、面板內沒有標題、base.css 無 hover 規則與定位正確、ui.js 含 `data-nav-dd`／`Escape`／`focusout`、後台不含 `data-nav-dd`；Playwright 端到端（1280px 點開／換開／Esc 焦點回 summary／點外面關；390px 手風琴在文件流中；開面板後 axe 無 serious／critical；沒有 dist 或 chromium 時略過；另驗證面板沒被 overflow 裁切（`elementFromPoint`）與手機版面，axe 在 1280px 開傳染病面板後掃整個首頁）。`tests/round6-ui.test.mjs` 計算選單連結前會先去掉 details 區塊。

> 限制：面板內容的挑選規則（例如疫苗面板只取每群第一筆）是編輯判斷，可在使用者測試後調整；現行官網結構為推斷；尚未用 NVDA／VoiceOver 實測。

## 第四十六輪：九份真實 PDF 的實測——作者、頁數、中英文篇名、表格都帶得進來

Yulun 回報（2026-10-13）：42(18) 上傳後**作者沒抓到、結尾頁數沒抓到、中英文篇名沒抓到、表格沒剖析**，並給了 8 份範例 PDF。這一輪九份全跑過、逐一修到能用：42(18) 五位作者、兩個單位、頁碼 168-180、中英篇名都帶入，**4 個表格還原成 Markdown 表格內容**（表一跨頁接回同一個表）。切段規則仍然只有一套。完整說明 [docs/bulletin.md](docs/bulletin.md) §14.7，同仁提醒手冊 §45.6，決策 [docs/architecture-decisions.md](docs/architecture-decisions.md) §35，工程契約 ARCHITECTURE §49.4。

### 做了什麼

- **九份樣本的結果**：新版 42(15)(17)(18)(19) 與焦點特寫全欄位帶入；2013 年整期合刊只帶第一篇並提醒改單篇；沒有篇名／作者的「國內外疫情焦點」以分類名代入。逐篇表格見 bulletin.md §14.7。
- **表格依座標還原**：儲存格為主、欄起點為輔；表頭上層、表下註解、(續上頁)／(接下頁) 都處理。
- **圖內文字略過**：向量圖的座標軸刻度不再污染正文，report 提醒確認圖檔。
- **更多版型**：全形星號與「1.2」上標、折成多行的篇名與英文篇名、舊版上標獨立成行、單一單位無編號、無章節標題、整期合刊。

### 本輪學到的

- **相容字（NFC）**：文字層給的「劉」是 U+F9C7（CJK 相容表意文字），肉眼相同但碼位不同，比對失敗；原始文字一律先 NFC。
- **旋轉的側標字**：頁邊直排字（旋轉 90°）會被讀成一般文字黏進行；跳過 transform 顯示旋轉的字塊。
- **隱藏的疊印文字**：42(17) 把看不見的「疫情描述」疊在單位名同一座標；丟掉完全落在別的字塊範圍內的字塊。
- **頁尾文字層可能缺字**：「疫情報 導」少了一個字，頁碼就推不出來；比對要容許缺字。
- **`SIDEBAR_RE` 會誤殺 Markdown 表格列**：丟側標的規則太寬，把 `| … |` 的列也吃掉；收窄到中間不可有空白。
- **`FIG_RE` 會把句子當圖說**：「圖二為…」是句子；中文數字後必須接「、」或空白才算圖說。
- **舊版整期合刊 PDF**：一份檔多篇文章，第二個「摘要」之後要切掉並提醒改單篇；舊版文字層逐字有空白（「8 ,2 4 5」），數字需人工清。

> 限制：2013 以前的 PDF 數字裡有空白；列名垂直置中的表折行值可能掛錯列；第一資料列折行會併進表頭；無編號「表、」只留在正文；掃描檔、向量圖、整期合刊只帶第一篇的限制不變。「依版面推測的標題」是猜的，要核對。

## 第四十五輪：《疫情報導》上傳 PDF 就自動帶入欄位、全文與圖，審批後直接上架

同事問（2026-10-13）：**能不能上傳疫情報導的 PDF，後台自動 parsing 成需要的欄位及全文，審批後上架，不要再人工逐一欄位填寫？** 可以，原型做出來了：PDF 拖進後台 → 欄位、全文、圖自動帶入（1 秒）→ 核對、檢核 → 「送審」→ 科長「核准上線」→ 文章、卷期、PDF、圖一起進正式庫。不填欄位、不打包 ZIP、不碰 Git。完整說明 [docs/bulletin.md](docs/bulletin.md) §14，同仁 SOP 手冊 §45。

### 做了什麼

- **瀏覽器端讀 PDF**：pdf.js（legacy 版，vendor 進 `src/public/vendor/pdfjs/`，只有後台用、用到才載入）讀文字層與內嵌圖片；PDF 不離開同事的電腦。
- **切段規則只有一套**：`pdf-manuscript.js` 把 pdf.js 的字塊依座標排回「一行一行」的版面文字（和 `pdftotext -layout` 同形），交給第三十五輪的 `splitManuscript`，一個字都沒改就把真實文章 42(19) 的篇名、7 位作者、單位、DOI、日期、關鍵字、分類、摘要、7 段正文、圖說、11 筆文獻、英文摘要全部帶入。
- **圖自動配**：抽出的圖依「圖 N」圖說所在頁配對，太小、重複的刊頭圖略過，配不到的列縮圖讓同事「當作圖 N」；配到的圖自動命名、算 sha256、宣告進 `assets[]`。同一份 PDF 自動成為「單篇 PDF」附件。
- **送審件帶附件與配套內容**：寫入閘道（第三十輪）的 `/drafts`、`/submit` 可帶 `files[]`（PDF、圖）與 `companions[]`（新的一期），同分支、同次核准、同一個合併上線；閘道用建置同一支 `validateAssets` 查附件的 bytes／sha256／內容，「後台通過＝CI 通過」在有附件之後仍然成立。上限整包 24 MB、附件 16 MB、20 個檔。
- **實測**（Chromium）：真實 PDF 上傳 → 全欄位帶入 → 存草稿 → 送審 → 科長核准 → `main` 多了文章、卷期、`fig-1.png`（與抽出的圖逐位元相同）、PDF（與上傳檔逐位元相同），提交有 `Edited-by`／`Approved-by`。
- **測試**：`tests/round45-pdf-gateway.test.mjs`（7 項）。

### 教訓

- **pdf.js 會轉移 ArrayBuffer**：讀完後原本的 bytes 變成空的，第一次實測送出去的 PDF 附件是 0 位元組；交出去前先複製。
- **vendor 用 legacy 版、檔名用 `.js`**：一般版用了很新的 `Map.prototype.getOrInsertComputed`，舊一點的瀏覽器整個載不起來；`.mjs` 在 IIS 等伺服器預設沒有 MIME，瀏覽器拒絕當模組載入。
- **讀 Git 裡的二進位檔不能經過字串**：本機 Git 供應者把 `cat-file` 輸出一律 `String()`，圖讀回來多了 80%，「不重傳附件再存一版」被自己的 sha256 檢查擋下。
- **刊頭的加寬字距**：「疫 情 調 查」在文字層裡字與字之間有空白，分類比對要先去空白。

> 限制：掃描檔（無文字層）讀不到字；向量圖抽不出來，同事仍要自己存 PNG；最多讀 60 頁；配圖是依頁的啟發式，縮圖與預覽的核對不能省。GitHub Pages 展示站沒有寫入閘道，第 4 步退回「產生上架包」。

## 第四十四輪：署長、副署長簡介——護欄會不會擋？不會，但要把「為什麼不擋」寫成規則

Yulun 問（2026-10-13）：現行官網有「署長簡介」「副署長簡介」，新站能不能做？擔心的是**第三十輪的個資護欄**（甄選結果不公布姓名、全庫個資掃描）會把首長的姓名擋下來、上不了架。

### 先回答擔心：護欄擋的是什麼、不擋什麼

| | 甄選結果的錄取人姓名（第三十輪擋） | 署長、副署長簡介（本輪放行） |
| --- | --- | --- |
| 是誰的資料 | 民眾（應考人）的個人資料 | 機關首長**在公務職位上**的資訊 |
| 公開的依據 | 沒有：公告目的只要「報名編號」就夠，姓名是多揭露 | 機關組織資訊本來就要主動公開；各部會官網都有首長簡介頁（衛福部首長介紹頁註明資料來源為人事處） |
| 內容 | 姓名、名次 | 職稱、姓名、學歷、證照、經歷、專長、正式照片 |
| 不可以有的 | 全部 | **出生年月日、籍貫、住址、配偶子女、私人電話與信箱**——那已超出職位，仍是個資 |
| 誰決定 | 人事室依簡章 | 秘書室依現行官網首長簡介逐字維護 |

所以答案是：**可以做，而且護欄不需要關掉**。本輪不是把首長檔案排除在掃描外，而是把「什麼叫公務簡介」寫成程式看得懂的規則，讓掃描器放行該放行的那一個姓名、同時把其他東西擋得比以前更嚴。全文見同仁手冊 §44（給秘書室）、ARCHITECTURE §48（給資訊室）、決策 §33。

### 做了什麼

- **內容**：`content/pages/leadership*.json` 四頁——總覽 `/about/leadership/`、署長 `/about/leadership/director-general/`、兩位副署長 `/about/leadership/deputy-director-general-1/`、`-2/`。**網址用職位、不用人名**，首長異動只改姓名與內文，網址、連結、RSS、搜尋索引都不變。每頁 `profile` 只允許職稱、姓名、英文名、任次、就任年月、照片、排序（schema `additionalProperties:false`，想加「出生日期」欄位會被 schema 擋）；學歷、證照、經歷、專長寫在內文四個 `##` 段落。中英文兩版；其他語言頁尾連到英文版。
- **內容來源與驗證狀態**：署長頁依現行官網「署長簡介」的搜尋摘要整理（第 6 任、2001 臺大醫學系、2016–2025 副署長、2025 迄今署長、專長感染症醫學與傳染病應用流行病學）；兩位副署長只有姓名（現行官網英文版列出）與一則媒體報導的經歷。開發環境連不到 cdc.gov.tw，三頁都標 `verification: pending`、來源 `verified: false`，頁首顯示「內容待權責單位確認」，待辦列給秘書室：逐字核對、補學經歷、提供正式照片與英文拼法。**沒有照片**時顯示占位圖與「照片待秘書室提供」。
- **關於頁與頁尾**：`/about/` 新增「首長簡介」區塊（三張卡片：照片、職稱、姓名），原「署長職掌與施政重點」保留並互連；頁尾「關於與政策」群組加「首長簡介」（七語）。
- **個資掃描**（`scripts/lib/pii-scan.mjs`）：`type: page` 且有 `profile` 的檔才算首長簡介檔；在這個檔裡 **person-name 只放行等於 `profile.name` 的那一個姓名**，內文提到別人照擋；手機、信箱、身分證規則完全不變；新增只對簡介檔生效的 `profile-private`——出現「出生、生日、住址、戶籍、籍貫、配偶、子女、家屬、血型、手機、私人信箱、婚姻、宗教、黨籍」就擋。沒有動白名單：**白名單不該變成人名清單**，首長換人時規則自動跟上。
- **後台**：上架表單新增「機關／政策頁」型別（slug、首長職位、姓名、英文名、任次、就任年月、排序、照片替代文字），秘書室從首長頁頁尾「同事修改這頁」進 `/admin/publish/?edit=page.leadership-director-general` 就能改；表單沒有的欄位（照片、`verification`）原樣保留，所以改內文不會讓「待確認」狀態消失，要由秘書室確認後改成 `confirmed`。新 API `v1/pages.json`（後台載入現行版用；首長簡介的 `profile` 也在裡面）。後台預檢會擋私人欄位詞與不在 `about/leadership/` 底下的 slug。
- **機讀**：首長頁 JSON-LD `ProfilePage` → `Person`（姓名、職稱、所屬機關）；`.md` 版帶職稱列；智慧問答可引用（白名單已申請核准），所以問「署長是誰」答得出來、且附來源。
- **測試**：`tests/round44-leadership.test.mjs`（7 項：內容與 schema、渲染、個資掃描三種情境、後台來回、dist）。

### 教訓

- **「放行」要寫成規則，不要寫成白名單**：一開始最省事的做法是把三個姓名加進 `pii-allowlist.json`。但那會讓白名單變成一份人名清單（本身就是個資的集合），而且首長換人時要有人記得去改。改成「簡介檔只放行自己的 `profile.name`」之後，規則對任何一任首長都成立，審核人也不必判斷「這個姓名為什麼可以」。比較好，因為規則可以測試、可以解釋，白名單只能相信。
- **放寬一處就要收緊一處**：放行姓名的同時加了 `profile-private` 檢查。各部會首長頁偶爾會抄進出生年月日、籍貫（Wikipedia 也有），新站一律不放——「與公務職位有關」是界線，寫進 schema、掃描器、後台預檢與同仁手冊四個地方，同一份清單（`PROFILE_PRIVATE`）。
- **網址用職位不用人名**：`/about/leadership/director-general/` 在首長異動時不變；用人名當網址，每次換人就多一個壞連結、少一段搜尋權重，還會留下前任的網址在搜尋引擎裡。
- **「不刊登姓名」的舊說法要一起改**：第一輪的署長職掌頁寫「不刊登個人姓名與照片」，當時是為了迴避個資問題；本輪把那句話改掉並連到首長簡介，否則兩頁會互相矛盾（第三十三輪的說法一致性檢查管的是數字，管不到這種）。
- **`/img/` 不加語言前綴**：首長頁的占位圖第一次建置在六個外語版的關於頁出現 404——照片網址要走 `imgSrc()`（`noLang`），和專區圖片同一條規則。

> 限制：(1) 三頁內容都**未逐字核對**（搜尋摘要、媒體報導），英文版經歷年份與中文版不同（英文官網分 2003–2006 住院醫師、2006–2008 感染科研究員），兩位副署長的學經歷與英文拼法待秘書室提供；(2) 沒有正式照片，顯示占位圖；(3) 首長簡介的法規依據（政府資訊公開法第 7 條機關組織資訊主動公開、個資法對公務機關執行法定職務之規定）是原型整理的理解，請法規會或個資窗口確認措辭；(4) 主任秘書頁 schema 已允許（`chief-secretary`）但本輪未建，秘書室要時從後台新增即可。

## 第四十三輪：國際疫情資訊從疫情中心資料庫自動上架

疫情中心同事問（2026-10-13）：他們有自己維護的資料庫，未來上架「國際重要疫情資訊」有沒有更聰明或自動化的方式？查下去發現，新站 `/travel/` 的「近 30 天國際重要疫情資訊」本來就是每天從現行官網 `TravelEpidemic/ExportJSON` 拉來的，而那個匯出檔的欄位（`sent`、`effective`、`headline`、`alert_disease`、`areaDesc`、`ISO3166`…）就是 CAP 格式——背後正是疫情中心的資料庫。所以答案不是另造一條路，而是**把今天隱含的格式寫成白紙黑字的契約，讓資料直接從中心資料庫進新站**。設計與契約在 [docs/intl-epidemic.md](docs/intl-epidemic.md)，工程契約 ARCHITECTURE §47，決策 [docs/architecture-decisions.md](docs/architecture-decisions.md) §32，同仁 SOP 在同仁手冊 §43。

### 四種做法，一句話比較

| 做法 | 一句話 | 結論 |
| --- | --- | --- |
| A. 後台表單（承辦人再填一次） | 兩個正本、抄錯漏登，等於叫中心多做一份工 | 只當**備援**（系統斷線時貼上） |
| B. 排程拉取（CI 向中心匯出端點拉） | 中心只給一個網址＋唯讀 token，今天的流程只是換掉 URL | **預設做法** |
| C. 推送（中心核定時 POST 到網站） | 分鐘級上線，但要開網路通路、管 token | **加值選項**，急件需要時再開 |
| D. 訂閱標準 feed（RSS／CAP XML） | RSS 會丟掉國碼與疾病對應；CAP XML 雙方都要寫 XML | 不另做；我們的 JSON 就是 CAP 欄位 |

**選定：一份契約＋ B 為主、C 為輔、A 為備援，三條路進同一個匯入器、同一套把關規則。** 網站端**不再加一道人審**——資料庫裡的那一筆已經是中心依既有流程核定的內容，網站該做的是機器把關與事後可見（待辦、匯入紀錄）。

### 做了什麼

- **交換格式 v1**（`schemas/intl-epidemic-feed.json`）：`{ version, producer, generatedAt, mode: full|delta, items[] }`，每則有穩定 `id`、`status`（published／updated／withdrawn，撤下只需 id）、發布／更新／下架時間、疾病、標題、內文、`areas[]`（國名、ISO 國碼、地區細節）。另接受等價的 **CSV**（一則一列、多國以 `;` 分隔）與**現行官網 ExportJSON 舊格式**，讓切換資料來源不必一步到位。
- **一個匯入器**（`scripts/lib/intl-epidemic.mjs`，CLI `npm run intl:import -- <檔案或 URL> [--dry]`）：讀入 → 驗證（schema＋白話錯誤＋個資掃描）→ 對主檔 → 比對上一版 → 寫檔。單則有錯只退回該則（網站保留它的上一版）；退回超過 20%、full 模式收到 0 則、或會讓清單少掉一半以上 ⇒ **整批保留不動**；與上次完全相同 ⇒ 不寫檔、不產生 commit。疾病或國家對不上主檔照常上架，但列待辦請中心補別名。
- **排程拉取接上**：`npm run fetch` 看 `INTL_FEED_URL`（＋`INTL_FEED_TOKEN`）有設就拉中心的 v1 feed，沒設維持官網匯出；兩者都經過匯入器。CI 從 secrets 帶入。今天的快照已用舊格式跑過一次匯入器重寫：既有欄位逐列不變，多了 `id`、`status`、`areas`、`body`、`diseaseId`、`provenance`。
- **推送端點與後台頁（規格，另一位同事同時實作）**：`POST /api/intl-epidemic`（Bearer token、≤ 2 MB、整批保留回 202），閘道 `POST /api/gateway/intl-epidemic/import`（登入＋CSRF，限疫情中心與跨單位管理角色，可先 dry 預覽），後台 `/admin/intl-epidemic/`（匯入狀態、退回與對不上清單、現行清單、歷史；貼上／上傳 JSON 或 CSV、單則表單 → 預覽 → 送出；沒有閘道就下載 JSON 交資訊室跑 `npm run intl:import`）。
- **前台**：每則有自己的頁 `/travel/alerts/{id}/`（內文、疾病頁與目的地頁連結、來源、七語骨架、JSON-LD、`.md` 機讀版）；`/travel/` 與目的地頁列表改連站內頁，原始網址改小字「原始來源」；新 RSS `feeds/travel-alerts.xml`（guid＝資料庫 id，更新不會變成新的一則），加入電子報訂閱主題。
- **待辦**：`intl-feed-held`（整批保留，高優先、1 天）、`intl-feed-unmapped`（對不上主檔，14 天），權責都是疫情中心。
- **測試**：`tests/intl-epidemic.test.mjs`（20 項）、`tests/travel-alert-ui.test.mjs`（11 項）。

### 教訓（全部 12 條在 docs/intl-epidemic.md 第 8 節）

- **新欄位先查誰在讀舊欄位**：原本想把 full／delta 記在快照 `meta.mode`，但 `/travel/` 已經用 `meta.mode` 判斷「即時／快照」；改記在 `meta.importMode`。比較好，因為前台的資料狀態標籤不會悄悄變錯。
- **真實資料比規格亂**：官網匯出有些列沒有疾病或國家欄位（例「美國-環孢子蟲病」），要從標題「國家-疾病」補；內文混有康熙部首字（⽐、⾮、⻑），主檔比對前要先 NFKC。不處理就會大量退回或對不上。
- **full 模式下被退回的那則不等於撤下**：原本「這批沒有＝撤下」，會讓一則因格式錯而從網站消失；改成保留上一版。比較好，因為資料有錯的代價不該是民眾看不到既有資訊。
- **內容指紋一改就是資料遷移**：改 `itemFingerprint`，下次匯入會全部變成「更新」，RSS 也跟著跳；要當資料遷移寫說明。
- **新增 RSS 頻道不只改一個檔**：訂閱主題清單、七語主題名、round28 測試的頻道數都要同步。

> 限制：(1) `data/samples/` 的範例是**示意資料、未驗證**；(2) 疫情中心資料庫的**真實 schema 未知**，v1 是我們提出的約定格式，要請中心回答 docs/intl-epidemic.md 第 7 節的問題後校準；(3) 開發環境**連不到 cdc.gov.tw**，快照的重寫以 repo 裡既有快照為準，拉取與推送都沒有對真實端點驗證過；(4) 現有快照有 7 個疾病名稱對不上主檔（沙門氏菌感染症、細菌性腸胃炎等），是中心第一批要補的別名；(5) 推送端點、閘道端點與後台頁本輪以規格描述，由另一位同事同時實作，合併後以程式為準。

## 第四十一輪：「covid」「做愛」答不出來，以及智慧問答從此有查詢紀錄

Yulun 實測回報三件事（2026-10-11）：問「covid」答「找不到足夠的官方依據」，但「covid-19」「新冠」可以；問「做愛」查無，但「性行為」可以；還有，問題到底有沒有 log，想知道哪些常被問的問題答不出來。前兩件是同一類病——**民眾怎麼說與官方怎麼寫之間少一座橋**——第三件是找出下一批橋的方法。兩組人平行做，合併後評估集 290 題全過、個資掃描通過。工程契約在 ARCHITECTURE §46、決策 [docs/architecture-decisions.md](docs/architecture-decisions.md) §31。

### 同義詞：優先改資料，引擎只加一條通則（[docs/ask-search-llm.md](docs/ask-search-llm.md) §12、同仁手冊 §41）

- **covid 為什麼查無**：英文名稱是「整字」比對（否則 flu 會命中 influenza），而主檔裡新冠的別名只有 COVID-19、新冠、新冠肺炎，單打 covid 沒有任何名稱對得上，也沒有中文 bigram 可比，相關度閘門就判查無。補別名 COVID、Covid、新冠病毒；「武漢肺炎」維持舊名（問了會提示正名）。
- **做愛為什麼查無**：全站內容一律寫「性行為」，詞彙主檔沒有這個詞，口語展不開。新增詞條「性行為」（別名做愛、性交、上床、嘿咻、房事、親密行為、性接觸；`refs` 留空，讓檢索自己找愛滋、A 肝、M痘、PrEP 與性傳染病專區）。順手補了「交叉免疫」當**詞界**：登革熱教材的「短暫性交叉免疫力」含「性交」兩字，沒有這筆，專業模式問「性交」會答出登革熱——與第三十一輪「急性病毒性A型肝炎」遮住「性病」是同一個機制。
- **引擎通則**：形如「字母-數字」的拉丁名稱（COVID-19）自動也接受字母詞幹（COVID），但有歧義檢查：詞幹已是別的疾病、詞彙、疫苗或國家名，或兩個對象推出同一個詞幹，一律不加，寧可查無也不答錯。H5N1、EV71 這類不套用。現有資料只有 COVID-19 符合，而資料已補 COVID，所以這條規則今天不改變任何答案，是給下一個新病毒株用的保險。
- **為什麼改資料不改程式**：詞彙主檔同事看得到、審得到，一處改同時餵給同義詞展開、答案索引術語、舊名提醒、七語譯名；程式例外只有工程師知道，而且答案引擎的 JS 已用到 240 KB 預算的 238.7 KB，每條特例都吃預算。評估集 r12 新增 BD009–BD016。
- **已知限制**：不在詞典裡的詞系統仍看不見（台語、注音文、錯字、新流行語）；「covid疫苗」中英緊貼時仍認不出疾病（靠 bigram 仍答得出）。所以需要下一段。

### 查詢紀錄：每題送一筆去識別的紀錄，彙整成「常問卻答不出來」報表（[docs/ask-log.md](docs/ask-log.md)、同仁手冊 §42）

- **以前完全沒有紀錄**：引擎整個在瀏覽器裡跑，網站沒有伺服器。現在答案畫完後，前端送一筆只含固定欄位的事件：**已遮蔽個資的問句**（引擎本來就先遮，收件端再遮一次）、語言、版本、結果（答出／相關度低／查無／依據不足／拒答／暫停）、意圖、疾病、前 3 個引用內容 ID、頁面路徑（不含 `?q=`）、時間只到分鐘。**不送** IP、cookie、使用者代號、Referer、User-Agent；瀏覽器開「不要追蹤」或 GPC 就不送。
- **用 fetch keepalive 而不是 sendBeacon**：sendBeacon 關不掉 Referer 與 cookie，收件端若與網站同網域，Referer 會把含原始問句的完整網址送進存取紀錄。fetch 可以 `no-referrer`＋`credentials: 'omit'`，keepalive 一樣送得到。
- **端點是設定不是程式**：`ASK_LOG_MODE`（mock／post／off）與 `ASK_LOG_ENDPOINT`，比照第三十輪的表單端點；post 端點自動進 CSP `connect-src`，設定矛盾建置時報錯。`mock` 只在 `npm run dev` 的本機伺服器才送（伺服器設一個標記 cookie，純靜態主機沒有它就不送），**GitHub Pages 上的原型站不會送出任何紀錄**。模擬收件端寫 `.local/ask-log/YYYY-MM-DD.ndjson`（git 忽略），90 天自動刪除。
- **報表與 k-匿名**：`npm run ask-log:report` 把問句正規化（全半形、大小寫、空白、結尾標點）後彙整，只有被問過 ≥3 次（或 3 個不同日子）的問句才列出文字，低於門檻只計數；對查無的問句自動比對主檔名稱與別名給「疑似同義詞候選」（covid → COVID-19）。後台新頁 `/admin/ask-log/` 看同一份報表，每列一鍵帶入詞彙主檔的新增表單。先不用 LLM；離線 LLM 建議候選、仍由人審核的掛點已在文件寫明。
- **不得進 Git**：原始紀錄與報表都只在 `.local/` 或機關內部儲存；`npm run pii` 範圍不變。給資訊室的確認清單（收件端位置、關掉該路徑存取紀錄、保存期限是否合規、隱私權政策頁加一段）在 docs/ask-log.md §8。

### 教訓

- **「答不出來」多半是詞典缺橋，不是引擎算錯**；而缺哪些橋只有民眾知道。沒有紀錄的問答系統只能靠同事碰巧發現，這輪之後是用數據找。
- **紀錄民眾的輸入要先設計「不記什麼」**：遮兩次、不收 IP、時間到分鐘、k-匿名門檻、原型站根本不送，然後才談記什麼。
- 平行開發的合併衝突一如第四十輪只在檔尾（`.prettierignore`、同仁手冊），兩邊都保留即可；合併後再跑一次完整評估與測試。

## 第四十輪：grokbot 第二批 15 個 issues（#70–#84）——外語誤答、時程地圖措辭、搜尋漏收、答案頁效能、CI 權限隔離

grokbot 用七種語言、新手爸媽與外籍人士的角色實測線上站後開了 15 個 issue（2026-10-11）。全部處理完直接推 `main`，分五組、五位工程師平行做，驗收後合併。每組學到的事與「為什麼這樣比較好」列在下面；完整工程說明在 ARCHITECTURE §45、決策在 [docs/architecture-decisions.md](docs/architecture-decisions.md) §30。

### 智慧問答（#70、#75、#77、#78、#84）

- **印尼文問句只要有「dan」（和）就被當成提示注入拒答（#70，P1）**：注入規則寫 `\bDAN\b` 又不分大小寫，印尼文最常見的連接詞剛好撞上，首頁「給外籍勞工」卡片的預設問題 100% 失敗，拒答訊息還是英文。改成只認大寫 DAN 且要有越獄語境（act as、mode、模式）；新增七語各 20 句以上的一般問句回歸測試（含 dan、ang/at、越南文虛詞），任何一句觸發注入就失敗；拒答與查無文案補齊 id／th／tl（機器初稿，標 `machine-draft` 待多語審核）。**教訓：單字規則要用所有語言的正常句子反向測過，靠補例外清單擋不完。**
- **首頁與各語言頁的預設問句（chips、卡片）從來不在評估集裡（#70、#75）**：民眾第一次按的問題反而沒測。現在 35 句（七語 × 4 chips＋移工卡）都是評估題，題目帶 `preset` 欄位指向介面字串，介面字串改了、評估集沒跟著改，測試就失敗。
- **外語誤答比答不出來更傷（#75）**：同語言語料少時，「有英文片段就用」常常答偏（問「哪裡打流感疫苗」答疫情狀態；移工健檢答「They should check.」）。三個修正：(1) 外語問句先對應到主題錨點（移工、健保、接種紀錄、來臺）再檢索，中文片段更切題就用中文並標「顯示原文」，中文也沒有就老實查無；(2) 最低資訊量門檻（英文 4 詞、中文 6 字、泰文 10 字且要有實詞），脫離上下文沒意義的短句不抽；(3)「在哪裡」問句把接種地點句與「查接種點」行動排第一。
- **服務型問題答非所問（#78）**：「怎麼查小孩的接種紀錄」回整張時程表，站上其實有「接種紀錄與證明補發」服務頁。加「怎麼查／怎麼申請／哪裡」服務意圖，而且**意圖對了還要檢查對象對不對**（服務標題或關鍵詞要與問句重疊，否則單位名裡的「健康」會把結核病補助塞給移工健檢）。影片逐字稿「旁白：」前綴去掉並降權；澄清稿裡引述的謠言原文留在索引（問謠言時才找得到）但標 `noCite`，不能當答案句——**引述不等於主張**。
- **沒產生答案就不要宣稱「AI 整理」（#84）**：查無與拒答卡片以前仍掛 AI 標章與「模型：抽取式整理」，揭露反而不實。改成中性的「未產生答案」說明，稽核編號保留以便事後追查拒答是否合理。
- **新手爸媽常問但站上沒有的內容（#77）**：補接種、未滿 6 個月嬰兒與流感疫苗、懷孕／哺乳接種、嬰兒 RSV，寫成 4 則 FAQ。開發環境連不到官網，只寫無爭議原則，具體數字列成 `pendingItems`，全部 `verification: pending` 交預防醫學辦公室核對；另用一份「肯定式危險說法」清單同時檢查內文與答案句。「漏打怎麼辦」類問句不再走年齡時程表。注意：CI 用固定日期 `BUILD_TODAY=2026-10-01`，這 4 則 FAQ 的發布日是 10-11，在 CI 的評估裡會列為略過，本機與測試（今天日期）有檢查；沒有把發布日往前改，因為那等於偽造。

### 多語頁面（#72、#73、#74、#76）

- **印尼文頁直接顯示 `term.influenza`（#72，P1）**：詞彙主檔的印尼文欄位叫 `id_`（`id` 是識別碼），模板用 `g[lang]` 讀到的就是 ID。改成唯一的 `glossaryTerm()`：該語言 → 英文 → 中文，永不回傳鍵值；**建置時掃 dist 的可見文字**，出現 `term.*` 就失敗（第一次掃就抓到 11 頁，含開發者頁的範例程式，所以 `code`／`pre` 排除）。**教訓：檢查要掃輸出，不掃模板**——漏字是「資料缺譯文」加「模板沒處理退回」組合出來的，看模板找不到。
- **外語頁夾雜中文（#73）**：疫情數字改成「數字＋單位欄位」由 i18n 樣板組字（"29 cases (21 imported)"），判讀依據有譯文才用、沒有就用通用句；清單標題退回中文時統一加 `lang="zh-TW"`、`hreflang` 與「僅有中文」小標（一個 helper，不再每個模板各寫一次）；原型預覽列翻譯。新增建置檢查：非中文頁 CJK 比例超過 15% 列出最差 10 頁（`I18N_CJK_CHECK=warn`，預設不擋）。英文首頁中文比例 2.77% → 0.22%，印尼文首頁 7.72% → 0.24%；仍超標的 65 頁是內容本身沒譯文（網站地圖、申請服務總覽），補翻譯才會降，降下來之前不建議改成 error。
- **切語言後內容消失（#74）**：語言選單標出這頁沒有的語言，點了落在該語首頁時顯示「此頁尚無 X 文版本，可改看英文版」並連回（提示在建置時產生、前端只驗證 `from` 是站內路徑）；en／vi／id 疫苗頁連出官網多語時程表 PDF（標未驗證）；登革熱、腸病毒、結核病、流感四個疾病頁補 id／vi／th／tl 機器翻譯初稿，`status: machine`，**審核前不上線、不進答案索引**，評估題用 `requires: i18n:disease.dengue:id` 綁審核狀態，審核後自動變必考題。
- **來臺旅客與外籍人士沒有入口（#76）**：新增「Visiting or moving to Taiwan」專區（英文為來源語言，中／越／印機翻初稿，`verification: pending` 交檢疫組），外語首頁旅遊卡拆成「出國」與「來臺」。用 `topic` 不用 `page` 型別，因為 `page` 不進答案索引。

### 疫苗時程地圖（#71，P1）

- 3 個月大的寶寶，五合一、B 肝第 1 劑被標成「已超過建議年齡上限」，家長會以為來不及打。根因是主檔只有 `ageMaxMonths`（建議區間上限），畫面只能把「過了建議時間」說成「超過上限」。**「建議時間已過」和「不能再打」是兩個醫療事實，要用兩個欄位存**：超過建議區間 → 「應已完成（若尚未接種請洽醫師安排補接種）」；只有主檔明確填了 `hardLimitMonths` 才會出現「已超過可接種年齡上限」，而且 schema 用 `dependentRequired` 規定有上限就必須有來源與核對旗標，沒出處的醫療限制根本上不了線。目前只有輪狀病毒填 8 個月（未驗證，待承辦人依仿單確認）。
- 結果區改依「公費常規 → 符合條件公費 → 自費（選擇性）」分組；「現在可打」只有自費時加一句提示。新增「已接種劑次」勾選，存在網址 hash（可分享、重新整理不掉、共用電腦不留痕）。補接種與間隔規則**沒有自己編**：只交「各項預防接種間隔時間一覽表」主檔的欄位草案，等承辦人提供資料。

### 全文搜尋與答案頁效能（#79、#80）

- **「兒童健康手冊」搜不到（#79）**：不是斷詞問題。Pagefind 建索引時整段丟掉 `<label>`、`<form>`、`<nav>` 等元素，申請頁「應備文件」勾選清單用 `<label>` 包文字，整份清單都沒進索引，「病歷摘要」「停留天數」也一樣。修法是在餵給 Pagefind 的索引副本裡把 `<form>` 外的 `<label>` 改成 `<span>`，使用者看到的 HTML 不動（`<label>` 是正確的無障礙寫法）。建置後新增**召回自我檢查**：抽 80 頁、160 個 4–8 字中文片段直接查剛建好的索引，低於 98% 建置失敗（整站抽樣 2,012 段：99.8% → 100%）。查無時多一層「逐步去掉前後字」退路並提示改搜了什麼。附帶發現 `pagefind.close()` 不會等檔案寫完，平行測試曾抓到被截斷的 wasm，現在等輸出穩定才關。
- **答案頁手機 Lighthouse 61 分、TBT 2.4 秒（#80）**：直覺是 JSON 太大，CPU profile 卻顯示回答一題 1.1 秒裡約 1.0 秒是**正規式編譯**：1,260 個名稱逐一執行 RegExp，V8 第一次執行才編譯。改成每個名稱先算一段一定會出現的字面子字串預篩，問句裡沒有就不建 RegExp（有測試證明判定與原本完全相同）：Node 上 `answer()` 1,142 → 107 ms。再加索引依語言分片、引擎與索引改成聚焦輸入框才載入、次要 JSON 閒時預取。4 倍 CPU 降速手機實測 `/ask/?q=登革熱`：TBT 4,602 → 約 650 ms，答案出現 5.3 → 1.5 秒，無 q 的初始畫面 121.6 → 86.7 KB 且 0 個 JSON。CI 新增答案頁資料傳輸量門檻（gzip 後估算，445 KB），JS 預算改看「提問後合計」，延後載入不能變成繞過預算的漏洞。**教訓：先量再改，而且要量到能拆開看**；Web Worker 先不做，做法寫在 docs/ask-search-llm.md §11。（第七十二輪全站重量見 [docs/performance-lighthouse.md](docs/performance-lighthouse.md)。）

### CI 與工程（#81、#82、#83）

- **執行 PR 程式碼的 job 不能持有寫入權杖（#81，P2）**：`content-pr.yml` 以前在同一個有 `contents: write` 的 job 裡 `npm ci`、`npm test`，PR 的 `package.json` 腳本或相依套件的 postinstall 都讀得到權杖。拆成 `test`（`contents: read`、`persist-credentials: false`，跑所有檢查、算車道、建預覽、上傳 artifact）與 `lane`（有寫入權，**不 checkout、不跑 node**，只下載 artifact、驗證格式後留言、標籤、推預覽、合併）。artifact 當不可信資料：outcome 只收四個列舉值，lane.json 的檔案清單要涵蓋 `gh pr diff` 的每個檔。`preview-cleanup.yml` 改 `permissions: {}`、權限下放到 job。本機跑不了 Actions，所以每個 run 區塊 `bash -n`，關鍵步驟用假 gh 與假 `GITHUB_ENV` 實跑（少報檔案、換行注入、壞 JSON）。殘留風險：`lane.json` 是 PR 自己的 `lane.mjs` 算的，惡意 PR 仍可偽造「快車道」，強化做法（用 main 的規則重算）列為待決定。**第一個走新流程的 PR 請看一次 Actions 紀錄。**
- **格式檢查在 main 上紅了好幾輪沒人發現（#82）**：因為它不在任何工作流程裡。`format:check` 與 `typecheck` 加進 CI；型別檢查改成 `checkJs: false`＋逐檔 `// @ts-check`（`checkJs: true` 會把被 import 的 12 萬位元組 core.js 一起拖進來），先納入四個無依賴的小模組，擴大順序在 deploy.md。
- **殘留 axe（#83）**：/ask 跳級的其實是疫情卡的 `<h3>`（答案區前只有 sr-only 的 h1），改 h2；/admin 的示範提示改成 `<aside>`。a11y 掃描加入 `/ask/?q=登革熱`（等答案載入後才掃），一加就抓到來源卡連結的 `target-size`（serious），順手修掉；moderate 問題不擋但在 PR 留言列數量，不讓它悄悄累積。

### 這輪沒做、要承辦單位或 Yulun 決定的

- #77 四則 FAQ、#76 來臺專區、#71 輪狀病毒上限、#74 四語機翻初稿：全部標未驗證，正式文字要承辦單位提供或核對。
- #71 間隔試算要「各項預防接種間隔時間一覽表」資料；#74 全面翻譯十個任務；#80 Web Worker；#81 用 main 的車道規則重算：都等數字或決定再做。
- 上一批留下的兩題仍開著：新聞／澄清是否要公關室一人核准（lanes.json `allowedAuthors`）；`verification: pending` 的內容是否仍該讓 AI 引用（ARCHITECTURE §32.2）。

## 第三十八輪：同一個修正為什麼在 GitHub Actions 出現好幾次；合併後少一次重複部署

同事看 Actions 列表（2026-10-11），一個修正（PR #65）出現五、六列，問是重複做工還是必要的。

- **逐列解釋**：PR 一開先跑一次全部檢查並建預覽（約 4.5 分鐘），接著部署一次主站讓預覽網址能開；人工按合併後 `main` 的 push 再部署一次；PR 關閉事件刪預覽目錄後**又**部署一次。前四件各有用途，最後兩次部署的是同一個 commit，系統會把前一次「取消」，網站其實只上線一次，但列表多一列取消、多排一次機器。對照表在 [docs/deploy.md](docs/deploy.md) 2.1。
- **修正**：主站部署取預覽時自己判斷 PR 還開著沒有，已合併／關閉的預覽直接不放；預覽清理在 PR 是「合併」關閉時不再觸發第二次部署，只有沒合併就關閉的 PR 才觸發。一個人工合併的 PR 之後應只看到四列，沒有「取消」。附帶：自動合併的 PR 的預覽以前要等隔天排程才消失，現在合併後第一次部署就沒了。
- **Actions 上的黃色警告**：同事問建置紀錄裡的 10 個 warning 要不要處理。那是 eslint 的「宣告了卻沒用到」（多餘的 import、算了沒用的變數），GitHub 只顯示前 10 個，實際有 35 個，散在模板、舊站匯入腳本與測試裡；不會讓建置失敗，但會一直掛在每次執行的紀錄上，久了真的警告就看不到。這輪全部清掉（只刪沒用到的名字，不改行為；測試 687 題、建置都照常），並把 `npm run lint` 改成 `eslint . --max-warnings=0`：之後再出現一個這種警告就算失敗，PR 車道會擋下，不會再累積。
- **LINE「疾管家」能不能用新網站當知識庫**：同事接著問的。可以，而且不用另外整理知識庫：網站建置時已同時產出機讀版 `.md`、`/v1/*.json`、`llms.txt` 與智慧問答的答案索引。最實際的做法是讓疾管家的 webhook 呼叫一支署內的小服務，服務載入同一份索引、跑同一份問答引擎（瀏覽器、CI 評估、這支服務三處同一份程式），回「2–4 句答案＋出處＋審閱日＋連結」給 LINE；拒答規則、相關度門檻、評估集全部共用，網站怎麼答疾管家就怎麼答。語言模型若要接，接在這條管線後面當改寫者（與網站的 LLM 設計相同），不建議廠商自己拿網頁做向量庫。順序：切換日先換連結，試行兩個月只開三類題，量過查無率再決定要不要模型。評估、比較表、要問承辦與廠商的問題在 [docs/line-chatbot.md](docs/line-chatbot.md)。
- **沒有拿掉的**：PR 上的檢查與合併後 `main` 上的檢查都保留（內容可能不同，`main` 上確實失敗過一次 PR 上沒看到的測試）；Approve 後重跑檢查保留；每 2 小時排程部署保留。ARCHITECTURE §44。

## 第三十七輪：智慧問答「2 歲前要打哪些疫苗」答錯／查無；LLM 為什麼一樣救不了

同事問「2歲前要打哪些疫苗」（2026-10-11）：智慧問答沒有答案，全文搜尋找到的也不完整，但疫苗時程主檔明明有資料。

- **原因一：問句理解錯**。引擎本來就有「年齡 → 時程主檔」的結構化路徑（第十四輪），但年齡解析只認「N 歲」「N 歲以上」「未滿 N 歲」「N 歲以下」，不認「**N 歲前／以前／之前**」，於是「2 歲前」被當成「2 歲那一年」（24–35 個月），只答出流感、新冠、日本腦炎第 2 劑，B 肝、五合一、卡介苗、MMR 全漏。現在「N 歲前」＝出生到未滿 N 歲（0–23 個月），「N 個月前要打」同理；「3 個月前打過」是時間不是年齡，不受影響。
- **原因二：醫事人員檢視走錯路**。切到醫事人員檢視時，所有疫苗問句都被改判成「專業問題」，跳過時程主檔、改用全文檢索，結果是查無，或答成孕婦 Tdap。現在問句帶年齡＋「哪些疫苗」、又沒有通報／檢體這類專業詞時，兩種檢視都走時程主檔；「疫苗有哪些」這種倒裝也算。
- **列完整**：「2 歲前」整段有 10 種公費疫苗，原本最多列 8 種、其餘收進「另有 2 種」，改為最多 12 種。
- **全文搜尋為什麼不完整**：Pagefind 是找「含這些字的頁面」，不會把「2 歲前」換算成月齡再去篩時程表的每一列；這種問題本來就該由智慧問答的結構化路徑回答（[docs/ask-search-llm.md](docs/ask-search-llm.md) §6）。
- **接 LLM 會不會就好**：不會。LLM 模式拿到的就是上面那幾句（錯的年齡範圍），只能把錯的內容改寫得更通順；查無時連模型都不會叫。要讓模型幫忙，位置在「**問句理解**」：把問句轉成 `{ 月齡下限, 月齡上限, 身分 }` 這種結構化條件，再由程式去查主檔，而不是讓模型摘要檢索結果。說明與建議在 [docs/ask-search-llm.md](docs/ask-search-llm.md) §8.6。
- **頁籤列的小捲軸**：時程地圖標題下的頁籤列（以及疾病、常見問答、公告等頁共用的頁籤元件）右端多一條沒有功能的直向小捲軸，原因是橫向可捲動的容器裡按鈕用負邊距壓底線、多出 2px。底線改畫法後消失（ARCHITECTURE §43.1）。
- **評估集**：新增 VA015（一般檢視）、VA016（醫事人員檢視、倒裝句）；修正前兩題都失敗。測試 `tests/round37-age-before.test.mjs`。ARCHITECTURE §43。

> 限制：年齡說法仍是規則列舉，沒列到的口語（例如「上幼兒園前」「斷奶前」）一樣會漏；這類請從透明報告的「查無」問句定期補規則或詞彙（見 §8.6 的離線做法）。

## 第三十六輪：時程地圖一頁看完、可下載、後台改一筆地圖與表格一起變；預防接種專區怎麼放

同事看了時程地圖後提三件事（2026-10-11）：預設大小要一目了然、不要再有下方捲軸；要能下載；同事編輯時要和下方的時程表「同步連動」。另問：預防接種的資料不只疫苗本身（受害救濟、工作指引、疫苗基金…）在新站放哪裡。

- **一頁看完**：SVG 改成依版面寬度等比例縮放（`viewBox`＋`width:100%`），「全部」頁籤 0–80 歲整張圖在 1150px 寬的版面約 530px 高，沒有橫向捲軸；列高與標記帶距縮小、學齡段刻度加寬、首尾刻度靠邊對齊不被裁切；詳情卡從右側移到圖的正下方，地圖拿到整個版面寬。想看細節勾「放大檢視」回到原始尺寸可捲動；手機保留最小寬度與左右捲動。
- **下載**：地圖上方「下載這張圖 PNG／SVG／CSV」。PNG／SVG 取**目前頁籤看到的畫面**，把 CSS 變數算出的顏色逐元素寫進檔案（離線開也一樣），加標題、下載日期與網址、圖例；PNG 為兩倍解析度（約 2700px 寬）可列印。CSV 是整份時程（UTF-8 含 BOM，Excel 直接開），建置也輸出同欄位的 `vaccines/schedule.csv`。
- **同步連動**：新後台 `/admin/vaccines/schedule/`（急性傳染病組）。左邊改一筆（疫苗、劑次、年齡下限／上限用歲＋月填、階段、費用、對象、來源、已核對），右邊的時程地圖與表格**立刻重畫**；點預覽圖上的標記或表格的一列就跳到那一筆（借 TinaCMS 的 click-to-field）。前台的地圖與表格改由 `src/client/vaxschedule.js` 的 `renderMapSvg()`／`renderTableHtml()` 產生，**後台預覽用同一份函式**，所以同事看到的就是上線會長的樣子。檢查規則與 CI 相同（疫苗 id 要在主檔、上限不小於下限、必填欄位、符合條件公費要寫條件）；匯出整份 JSON 交資訊室或複製「修訂摘要」貼進送審說明。主檔尚未接寫入閘道（第三十輪的閘道只收內容型別），列在 ARCHITECTURE §42 待辦。
- **預防接種專區**：官網「預防接種」分類下的子項（時程、各類對象建議、接種單位、紀錄查詢、受害救濟、疫苗基金、衛生專業人員工作指引、法規與委員會、統計）逐項對應到新站既有型別，**沒有新造型別**：受害救濟＝申請／服務（新頁 `/apply/vaccine-injury-compensation/`）、法規與委員會＝靜態頁（新頁 `/vaccines/committees/`）、工作指引＝文件庫、疫苗基金＝既有專區與服務頁、統計＝資料目錄。`/vaccines/` 多一區「預防接種專區」七格導覽。新頁都標 `verification: pending`，待查事項列在 `pendingItems`。對照表與理由：[docs/immunization-ia.md](docs/immunization-ia.md)。
- **文件**：同事版 [docs/guide-staff.md](docs/guide-staff.md) §18（改寫：後台怎麼改時程）、§21.1；契約 ARCHITECTURE §42。測試 `tests/round36-vaxschedule.test.mjs`。

> 限制：(1) PNG 由瀏覽器 canvas 產生，字型用讀者電腦上的字型，不同電腦字體略有差異；SVG 檔同理（未內嵌字型）。(2) 官網分類子項名稱是從搜尋結果整理的，開發環境連不到 cdc.gov.tw，要承辦人對照官網核對。(3) 受害救濟頁的期限、天數為依法規名稱整理的示意，未逐字核對。

## 第三十五輪：《疫情報導》作者上標與通訊作者、DOI 與轉址、分類頁、拖圖上架（用真實文章實測）

同事看了第二十九輪後問四件事（2026-10-11），並附上一篇真實文章 PDF（42(19)〈2024 年嬰兒型肉毒桿菌中毒個案調查報告〉）與官網左側分類截圖。每一題都回答並做進原型，那篇真實文章也依新流程上架成示範（`verification: pending`，待北區管制中心核對）。

- **作者服務單位上標與通訊作者星號不在 Markdown 裡打**：作者、單位是結構化欄位（`affiliations[]`、每位作者的 `affiliations: [1,2]`、`corresponding`、`email`、`nameEn`），文章頁、引用格式、JSON-LD 都由資料自動排出上標、星號、單位清單與 E-mail；螢幕報讀器唸得出「服務單位 1、通訊作者」。正文真的要上下標用 `^上標^`／`~下標~`。
- **DOI 補上了，而且說清楚移轉怎麼做**：DOI 永遠不變，變的是登錄的落地網址。建置輸出 `v1/doi.json` 給出版單位交登錄機構批次更新；舊站文章頁網址填 `legacyDoiUrl` 就進 301 對照；另有站內解析 `/doi/{DOI}` → 文章頁，讓落地網址可以登記成以後不必再改的形式。後台「建議 DOI」依刊物慣例產生，格式錯與重複會擋。
- **分類是主檔**（`content/master/bulletin-categories.json`，官網八類），前台多了《疫情報導》總覽頁與每類一頁（七語）；**後台 H 區可以加分類**，上架包會多帶改過的主檔。
- **圖片最省功：把「圖1.png」拖進後台**，自動配對、改標準檔名、算 sha256 與尺寸、宣告 `assets[]`、放在正文第一次提到「圖一」的段落後；替代文字沒填會擋。
- **稿件切段學會刊物 PDF 版面**：頁首卷期、頁尾頁碼、腳註式單位、通訊作者、E-mail、投稿／接受日期、DOI、折行、編號獨立成行的文獻、英文摘要頁都認得；卷期自動選好或新建。
- **文件**：[docs/bulletin.md](docs/bulletin.md) §8–§13（四題的答案、實測、待出版單位決定的事）；同事版 [docs/guide-staff.md](docs/guide-staff.md) §39；契約 ARCHITECTURE §41；決策 [docs/architecture-decisions.md](docs/architecture-decisions.md) §28。測試 `tests/round35-bulletin.test.mjs`（16 項）。

> 限制：(1) 英文頁 DOI 印成 `2026010`（疑為筆誤），要出版單位確認；(2) 登錄機構目前登記的落地網址要由出版單位匯出核對，原型只示範一筆；(3) 分類英文名與說明是暫擬。

## 第三十四輪：智慧問答頁的程式從 319 KB 降到 208 KB（壓縮、拆檔、用到才載入）

Yulun 問第三十三輪提到的「預算上限」是什麼，並要求另開一輪處理、寫進手冊（2026-10-10）。「預算」是每頁 JavaScript 大小的上限，建置時自動量、超過就不能上線（第二十六輪加入）；智慧問答頁當時 319 KB、上限 320 KB。

- **建置時壓縮**：`scripts/lib/minify.mjs` 用 esbuild 逐檔壓縮 `dist/assets/js`（去註解與空白、縮短變數名，中文與規則不動），另出 `.js.map` 供除錯；原始碼與註解留在 repo。`MINIFY=off` 可關。
- **`core.js` 拆成五檔**：`rules.js`（意圖與拒答規則、查無門檻——治理人員最常審的一份）、`text.js`（個資遮蔽、斷詞、數字）、`lexicon.js`（跨語言、口語改寫、詞典邊界）、`structured.js`（疫苗時程、旅遊、通報時限）、`core.js` 只留 `createEngine`。純搬移，`core.js` 照舊 re-export，呼叫端不改。
- **LLM 模式用到才載入**：民眾開答案頁不再下載提示詞與 API 呼叫的程式（`llm.js`），只載入 1 KB 的 `llm-key.js`。
- **結果**：智慧問答頁 319 → 208 KB（gzip 約 113 → 85 KB），一般頁最大 87 → 59 KB，後台最大 302 → 212 KB；引擎頁預算 320 → 240 KB。評估集 230 題、全部測試照舊通過。
- **文件**：同事版說明 [docs/guide-staff.md](docs/guide-staff.md) §38（預算是什麼、超過了怎麼辦、為什麼還不能降到 120 KB）；契約 ARCHITECTURE 第 40 章；決策紀錄 §27。

> 限制：還不能降到一般頁的 120 KB——剩下的是規則表與七語文案，要再降得依語言拆檔或把引擎搬到伺服器端（ARCHITECTURE 40.4）。`createEngine` 內部（檢索、選句）尚未拆開（40.5）。

## 第三十三輪：不同組室說法不一致、舊新聞稿過時——自動找出來交給權責單位判定

Yulun 問（2026-10-10）：資料治理還沒辦法很全面，不同組室可能上架類似答案，新聞稿也有新舊不同的政策建議，要怎麼確保使用者拿到最正確的資訊？原本的版本鏈、`basedOn`、反向稽核只管得到「有宣告關係」的內容，這一輪補沒宣告的那塊。(1) **建置時自動比對**：在同一種病或疫苗的範圍內，把智慧問答會用到的約 3,500 句兩兩比對，字面相似但同單位數字不同（留觀 15 分鐘 vs 30 分鐘）就開待辦給兩邊權責單位；程式不判定誰對，判定寫進 `content/governance/consistency.json`，確認錯的那句立刻停止被智慧問答引用。目前找到 2 組待判定。(2) **未判定時誠實揭露**：答案把較可信的排前面（正本 > 疾病頁 > Q&A > 新聞稿 > 影音，較新且對方之後沒再審閱者優先），並加註「站內兩處說法不同，已通知權責單位確認」。(3) **舊新聞稿是歷史資料**：超過 12 個月的新聞稿與通函頁首加註「當時的資訊」、答案降權、來源卡標發布日、全文搜尋標「歷史資料」並可勾「只看現行內容」；不刪、不退白名單。(4) **LLM 模式守同樣規則**：片段帶日期與是否歷史，告訴模型哪些數字不一致、只能用哪份，後檢刪掉用錯數字的句子。手冊新增 §36（第三十二輪的分析建議，同事版）與 §37（說法不一致 SOP）；契約 ARCHITECTURE §39，決策紀錄 §26；評估集新增 `conflict` 類 3 題，測試 `tests/round33-consistency.test.mjs`。

## 第三十二輪：智慧問答與全文搜尋的技術比較、加上 LLM API 要怎麼搭配（只有設計）

Yulun 問：「智慧問答和全文搜尋使用的技術請整理比較；假如加上 LLM 的 API，要怎麼搭配目前的技術？還需要做 RAG 嗎？」（2026-10-10）。整理在 [docs/ask-search-llm.md](docs/ask-search-llm.md)：智慧問答是自己寫的中文 bigram＋詞典＋BM25 檢索引擎，在瀏覽器裡挑出官方原句並附出處，不夠相關就「查無」；全文搜尋是 Pagefind 建置時產生的靜態倒排索引，列出提到某詞的頁面並可篩選。兩者都不需要伺服器、模型或金鑰。**本站的 LLM 模式（同事示範用 BYOK）已經是一條完整的 RAG**：先用抽取式引擎檢索、把片段放進提示詞、要模型逐句標出處、再用程式後檢、全刪就退回抽取式——所以不必另外「做 RAG」，該決定的是正式站把呼叫搬到機關後端代理（金鑰在伺服器、快取、限流、稽核），以及向量檢索要不要加。建議：先做離線用途（LLM 當評估裁判、用「查無」問句批次產同義詞對照後人審進詞彙主檔），向量檢索等透明報告的指標支持再以「BM25 候選＋向量重排」的混合式加入，`/search/` 不接 LLM。契約預留在 ARCHITECTURE §38，決策理由在決策紀錄 §25。本輪沒有改程式。

## 第三十一輪：智慧問答「性病」答成 A 型肝炎——用站上的詞典當中文詞界

Yulun 在專業模式問「性病」，答案是急性病毒性 A 型肝炎（2026-10-10）。原因是檢索把中文切成兩字一組的片段，而「急**性病**毒性A型肝炎」剛好含「性病」兩字；同一個毛病讓「性傳染病」打中「慢**性傳染病**組」的職缺。修法不是加一條例外，而是把站上已有的疾病名、別名、詞彙主檔、疫苗名、單位名合成一份詞典：**已知名詞只躲在另一個「指不同東西」的更長名詞裡時，不算出現**。索引、檢索、同義詞展開、相關度門檻四處共用這條規則；詞彙主檔補上「性傳染病」（別名性病、STI、STD）與「慢性病」。之後再遇到類似誤答，同事在詞彙主檔加一筆即可，不用改程式。契約與原因在 ARCHITECTURE §37，決策理由在決策紀錄 §24，同事 SOP 在手冊 §35；評估集新增 `boundary` 類 8 題。

## 第三十輪：個資不進 Git（Issue #55）、寫入閘道讓同事不碰 Git（Issue #28）

Yulun 的決定：#55 完全同意；#28 正式站的版本庫放機關自架的 GitLab，由「寫入閘道」把寫進哪一套 Git 抽象掉，而且**沒用過 Git 的同事不必學 Git**。機關同時有 Windows AD 與 Google Workspace（每位同事都有公司 Gmail），所以登入也做了 Google 這條路。契約在 ARCHITECTURE §35–36，同事 SOP 在手冊 §33–34，決策理由在決策紀錄 §22–23（§18 開頭加了「已決定」的更新），部署與資訊室待答事項在 deploy.md §13–14。

- **甄選結果只公布報名編號**：錄取／備取名單不再有遮罩姓名，只剩 `candidateNo`；`result.unpublishAt` 必填（預設公布後 3 個月，或最後一位備取有效期限的隔天，介於 30 天到 12 個月），到期後頁面自動改成「已下架」說明；也可以只放 `result.externalUrl` 連到人事系統。**為什麼**：遮罩姓名加上職缺與日期仍可能認出人，而 Git 會永久保存每個版本，放進去就收不回來。
- **全庫個資掃描**：`npm run pii` 掃內容、快照與附件中的身分證／居留證號（含檢查碼）、手機、個人信箱、名單語境姓名；公開的機關號碼列在 `content/governance/pii-allowlist.json`（每筆寫理由）。建置時全掃，內容 PR 只掃改到的檔，在檢核表多一列「個資掃描」。目前 361 個檔零命中。
- **表單送到機關自己的系統**：報名、署長信箱、電子報訂閱的送出位址集中在 `site.config.mjs` 的 `forms`，可用 `FORM_*` 環境變數改成內網人事或陳情系統；CSP 的 `connect-src`、`form-action` 自動跟著放行。署長信箱沿用既有人民陳情系統。
- **寫入閘道（`scripts/lib/gateway/`，`npm run dev` 時自動啟動）**：後台 `/admin/publish/` 與 `/admin/review/` 偵測到閘道就切成「儲存草稿／送審／退回（必填意見）／核准上線」按鈕，背後對應分支、合併請求與合併；畫面上沒有任何 Git 字眼，審核人看到的是逐欄位的白話差異與沙箱預覽。四眼原則（改過這筆的人不能核准）、車道規則沿用 `lanes.json`，第一級內容加會 AI推動辦公室（OASIS）。送出前用建置同一份檢核程式驗證，錯誤以欄位白話回報。通知（退回、核准）先寫到 `.local/outbox`。原型的 Git 是本機 bare repo（`.local/gateway-repo/`）；正式站換成 GitLab 供應者（REST v4、服務帳號），合併提交帶 `Edited-by:`／`Approved-by:`，稽核檔為只能附加的雜湊鏈。GitHub Pages 上沒有閘道，後台照舊是瀏覽器示範。
- **三條登入路**：Google Workspace（OIDC＋PKCE，檢查 `hd` 與 `email_verified`，群組從 Admin SDK 或對照檔取得）、IIS Windows 驗證反向代理（傳使用者名稱的標頭）、通用 OIDC（AD FS、Entra ID 或 Keycloak）。**建議試行先用 Google**：不用等資訊室確認 AD FS／Entra ID，每位同事已有帳號；正式站若資安政策不允許雲端身分來源，改用自架 Keycloak 同時接 AD 與 Google。沒有新增任何相依套件，JWT 與簽章都用 Node 內建 `crypto`。
- **順手修**：評估集在 CI 固定日期 2026-10-01 時，把 2026-10-10 才生效的核心教材題目誤判為失敗；現在尚未生效的必要內容視同未建置，該題略過（214/214；今天 219/219）。
- **待權責單位**：人事室（下架期限、有無外部結果頁、保存年限）、秘書室（陳情系統網址）、公關室（寄信服務）、法務（告知文字）、資訊室（deploy.md §14.8 的 7 題：AD FS／Entra ID、能否自架 Keycloak、Google Workspace 有無 GCDS 同步與強制兩步驟驗證、閘道主機網段、GitLab 版本與服務帳號、通知管道、稽核日誌）。

> 限制：(1) 閘道目前核准後立即合併，GitLab 若開「Pipelines must succeed」需改成等 CI 通過再合併；(2) IIS 路線只拿得到使用者名稱，群組要再加一層中介或 LDAP 查詢；(3) `content-pr.yml` 還沒移植成 `.gitlab-ci.yml`；(4) 附件尚未經閘道上傳；(5) 第三十輪以前 Git 歷史裡的遮罩姓名沒有清除，要不要改寫歷史由資訊室與個資窗口評估。

## 第二十九輪：《疫情報導》像 MMWR 一樣讀全文、文章一篇一篇上架

同事提了兩件事：疫情報導能不能像美國 MMWR 直接看全文 HTML、也能下載 PDF；還有文章上架太麻煩。設計說明與來源在 [docs/bulletin.md](docs/bulletin.md)，契約在 ARCHITECTURE §34，同事 SOP 在手冊 §32，決策理由在決策紀錄 §21。

- **文章成為內容單位**：新型別 `article`（`content/articles/`），網址 `/publications/{卷期}/{篇次}/`。文章頁仿 MMWR：卷期與日期、作者與單位（通訊作者標＊）、摘要框、「重點」三句（已知／本文新增／對防疫實務的意義）、正文攤開、圖表就地編號（表格是 HTML 表格）、參考文獻、中英引用格式各一鍵複製、上一篇下一篇、右側黏住的目錄。按鈕：下載本篇 PDF（沒有就本期 PDF）、列印／另存 PDF（列印樣式就是乾淨的文章版面）、機讀版 .md。
- **卷期頁變成「本期目錄」**：每篇的篇次、類型、頁碼、篇名、作者、摘要一句、全文與 PDF 鈕；舊式只有書目清單的篇目照舊列出標「僅書目」，兩種模型並存。目錄在建置時由 `issueId` 相同的文章算出來，不用再手改卷期的 `articles[]`。
- **上架後台 `/admin/bulletin/edit/`**：一篇一次。選卷期（或建新的一期）、把整份稿件貼進來「自動切段」（認得摘要／前言／方法／結果／討論／結論／參考文獻與「圖 1」「表 1」），核對作者與頁碼，右側即時預覽文章頁與本期目錄、點預覽跳欄位；檢核（卷期存在、篇次不重複、頁碼不重疊、必填欄位）與 CI 同一份程式，全綠才能產生上架包（JSON＋新卷期 JSON＋單篇 PDF）。前台頁尾「同事修改這頁」直接開回表單。
- **全站接上**：智慧查詢（摘要、重點、每段、每個圖表各一塊，引用到 `#s-{key}`）、Pagefind、`/v1/articles.json`（含引用格式）、出版品 RSS、sitemap、JSON-LD `ScholarlyArticle`、白名單政策與車道政策各加 `article`。
- **示範內容**：3 篇全文（42(2) 第 1 篇篇名與出刊日可對到官網列表的搜尋摘要，內文為示範重寫；42(13) 兩篇為虛構），全部 `verification: pending`；42(13) 第 3 篇故意留成「僅書目」。ISSN、PDF、真實篇目待出版單位補（bulletin.md §6）。
- **為什麼這樣比較好**：(1) 讀者與搜尋引擎能到「某篇的某一段」，PDF 變成另存而非唯一入口；(2) 文章有自己的治理欄位，可以逐篇複核、逐篇標待確認、逐篇進白名單；(3) 承辦人只維護一個檔、不再手抄篇目與頁碼，錯誤由機器擋；(4) 舊資料不必一次搬完。

## 第二十八輪：電子報訂閱、Pagefind 全文搜尋、抗蛇毒血清、傳染病核心教材（Issue #38）

Yulun 對 #38 的決定：電子報先 RSS＋LINE，也做 Email 訂閱（接模擬後端）；進階搜尋在答案頁之外導入 Pagefind；抗蛇毒血清要實做；核心教材挑幾個疾病示範匯入。四項由四位 worker 平行做，再整合成一個 PR。細節見 ARCHITECTURE §30–33、同事手冊 §28–31、決策紀錄 §19–20、deploy.md §11–12。

- **`/subscribe/` 訂閱與通知（七語）**：列出全部 RSS（從 feeds 產生器讀回，不會跟實際 feed 不一致）、LINE 官方帳號「疾管家」（ID 取自公開報導，頁面標「待確認」）、Email 訂閱。Email 走「可換的後端介面」：GitHub Pages 上是瀏覽器模擬（資料只在本機、不寄出）；`npm run dev` 時改用 `scripts/serve.mjs` 的 HTTP 模擬後端，雙重確認、退訂、管理連結都會把信寫成 `.local/outbox/*.eml`（含 RFC 8058 一鍵退訂標頭），資訊室可以直接看到正式寄信服務要寄的內容。`scripts/newsletter-digest.mjs` 從同一份 feed 資料產每週摘要。**為什麼這樣做**：寄信服務還沒選定，但介面、信件格式與驗收清單先定下來，日後只換「寄出去」那一層。
- **`/search/` 全文搜尋（Pagefind）**：建置後自動建索引（約 2300 頁、七語，約 17 秒）；可依類型、對象、權責單位、年份篩選與依日期排序；`/ask/` 的答案、查無、暫停三種狀態都有「用全文搜尋找」連結。中文斷詞是重點：Pagefind 內建分詞對「登革熱」只找回 7% 的頁，改成索引端在中文字間補空白、查詢端轉成精確片語後，召回與精準都到 100%。CSP 只多開 `'wasm-unsafe-eval'`（Pagefind 用 WebAssembly），沒有開 `'unsafe-eval'`。
- **抗蛇毒血清（一級緊急就醫內容）**：`/topics/antivenom/`（五要五不、蛇種與血清對照、哪裡有血清、專業版）＋4 則問答；舊網址轉址。新增 `verification` 欄位：`pending` 時頁面與答案卡都標「內容待權責單位確認」，並自動產生 14 天內要處理的待辦。所有事實附來源網址（衛福部新聞稿等搜尋摘錄），查不到出處的（劑量、醫院名單、毒藥物諮詢電話）一律不寫。評估集新增 AV001–AV005，安全題禁止出現「要冰敷」「綁止血帶」之類錯誤處置。
- **傳染病核心教材（登革熱、麻疹示範）**：`document` 新增 `docType: curriculum`（學習目標、章節計畫、版次），在疾病頁專業區、`/pro/`、新頁 `/pro/curriculum/` 出現；每章是答案引擎可引用的段落。取不到 PDF 正本，所以內容是「有出處的句子重建」：每句註明來源，沒出處的寫「（待補）」，頁面標「示範匯入，不是教材原文」；正本到手時同 family 轉檔並刪掉重建版。舊站匯入第十二批示範（`content/migration/core-curriculum.json`），5 頁 5 份草稿 0 錯誤。
- **順手修**：詞彙頁 `glossary.js` 還在 import 第二十六輪已不上線的完整 `i18n.js`，整支腳本載入失敗、篩選無效；改用 `i18n.runtime.js`，並加測試禁止瀏覽器端再 import 完整檔。答案引擎的 `process.env` 在瀏覽器會丟錯，也一併修正。
- **待權責單位**：LINE ID 核對（公關室）；寄信服務選型與 SPF／DKIM／DMARC（資訊室）；抗蛇毒血清 8 項待確認（檢驗及疫苗研製中心，見手冊 §30.4）；核心教材兩份 PDF 正本與其他疾病清單（急性傳染病組）。另有一個政策問題：「待確認」的一級內容目前仍讓 AI 引用（否則問蛇咬會查無），若要求確認後才可引用，改一行即可（ARCHITECTURE §32.2）。

## 第二十七輪：Dependabot 升版 PR 整併、合併順序

第二十三輪加了 Dependabot 之後，第一次跑就開了 6 個升版 PR（5 個 GitHub Actions、1 個 `marked`），其中幾個彼此衝突。這一輪把它們合成一個提交直接進 `main`，並改設定讓以後不再發生。

- **六個升版一次驗完**：`actions/checkout` 7.0.1、`setup-node` 7.1.0、`configure-pages` 6.0.0、`upload-pages-artifact` 5.0.0、`deploy-pages` 5.0.1、`marked` 18.1.0。建置前後逐檔比對 `dist/`：除了時間戳，只有連結網址裡的 `&` 改輸出為 `&amp;`（較正確的 HTML）與空白行，畫面不變；526 項測試、`--check`、lint、typecheck 全過。
- **為什麼會衝突**：`checkout` 與 `setup-node` 在 workflow 裡是相鄰兩行，Dependabot 一個 action 開一個 PR，合了一個，另一個就衝突。`.github/dependabot.yml` 加 `groups`：同週的 action 升版合成一個 PR；npm 的 minor／patch 合成一個，major 仍各自一個（好單獨驗證、單獨退回）。
- **為什麼升版 PR 會紅燈**：`tests/lanes.test.mjs` 寫死了 action 的 SHA，所以升 `checkout`、`setup-node`、`deploy-pages` 的 PR 要同時改這個測試檔的 SHA。做法見 `docs/deploy.md` §9.1。
- **`upload-pages-artifact` v4 起不打包點開頭的檔案**：`dist/.nojekyll` 不會上傳。用 Actions 部署本來就不跑 Jekyll，不受影響；但之後若要放 `/.well-known/`（例如 `security.txt`），要另外處理。

## 第二十六輪：介面字串依語言拆檔、JS 預算、Lint／型別檢查、CMS 路線決策紀錄

回應三個外部審查意見（詳見 [ARCHITECTURE.md 第 29 章](ARCHITECTURE.md)）：

- **#34 效能**：七語介面字串原本整包（291 KB）上線、每頁都載入。現在建置時依語言拆成 `assets/js/i18n.<lang>.js`（約 4–5 KB，只含瀏覽器會用到的字串，fallback 已預先解析），瀏覽器端改用小的 `i18n.runtime.js`；Node 端模板與測試的 `t()` 不變。建置新增「每頁 JS 預算」（公開頁 120 KB，含答案引擎的頁 320 KB，可用 `JS_BUDGET_KB` 調整），超過即失敗。為什麼：行動網路與舊手機上，多載 290 KB 不會被內容審查看到，卻是使用者每次都付的成本。
- **#42 工程品質**：加入 ESLint（`npm run lint`）、Prettier 設定（只強制新檔）、型別檢查試點（`npm run typecheck`，只含 `lanes.mjs`、`validate.mjs`），並接進 CI（`content-pr.yml` 的 Lint 步驟與 PR 留言表、`pages.yml`）。大檔（`answer/core.js` 2193 行、`governance.mjs` 1475 行）的拆分只寫成路線圖，沒有動。為什麼：先用最小成本擋住會出錯的寫法，而不是一次大改。
- **#28 CMS 路線**：在 [docs/architecture-decisions.md 第 18 節](docs/architecture-decisions.md) 比較自建後台、Keystatic、TinaCMS 三案，建議以 Keystatic 對 `faq` 型別做兩週試點，內容格式維持 JSON（長文維持 JSON 內的 Markdown 欄位）。**最後選擇待長官決定**，issue 保持開啟。

## 第二十五輪：智慧查詢「查無」門檻、新聞稿相對日期、制度性頁面、詞彙頁

外部審查報告（Issue #25、#27、#37、#38、#40）逐項查證後的修正。契約見 [ARCHITECTURE.md](ARCHITECTURE.md) 第 28 節，決策理由見 [docs/architecture-decisions.md](docs/architecture-decisions.md) 第 17 項，給承辦人的做法見 [docs/guide-staff.md](docs/guide-staff.md) 第 26 節。

- **智慧查詢會說「站內查無」**：以前問「抗蛇毒血清」「量子電腦是什麼」，只因為某個雙字片段撞到（毒血、是什麼）就拿登革熱或病媒蚊的句子充數。現在檢索後先算相關度（問句主題詞被前三片段涵蓋的比例、BM25 絕對分數、命中詞是否只是泛用詞），不夠就拒答為新的 `no-match`（「站內查無直接答案」，附 1922、傳染病索引、網站導覽）；問採購或職缺但沒有任何標案或職缺提到主題詞（例：透析膜）也一樣。結果多了 `relevance`（0–1）；介於拒答線與 0.6 之間時，答案頁顯示「與你的問題相關程度較低」，不再把「僅引用官方內容」當成信心宣稱。查無或依據不足時，答案頁仍附「相關頁面」關鍵字結果。評估集新增「站內沒有的主題」`nomatch` 類別 5 題（共 208 題，全數通過）。
- **新聞稿不准只寫「今（21）日」**：標題、摘要、首段出現今日、今年、上週等相對日期，同一句必須有絕對日期。新聞與通函是警告，澄清稿（第一級）是建置錯誤。9 則既有新聞稿已改寫；答案單元遇到仍含相對日期的句子，前面加「〔YYYY-MM-DD 發布〕」。`publishedAt` 可填日期或帶時區的時間；JSON-LD 的 `datePublished`／`dateModified` 與 RSS `pubDate` 由 `scripts/lib/dates.mjs` 統一補成台灣時間 `+08:00`，不必改寫既有內容檔。
- **隱私權政策與原型現況對齊**：頁首註明「以下為正式站規劃；原型未啟用網站分析工具，問答紀錄只存在你的瀏覽器」；GA 改以 GA4（不記錄 IP）說明；12 個月去識別保存標為正式站規劃；進階 AI 模式（自備金鑰）註明為限內部人員的示範、金鑰只存在該次瀏覽器工作階段。
- **四個制度性頁面**：`/policy/legal/`（法令規章，連全國法規資料庫）、`/policy/foia/`（政府資訊公開法第 7 條九項對照，未建置者標「待建置」與權責單位）、`/policy/security/`（資訊安全政策，示意稿待資訊室確認）、`/policy/copyright/`（著作權聲明、OGDL 1.0、引用方式）。頁尾「關於與政策」欄與網站導覽都有連結；移轉清單新增 `institutional.json`（對到現行官網兩個欄目）與 `legacy-services.json`（電子報、抗蛇毒血清、傳染病核心教材、進階搜尋）。
- **公開詞彙頁 `/glossary/`**：詞彙主檔的公開版，依英文字母分組，中文／English／說明／別名／舊稱；有 JavaScript 時多一個即時篩選框，沒有就是完整清單。頁尾與網站導覽有連結。
- 沒做、留給權責單位決定的事見 ARCHITECTURE.md 28.7。

## 第二十四輪：無障礙修正與 CI 檢測閘門

起因：外部稽核者用 axe 掃過全站，開了 #29～#33、#39。這一輪把「真的有問題」的全修了，並讓之後的 PR 不能再退步。

- **目標標準**：數位發展部「網站無障礙規範」2026-05-29 修正、2026-11-30 施行，新增 WCAG 2.2 項目（例如 2.5.8 目標尺寸 24×24 px）。本站目標改為「新版網站無障礙規範 AA（對應 WCAG 2.2 AA）」。基準、2.2 新增準則、誠實的自我評量表見 [docs/a11y.md](docs/a11y.md)。
- **修正**：身分切換改兩個連結＋`aria-current`（#31，每頁 critical）；輪播圓點點擊區 24px、/data/ 端點連結 24px（#32）；世界地圖 svg `role="group"`、兩個搜尋表單各有名稱、`pf-pills` 的 `role` 移到外層 div、可捲動區塊可用鍵盤聚焦、/diseases/ 與 /faq/ 標題層級、工具列放進 nav、後台 320px 不再橫向捲動（#39）。
- **手機語言選單**（#33）：手機橫向捲動的語言列換成「🌐 語言／Language」`<details>` 按鈕，七種語言各用自己的語言；「選單」面板底部也有。不做依 Accept-Language 的自動提示（理由見 docs/a11y.md 第 6 節）。
- **CI 閘門**（#30）：`npm run a11y`（`scripts/a11y.mjs`）用 Playwright＋axe-core 掃 15 個代表頁 × 桌機／手機 320px，serious／critical 失敗；`content-pr.yml` 新增步驟，PR 留言多一列「無障礙檢測（axe）」，且列入能否合併的條件。
- 測試：`tests/round24-a11y.test.mjs`（結構斷言，不需瀏覽器）。契約 ARCHITECTURE §27；同事 SOP 見 [docs/guide-staff.md](docs/guide-staff.md) 第 25 節；決策理由 [docs/architecture-decisions.md](docs/architecture-decisions.md) 第 16 節。

> 限制：axe 只抓得到一部分問題，通過不等於合規；2.4.11、3.3.7 與螢幕閱讀器實測仍待人工稽核（列在 docs/a11y.md 第 7 節）。

## 第二十三輪：資安優先——原型不給索引、安全標頭基準、快車道看「誰」送、BYOK 收斂、Actions 固定版本

起因：Yulun 請 grokbot 檢視網站並開了 19 個 issues，要求標 `security` 的先處理。這輪處理 #24、#26、#35、#36、#41 五個資安項目；其餘分三個 PR（無障礙、內容與智慧查詢、效能與架構）。

- **原型不給搜尋引擎與 AI 爬蟲索引（#24）**：新增站台模式 `SITE_MODE`（預設 `prototype`）。原型模式下每頁 `<meta name="robots" content="noindex, nofollow">`、`robots.txt` 全擋、每頁頂端一條不可關閉的「非官方原型」橫幅（七語）連到正式官網。AI 政策版 robots（附錄 H 的三類爬蟲）改輸出成 `robots.production.txt` 供對照；正式站以 `SITE_MODE=production` 建置就回到原設計。為什麼：原型用「衛生福利部疾病管制署」名義公開，又有示意的疫情數字，被搜尋或被 AI 引用都會造成誤導。
- **HTTP 安全標頭基準（#35）**：建置多輸出 `dist/headers/`（`headers.json`、`nginx.conf`、`web.config.headers.xml`、`_headers`、`README.md`）。CSP 的 `script-src` 用**建置時掃描 dist 所有會執行的 inline script 算出的 sha256 雜湊**，不用 `'unsafe-inline'`；`frame-src` 只放疫苗地圖與 YouTube、`frame-ancestors 'self'`、`object-src 'none'`；另有 HSTS、`nosniff`、`Referrer-Policy`、`Permissions-Policy`。為什麼由建置產生：雜湊只有建置端知道，手抄一定會漏；資訊室部署時直接 include 即可（[docs/deploy.md](docs/deploy.md) §10）。
- **快車道／緊急發布要看「誰」送的（#26）**：`lanes.json` 的自動合併車道新增 `allowedAuthors`（帳號或 `team:<org>/<slug>`），`urgent` 另受 `rules.urgentAllowedAuthors` 限制；CI 把 PR 作者傳給 `scripts/lane.mjs --author=`，不在名單 ⇒ 自動降為一般車道（要 1 位核准），PR 留言多一列「作者授權」說明理由。`validateLanes` 會擋掉沒有名單的自動合併車道。為什麼：原本只看型別，等於把發布權交給所有有寫入權限的人。
- **BYOK 收斂（#36）**：金鑰從 `localStorage` 改到 **`sessionStorage`**（關閉分頁即清除；載入時順手清掉舊的 localStorage 金鑰），金鑰欄位**只在這台瀏覽器有未過期後台工作階段時出現**（一般讀者看不到），模型名稱改由頁面 data 屬性從 `site.config.mjs` 帶入，不再寫死在程式。為什麼：GitHub Pages 專案站同帳號下所有專案共用同一 origin 的 localStorage；政府網站要民眾貼第三方金鑰也容易被仿冒詐騙。正式站不提供民眾端 BYOK（決策紀錄 §15）。
- **GitHub Actions 固定 commit SHA、權限下放到 job（#41）**：五個第三方 action 全部釘到 40 字元 SHA 並註解版本；工作流程層級只剩 `contents: read`，寫入權限搬到真正需要的 job；新增 `.github/dependabot.yml` 每週升版。為什麼：CI 有權合併並部署官網，是供應鏈攻擊的高價值目標；可移動 tag 被改就等於別人在你的 CI 跑程式。
- 文件：[docs/deploy.md](docs/deploy.md) §10 安全標頭基準、[docs/guide-staff.md](docs/guide-staff.md) §24（快車道誰能用、原型橫幅、同事示範 LLM 怎麼開）、[docs/architecture-decisions.md](docs/architecture-decisions.md) §15、[docs/publishing-lanes.md](docs/publishing-lanes.md) §3／§8、ARCHITECTURE §26。測試 `tests/round23-security.test.mjs`。

> 限制：(1) GitHub Pages 無法送自訂標頭，`dist/headers/` 要到正式環境才生效；(2) 名單目前只有 repo 擁有者一人（示範），正式環境改填值班帳號與 team；(3) 新聞稿、澄清稿仍是 0 核准自動合併——grokbot 建議至少 1 位公關室核准，這是流程決策，留給 Yulun 與公關室定（見 #26 回覆）。

## 第二十二輪：借 TinaCMS 的後台設計——邊打邊看、點預覽跳欄位

起因：Yulun 問「TinaCMS 聽說後台管理介面不錯，研究看看有沒有可以參考設計的地方帶進來」。TinaCMS 跟本原型一樣是 **Git 當正本**的 CMS（內容是 repo 裡的 Markdown／JSON，存檔就是 commit），它最被稱讚的不是功能多，而是「編輯時看得到頁面」：表單在旁邊、頁面在中間、點頁面上的區塊就跳到對應欄位。這輪把這些**設計**搬進既有後台，**沒有**把 TinaCMS 裝進來（理由見 [docs/architecture-decisions.md](docs/architecture-decisions.md) 第 14 節）。

- **右側即時頁面預覽**（`/admin/publish/`）：右欄多了「頁面預覽」頁籤，左邊一邊打、右邊長出上線後的頁面（麵包屑、車道、標題、權責單位、內文、附件、依據正本、提供語言、發布時間、ID），桌機上黏在畫面上不會捲走。**點預覽的任一區塊就跳到左側對應欄位**（摺疊的群組會自動打開、欄位閃一下）；反過來游標在哪個欄位，預覽對應區塊亮起。送出預處理後自動切到「預處理結果」。
- **結果過期提示**：預處理後又改了標題或內文，「預處理結果」頁籤標「需重跑」、結果頁頂端出現黃框與「重新送出預處理」。以前改了也不知道結果已經是舊的。
- **欄位群組摺疊**：「提供語言」「發布時間」收成一列，列上就寫目前值（七語／合併後立即上線／排程 …）；有問題（取消語言沒寫理由、排程時間早於現在）會自動展開並標紅。表單從一路攤開的 30 多個欄位變成先看重點。
- **黏住的動作列**：「送出預處理／儲存草稿」永遠在表單底部看得到，右側一顆燈顯示「有變更，自動儲存中…／草稿已存在這台電腦 · 16:47」；Ctrl+S（Mac ⌘S）＝儲存草稿。
- **前台「編輯這頁」浮動按鈕**：登入過後台的同事瀏覽公開頁時，右下角出現「✎ 編輯這頁」（連到既有的 `/admin/publish/?edit={id}`）；沒登入的讀者完全看不到。同事不必再翻到頁尾找「同事修改這頁」。
- 文件：[docs/guide-staff.md](docs/guide-staff.md) 2.11、[docs/architecture-decisions.md](docs/architecture-decisions.md) 第 14 節（為什麼借設計不裝套件）、ARCHITECTURE §25。測試 `tests/round22-ui.test.mjs`。

  ![右側即時頁面預覽：點區塊跳欄位](docs/screenshots/admin-tina-preview.png)
  ![預處理結果過期提示](docs/screenshots/admin-tina-stale.png)

> 限制：預覽是「示意版面」，用後台的樣式畫出同樣的資訊結構，不是跑真正的頁面模板（那要把 Node 端模板搬到瀏覽器）；正式長相以 PR 預覽網址為準。沒有做 TinaCMS 的「在真實頁面上直接打字」，因為本原型的正本是 JSON 欄位加 Markdown，表單才是改欄位的地方。
## 第二十一輪：長文件分章摺疊閱讀版面

起因：Yulun 回饋轉好的《登革熱/屈公病防治工作指引》文件頁「超級長，也不好看」。原本 45 段一路攤開（約 59,000 像素），目錄是 45 行重複章名的長標題，手機上是 45 顆按鈕。這輪

- **分章摺疊**（`src/templates/public/_longdoc.mjs`）：頂端章節卡（每章頁碼範圍、節數）；每章大標題下，每節是預設收合的一列（短標題＋頁碼）；章導言與前言攤開；一章分兩病時加「登革熱／屈公病」小標；表單、地圖附件標「表單・看 PDF」。頁面高度降到約 6,600 像素。
- **好讀**：「壹、一、（一）1.（1）」依層級縮排、短標題加粗；「第 N 頁」縮成右側小標籤；行長限制在約 42 字。
- **目錄**：桌機右側「章／節」兩層、限高、黏在畫面上並標示目前這一節；手機改用頂端章節卡。
- **引用不斷**：段落 `#s-{key}`、頁碼 `#page-N` 錨點都沒變；從智慧查詢引用連過來會自動打開那一節。全部展開／收合、列印前自動展開。
- 只套用在 PDF 轉來（有頁碼範圍）或 12 段以上的文件，其他文件版面不變。設計理由見 [docs/pdf-ingest.md](docs/pdf-ingest.md) 第 8 節；契約 ARCHITECTURE §24。

  ![長文件版面（桌機）](docs/screenshots/longdoc-desktop.png) ![從引用連到第 22 頁（手機）](docs/screenshots/longdoc-mobile.png)

## 第二十輪：真的登革熱/屈公病指引取代虛構版本鏈；圖片與影片怎麼讓智慧查詢找得到

起因：Yulun 決定以真的 2026 年 2 月版指引取代原型虛構的「第 15～17 版」，並問圖片與影片（通常先上 YouTube 再貼連結）要怎麼做智慧查詢才找得到。這輪

- **取代虛構版本鏈**：真指引改用原家族 id（`doc.guidance-dengue.2026-02`，family `doc.guidance-dengue`），所以疾病頁、Q&A、影音、社區指引寫的家族參照自動指到它；刪除虛構第 15～17 版與宣布第 16、17 版的兩則通函；社區防治指引的群聚定義改引真指引（150 公尺、14／12 天），Q&A 刪掉虛構的「14 日內每週追蹤」；影音依據版本標示、移轉清單目標、評估集版本題（V010、V011、PR009）改成真指引。評估集 203 題全過、版本題 19/19。
- **歷史批次保持可重現**：被移除的檔案與當時的移轉清單放 `data/legacy-export/_retired/`，模擬匯出與批次測試讀「現行內容＋_retired」組回 2026-10-03 的樣子，已提交的匯入紀錄不必重跑。理由見 [docs/legacy-import.md](docs/legacy-import.md) 10.12。
- **圖片與影片**：手冊新增第 23 節——智慧查詢只讀文字：影片要在官網建影音內容並填逐字稿（帶時間標記，答案會連到那一秒），可用 YouTube 自動字幕整理後校對；承載資訊的圖（海報、懶人包、圖表）要有人確認過的純文字版，放在內文或出版品摘要，alt 只寫重點，圖表數字另給資料檔。

> 限制：真指引仍是機器轉出、未校對（不進 AI 白名單），PDF 原檔、生效日與紅字異動待補；評估集的登革熱版本題因此只驗證「引用現行版」，不驗證異動內容。

## 第十九輪：PDF 指引讓智慧查詢查得到、引用到頁碼；AI推動辦公室＝OASIS；手冊補寫

起因：Yulun 確認「AI推動辦公室」與原型的「OASIS」是同一單位，並提供 2026 年 2 月版《登革熱/屈公病防治工作指引》（114 頁，紅字掛網版的抽出文字）問：PDF 除了上傳下載，要怎麼處理才能讓智慧查詢查到並引用？另請把建議寫進手冊，並檢查之前做完但手冊沒寫的部分。這輪

- **PDF → 機讀版**：`scripts/pdf-to-md.mjs`（PDF 或抽好的文字 → 文件 JSON）＋ `scripts/lib/pdf-text.mjs`（純函式）。依章／節／附件切段，每頁插頁碼標記 `〔p.N〕`，換行與跨頁斷句接回；表格頁與頁中數字表格換成「請看 PDF 第 N 頁」說明，表單、地圖附件與參考文獻標 `index: false`。轉換來源記在 `derivedFrom`（檔名、sha256、工具、日期、校對狀態、表格頁）。
- **引用帶頁碼**：索引對有頁碼標記的段落**每頁一塊**，網址連到文件頁 `#page-N`；專業版引用標籤加「（第 N 頁）」，來源卡多「頁碼」一列與「開啟 PDF」（知道封面目錄頁數 `pdfPageOffset` 時直接跳頁）。順帶修正文件段落網址錨點（原本 `#key`，頁面 id 是 `#s-key`）。
- **沒校對的不當真**：`derivedFrom.reviewStatus: machine` 的文件不進 AI 白名單、排序在已審內容之後、來源卡標黃色「尚未人工校對，以 PDF 為準」，並開連動待辦「PDF 機讀版待校對」（列出要轉的表格頁、紅字要填 `changes`）。
- **實際匯入**：`doc.dengue-chik-guideline.2026-02`（45 段、34 段入索引；表格 13 頁＋頁中數字表格 2 頁；表單 9、地圖 1 不入索引）。評估集新增 4 題 PDF 題（203 題全過，版本題 19/19）。
- **AI推動辦公室**：主檔 `unit.oasis` 改名「AI推動辦公室」／「Office of AI Strategy, Innovation, and Synergy (OASIS)」，刪除第十八輪暫加的 `unit.ai-office`；id 不變，所有內容與規則照舊。
- **手冊**：[docs/pdf-ingest.md](docs/pdf-ingest.md)（給承辦與資訊室：為什麼不能直接丟 PDF、五步流程、校對清單、正式環境要補什麼）；[docs/guide-staff.md](docs/guide-staff.md) 新增第 20 節（PDF SOP）、第 21 節（後台各頁用途、複核區用法、連動待辦對照表——補上先前只列名稱沒寫怎麼處理的譯文過期、資料集、失效版連結、態勢逾期等）、第 22 節（首頁 Banner 上下架）；更正 2.1 的複核四步為實作的「承辦人確認 → 公關室 → 多語 → 發布」。契約 ARCHITECTURE.md §22。

> 限制：(1) 這次只收到抽好的文字檔，沒有 PDF 原檔，所以紅字修訂處抽不出來、PDF 下載連結先放待補頁、頁碼偏移未填；(2) 原型另有一條**虛構**的示意版本鏈「登革熱／屈公病防治工作指引（第 15～17 版）」，和真的 2026 年 2 月版同名、內容不同（例如群聚定義），本輪兩者並存，是否以真文件取代待決定；(3) 生效日、權責單位為暫填，待急性傳染病組確認。

## 第十八輪：後台登入怎麼設計、權責單位點得進去

起因：同事問「假如要設計後台維護登入，要怎麼設計比較好？」以及「每頁的權責組室能不能點一下連回他們的介紹網頁？」這輪

- **後台登入**：建議**接機關 SSO（OIDC）＋雙因子，不另設帳號密碼**；單位與角色由 AD 群組帶入（`CDC-WEB-<unit>-<role>`），每個動作綁個人並留稽核。三種做法（自建帳密／機關 SSO／Git 平台帳號）的比較與為什麼選 SSO，見 [docs/admin-auth.md](docs/admin-auth.md)。原型新增 `/admin/login/`：沒登入進任何後台頁都會被導過去，選一個示範帳號（姓名遮罩）等於模擬 IdP 回傳身分；登入後右上顯示姓名、單位、角色與登出鈕。
- **角色×單位，規則只有一份**：承辦人、複核者、疫情發布、內容總編輯、治理幕僚、平台管理六種角色；複核區、疫情發布、AI 開關、評估四頁限角色，其他頁任何同事可進但只看自己單位；只有總編輯、OASIS、資訊室能切換單位視角。進不去會看到「不在你的角色權限內」並寫稽核。規則在 `src/client/admin/auth-rules.js`（純函式，瀏覽器與測試共用），登入頁的對照表、前端閘門、測試都讀同一份。
- **權責單位可點**：全站每個「權責單位」改成連結，連到新的單位介紹頁 `/about/units/{slug}/`（24 個單位、中英文、`.md` 機讀版）：簡介、主要業務、該單位在本站維護的全部內容（建置時由 `owner` 自動算）、聯絡。簡介為原型撰寫、標「尚待該單位確認」；主要業務改用處務規程的掌理事項；右側連到現行官網的「組織與職掌」與單位介紹頁（現行官網所有單位同一頁，沒有各單位獨立網址）。順帶把主檔的「整備應變組」更正為官網名稱「新興傳染病整備組」，並補上「AI 推動辦公室」（第十九輪確認它就是 OASIS，見下）。契約 ARCHITECTURE.md §21。

> 限制：原型沒有後端，登入與稽核只存在瀏覽器；正式環境由閘道回 302／403、集中式稽核。

## 第十七輪：開發者入口不再先看到「國際合作」、首頁「更多服務」去重、頁尾改成分組的 fat footer

起因：同事截圖指出三件事——開發者入口一打開是「國際合作」的進入按鈕（第六輪放的導引卡，但放在 API 說明頁首很突兀）；首頁底部有「更多服務」區塊，和頁尾的服務清單是同一組連結，看起來像重覆；以及「現在還流行 fat footer 嗎」。這輪

- **開發者入口**拿掉「國際合作」導引卡。該卡原意是給外國 API 使用者找英文入口，但放在頁首會讓人以為走錯頁；國際合作已在主選單與頁尾「關於與政策」欄，不必再在這裡擋路。
- **首頁「更多服務」區塊移除**。原本首頁最底部一塊「更多服務」卡片列 + 頁尾又一排同名連結，兩處同一組內容。改成只留頁尾一份，首頁回到「疫情 → 問答 → 熱門主題 → 新聞」的主線，少捲一屏。
- **頁尾改成四欄分組的 fat footer**：服務（出版品、申請、檢驗、通報、招募、採購、宣導…）、關於與政策（關於疾管署、國際合作、隱私、AI 聲明、無障礙、使用說明、網站導覽）、開放資料與開發者（開放資料、API、授權、AI 透明報告、後台示範）、聯絡（1922／0800-001922 防疫專線大字、署長信箱、通報專區）。平板兩欄、手機一欄堆疊。
- **為什麼 fat footer 還是對的**：政府與機構網站（gov.uk、數位發展部、各部會）至今都用分組式頁尾——它是使用者捲到底時的「第二導覽」，也是搜尋引擎與輔助科技讀站點結構的地方。過時的不是 fat footer 本身，而是「把所有連結丟成一長排」的做法；分組、每欄有標題（`<nav aria-labelledby>`）、聯絡資訊獨立一欄，才是現在的做法。首頁不再另做「更多服務」區，正是因為頁尾已經承擔這個角色。
- 多語：四個欄標題與專線說明補齊七語（`footer.group.*`、`footer.hotline.note`）。契約 ARCHITECTURE.md §20。

## 第十六輪：人才招募與採購公告終於能在後台上架、改期、取消、公布結果

起因：人才招募（job）與採購公告（tender）第七輪分成獨立型別後，`/admin/publish/` 不提供它們，`/admin/jobs/`、`/admin/tenders/` 只是唯讀總覽，承辦人要上架得手寫 JSON。這輪

- **兩個上架與異動表單** `/admin/jobs/edit/`（人事室）與 `/admin/tenders/edit/`（秘書室），照「疫情發布」的模式：表單 → 即時預覽與檢核 → 匯出 JSON → 開 PR（快車道，CI 過自動合併）。選既有職缺／標案就帶入全部欄位，四個區塊：公告內容、時程異動（延長截止、改甄試日／開標日）、取消（停止甄選、流標、廢標）、結果公告（錄取名單：正取、備取、遞補；決標：得標廠商、金額）。
- **公告異動紀錄 `amendments[]`**（兩個 schema 都加）：改日期不是改完就算，表單會追加一筆「哪天、改了什麼、一句話說明、字號」，前台詳情頁有「公告異動」區、列表卡標「有異動」，`.md` 機讀版同步。民眾與廠商看得到歷程，承辦人不必另發更正新聞稿。
- **規則只寫一份**：甄選結果個資檢核（遮罩姓名、報名編號）與階段推導從建置腳本抽到 `src/client/careers-rules.js`，後台表單在瀏覽器即時用同一份函式檢核，CI 建置也用它；表單說「可上架」就一定過得了 CI。
- 首頁疫情卡示範資料四筆統一回「標準」樣版（樣版功能保留，疫情中心要換再在表單選）。
- 文件：docs/guide-staff.md §16.10、§17.6（表單操作與「原本 → 改成 → 為什麼」）；契約 ARCHITECTURE.md §19。

## 第十五輪：「疫情發布」改名、首頁疫情卡四種樣版

- 後台「態勢發布」全站改稱**「疫情發布」**（選單、頁名、SOP、RSS 說明）；檔案與網址不變。
- 首頁「現在的疫情」卡可選**四種樣版**：標準、趨勢圖（近週趨勢線）、行動優先（建議放最大）、精簡（一行指標）。樣版是 `situation/current.json` 每筆的 `cardStyle` 欄位，疫情中心在疫情發布表單勾選、即時預覽、可並排比較，隨發布 PR 一起進版，不必改程式。契約見 ARCHITECTURE.md §2.2，操作見 docs/guide-staff.md §4。

## 第十四輪：疫苗接種時程地圖、「幾歲能打哪些公費疫苗」

起因：問答對「65 歲以上可以打哪些公費疫苗」只答到一種疫苗，因為沒有一份按年齡排好全部疫苗的資料。這輪

- **疫苗接種時程表主檔** `content/master/immunization-schedule.json`（42 筆「劑次 × 對象」，年齡一律用月、公費／條件公費／自費三分、每筆有來源與 `verified`），API `v1/immunization-schedule.json`；疫苗主檔補四合一、輪狀、Tdap、帶狀疱疹。首版全部標「待承辦人確認」。
- **互動時程地圖** `/vaccines/schedule/`：一列一疫苗、橫軸年齡分段刻度，輸入年齡高亮「現在可打／即將／已過建議年齡」，點標記看劑次、對象、來源、疫苗頁與接種點；分段頁籤；無 JS 仍有同資料表格與 `.md` 機讀版。
- **問答跨疫苗彙整**：問句有年齡或身分、沒指定單一疫苗時，由時程表篩出符合月齡的項目，一疫苗一句、每句引用該疫苗頁；行動鈕「看完整疫苗時程地圖」帶 `#age=`。評估集 VA011–VA014。
- **順帶核對出的錯誤**：肺炎鏈球菌成人公費 2026-01-15 起已改為 1 劑 PCV20／PCV21，疫苗頁與 Q&A 原本仍寫兩劑，已改；HPV 國一男生補納入年度。
- 契約見 ARCHITECTURE.md §18；承辦人維護方式見 docs/guide-staff.md §18。

## 快速開始

需求：Node.js 22.13 以上，建議用 26（repo 根目錄的 `.nvmrc`／`.node-version` 是 26，CI 也是；為什麼與怎麼升見 [docs/node-upgrade.md](docs/node-upgrade.md)。第四十八輪 #105：測試用到的 pdfjs-dist 需要 `Promise.withResolvers`，Node 20 會有一項測試失敗）。

```bash
npm ci            # 安裝依賴（只有 ajv、ajv-formats、marked）
npm run build     # 建置到 dist/
npm run dev       # 建置並啟動預覽 http://localhost:4173/new_cdc_prototype/
```

其他：`npm test`（治理規則測試）、`npm run check`（只驗證不輸出）、`npm run eval`（跑評估集）、`npm run fetch`（抓官方資料快照）。想用根路徑預覽：`BASE_PATH='' npm run build && node scripts/serve.mjs`。

詳見 [docs/deploy.md](docs/deploy.md)。

## 三種使用者入口

| 你是 | 從這裡開始 | 說明文件 |
| --- | --- | --- |
| 民眾 | [首頁](https://ancientsky.github.io/new_cdc_prototype/)：一句話提問、現在的疫情、六個任務、謠言查證 | [docs/guide-public.md](docs/guide-public.md) |
| 醫師、護理、感染管制、檢驗、地方衛生單位 | [專業人員專區](https://ancientsky.github.io/new_cdc_prototype/pro/)（或網址加 `?view=pro`）：版本異動對照、訂閱、專業問答、常用作業 | [docs/guide-professional.md](docs/guide-professional.md) |
| 同事（Steward、公關室、資訊室、OASIS、疫情中心） | [後台](https://ancientsky.github.io/new_cdc_prototype/admin/)：上架預處理、待辦、審閱到期、疫情發布、AI 開關、評估 | [docs/guide-staff.md](docs/guide-staff.md) |

另有給開發者與研究者的 [開發者入口](https://ancientsky.github.io/new_cdc_prototype/developers/)（API、OpenAPI、`llms.txt`、JSON-LD、`cdc:` 詞彙）、[AI 透明報告](https://ancientsky.github.io/new_cdc_prototype/transparency/)與[使用指南](https://ancientsky.github.io/new_cdc_prototype/guide/)。

## 治理自動化清單

以下全部由建置時的治理引擎（`scripts/lib/governance.mjs`）自動完成，不需要人記得去做：

- 下次審閱日計算；逾期 → 頁首黃色警示、退出 AI 白名單、開待辦
- 文件新版發布 → 舊版自動標失效（紅色警示、`noindex`、退出索引、301 對照）
- 依據的正本被修訂 → 衍生新聞稿與 Q&A 自動加註、退出白名單、給 owner 7 日待辦
- 反向稽核：宣告過的失效說法（如 MMR「1981 年」）掃全站命中即開待辦
- 譯文 `sourceHash` 對不上 → 標示「中文已更新，譯文待複核」；一級內容未審核不渲染該語言頁
- 資料集更新逾期與授權不合規 → 待辦
- 公告過了截止日 → 自動標「已截止」並退出首頁，不需人工
- 影片製作日早於依據正本現行版生效日 → 自動標過時、退出白名單、開待辦；逐字稿不足 50 字 → 待辦
- 外部連結每日檢查，失效 → 待辦；檢驗送驗時限與主檔通報時限不一致 → 待辦
- 舊站移轉清單中狀態為「待確認」（`pending`）的項目 → 自動開 `migration-pending` 待辦給權責單位；新頁的「舊網址對應」揭露在 `showLegacyUntil` 過後自動隱藏，不需人工；舊網址轉址對照（301）與伺服器格式每次建置自動重算
- 招募階段（即將開放、報名中、已截止、審查與甄試中、結果公布）與採購階段（招標中、已截止、已開標、已決標）由日期與結果推導，截止自動退場、結果滿 90 天自動進歷史、備取有效期過後自動不顯示；結果逾期、備取將到期、外部報名網址失效、決標逾期 → 待辦
- 甄選結果個資遮罩：`nameMasked` 未遮罩、報名編號像身分證字號、正取數超過名額 → 建置失敗；AI 白名單排除名單，答案引擎不唸錄取者
- 採購公告開標後 30 日仍無決標資訊 → 待辦；本站只做入口與狀態，正式公告以政府電子採購網為準
- 檔案資產宣告與建置檢查（規則 22）：宣告的檔案不存在、`sha256`／`bytes` 不符、超過大小、格式或檔名不合法、SVG 含腳本、內文引用了未宣告的 `/files/` → 建置失敗；`content/assets/{id}/` 有檔卻未宣告 → 孤兒檔警告與 `asset-orphan` 待辦
- 圖片 alt 與授權是建置閘門（規則 23）：圖片缺 alt 或 license → 建置失敗；非本署素材缺來源 → `image-license-missing` 待辦
- PDF 沒有文字層又沒附可及性替代版（規則 24）→ 待辦 `attachment-no-accessible-version`
- 發布車道（規則 25）：內容依型別由系統判定車道（快車道、一般車道、緊急發布），CI 檢查全過才可能合併；快車道與緊急發布自動合併、一般車道需 1 位核准；一個 PR 含多種內容取最嚴格；`urgent` 用在不允許的型別 → schema 驗證失敗
- 排程發布（規則 26）：`publishAt` 未到點 → 不渲染、不進索引／sitemap／API／RSS／`llms.txt`，狀態「排程中」；到點後下一次建置（每 2 小時）自動上線
- 上線後複核（規則 26）：快車道與緊急發布的內容上線後，自動開 `post-publish-review` 待辦給公關室，期限上線後 24 小時，逾期升為高優先；PR 逾 SLA 由 CI 加 `sla:breach` 標籤並留言
- 舊站匯出轉換草稿（規則 27）：信心 < 0.6 → 建議人工檢視；草稿一律 `status: review`、不直接進 `content/`；`--apply-migration` 不動 `verified`
- AI 暫停開關 → 全站橫幅，答案頁退回傳統列表
- KPI 與季度 AI 透明報告每次建置重算
- 評估集閘門：版本題只要錯一題，建置失敗
- 旅遊疫情等級表把官方「歷次警示事件」當事件日誌處理：每國每病最新一則、解除即不列；同一疾病同一等級涵蓋 ≥ 50% 國家自動歸為「全球背景提醒」不逐國列；近 30 天新增／調升／調降／解除自動統計；live 分布病態時自動退回人工校對快照並記錄原因

## 目錄

```
ARCHITECTURE.md      架構與約定（人與 AI 協作者的共同契約，動手前先讀）
site.config.mjs      站台設定：basePath、語言、網址
schemas/             JSON Schema，content/ 每種型別一份
content/             ★ 內容與資料的單一事實來源（人維護）
data/snapshots/      每日抓回的官方資料快照
scripts/             build.mjs、serve.mjs、fetch-data.mjs、lib/（治理、API、SEO、渲染）
src/templates/       public／pro／admin 頁面模板（自動登錄）
src/client/          瀏覽器端：答案引擎、後台、專業專區互動
eval/                評估集執行（與瀏覽器共用答案引擎核心）
tests/               node:test 治理規則測試
docs/                使用說明與治理文件
.github/workflows/   GitHub Pages 建置與部署（含每日排程）
```

完整說明見 [ARCHITECTURE.md](ARCHITECTURE.md)。

- **相關專案**：[疫苗及流感藥劑地圖 vaxmap-next](https://ancientsky.github.io/vaxmap-next/)（接種點、庫存、八語）。本站所有接種點入口以深連結導向它，整合方案見 [`docs/vaxmap-integration.md`](docs/vaxmap-integration.md)。
- **相關專案**：[登革熱地圖 denguemap](https://ancientsky.github.io/denguemap/)（病例、聚集、病媒蚊、境外移入，中英文，概念原型）。登革熱頁的疫情小卡、專區嵌入與各入口的整合方案見 [`docs/denguemap-integration.md`](docs/denguemap-integration.md)。

## 資料來源與示意聲明

- **官方來源資料**：旅遊疫情、國家等級與事件流、CKAN 資料目錄由 `scripts/fetch-data.mjs` 抓取到 `data/snapshots/`，每檔記錄來源與時間；CI 排程每日抓取後把快照 commit 回 `main`，所以 repo 內的快照就是當日官方資料（`meta.mode: 'live'`）；抓不到時沿用既有快照並在 `meta.lastLiveAttempt` 記錄原因。
- **示意資料**：疫情態勢的狀態與數字（頁面標「示意」）、致醫界通函卡片、專區的「○○醫院」登入畫面、白名單核准日期、評估集題目與通過率。**不可當作真實疫情或機關決議引用。**
- **內容文字**：範例中的疾病、疫苗與 MMR 建議內容依公開資訊撰寫，用於示範版本鏈與連動；正式上線前須由權責單位逐字審閱。
- 本原型不放真人姓名與個資，承辦人以職稱表示。
- 本專案為概念驗證，與衛生福利部疾病管制署的現行官方網站無隸屬關係，內容不代表官方立場。

## 授權

網站內容與 API 資料預設採**政府資料開放授權條款第 1 版（OGDL-1.0）**，個別資料集另有標示（CC0-1.0、CC BY 4.0）。引用請附頁面網址與最後審閱日，格式見[開發者入口](https://ancientsky.github.io/new_cdc_prototype/developers/#license)。

## 文件

**全部 39 份文件的分組索引在 [docs/README.md](docs/README.md)**（依「給誰看」與主題兩種方式找）；系統現況先看 [ARCHITECTURE.md](ARCHITECTURE.md) §0.5「現況地圖」；測試檔對照在 [tests/README.md](tests/README.md)。下表是最常用的幾份。

| 文件 | 內容 |
| --- | --- |
| [docs/guide-public.md](docs/guide-public.md) | 民眾使用說明（含七語與無障礙） |
| [docs/guide-professional.md](docs/guide-professional.md) | 公衛醫療人員使用說明（引用、訂閱、核對版本） |
| [docs/guide-staff.md](docs/guide-staff.md) | 同事操作手冊與各項 SOP |
| [docs/governance-model.md](docs/governance-model.md) | 資料治理模型：欄位、規則、KPI、白名單、授權、個資 |
| [docs/architecture-decisions.md](docs/architecture-decisions.md) | 為什麼這樣做；示意與真實的區分 |
| [docs/deploy.md](docs/deploy.md) | 部署與維運、新增內容型別、改 schema |
| [docs/roadmap-mapping.md](docs/roadmap-mapping.md) | 原型功能與三階段路線圖對照 |
| [docs/migration-playbook.md](docs/migration-playbook.md) | 舊站→新站內容移轉與網址轉址手冊：301／410 策略、搜尋引擎、舊站保留期、切換日 checklist、404 log 監測、常見錯誤、結核病示範 |
| [docs/plan-supplement.md](docs/plan-supplement.md) | 規劃文件回補：原型做了、規劃沒寫到的 39 項作法（做法、為何需要、對應規劃章節、原型位置、正式上線還缺什麼） |
| [docs/assets-policy.md](docs/assets-policy.md) | 檔案資產政策：附件、圖片、資料檔放哪裡（`content/assets/{id}/` → `/files/{id}/`）、命名與正規化、格式與大小、PDF 可及性（文字層、標籤、`.md` 替代版、掃描檔）、圖片 alt／來源／授權、資料檔與 CKAN、版本與保存、刪除與下架、病毒掃描與個資、與 `/pending/` 的關係、同事檢查清單 |
| [docs/publishing-lanes.md](docs/publishing-lanes.md) | **發布車道建議書**：舊後台直接上架 vs 新流程的問題、設計原則（流程看不見、CI 當審核者、分車道、多語不擋中文）、車道表（型別、自動合併、審核人、SLA、上線後複核）、送出到上線 3 分鐘的拆解、PR 預覽網址、預定與緊急發布、上線後複核、CODEOWNERS 與權限、SLA 逾期處理、試行計畫（兩單位、兩個月）、按鍵數對照表、風險與對策、GitHub 工作流程說明與驗證結果 |
| [docs/legacy-import.md](docs/legacy-import.md) | 舊站匯出批次轉換：匯出格式規格（側檔欄位）、規則檔怎麼寫、信心分級與人工檢視原則、三級處理（現行一級內容人工確認／近年新聞自動上線／久遠封存）、PDF 不整批轉、報告怎麼看、結核病首批、登革熱第二批、流感第三批、麻疹＋腸病毒第四批、其他第一、二類傳染病第五批、新聞與公告第六批、指引與手冊第七批、常見問答第八批、國際旅遊與健康第九批、宣導素材第十批、統計資料第十一批結果（每批新增的處理經驗與理由；第四批起出版品、影音、資料集、檢驗、服務、澄清稿直接產成結構化型別，第五批起相關連結→專區、疫苗專區→疫苗頁，沒有人工清單的疾病用合成清單轉；第六批新聞欄目無清單、三級處理＋ 10% 抽樣名單、通函建 letter；第七批文件版次鏈；第八批 Q&A 跨批重複判定、鬆散結構拆題、tasks 與 structured 候選、期限已過警告；第九批資料產生頁不轉內文、清單 `newPath` 路徑去處、查詢表單頁、主檔沒有的疫苗）、正式批次排程建議 |
| [docs/a11y.md](docs/a11y.md) | **無障礙基準與自我評量**：新版網站無障礙規範 AA（WCAG 2.2 AA）、2.2 新增準則、現況表（含待人工稽核）、axe 發現與修法、怎麼跑 `npm run a11y` |
| [docs/git-as-cms.md](docs/git-as-cms.md) | **給資訊室與主管**：新官網為什麼用 Git＋CI 而不是傳統後台上架系統——兩種機制的比較表（正本、誰按上線、審核、自動檢查、預覽、追溯、回復、權限、排程、資安、備份、廠商綁定、要學什麼）、資訊室要維運的清單、代承辦人送出服務、風險與對策 |
| [docs/admin-auth.md](docs/admin-auth.md) | **後台維護登入怎麼設計**：自建帳密 vs 機關 SSO＋MFA vs Git 平台帳號的比較與建議、正式登入流程、角色×單位對照（程式只有一份）、原型做了與沒做什麼、資訊室實作清單、權責單位可點為何順便做 |
| [docs/immunization-ia.md](docs/immunization-ia.md) | **預防接種專區怎麼放**：官網「預防接種」分類子項對應到新站型別的對照表、入口設計、承辦人待辦、本輪學到的事（第三十六輪） |
| [docs/bulletin.md](docs/bulletin.md) | **《疫情報導》重新設計**：向 MMWR 借了什麼、文章為單位的資料模型、卷期目錄怎麼自動組、上架後台流程、示範內容來源與正式上線前要補的事；第三十五輪補作者上標與通訊作者、DOI 與轉址、分類主檔與分類頁、拖圖上架、PDF 貼文切段；第四十五輪補上傳 PDF 自動帶入欄位、全文與圖，送審件帶附件與卷期走閘道上線；第四十六輪補九份真實 PDF 的實測、表格依座標還原、已知限制 |
| [docs/line-chatbot.md](docs/line-chatbot.md) | **LINE「疾管家」能不能用新網站當知識庫**：網站現有的知識出口（`.md`、`/v1/*.json`、`llms.txt`、答案索引）、三種接法（只換連結／呼叫同一份問答引擎／再加語言模型）比較與建議順序、要問承辦與廠商的問題、風險與對策（第三十八輪） |
| [docs/i18n.md](docs/i18n.md) | **多語工程筆記**：詞彙退回規則（`id_` 欄位、永不顯示 `term.*` 鍵值）、外語頁中文比例檢查（`I18N_CJK_CHECK`）、「這頁沒有你的語言」提示、機器翻譯初稿怎麼審核後上線、來臺專區（第四十輪） |
| [docs/ask-log.md](docs/ask-log.md) | **智慧問答查詢紀錄**：記什麼、不記什麼（遮兩次、無 IP、時間到分鐘、不要追蹤就不送）、為什麼用 fetch keepalive 不用 sendBeacon、k-匿名報表與疑似同義詞候選、正式收件端契約與資訊室確認清單、離線 LLM 掛點（第四十一輪） |
| [docs/mcp.md](docs/mcp.md) | **AI 助理（MCP）操作後台**（第七十七輪）：架構（只包閘道）、`X-CDC-Agent` 限制、工具清單、試算確認碼、正式環境（遠端 MCP、OAuth）、採購驗收標準、實測紀錄與教訓 |
| [docs/shortlinks.md](docs/shortlinks.md) | **短網址 at.cdc.gov.tw**（第七十八輪）：保留 at 網域、302、存內容 id、不用第三方的理由；舊碼匯入 CSV、後台產生、QR code、Front Door＋轉址原站部署、上線前資訊室工作 |
| [docs/webmcp.md](docs/webmcp.md) | **WebMCP 唯讀工具試行**（第七十九輪）：定位（/ask/ 之外的第二個出口）、和後端 MCP 的差別、六個工具與輸出格式、載入方式與 JS 預算、提示注入與個資、origin trial token、規格改版要改哪個檔、怎麼移除 |
| [docs/map-integration.md](docs/map-integration.md) | **登革熱地圖、疫苗地圖不離站**（第八十輪；第八十二輪 §2.2 登革熱地圖雙向同步縣市；第八十三輪 §2.3 疫苗地圖嵌入模式與雙向同步）：斷點盤點、我的縣市、附近接種點、地圖滑出面板、縣市小卡、問答縣市、`v1/vaccine-sites` 資料契約、疫苗地圖院所資料的正式來源與管線建議、兩個地圖 repo 的任務 |
| [docs/intl-epidemic.md](docs/intl-epidemic.md) | **國際重要疫情資訊自動上架**：四種做法比較（表單／拉取／推送／標準 feed）、交換格式 v1（JSON、CSV、舊官網匯出）、三條路一個匯入器、機器把關規則、實作位置、要請疫情中心與資訊室回答的問題、本輪教訓（第四十三輪） |
| [docs/ci-cd-overview.md](docs/ci-cd-overview.md) | **CI／CD 流程總覽（拿去談的版本）**：原型與正式環境的流程圖、11 道關卡各擋什麼錯、可重跑的基準數字表、與傳統上架的比較、常見質疑與回答、反問 CMS 廠商的題目 |
| [docs/ci-scaling.md](docs/ci-scaling.md) | **內容越來越多，Git＋CI 會不會慢到爆炸**：Actions 334 次執行的逐步實測（變慢的是測試與無障礙掃描，checkout 一直 2–3 秒）、本機把內容加到 4 倍與 10 倍的建置時間、舊站規模的推估、Anthropic Scion 文章哪些能借用、分三層的對策（內容 PR 與程式 PR 分開、一個 PR 建一次站、增量索引、自架 runner、分倉） |
| [docs/interactives.md](docs/interactives.md) | **彩蛋與互動模組**（第六十二輪）：歷史上的今天、兒童衛教小測驗、防疫決策模擬、首頁彩蛋做成有開關、有檔期、有權責的內容型別；放在版面的哪些空位、為什麼；疫情緊急全部隱藏；後台開關頁；無障礙與效能；教訓 |
| [docs/transition-faq.md](docs/transition-faq.md) | **同事常問的五個問題**：小改現行官網能不能導入 AI 與治理（能外掛問答、不能做治理）、新站另做舊站留著會怎樣（只能唯讀並行）、怎麼驗廠商能力（三道實作題）、200 字差別說明、時程估算與切換做法（經費另案評估，不寫在公開儲存庫，見 §8）、LINE 疾管家會不會跟著換（連到 line-chatbot.md） |
| [docs/performance-lighthouse.md](docs/performance-lighthouse.md) | **Lighthouse 效能檢測**（第七十二輪）：怎麼量（本機建置、手機／桌機、3 次中位數）、15 頁結果表、逐項發現與處置（改／不改的理由）、CSS 壓縮與快取規則的前後數字、答案頁為什麼要看 `perf:ask`、`npm run perf:lighthouse` 怎麼跑 |
| [docs/careers-privacy.md](docs/careers-privacy.md) | 人才招募個資處理原則：報名資料不進 repo、模擬報名只存瀏覽器、正式報名在站外或後端、只公布報名編號與遮罩姓名、保存與下架、查詢與刪除、個資法對應與告知事項範本 |

## 貢獻方式

內容改動走 Pull Request：改 `content/` → CI 驗證（schema、治理規則、評估集）→ 複核者核准 → 合併即發布。程式改動請先讀 ARCHITECTURE.md 第 7、10 節的約定（連結一律用 `ctx.url()`、插值一律跳脫、治理邏輯只放在引擎）。
