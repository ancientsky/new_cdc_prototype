# 搬遷與移交文件（第九十五輪）

這份文件把「從現行官網搬到新站」要先準備的幾件事放在一起：選單對照、欄位對照（MIG-03）、個資封存與銷毀（MIG-12～15）、排程清單（INT-15）、移交清單。轉址策略與切換日流程另見 [migration-playbook.md](migration-playbook.md)，匯入工具見 [legacy-import.md](legacy-import.md)。

本文件只依據現行官網的公開頁面與本原型的程式碼整理，不含任何非公開資料。標「待確認」的地方要由資訊室或權責單位填寫。

## 1. 現行官網選單 → 新站位置

2026-12-16 從現行官網的網站導覽與頁首選單直接讀到：頂層選單是四個展開面板（關於CDC、傳染病與防疫專題、預防接種、國際旅遊與健康），頁尾另有「應用專區」「訊息專區」與聲明連結，共 55 項。以前 [navigation.md](navigation.md) 寫的是推斷結果，現在以本表為準。

每一項在新站都有去處，沒有「搬不過去」的項目。「疫苗及流感藥劑地圖」是外部系統（vaxmap），另案處理。

### 關於CDC

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 署長簡介 | https://www.cdc.gov.tw/Category/Page/FBu4BEKk3d-PY0QD25swbQ | `/about/leadership/` |
| 副署長簡介 | https://www.cdc.gov.tw/Category/MPage/WX00NbSVNG6VQ1dshFrQ_w | `/about/leadership/` |
| 沿革與成果 | https://www.cdc.gov.tw/Category/Page/MTqnNaOG-jHJxOJ-HsxYyg | `/about/history/` |
| 組織與職掌 | https://www.cdc.gov.tw/CdcOrganization/Index/cBX61rWwT5TKpS7BbMzKag | `/about/#org` |
| 重大政策 | https://www.cdc.gov.tw/Category/MPage/kVzFWokFW3l9_YeB8idzuw | `/topics/major-policies/` |
| 法令規章 | https://www.cdc.gov.tw/Category/List/3UATgJ9_kkHimGdkBKskPA | `/policy/legal/` |
| 政府資料公開 | https://www.cdc.gov.tw/Category/List/abYRVtgFiTeOpA1lsLeZWg | `/policy/foia/` |
| 衛生調查訓練班(FETP) | https://www.cdc.gov.tw/Category/List/8Dk7lnIZOe_9IiuFFIqmCA | `/topics/fetp/` |
| 國家衛生指揮中心(NHCC) | https://www.cdc.gov.tw/Category/MPage/6CJ7RCriP1wF4BmtgAhKuA | `/topics/nhcc/` |
| 與我聯繫 | https://www.cdc.gov.tw/Category/Page/b_NCRMZiFLmXGmwIIY334w | `/contact/` |

### 傳染病與防疫專題

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 傳染病介紹 | https://www.cdc.gov.tw/Disease/Index | `/diseases/` |
| 傳染病防治工作手冊 | https://www.cdc.gov.tw/Category/DiseaseManual/bU9xd21vK0l5S3gwb3VUTldqdVNnQT09 | `/publications/manual-communicable-disease-control-2026/` |
| 傳染病病例定義及檢體送驗 | https://www.cdc.gov.tw/Category/DiseaseDefine/ZW54U0FpVVhpVGR3UkViWm8rQkNwUT09 | `/documents/` |
| 傳染病核心教材 | https://www.cdc.gov.tw/Category/DiseaseTeach/R2tEUCtZUlRpUFJUbmRyT0gxSVlpZz09 | `/pro/curriculum/` |
| 手部衛生專區 | https://www.cdc.gov.tw/Category/List/cdY5T1LSwpw6wKrEAt7yCw | `/topics/hand-hygiene/` |
| 應變整備專區 | https://www.cdc.gov.tw/Category/List/CKUj1F_woc-K_eZZ51jcQQ | `/topics/preparedness/` |
| 醫療機構感染管制 | https://www.cdc.gov.tw/Category/List/Wie5hDvyNkeG_ZypRcxssw | `/topics/healthcare-infection-control/` |
| 實驗室生物安全 | https://www.cdc.gov.tw/Category/List/BwUMudpBBYa4cwkWYmeaJw | `/topics/lab-biosafety/` |
| 長期照護機構感染管制 | https://www.cdc.gov.tw/Category/List/sbu7N0TPqLjKBz65260pdQ | `/topics/ltc-infection-control/` |
| 抗生素抗藥性管理 | https://www.cdc.gov.tw/Category/List/m6WabdS8tHTXcOkBGtlaew | `/topics/amr-one-health/` |

### 預防接種

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 流感新冠肺鏈疫苗及流感藥劑地圖 | https://vaxmap.cdc.gov.tw/ | （外部，vaxmap 另案） |
| 疫苗資訊 | https://www.cdc.gov.tw/Category/List/SI4DlKBGujaYVJVSVKmwJw | `/vaccines/` |
| 公費疫苗項目與接種時程 | https://www.cdc.gov.tw/Category/List/_MJYeQXoPjzYik1sYwTj6Q | `/vaccines/schedule/` |
| 各類對象預防接種建議 | https://www.cdc.gov.tw/Category/List/fAKownqYZkbLT9yoRi1fIA | `/vaccines/` |
| 疫苗簡介 | https://www.cdc.gov.tw/Category/List/JPpvMPdtecyvEo1QNitvyA | `/vaccines/` |
| 預防接種單位及諮詢資訊 | https://www.cdc.gov.tw/Category/List/TcKynGco9G59NR02tsMyaQ | `/vaccines/` |
| 衛生專業人員工作指引 | https://www.cdc.gov.tw/Category/List/tCJPCJ4I3Z2wKdkp85LdRQ | `/documents/` |
| 相關法規與委員會 | https://www.cdc.gov.tw/Category/List/p-wHN68uxEHcx_vEVJl5hw | `/vaccines/committees/` |
| 預防接種受害救濟 | https://www.cdc.gov.tw/Category/List/W2EoTuScoXvFk8a2KpFXeA | `/apply/vaccine-injury-compensation/` |
| 抗蛇毒血清資訊 | https://www.cdc.gov.tw/Category/MPage/l_z6ZKErZJ063m6OV_8nXQ | `/topics/antivenom/` |
| 主動捐款疫苗基金 | https://www.cdc.gov.tw/Category/Page/CIy--f_6O0__x-lXRm0JEw | `/topics/vaccine-fund-donation/` |

### 國際旅遊與健康

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 國際疫情及建議等級 | https://www.cdc.gov.tw/Category/List/7XRS9-rOLh8NhijuoCCegA | `/travel/` |
| 旅遊醫學 | https://www.cdc.gov.tw/Category/List/3GJWZ0ETfmdGzIS7H0Jucg | `/travel/` |
| 檢疫業務 | https://www.cdc.gov.tw/Category/List/KD2YdU8aMn2oY0DD38sfPg | `/topics/quarantine/` |
| 外國人健康管理 | https://www.cdc.gov.tw/Category/List/-AWq9qHaYEuu9DvgrF4ebw | `/topics/foreign-health-management/` |

### 應用專區（頁尾）

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 通報 | https://www.cdc.gov.tw/Category/List/MkhS38gPsHznCR-_ySGVug | `/report/` |
| 檢驗 | https://www.cdc.gov.tw/Category/List/fl4pGet3T9fQxrpbICzuDw | `/lab/` |
| 宣導 | https://www.cdc.gov.tw/Advocacy | `/campaigns/` |
| 統計專區 | https://www.cdc.gov.tw/Category/List/ZrvS2zJwZ03tl8CbKYdI8g | `/data/` |
| 申請 | https://www.cdc.gov.tw/Category/List/nyo1FTXu9DRrsRkV-q-SKg | `/apply/` |
| 研究 | https://www.cdc.gov.tw/Category/List/bSitwTwKJeLOwBg1J5FCOg | `/research/` |
| 出版品 | https://www.cdc.gov.tw/Category/List/Yvlmwzd6FVsWdYl8D_6uxg | `/publications/` |

### 訊息專區（頁尾）

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 新聞稿 | https://www.cdc.gov.tw/Bulletin/List/MmgtpeidAR5Ooai4-fgHzQ | `/news/` |
| 澄清專區 | https://www.cdc.gov.tw/Bulletin/List/xpcl4W7tToptl-lFMjle2Q | `/factcheck/` |
| 致醫界通函 | https://www.cdc.gov.tw/Bulletin/List/pTZD52C5-UQptvHaDt6kMQ | `/news/` |
| 採購公告 | https://www.cdc.gov.tw/Bulletin/List/VlzFKm-2NMec6nl5vg0qrw | `/procurement/` |
| 人才招募 | https://www.cdc.gov.tw/HireList | `/careers/` |
| 其他訊息 | https://www.cdc.gov.tw/Bulletin/List/OZTyKl2eXvfD_YjYbfBT7w | `/notices/` |

### 頁尾聲明與服務

| 現行官網項目 | 現行網址 | 新站位置 |
| --- | --- | --- |
| 隱私權保護 | https://www.cdc.gov.tw/Category/FPage/vropP_BL-TpPDvG94ABqZA | `/policy/privacy/` |
| 資訊安全 | https://www.cdc.gov.tw/Category/FPage/rcgx2nyHjUqM2zCl5nau7g | `/policy/security/` |
| 著作權聲明 | https://www.cdc.gov.tw/Category/FPage/rvmij-b1qdDYyX_Olv67VQ | `/policy/copyright/` |
| 政府網站資料開放宣告 | https://www.cdc.gov.tw/Category/FPage/TxkBIR9agw_IBRRmvn9TcQ | `/policy/open-data/` |
| 雙語詞彙 | https://www.cdc.gov.tw/Category/FPage/H7QkJbw4MlQX3u1Akf5AYw | `/glossary/` |
| 電子報 | https://www.cdc.gov.tw/Subscription | `/subscribe/` |
| 署長信箱 | https://www.cdc.gov.tw/MailBox | `/contact/` |

新站的主選單不照搬這個結構（理由見 [navigation.md](navigation.md)）：機關介紹類收到頁尾與「關於本署」，傳染病、疫苗、出國與入境三個面板依民眾任務分組。本表是**轉址與驗收**用的對照：切換前，每一列的舊網址都要轉到右欄的新位置（`migration-playbook.md` §2）。

## 2. 舊資料欄位 → 新站欄位（MIG-03）

舊站每筆內容除了標題與內文，還帶著幾個管理用的屬性。新站對應如下；「怎麼搬」寫的是匯入工具（`scripts/lib/legacy-import/`）應該怎麼處理。

| 舊站屬性 | 新站欄位 | 怎麼搬 | 待確認 |
| --- | --- | --- | --- |
| 上架時間 | `publishedAt`（已上架）、`publishAt`（未來時間＝預約上架） | 已過的時間寫 `publishedAt`；未來的寫 `publishAt`，到時自動上架 | 舊站時間是否含時區（新站一律台灣時間） |
| 下架時間 | 已過：`status: archived`；未來：專區與橫幅用 `endAt`，其他型別目前沒有通用欄位 | 已過下架時間的內容匯入為 `archived`（保留可查、不進搜尋），不要直接丟掉 | 其他型別要不要加通用的預約下架欄位（建議加，見 §2.1） |
| 點閱數 | 不搬進內容 | 匯出一次成 CSV 報表留存，給權責單位判斷哪些舊內容值得優先搬；新站的閱讀數據改由 GA4（需使用者同意） | 匯出範圍與保存年限 |
| 焦點排序／置頂 | 橫幅、專區用 `priority`；首頁焦點由 `banner` 型別管理 | 只搬「現在還在首頁」的焦點；歷史排序不搬 | 新聞稿是否需要置頂（目前沒有） |
| 維護狀態、維護人員 | `owner`（權責單位）、`steward`（承辦職稱，不寫真名）、`reviewedAt`、`reviewPeriodMonths` | 舊站「維護人員」換成單位與職稱；`reviewedAt` 先填匯入日，並排入第一次重新審閱 | 各單位的審閱週期 |
| 對象（民眾／醫療人員等） | `audience`：`public`、`professional` | 民眾→`public`；醫事人員、防疫人員、研究人員→`professional`；兩者都勾就兩個都填 | 舊站對象選項的完整清單 |
| 疾病分類 | `diseases`：疾病主檔 id（`disease.dengue` 等） | 依疾病名稱對到 `content/master/diseases.json`（含別名）；對不到的列入匯入報告人工處理 | 舊站疾病代碼與主檔的對照表 |
| 中英文兩筆 | 一筆內容的 `i18n.en` | 依舊站的對應關係合併成一筆（MIG-04），英文標「已審核」或「機器翻譯」 | 舊站中英對應欄位 |
| 舊網址 | `legacyUrls`、移轉清單 `content/migration/*.json` | 匯入時一併寫入，產生轉址對照 | — |

### 2.1 建議：通用的預約下架欄位

現在只有專區（`topic.endAt`）、橫幅（`banner.endAt`）與職缺個資（`unpublishAt`）會到期自動下架。舊站很多公告、活動內容有下架時間，搬過來後如果只能人工下架，就會有過期內容留在線上。建議在 `_common.json` 加選填的 `unpublishAt`：時間到就不渲染、不進索引（與 `publishAt` 對稱），後台到期清單一併列出。這要改 schema 與治理引擎，留待決定後再做。

## 3. 個資：封存、移轉與銷毀（MIG-12～15）

原則：**個資不進新站、不進 Git**（第三十輪起的規則）。舊系統裡的個資只有三種去處：移到機關既有的個資系統、依保存年限封存、或銷毀。每一項都要留下紀錄。

| 項目 | 去處 | 步驟 | 要留的紀錄 | 負責（推定） |
| --- | --- | --- | --- | --- |
| 電子報訂閱者名單（MIG-12） | 移到新的寄送服務 | ① 匯出（只要 email、訂閱類別、訂閱日）② 匯入新寄送服務 ③ 第一封信說明網站改版、附一鍵退訂 ④ 舊系統名單刪除 | 匯出筆數、匯入筆數、刪除日期 | 公關室、資訊室 |
| 署長信箱、徵才報名等歷史資料（MIG-13） | 不搬到新站；依公文與檔案保存年限封存 | ① 盤點表單種類與年份 ② 對照保存年限 ③ 未到期的移到機關檔案或個資系統 ④ 到期的走銷毀流程 | 盤點清單、移交清冊 | 秘書室、人事室、資訊室 |
| 活動報名資料（MIG-14） | **銷毀**（Yulun 2026-12-14：功能已不使用，不重建） | ① 確認沒有進行中的活動 ② 匯出筆數統計（不匯出內容）③ 簽准銷毀 ④ 刪除資料庫資料與附件 ⑤ 等備份依週期過期 | 簽准文號、銷毀日期、執行人職稱、備份過期日 | 各活動承辦單位、資訊室 |
| 後台帳號（MIG-15） | 不搬；改用機關 AD 登入重建 | ① 匯出帳號與所屬單位、角色（不含密碼）② 在新後台依單位與角色建立 ③ 切換日停用舊帳號 ④ 一個月後刪除 | 帳號對照表、停用日期 | 資訊室 |

為什麼要「匯出筆數、不匯出內容」：銷毀前留下統計就足以證明銷毀範圍；若先匯出一份完整內容再刪，等於多了一份要管理的個資。

## 4. 排程清單（INT-15）

### 4.1 新站的排程（本原型已有）

| 排程 | 頻率 | 做什麼 | 在哪裡 |
| --- | --- | --- | --- |
| 建置與部署 | 每 2 小時 | 重建網站：預約上架、到期下架、逾期審閱標示都靠這次重建生效 | `.github/workflows/pages.yml` |
| 旅遊疫情等級預約上架 | 每小時 | 套用到期的預約變更 | `npm run travel-levels:due`；`scripts/serve.mjs` 內建 |
| 每日待辦彙整 | 每天 | 各單位一則 Google Chat：待審、即將逾期 | `npm run digest:daily` |
| 外部資料更新 | 建置前 | 疫情數字、旅遊等級、國際疫情 | `npm run fetch` |
| 審核車道逾時提醒 | 每小時 | 送審太久沒人處理就提醒 | `.github/workflows/lane-sla.yml` |
| 預覽環境清理 | 每天 | 刪除已合併或關閉的預覽 | `.github/workflows/preview-cleanup.yml` |
| 動態弱點掃描 | 每週 | OWASP ZAP 基準掃描 | `.github/workflows/dast.yml` |
| Lighthouse 效能報告 | 每月 | 只產報告、不擋部署 | `.github/workflows/lighthouse.yml` |

正式環境不一定用 GitHub Actions；換平臺時，表上每一列都要有對應的排程，並把「最後一次成功時間」接到監控。

### 4.2 現行官網的排程（待資訊室填寫）

切換前，請把現行官網所有定時工作列出來，逐一決定新站由誰承接。

| 排程名稱 | 頻率 | 做什麼 | 資料從哪來、送到哪 | 新站承接方式 | 負責 |
| --- | --- | --- | --- | --- | --- |
| （待填） | | | | 新站排程／外部系統／停用 | |

判斷原則：資料只是「顯示在網站上」的，改由新站在建置時拉取（`npm run fetch` 的模式）；資料要「送到別的系統」的，留在原系統或機關內部，不由公開網站執行。

## 5. 移交清單（骨架）

讓資訊室能在任何時候接手。每一項都要寫清楚「放在哪、誰有權限、多久檢查一次」。

| 類別 | 項目 | 狀態 |
| --- | --- | --- |
| 程式 | 原始碼庫（含分支保護與審核規則）、建置與部署流程、相依套件清單與更新方式 | 原型已有，正式平臺待定 |
| 設定 | 環境變數清單（[deploy.md](deploy.md)）、表單收件端點、GA4 編號、Google Chat webhook | 原型已列 |
| 機密 | 部署金鑰、webhook、API 金鑰：存放位置與輪替方式（不寫進文件本身） | 待資訊室 |
| 網域與憑證 | 網域、DNS、TLS 憑證到期日、短網址網域 | 待資訊室 |
| 轉址 | 轉址對照檔（emit-api 產生）、410 清單、保留期限 | 原型已有 |
| 資料 | 內容（Git）、快照（`data/`）、外部資料來源與聯絡人 | 原型已有 |
| 帳號 | 後台角色與單位對照、AD 群組 | 待資訊室 |
| 排程 | §4 兩張表 | 4.1 已有、4.2 待填 |
| 個資 | §3 每一項的紀錄 | 待各單位 |
| 文件 | 本 docs 目錄、架構決策（architecture-decisions.md）、操作手冊（guide-staff.md） | 原型已有 |
| 監控 | 健康檢查、錯誤通知、排程最後成功時間 | 待正式平臺 |
