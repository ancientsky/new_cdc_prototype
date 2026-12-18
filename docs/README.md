# docs/ 文件索引

> 第七十一輪（2026-11-12）新增。`docs/` 有 58 份文件（2026-12-16 盤點時補上漏列的 10 份），這裡用兩種方式找：**給誰看**（第 1 節，每份只列一次，放在最主要的讀者底下）與**主題**（第 2 節，同一份可出現在多個主題）。
> 系統現在長什麼樣、哪個子系統的規則在哪一節，先看 [ARCHITECTURE.md](../ARCHITECTURE.md) §0.5「現況地圖」；測試檔在哪，看 [tests/README.md](../tests/README.md)。
> 新增一份文件時，請在第 1 節與第 2 節各加一行。

## 1. 依「給誰看」

### 1.1 民眾

| 文件 | 一句話 |
| --- | --- |
| [guide-public.md](guide-public.md) | 民眾使用說明：怎麼問、怎麼看來源與更新日、七語與無障礙，也給協助長輩與新住民的人看 |

### 1.2 專業人員（醫事與防疫人員）

| 文件 | 一句話 |
| --- | --- |
| [guide-professional.md](guide-professional.md) | 公衛醫療人員使用說明：專業版、引用、訂閱異動、核對文件版次 |

### 1.3 同事上架（各組承辦人、公關室）

| 文件 | 一句話 |
| --- | --- |
| [guide-staff.md](guide-staff.md) | 同事操作手冊與各項 SOP：上架、送審、重新審閱、交接，每一輪新功能的操作都在這裡 |
| [assets-policy.md](assets-policy.md) | 附件、圖片、資料檔放哪裡、怎麼命名、建置時檢查什麼，PDF 可及性與下架 |
| [pdf-ingest.md](pdf-ingest.md) | PDF 怎麼轉成分章、帶頁碼的機讀版，讓智慧問答查得到也引用得到 |
| [news-and-notices.md](news-and-notices.md) | 首頁最新消息怎麼排（頁籤、記住選擇）、新聞稿／通函／澄清各自的 RSS 與舊網址、舊站「其他訊息」184 則逐類搬到哪 |
| [tender-sync.md](tender-sync.md) | 採購公告每天自動從政府電子採購網（過渡期讀官網 PDF）同步、排成好讀的標案頁；§8 在國內桌機排程直連採購網 |
| [media-ai-assist.md](media-ai-assist.md) | 影音上架自動取得逐字稿（字幕檔、YouTube、影片聽寫）與摘要；上傳圖片的模型建議替代文字；資訊室要設定的服務 |
| [bulletin.md](bulletin.md) | 《疫情報導》改成 MMWR 式全文閱讀：資料模型、卷期目錄、上傳 PDF 自動帶入 |
| [immunization-ia.md](immunization-ia.md) | 預防接種專區：官網分類子項對應到新站型別的對照與承辦人待辦 |
| [careers-privacy.md](careers-privacy.md) | 人才招募個資處理原則：報名資料不進 repo、公布方式、保存與刪除 |
| [legacy-import.md](legacy-import.md) | 舊站匯出批次轉換：匯出格式、規則檔、信心分級，以及各批次的處理經驗 |
| [migration-playbook.md](migration-playbook.md) | 舊站→新站內容移轉與轉址手冊：301／410、舊站保留期、切換日檢查清單 |
| [migration-handover.md](migration-handover.md) | 搬遷與移交：現行官網 55 項選單→新站位置、舊資料欄位對照、個資封存與銷毀、排程清單、移交清單骨架（第九十五輪） |
| [topic-hubs.md](topic-hubs.md) | 舊站欄目搬成十個專區、連結分組與「現行官網」標示（第九十三輪） |
| [online-apply.md](online-apply.md) | 線上申請四頁（檔案應用、救濟申請與進度、滿意度問卷）與 GA4 同意模式（第九十四輪） |
| [shortlinks.md](shortlinks.md) | 短網址 at.cdc.gov.tw（第七十八輪）：為什麼保留 at 網域、302、存內容 id、不用第三方；舊碼匯入、後台產生、QR code、部署與上線前資訊室工作 |
| [facilities.md](facilities.md) | 院所名單型別（第八十八輪）：承辦人上傳 CSV 就有可篩選、可下載的名單頁與 JSON，為什麼整份替換 |
| [reports.md](reports.md) | 定期報告與公開揭露（第八十九輪）：一個系列一筆內容、後台加一期、疫情週規則、逾期提醒 |
| [travel-levels-admin.md](travel-levels-admin.md) | 旅遊疫情建議等級後台（第九十一輪）：矩陣批次編輯、預約上架、中英同編、區域群組、開放資料 CSV |
| [foreign-worker-health-check.md](foreign-worker-health-check.md) | 受聘僱外國人定期健檢日期查詢（第九十輪，舊站缺口）：計算規則、月底差異待檢疫組確認、七語與行事曆 |

### 1.4 資訊室（部署、維運與資安）

| 文件 | 一句話 |
| --- | --- |
| [deploy.md](deploy.md) | 部署與維運總手冊：環境、安全標頭、Pagefind、閘道與 GitLab、各輪的環境變數與指令 |
| [git-as-cms.md](git-as-cms.md) | 為什麼用 Git＋CI 而不是傳統後台上架系統，以及資訊室要維運什麼 |
| [git-platform-choice.md](git-platform-choice.md) | Git 平台怎麼選（Gitea／Forgejo、GitLab、GitHub Enterprise）與要回答的四題 |
| [ci-cd-overview.md](ci-cd-overview.md) | 從按下送出到上線的每一道關卡、基準數字與常見質疑（拿去談的版本） |
| [ci-scaling.md](ci-scaling.md) | 內容越來越多 CI 會不會變慢：實測、推估與分層對策；第 8 節是 12 月程式 PR 變慢的原因與平行化（第九十七輪） |
| [performance-lighthouse.md](performance-lighthouse.md) | Lighthouse 效能檢測（第七十二輪）：量法、15 頁結果、逐項處置與不改的理由、CSS 壓縮與快取規則、答案頁為什麼要看 `perf:ask`、`npm run perf:lighthouse` |
| [admin-auth.md](admin-auth.md) | 後台登入設計：機關 SSO＋MFA、角色×單位對照、離職調動清單 |
| [attack-surface.md](attack-surface.md) | 攻擊面縮小：正式部署產物白名單、內部站拆分、對外資產清冊 |
| [abuse-protection.md](abuse-protection.md) | 防自動化濫用：速率限制、Bot 防護、探測偵測與告警 |
| [security-testing.md](security-testing.md) | 滲透測試、動態弱點掃描、AI 輔助自我檢測與修補時限（示意稿） |
| [a11y.md](a11y.md) | 無障礙基準與自我評量：WCAG 2.2 AA、axe 結果、CI 閘門、人工走查腳本；新版網站無障礙規範 28 個檢測碼對照與 `a11y:tw` 預檢（第 12 節） |
| [i18n.md](i18n.md) | 多語工程筆記：詞彙退回、外語頁中文比例檢查、機器翻譯初稿怎麼審 |
| [volunteer-translation.md](volunteer-translation.md) | 母語志工翻譯校閱：流程、品質把關、貢獻度、回饋選項、正式版要補的 |
| [ask-log.md](ask-log.md) | 智慧問答查詢紀錄：記什麼不記什麼、k-匿名報表、正式收件端契約 |
| [denguemap-integration.md](denguemap-integration.md) | 與登革熱地圖整合：深連結、疫情小卡、專區嵌入、CSP 與排程 |
| [vaxmap-integration.md](vaxmap-integration.md) | 與疫苗及流感藥劑地圖（vaxmap-next）整合的四層做法與時程 |
| [data-refresh-2026-12.md](data-refresh-2026-12.md) | 示範資料更新到 2026-12-14：官方來源與端點（列表頁、ExportJSON、RSS 只有 10 則）、真實與示意對照、缺口、為什麼不用搜尋摘要 |
| [open-data-catalog.md](open-data-catalog.md) | 資料目錄中繼資料（第九十八輪）：CKAN 同步為何停在 10/1、失敗如何看得見、dataFreshness 與「逾期」同一規則、授權狀態、DCAT accessURL／downloadURL、待權責單位補的檔案網址與授權 |
| [demo-clock.md](demo-clock.md) | 示範時鐘（第八十一輪）：原型的「今天」只寫在一處、怎麼換日、為什麼用到期日重新審閱而不整批平移 |
| [map-integration.md](map-integration.md) | 新官網 × 登革熱地圖 × 疫苗地圖（第八十至八十三輪）：我的縣市、附近接種點、地圖面板、嵌入與雙向同步、院所資訊回報 |
| [admin-governance.md](admin-governance.md) | 後台治理（第九十二輪）：稽核查詢、首次登入同意、ODS 匯出、批次重新審閱與封存、裝置預覽、每日待辦彙整 |
| [security-audit.md](security-audit.md) | 全站白箱安全稽核（第七十三輪）：發現、修正與資訊室要完成的 GitHub／主機設定 |
| [content-html-safety.md](content-html-safety.md) | 內容 HTML 與連結安全：白名單淨化與連結協定兩道防線 |
| [node-upgrade.md](node-upgrade.md) | Node.js 版本（第七十四輪）：怎麼決定升、怎麼驗、怎麼跟 |

### 1.5 OASIS（AI推動辦公室）：治理與評估

| 文件 | 一句話 |
| --- | --- |
| [governance-model.md](governance-model.md) | 資料治理模型：欄位、31 條規則、KPI、白名單、授權、個資 |
| [publishing-lanes.md](publishing-lanes.md) | 發布車道建議書：三條車道、CI 當第一位審核者、SLA、試行計畫 |
| [eval-challenge.md](eval-challenge.md) | 換句話說挑戰集與封存盲測題組：怎麼量答案引擎、各輪分數 |
| [ask-engine-explainer.md](ask-engine-explainer.md) | 智慧問答不用 embedding 為什麼又快又準、限制在哪（同仁版） |
| [ask-search-llm.md](ask-search-llm.md) | 智慧問答與全文搜尋的技術比較、LLM 怎麼接、各輪弱項的補法 |
| [pageindex-evaluation.md](pageindex-evaluation.md) | PageIndex（樹索引＋模型翻目錄）對本站有沒有幫助的評估 |
| [intl-epidemic.md](intl-epidemic.md) | 國際重要疫情資訊自動上架：交換格式、三條路一個匯入器、機器把關；API 與 MCP 的選擇 |
| [mcp.md](mcp.md) | AI 助理（MCP）操作後台：只包閘道、AI 起草一律另一人核准、試算確認碼、正式環境與驗收標準、實測紀錄（第七十七輪） |
| [webmcp.md](webmcp.md) | WebMCP 唯讀工具試行：讓民眾瀏覽器裡的 AI 助理呼叫本站工具（/ask/ 之外的第二個出口）、六個工具與輸出格式、JS 預算、origin trial token、規格改版要改哪裡、怎麼移除（第七十九輪） |
| [line-chatbot.md](line-chatbot.md) | LINE「疾管家」能不能用新網站當知識庫：三種接法與要先問的問題 |

### 1.6 決策與回顧（主管、接手的同事或廠商）

| 文件 | 一句話 |
| --- | --- |
| [architecture-decisions.md](architecture-decisions.md) | 架構決策紀錄：每一項決策的決定、理由、代價、沒選的做法 |
| [architecture-ux-review.md](architecture-ux-review.md) | 第七十一輪架構與 UI/UX 全面檢視：哪裡穩、哪裡接手會卡、介面發現與本輪修正 |
| [roadmap-mapping.md](roadmap-mapping.md) | 原型功能與規劃文件三階段路線圖對照：已示範、部分、未做 |
| [plan-supplement.md](plan-supplement.md) | 規劃文件回補：原型做了、規劃沒寫到的作法 |
| [transition-faq.md](transition-faq.md) | 同事常問：舊站小改行不行、雙站並行、怎麼驗廠商、時程與切換 |
| [navigation.md](navigation.md) | 主選單要不要 mega menu 的評估，以及小型面板的設計決定 |
| [interactives.md](interactives.md) | 彩蛋與互動模組：做成有開關、有檔期、有權責的內容，放在哪、為什麼 |

## 2. 依主題

| 主題 | 文件 |
| --- | --- |
| 治理與內容模型 | governance-model.md、assets-policy.md、architecture-decisions.md、plan-supplement.md |
| 上架與發布流程 | guide-staff.md、publishing-lanes.md、git-as-cms.md、admin-auth.md、admin-governance.md、bulletin.md、pdf-ingest.md、media-ai-assist.md、shortlinks.md、facilities.md、reports.md、travel-levels-admin.md、tender-sync.md、news-and-notices.md |
| 智慧問答與全文搜尋 | ask-engine-explainer.md、ask-search-llm.md、eval-challenge.md、ask-log.md、pageindex-evaluation.md、line-chatbot.md、webmcp.md |
| 多語 | i18n.md、volunteer-translation.md、guide-public.md |
| 介面、導覽與無障礙 | architecture-ux-review.md、navigation.md、a11y.md、interactives.md |
| 部署與 CI | deploy.md、ci-cd-overview.md、ci-scaling.md、performance-lighthouse.md、git-platform-choice.md、node-upgrade.md |
| 資安與個資 | security-audit.md、content-html-safety.md、attack-surface.md、abuse-protection.md、security-testing.md、careers-privacy.md、online-apply.md（§3）、deploy.md（§9、§10、§30–§32） |
| 舊站移轉 | migration-playbook.md、migration-handover.md、legacy-import.md、topic-hubs.md、transition-faq.md、shortlinks.md、foreign-worker-health-check.md、reports.md（§5） |
| 各專區與外部系統 | bulletin.md（疫情報導）、immunization-ia.md（預防接種）、intl-epidemic.md（國際疫情）、travel-levels-admin.md（旅遊等級）、map-integration.md、denguemap-integration.md、vaxmap-integration.md |
| 示範資料與官方來源 | demo-clock.md、data-refresh-2026-12.md、open-data-catalog.md（資料目錄中繼資料）、intl-epidemic.md（§10 真實端點） |
| 規劃與路線 | roadmap-mapping.md、plan-supplement.md、transition-faq.md、architecture-ux-review.md |
| 使用說明 | guide-public.md、guide-professional.md、guide-staff.md |

另有 `screenshots/` 資料夾：README 與各文件引用的畫面截圖。
