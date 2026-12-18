// 志工校閱頁（/volunteer/）的介面字串（第一百一十二輪）。不放進 i18n.js：那份會拆成每頁都載的 i18n.<lang>.js，
// 志工頁的字串只有這一頁用，放這裡由模板在建置時取用、再以 JSON 交給 src/client/volunteer.js，其他頁一個位元組都不多付。
//
// 欄位順序同 i18n.js：zh-TW, en, ja, tl, vi, id, th。
// INTRO：頁首說明，七語齊備（ja／tl／vi／id／th 是機器翻譯初稿——正好是志工的第一批任務）。
// APP：操作介面，目前只有 zh-TW 與 en；其他語言頁的操作區整塊以英文顯示並標 lang="en"（不混語言）。
export const VOL_ORDER = ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th'];

export const INTRO = {
  title: ['母語志工：一起校閱網站譯文', 'Native-speaker volunteers: help review our translations', 'ネイティブボランティア：翻訳の校閲にご協力ください', 'Mga boluntaryong katutubong tagapagsalita: tumulong suriin ang aming mga salin', 'Tình nguyện viên bản ngữ: cùng rà soát bản dịch của trang web', 'Relawan penutur asli: bantu periksa terjemahan kami', 'อาสาสมัครเจ้าของภาษา: ช่วยตรวจทานคำแปลของเว็บไซต์'],
  lead: [
    '這個網站的外語版多半先由 AI 翻譯。AI 會把數字、藥名、對象翻錯，也常常讀起來不自然。如果你的母語是英文、日文、他加祿文、越南文、印尼文或泰文，歡迎幫我們一段一段看過：看起來對就按「正確」，不對就改成你會怎麼說。',
    'Most foreign-language pages on this site were first translated by AI. AI gets numbers, drug names and eligibility wrong, and often sounds unnatural. If your native language is English, Japanese, Tagalog, Vietnamese, Indonesian or Thai, please review the text one passage at a time: mark it correct, or rewrite it the way you would say it.',
    'このサイトの外国語版の多くは、まずAIが翻訳しています。AIは数字・薬の名前・対象者を誤訳することがあり、不自然な表現も少なくありません。母語が英語・日本語・タガログ語・ベトナム語・インドネシア語・タイ語の方は、一段落ずつ確認してください。正しければ「正しい」、違えばあなたの言い方に直してください。',
    'Karamihan sa mga pahina sa ibang wika ay unang isinalin ng AI. Nagkakamali ang AI sa mga numero, pangalan ng gamot at kung sino ang kwalipikado, at madalas hindi natural ang tunog. Kung katutubo kang nagsasalita ng English, Japanese, Tagalog, Vietnamese, Indonesian o Thai, tulungan kaming suriin ang bawat talata: markahan itong tama, o isulat muli sa paraang sasabihin mo.',
    'Phần lớn các trang tiếng nước ngoài trên trang web này được AI dịch trước. AI có thể dịch sai con số, tên thuốc, đối tượng áp dụng và câu văn thường không tự nhiên. Nếu tiếng mẹ đẻ của bạn là tiếng Anh, Nhật, Tagalog, Việt, Indonesia hoặc Thái, hãy giúp chúng tôi xem từng đoạn: đúng thì bấm “Đúng”, sai thì sửa lại theo cách bạn sẽ nói.',
    'Sebagian besar halaman berbahasa asing di situs ini pertama kali diterjemahkan oleh AI. AI bisa salah menerjemahkan angka, nama obat, dan sasaran, serta sering terdengar tidak alami. Jika bahasa ibu Anda Inggris, Jepang, Tagalog, Vietnam, Indonesia, atau Thai, bantu kami memeriksa paragraf demi paragraf: tandai benar, atau tulis ulang seperti cara Anda mengatakannya.',
    'หน้าภาษาต่างประเทศส่วนใหญ่ของเว็บไซต์นี้แปลด้วย AI ก่อน AI อาจแปลตัวเลข ชื่อยา และกลุ่มเป้าหมายผิด และมักอ่านไม่เป็นธรรมชาติ หากภาษาแม่ของคุณคือภาษาอังกฤษ ญี่ปุ่น ตากาล็อก เวียดนาม อินโดนีเซีย หรือไทย ช่วยเราตรวจทีละย่อหน้า: ถูกต้องให้กด “ถูกต้อง” ถ้าไม่ถูกให้แก้เป็นแบบที่คุณจะพูด',
  ],
  how: ['怎麼運作', 'How it works', '仕組み', 'Paano ito gumagana', 'Cách thức hoạt động', 'Cara kerjanya', 'วิธีการทำงาน'],
  step1: ['校閱：一位志工逐段看過，標「正確」「要修改」或「不確定」。', 'Review: one volunteer goes through each passage and marks it correct, needs a fix, or unsure.', '校閲：ボランティア1人が段落ごとに「正しい」「要修正」「わからない」を付けます。', 'Suriin: isang boluntaryo ang titingin sa bawat talata at magmamarka ng tama, kailangang ayusin, o hindi sigurado.', 'Rà soát: một tình nguyện viên xem từng đoạn và đánh dấu đúng, cần sửa hoặc không chắc.', 'Tinjau: satu relawan memeriksa tiap paragraf dan menandai benar, perlu diperbaiki, atau tidak yakin.', 'ตรวจทาน: อาสาสมัครหนึ่งคนดูทีละย่อหน้า แล้วเลือก ถูกต้อง ต้องแก้ไข หรือ ไม่แน่ใจ'],
  step2: ['複核：另一位有經驗的志工獨立再看一次；兩人意見不同時，由語言召集人裁決。', 'Check: a second, experienced volunteer checks independently; if the two disagree, a language lead decides.', '再確認：経験のある別のボランティアが独立して確認し、意見が分かれたら言語リーダーが判断します。', 'Pagsusuri muli: isa pang may karanasang boluntaryo ang titingin nang hiwalay; kapag hindi magkasundo, ang language lead ang magpapasya.', 'Kiểm tra lại: một tình nguyện viên có kinh nghiệm khác xem độc lập; nếu hai người không thống nhất, trưởng nhóm ngôn ngữ sẽ quyết định.', 'Periksa ulang: relawan berpengalaman lain memeriksa secara terpisah; jika berbeda pendapat, koordinator bahasa yang memutuskan.', 'ตรวจซ้ำ: อาสาสมัครที่มีประสบการณ์อีกคนตรวจแยกกัน หากเห็นไม่ตรงกัน หัวหน้ากลุ่มภาษาจะเป็นผู้ตัดสิน'],
  step3: ['上線：疾病、疫苗、澄清等醫療重點內容，再由疾管署權責單位確認意思沒有改變；其他內容志工共識後由同事上架。', 'Publish: for key medical content (diseases, vaccines, fact-checks) the responsible Taiwan CDC unit confirms the meaning is unchanged; other content is published by staff once volunteers agree.', '公開：疾病・ワクチン・デマ訂正などの重要な医療情報は、担当部署が意味が変わっていないことを確認します。その他はボランティアの合意後に職員が公開します。', 'Paglathala: para sa pangunahing nilalamang medikal (sakit, bakuna, fact-check), kinukumpirma ng responsableng yunit ng Taiwan CDC na hindi nagbago ang kahulugan; ang iba ay inilalathala ng kawani kapag nagkasundo ang mga boluntaryo.', 'Xuất bản: với nội dung y tế quan trọng (bệnh, vắc-xin, đính chính), đơn vị phụ trách của CDC Đài Loan xác nhận ý nghĩa không thay đổi; nội dung khác được nhân viên đăng sau khi tình nguyện viên thống nhất.', 'Terbit: untuk konten medis utama (penyakit, vaksin, klarifikasi), unit Taiwan CDC yang bertanggung jawab memastikan maknanya tidak berubah; konten lain diterbitkan staf setelah relawan sepakat.', 'เผยแพร่: เนื้อหาทางการแพทย์สำคัญ (โรค วัคซีน ข้อชี้แจง) หน่วยงานรับผิดชอบของ CDC ไต้หวันจะยืนยันว่าความหมายไม่เปลี่ยน เนื้อหาอื่นเจ้าหน้าที่จะเผยแพร่เมื่ออาสาสมัครเห็นตรงกัน'],
  credit: ['你的每一段校閱都會記錄下來（看了幾段、修改被採用幾段、投入時間）。怎麼回饋（例如志願服務時數、感謝狀、具名致謝）還在規劃，會依這份紀錄決定。', 'Every passage you review is recorded (passages reviewed, fixes accepted, time spent). How we thank volunteers (for example volunteer-service hours, certificates, or named credit) is still being planned and will be based on this record.', 'あなたの校閲はすべて記録されます（確認した段落数、採用された修正、時間）。お礼の方法（ボランティア時間の認定、感謝状、お名前の掲載など）は検討中で、この記録に基づいて決めます。', 'Itinatala ang bawat talatang sinuri mo (ilang talata, ilang pagwawasto ang tinanggap, oras na ginugol). Pinaplano pa kung paano kami magpapasalamat (hal. oras ng boluntaryong serbisyo, sertipiko, o pagbanggit ng pangalan) at ibabatay ito sa talaang ito.', 'Mỗi đoạn bạn rà soát đều được ghi lại (số đoạn đã xem, số chỗ sửa được chấp nhận, thời gian bỏ ra). Cách cảm ơn tình nguyện viên (ví dụ giờ phục vụ tình nguyện, giấy khen, ghi tên cảm ơn) đang được lên kế hoạch và sẽ dựa trên hồ sơ này.', 'Setiap paragraf yang Anda tinjau dicatat (jumlah paragraf, perbaikan yang diterima, waktu). Cara kami berterima kasih (misalnya jam layanan relawan, sertifikat, atau pencantuman nama) masih direncanakan dan akan didasarkan pada catatan ini.', 'ทุกย่อหน้าที่คุณตรวจจะถูกบันทึก (จำนวนย่อหน้า การแก้ไขที่ได้รับการยอมรับ เวลาที่ใช้) วิธีขอบคุณอาสาสมัคร (เช่น ชั่วโมงอาสา ใบประกาศ หรือการระบุชื่อขอบคุณ) อยู่ระหว่างวางแผนและจะอิงจากบันทึกนี้'],
  privacy: ['我們只需要一個暱稱與你的母語；是否公開暱稱致謝由你決定。校閱紀錄不會寫進網站原始碼，網站上的審稿人只會出現志工代號（例如 V-0012）。', 'We only need a nickname and your native language; you choose whether your nickname is shown in our thanks. Your records are not stored in the website source; reviewed pages only show a volunteer code (e.g. V-0012).', '必要なのはニックネームと母語だけです。感謝欄にニックネームを載せるかはあなたが選べます。記録はサイトのソースには保存されず、ページにはボランティア番号（例：V-0012）だけが表示されます。', 'Palayaw at katutubong wika lang ang kailangan namin; ikaw ang magpapasya kung ipapakita ang palayaw mo sa pasasalamat. Hindi itinatago ang iyong talaan sa source ng website; code ng boluntaryo lang (hal. V-0012) ang makikita sa mga pahina.', 'Chúng tôi chỉ cần biệt danh và tiếng mẹ đẻ của bạn; bạn quyết định có hiện biệt danh trong lời cảm ơn hay không. Hồ sơ không lưu trong mã nguồn trang web; trang đã duyệt chỉ ghi mã tình nguyện viên (ví dụ V-0012).', 'Kami hanya perlu nama panggilan dan bahasa ibu Anda; Anda yang memilih apakah nama panggilan ditampilkan dalam ucapan terima kasih. Catatan Anda tidak disimpan di kode sumber situs; halaman hanya menampilkan kode relawan (mis. V-0012).', 'เราต้องการเพียงชื่อเล่นและภาษาแม่ของคุณ คุณเลือกได้ว่าจะแสดงชื่อเล่นในรายชื่อขอบคุณหรือไม่ บันทึกไม่ถูกเก็บในซอร์สโค้ดของเว็บไซต์ หน้าที่ตรวจแล้วจะแสดงเพียงรหัสอาสาสมัคร (เช่น V-0012)'],
  proto: ['原型示範：資料只存在這個瀏覽器（localStorage），不會送出。可以切換示範志工，一個人走完校閱、複核、裁決，再到後台「志工校閱」看同事那一步。', 'Prototype demo: data stays in this browser (localStorage) and is not sent anywhere. Switch between demo volunteers to walk through review, check and decision, then see the staff step in the admin “Volunteer review” page.', 'プロトタイプのデモです。データはこのブラウザー内だけに保存され、送信されません。', 'Prototype na demo: nananatili ang datos sa browser na ito at hindi ipinapadala.', 'Bản demo nguyên mẫu: dữ liệu chỉ lưu trong trình duyệt này và không được gửi đi.', 'Demo prototipe: data hanya tersimpan di peramban ini dan tidak dikirim.', 'ต้นแบบสาธิต: ข้อมูลอยู่ในเบราว์เซอร์นี้เท่านั้นและไม่ถูกส่งออกไป'],
  ui: ['操作介面目前只有中文與英文；把這個介面翻成你的語言，也是第一批志工任務之一。', 'The working area is currently in Chinese and English only; translating it into your language is one of the first volunteer tasks.', '作業画面は現在中国語と英語のみです。', 'Chinese at English lang muna ang lugar ng trabaho.', 'Khu vực làm việc hiện chỉ có tiếng Trung và tiếng Anh; dịch nó sang ngôn ngữ của bạn cũng là một trong những nhiệm vụ đầu tiên.', 'Area kerja saat ini hanya dalam bahasa Mandarin dan Inggris.', 'พื้นที่ทำงานตอนนี้มีเฉพาะภาษาจีนและอังกฤษ'],
  noscript: ['校閱工具需要 JavaScript。', 'The review tool needs JavaScript.', '校閲ツールにはJavaScriptが必要です。', 'Kailangan ng JavaScript ang review tool.', 'Công cụ rà soát cần JavaScript.', 'Alat tinjauan memerlukan JavaScript.', 'เครื่องมือตรวจทานต้องใช้ JavaScript'],
};

/** 操作介面（zh-TW, en）。{x} 是變數 */
export const APP = {
  'who.h': ['你是哪一位志工', 'Who are you?'],
  'who.demo': ['示範身分', 'Demo volunteer'],
  'who.none': ['（尚未選擇）', '(not selected)'],
  'who.new': ['我要報名', 'Sign up'],
  'who.level': ['等級', 'Level'],
  'who.points': ['貢獻點數', 'Points'],
  'lv.0': ['L0 新手（第一份校閱就是入門測驗）', 'L0 Newcomer (your first review is the entry test)'],
  'lv.1': ['L1 校閱志工', 'L1 Reviewer'],
  'lv.2': ['L2 複核志工', 'L2 Checker'],
  'lv.3': ['L3 語言召集人', 'L3 Language lead'],
  'reg.h': ['報名當志工', 'Sign up as a volunteer'],
  'reg.nick': ['暱稱', 'Nickname'],
  'reg.langs': ['母語（可複選）', 'Native language(s)'],
  'reg.credit': ['願意在致謝榜顯示我的暱稱', 'Show my nickname in the thank-you list'],
  'reg.contact': ['聯絡信箱（正式版存在機關資料庫，示範只留遮罩）', 'Contact email (stored by the agency in production; the demo keeps only a masked copy)'],
  'reg.agree': ['我了解：我校閱的譯文會以疾管署名義公開，我同意以志工代號記錄貢獻。', 'I understand my edits will be published under Taiwan CDC’s name, and my contribution is recorded under a volunteer code.'],
  'reg.submit': ['報名', 'Sign up'],
  'reg.done': ['報名完成，你的志工代號是 {vid}。', 'You are signed up. Your volunteer code is {vid}.'],
  'tabs.tasks': ['任務', 'Tasks'],
  'tabs.me': ['我的貢獻', 'My contribution'],
  'tabs.board': ['致謝榜', 'Thank-you list'],
  'tasks.lang': ['語言', 'Language'],
  'tasks.only': ['只看我現在能做的', 'Only tasks I can do now'],
  'tasks.count': ['{n} 個任務', '{n} tasks'],
  'tasks.tier1': ['醫療重點', 'Key medical'],
  'tasks.tier2': ['一般', 'General'],
  'tasks.segs': ['{n} 段 · 約 {w} 字', '{n} passages · ~{w} words'],
  'tasks.go.review': ['開始校閱', 'Start review'],
  'tasks.go.check': ['開始複核', 'Start check'],
  'tasks.go.resolve': ['裁決', 'Decide'],
  'tasks.none': ['這個語言目前沒有待校閱的內容。', 'Nothing to review in this language right now.'],
  'tasks.pickWho': ['先在上面選一位志工或報名，才能開始。', 'Choose a volunteer or sign up above to start.'],
  'st.open': ['待校閱', 'To review'], 'st.reviewing': ['校閱中', 'In review'], 'st.awaiting-check': ['待複核', 'To check'], 'st.checking': ['複核中', 'Being checked'],
  'st.dispute': ['待召集人裁決', 'Awaiting lead'], 'st.unit-review': ['待權責單位確認', 'Awaiting CDC unit'], 'st.ready': ['待同事上架', 'Awaiting staff'], 'st.published': ['已上線', 'Published'], 'st.returned': ['退回重做', 'Returned'],
  'work.back': ['← 回任務清單', '← Back to tasks'],
  'work.draft': ['這是機器翻譯草稿，不是正式資訊；正式內容以中文版為準。', 'This is a machine-translation draft, not official information. The Chinese version is authoritative.'],
  'work.page': ['看中文正式頁', 'Open the official Chinese page'],
  'work.source': ['中文原文', 'Chinese source'],
  'work.machine': ['機器翻譯', 'Machine translation'],
  'work.byA': ['校閱者（{vid}）', 'Reviewer ({vid})'],
  'work.byB': ['複核者（{vid}）', 'Checker ({vid})'],
  'work.nosrc': ['（中文版沒有對應的欄位，請對照中文正式頁）', '(no matching field in the Chinese version; compare with the official page)'],
  'v.ok': ['正確', 'Correct'], 'v.fix': ['要修改', 'Needs a fix'], 'v.unsure': ['不確定', 'Unsure'],
  'v.agree': ['同意', 'Agree'], 'v.edit': ['我會改成', 'I would change it'],
  'v.text': ['修改後的譯文', 'Your corrected translation'],
  'v.reason': ['主要問題', 'Main problem'],
  'r.meaning': ['意思錯', 'Wrong meaning'], 'r.omission': ['漏譯', 'Missing text'], 'r.term': ['術語', 'Terminology'], 'r.number': ['數字或單位', 'Number or unit'], 'r.fluency': ['不自然', 'Unnatural'], 'r.grammar': ['文法', 'Grammar'],
  'qa.h': ['自動檢查', 'Automatic checks'],
  'work.progress': ['已表態 {n} / {t} 段', '{n} of {t} passages done'],
  'work.submit.review': ['送出校閱', 'Submit review'],
  'work.submit.check': ['送出複核', 'Submit check'],
  'work.submit.resolve': ['送出裁決', 'Submit decision'],
  'work.unsureA': ['校閱者標「不確定」，請表態', 'The reviewer was unsure — please decide'],
  'res.a': ['採用校閱者', 'Use reviewer’s'], 'res.b': ['採用複核者', 'Use checker’s'], 'res.own': ['我的版本', 'My version'],
  'gold.caught': ['你抓到了一個刻意放進去的數字錯誤（{was} 被改成 {wrong}）。這是注意力檢查，謝謝你看得這麼仔細！', 'You caught a number we changed on purpose ({was} → {wrong}). That was an attention check — thank you for reading carefully!'],
  'gold.missed': ['有一段我們刻意把數字 {was} 改成 {wrong}，這次沒被標出來。醫療資訊裡數字最要緊，下次請特別留意。', 'In one passage we changed {was} to {wrong} on purpose and it was not flagged. Numbers matter most in health information — please watch for them.'],
  'done.review': ['已送出，等另一位志工複核。', 'Submitted. Another volunteer will check it.'],
  'done.check': ['已送出。', 'Submitted.'],
  'me.h': ['我的貢獻', 'My contribution'],
  'me.points': ['點數', 'Points'], 'me.segments': ['校閱段落', 'Passages reviewed'], 'me.checks': ['複核段落', 'Passages checked'], 'me.kept': ['修改被採用', 'Fixes accepted'], 'me.over': ['修改被推翻', 'Fixes overruled'],
  'me.acc': ['修改採用率', 'Fix acceptance'], 'me.gold': ['注意力檢查', 'Attention checks'], 'me.hours': ['投入時數（估）', 'Hours (est.)'], 'me.words': ['看過字數', 'Words read'], 'me.pub': ['參與上線的任務', 'Tasks published'],
  'me.formula': ['點數公式 {v}：看一段 1 點、修改被採用 3 點、複核 1 點、複核抓到錯 2 點、裁決 2 點、抓到注意力檢查 2 點、漏掉 −3 點；醫療重點內容 ×2。公式會調整，原始紀錄會保留，改公式就重算。', 'Points formula {v}: 1 per passage reviewed, 3 per accepted fix, 1 per passage checked, 2 per error caught in check, 2 per decision, 2 per attention check caught, −3 if missed; key medical content ×2. The formula may change; raw records are kept and recalculated.'],
  'me.next': ['升 L2（可以複核）：看過 {s} 段、修改採用率 ≥ {a}%、至少 {g} 次注意力檢查且抓到 ≥ {r}%。', 'To reach L2 (checker): {s} passages, ≥{a}% fixes accepted, at least {g} attention checks with ≥{r}% caught.'],
  'board.h': ['致謝榜', 'Thank-you list'],
  'board.anon': ['另有 {n} 位匿名志工', 'Plus {n} anonymous volunteers'],
  'board.empty': ['還沒有人。', 'No one yet.'],
  'board.all': ['全部語言', 'All languages'],
  'err.generic': ['出了點問題：{m}', 'Something went wrong: {m}'],
};

/** 取某語言的一組字串（INTRO：七語；APP：zh-TW 或 en） */
export function volunteerStrings(lang) {
  const i = Math.max(0, VOL_ORDER.indexOf(lang));
  const intro = Object.fromEntries(Object.entries(INTRO).map(([k, v]) => [k, v[i] ?? v[1]]));
  const appLang = lang === 'zh-TW' ? 'zh-TW' : 'en';
  const app = Object.fromEntries(Object.entries(APP).map(([k, v]) => [k, v[appLang === 'zh-TW' ? 0 : 1]]));
  return { intro, app, appLang };
}
