// 第九十輪：影音逐字稿（字幕檔、YouTube 字幕、影片自動聽寫）→ 摘要，與上傳圖片的模型建議替代文字（docs/media-ai-assist.md）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../src/client/admin/media-assist-core.js';
import { mediaChecks, buildExport, itemToForm } from '../src/client/admin/preprocess.js';
import { createAiAssist, aiAssistFromEnv } from '../scripts/lib/gateway/ai-assist.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { principalFrom, normAccount } from '../scripts/lib/gateway/auth.mjs';
import { adGroupsOf, DEMO_ACCOUNTS, makeSession } from '../src/client/admin/auth-rules.js';
import { validateSite } from '../scripts/lib/validate.mjs';
import { govern } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ───────── 字幕檔 ───────── */
test('parseCaptions：SRT、VTT（含講者、樣式標記）、SBV、純文字都能讀；格式由內容或副檔名判斷', () => {
  const srt = '1\r\n00:00:00,000 --> 00:00:02,500\r\n<i>大家好</i>\r\n\r\n2\r\n00:00:02,600 --> 00:00:05,000\r\n今天要講登革熱\r\n';
  const a = C.parseCaptions(srt, 'x.srt');
  assert.equal(a.format, 'srt');
  assert.deepEqual(a.cues, [{ start: 0, end: 2.5, text: '大家好' }, { start: 2.6, end: 5, text: '今天要講登革熱' }]);
  const vtt = 'WEBVTT\nLanguage: zh-TW\n\nNOTE 備註\n\n00:01.000 --> 00:03.000 align:start\n<v 里長>每週六巡一次\n\n01:02:03.500 --> 01:02:05.000\n{\\an8}最後一句';
  const b = C.parseCaptions(vtt);
  assert.equal(b.format, 'vtt');
  assert.deepEqual(b.cues.map((c) => [c.start, c.text]), [[1, '里長：每週六巡一次'], [3723.5, '最後一句']]);
  const sbv = '0:00:01.000,0:00:02.000\n第一句\n\n0:00:02.500,0:00:04.000\n第二句';
  assert.deepEqual(C.parseCaptions(sbv, 'a.sbv').cues.map((c) => c.text), ['第一句', '第二句']);
  assert.equal(C.parseCaptions(sbv).format, 'sbv', '沒有副檔名也認得 SBV');
  const t = C.parseCaptions('第一段\n\n第二段', 'note.txt');
  assert.equal(t.format, 'text'); assert.equal(t.cues[0].start, null);
});

// 第一百輪（#222）：沒有自動字幕標記的檔案不再自動去重；呼叫端確定是自動滾動字幕（YouTube asr 軌、同事按按鈕）才傳 rolling: true
test('YouTube 自動字幕的滾動重複只留新增的字；完全相同的段落併掉（呼叫端確定是滾動字幕時）', () => {
  const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n防疫\n\n00:00:02.000 --> 00:00:03.000\n防疫\n人人有責\n\n00:00:03.000 --> 00:00:04.000\n人人有責\n\n00:00:04.000 --> 00:00:05.000\n人人有責請洗手';
  assert.deepEqual(C.parseCaptions(vtt, '', { rolling: true }).cues.map((c) => c.text), ['防疫', '人人有責', '請洗手']);
  assert.equal(C.parseCaptions(vtt).cues.length, 4, '沒有明確標記、也沒有人選定 ⇒ 保留原句');
});

test('一般字幕保留原文：隔開的重複句、SRT 裡相連的重複句、人工 VTT 偶爾一句重複都不截（外部回饋：「先看地圖，再找入口」被截成「，再找入口」）', () => {
  const srt = '1\n00:00:00,000 --> 00:00:02,000\n先看地圖\n\n2\n00:00:05,000 --> 00:00:07,000\n先看地圖，再找入口\n';
  const a = C.parseCaptions(srt, 'a.srt');
  assert.deepEqual(a.cues.map((c) => c.text), ['先看地圖', '先看地圖，再找入口']);
  assert.equal(a.rolling, false);
  const srtTouching = '1\n00:00:00,000 --> 00:00:02,000\n先看地圖\n\n2\n00:00:02,000 --> 00:00:04,000\n先看地圖，再找入口\n';
  assert.deepEqual(C.parseCaptions(srtTouching, 'b.srt').cues.map((c) => c.text), ['先看地圖', '先看地圖，再找入口'], 'SRT 不會是 YouTube 滾動字幕');
  const vttGap = 'WEBVTT\n\n00:00.000 --> 00:02.000\n先看地圖\n\n00:05.000 --> 00:07.000\n先看地圖，再找入口';
  assert.deepEqual(C.parseCaptions(vttGap).cues.map((c) => c.text), ['先看地圖', '先看地圖，再找入口'], 'VTT 但時間不相連');
  const human = ['WEBVTT', '', '00:00.000 --> 00:02.000', '大家好', '', '00:02.000 --> 00:04.000', '大家好，我是里長', '', '00:04.000 --> 00:06.000', '今天來談登革熱', '', '00:06.000 --> 00:08.000', '記得巡倒清刷', '', '00:08.000 --> 00:10.000', '下雨後再巡一次', '', '00:10.000 --> 00:12.000', '發燒請就醫'].join('\n');
  const h = C.parseCaptions(human);
  assert.equal(h.rolling, false, '五組相鄰只有一組像滾動，未達三成');
  assert.equal(h.cues[1].text, '大家好，我是里長');
});

test('真正的 YouTube 滾動字幕：時間相連、大多數段落重複上一段最後一行 ⇒ 標 rollingSuspect；確定是滾動字幕（rolling: true）才去重並標 rolling', () => {
  const vtt = ['WEBVTT', 'Kind: captions', '', '00:00:00.000 --> 00:00:02.000', '先看地圖', '', '00:00:02.000 --> 00:00:04.000', '先看地圖', '再找入口', '', '00:00:04.000 --> 00:00:06.000', '再找入口', '按下搜尋', '', '00:00:06.000 --> 00:00:08.000', '按下搜尋就好了'].join('\n');
  assert.equal(C.parseCaptions(vtt, 'auto.vtt').rollingSuspect, true);
  const r = C.parseCaptions(vtt, 'auto.vtt', { rolling: true });
  assert.equal(r.rolling, true);
  assert.deepEqual(r.cues.map((c) => c.text), ['先看地圖', '再找入口', '按下搜尋', '就好了']);
  assert.equal(C.cuesToTranscript(r.cues), '[00:00] 先看地圖，再找入口，按下搜尋，就好了。');
});

test('cuesToTranscript：沒章節時每段落標 [mm:ss]；有章節就用站上既有的 **[mm:ss] 章節** 格式；中文字幕之間補逗號、段尾補句號', () => {
  const cues = [{ start: 0, end: 2, text: '大家好' }, { start: 2.1, end: 4, text: '今天講登革熱' }, { start: 9, end: 12, text: '記得巡倒清刷' }, { start: 12.2, end: 14, text: '志工：下雨後要再巡一次' }];
  assert.equal(C.cuesToTranscript(cues), '[00:00] 大家好，今天講登革熱。\n\n[00:09] 記得巡倒清刷。\n\n[00:12] 志工：下雨後要再巡一次。');
  assert.equal(C.cuesToTranscript(cues, { chapters: [{ t: 0, label: '開場' }, { t: 8, label: '四步驟' }] }), '**[00:00] 開場**\n\n大家好，今天講登革熱。\n\n**[00:08] 四步驟**\n\n記得巡倒清刷。\n\n志工：下雨後要再巡一次。');
  assert.equal(C.cuesToTranscript([{ start: 0, end: 1, text: 'Wash your hands' }, { start: 1, end: 2, text: 'with soap.' }]), '[00:00] Wash your hands with soap.');
  assert.equal(C.fmtTime(3723), '1:02:03');
});

test('captionLangFrom 與 segmentsToCues：檔名或 VTT 標頭判斷字幕語言；辨識段落加上分段起點', () => {
  assert.equal(C.captionLangFrom('dengue.zh-TW.srt'), 'zh-TW');
  assert.equal(C.captionLangFrom('dengue.en.vtt'), 'en');
  assert.equal(C.captionLangFrom('x.vtt', 'WEBVTT\nLanguage: vi\n'), 'vi');
  assert.equal(C.captionLangFrom('video.srt'), '');
  assert.deepEqual(C.segmentsToCues([{ start: 1, end: 2, text: ' 你好 ' }, { start: 3, end: 4, text: '' }], 300), [{ start: 301, end: 302, text: '你好' }]);
});

test('simplifiedChars：辨識結果有簡體字會被點出來（開源 Whisper 對華語常輸出簡體）', () => {
  assert.deepEqual(C.simplifiedChars('这个疫苗要接种两剂'), ['这', '种']);
  assert.deepEqual(C.simplifiedChars('這個疫苗要接種兩劑'), []);
});

/* ───────── 摘要 ───────── */
test('summarizeTranscript：多句抽取式、照原順序、不超過 120 字、略過開場客套；13 支示範影片都產生得出摘要', () => {
  const md = '**[00:00] 開場**\n\n旁白：大家好，歡迎收看疾管署衛教影片。\n\n**[00:10] 重點**\n\n旁白：登革熱是由埃及斑蚊和白線斑蚊傳播。防治登革熱最重要的是清除孳生源，記住巡倒清刷。出現發燒、頭痛請儘速就醫，並告知旅遊史。\n\n謝謝收看，我們下次見。';
  const r = C.summarizeTranscript(md, { title: '登革熱防治：巡倒清刷' });
  assert.ok(r.summary.length <= 120 && r.summary.length > 20, r.summary);
  assert.doesNotMatch(r.summary, /大家好|謝謝收看|旁白|\[00/);
  assert.match(r.summary, /巡倒清刷/);
  assert.deepEqual(r.picked, [...r.picked].sort((a, b) => a - b));
  for (const f of fs.readdirSync(path.join(ROOT, 'content/media'))) {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/media', f), 'utf8'));
    const s = C.summarizeTranscript(j.transcriptMarkdown, { title: j.title }).summary;
    assert.ok(s.length >= 30 && s.length <= 120, `${f}: ${s}`);
  }
});

test('guardSummary：模型摘要的數字一定要出現在逐字稿，超過字數太多也退回', () => {
  const tr = '建議出國前 2 到 4 週評估接種一劑 MMR 疫苗。';
  assert.equal(C.guardSummary('出國前 2 到 4 週評估接種 MMR。', tr).ok, true);
  const bad = C.guardSummary('出國前 6 週接種 2 劑 MMR。', tr);
  assert.equal(bad.ok, false); assert.match(bad.problems[0], /6/);
  assert.equal(C.guardSummary('字'.repeat(200), tr).ok, false);
});

/* ───────── 替代文字 ───────── */
test('cleanAltText：去掉「這是一張圖片顯示」開頭、太長在標點截斷、模型不確定時提醒', () => {
  assert.equal(C.cleanAltText('這是一張圖片顯示：里長帶志工清除積水容器').alt, '里長帶志工清除積水容器');
  assert.equal(C.cleanAltText('「洗手五步驟海報」').alt, '洗手五步驟海報');
  const long = C.cleanAltText(`${'海報標題寫著防疫一起來，'.repeat(20)}`);
  assert.ok(long.alt.length <= 150); assert.match(long.warnings[0], /截短/);
  assert.match(C.cleanAltText('可能是一位醫師在打針').warnings.join(), /不確定/);
  assert.match(C.altContextText({ title: '登革熱防治', caption: '圖一、巡倒清刷', fileName: 'a.png' }), /登革熱防治[\s\S]*圖一、巡倒清刷[\s\S]*a\.png/);
});

/* ───────── 聲音 ───────── */
test('encodeWav 與 planChunks：16 kHz 單聲道 WAV 標頭正確；長聲音切成 ≤ 5 分鐘、切點落在安靜處', () => {
  const wav = C.encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000);
  const v = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF'); assert.equal(v.getUint32(24, true), 16000); assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getInt16(46, true), 32767); assert.equal(v.getInt16(48, true), -32768); assert.equal(wav.length, 44 + 8);
  const rate = 100; // 用很低的取樣率模擬，只看切法
  const s = new Float32Array(rate * 700).fill(0.5);
  s.fill(0, rate * 296, rate * 297); // 第 296 秒有一段安靜
  const ch = C.planChunks(s, rate, { chunkSec: 300, searchSec: 8 });
  assert.equal(ch[0].start, 0); assert.ok(Math.abs(ch[0].end - rate * 296) <= rate / 10, `切點 ${ch[0].end / rate}s`);
  assert.equal(ch.at(-1).end, s.length);
  for (const c of ch) assert.ok(c.end - c.start <= rate * 300);
  assert.equal(C.bytesToBase64(new Uint8Array([1, 2, 3])), 'AQID');
  assert.match(C.asrPrompt({ title: '登革熱', terms: ['登革熱', '屈公病', '登革熱'] }), /繁體中文.*主題：登革熱.*登革熱、屈公病。$/);
});

/* ───────── 治理：自動逐字稿要校對 ───────── */
test('mediaChecks 與匯出：自動聽寫／YouTube 自動字幕沒勾校對 ⇒ 錯誤；來源與校對寫進 content JSON，修改時帶回表單', () => {
  const base = { transcript: '逐字稿'.repeat(30), producedAt: '2026-12-01', basedOn: ['disease.dengue'], label: 'x', youtube: '', chapters: '', captions: ['zh-TW'] };
  assert.ok(mediaChecks({ ...base, transcriptSource: 'asr' }).some((c) => c.level === 'error' && /尚未校對/.test(c.title)));
  assert.ok(!mediaChecks({ ...base, transcriptSource: 'asr', transcriptProofread: true }).some((c) => /尚未校對/.test(c.title)));
  assert.ok(!mediaChecks({ ...base, transcriptSource: 'captions-file' }).some((c) => /尚未校對/.test(c.title)));
  const st = { type: 'media', id: 'media.test-x', title: '測試', owner: 'unit.acute-infectious', audience: ['public'], tasks: [], basedOn: ['disease.dengue'], langs: {}, summary: '摘要', body: '', extra: { mediaType: 'video', youtube: '', producedAt: '2026-12-01', transcript: '逐字稿', transcriptSource: 'asr', transcriptProofread: true } };
  const out = buildExport({ ...st, today: '2026-12-15' });
  assert.equal(out.transcriptSource, 'asr'); assert.equal(out.transcriptProofread, true);
  const back = itemToForm(out);
  assert.equal(back.extra.transcriptSource, 'asr'); assert.equal(back.extra.transcriptProofread, true);
  const manual = buildExport({ ...st, today: '2026-12-15', extra: { ...st.extra, transcriptSource: 'manual', transcriptProofread: false } });
  assert.equal('transcriptSource' in manual, false, '人工輸入不寫來源欄位（舊內容一樣）');
});

test('建置驗證：已發布的影音若逐字稿是機器產生且沒標校對 ⇒ 建置失敗', () => {
  const site = govern();
  const m = site.all.find((x) => x.type === 'media' && x.status === 'published');
  m.transcriptSource = 'asr';
  assert.ok(validateSite(site).some((e) => e.includes(m.__file) && /transcriptProofread/.test(e)));
  m.transcriptProofread = true;
  assert.ok(!validateSite(site).some((e) => /transcriptProofread/.test(e)));
  delete m.transcriptSource; delete m.transcriptProofread;
});

/* ───────── 閘道 AI 端點 ───────── */
test('aiAssistFromEnv：沒設服務＝off；本機開發身分預設 mock；AI_ASSIST 可強制', () => {
  assert.deepEqual(Object.values(aiAssistFromEnv({}, { dev: false })).map((x) => x.mode), ['off', 'off', 'off']);
  assert.deepEqual(Object.values(aiAssistFromEnv({}, { dev: true })).map((x) => x.mode), ['mock', 'mock', 'mock']);
  assert.equal(aiAssistFromEnv({ ASR_URL: 'http://asr/v1/audio/transcriptions' }, { dev: true }).asr.mode, 'real');
  assert.equal(aiAssistFromEnv({ ASR_URL: 'http://x', AI_ASSIST: 'off' }).asr.mode, 'off');
});

const wavB64 = (sec = 2) => C.bytesToBase64(C.encodeWav(new Float32Array(16000 * sec), 16000));
const imgB64 = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');

test('YouTube 字幕（真服務路徑，以假 fetch 驗證）：refresh token 換存取權杖、列字幕軌、人工繁中優先於自動字幕、下載 VTT；不是本署影片回 403', async () => {
  const calls = [];
  const fetchImpl = async (u, init = {}) => {
    calls.push([String(u), init.method ?? 'GET', init.headers?.authorization ?? '']);
    if (String(u).startsWith('https://oauth2.googleapis.com/token')) { assert.match(String(init.body), /grant_type=refresh_token/); return new Response(JSON.stringify({ access_token: 'AT', expires_in: 3600 })); }
    if (String(u).includes('/captions?part=snippet&videoId=AAAAAAAAAAA')) return new Response(JSON.stringify({ items: [{ id: 'asr1', snippet: { language: 'zh-TW', trackKind: 'asr', name: '' } }, { id: 'en1', snippet: { language: 'en', trackKind: 'standard', name: 'English' } }, { id: 'tw1', snippet: { language: 'zh-TW', trackKind: 'standard', name: '中文（台灣）' } }] }));
    if (String(u).includes('/captions?part=snippet&videoId=BBBBBBBBBBB')) return new Response('{}', { status: 403 });
    if (String(u).includes('/captions/tw1?tfmt=vtt')) return new Response('WEBVTT\n\n00:00.000 --> 00:02.000\n你好');
    return new Response('{}', { status: 500 });
  };
  const audit = { rows: [], write(k, v) { this.rows.push([k, v]); } };
  const ai = createAiAssist(aiAssistFromEnv({ YOUTUBE_CLIENT_ID: 'c', YOUTUBE_CLIENT_SECRET: 's', YOUTUBE_REFRESH_TOKEN: 'r' }), { fetchImpl, audit });
  const r = await ai.route('POST', '/ai/youtube-captions', { youtubeId: 'AAAAAAAAAAA' }, { account: 'a' });
  assert.equal(r.track.kind, 'standard'); assert.equal(r.track.language, 'zh-TW'); assert.match(r.text, /你好/);
  assert.ok(calls.filter((c) => c[0].includes('googleapis.com/youtube')).every((c) => c[2] === 'Bearer AT'));
  await assert.rejects(ai.route('POST', '/ai/youtube-captions', { youtubeId: 'BBBBBBBBBBB' }, {}), (e) => e.status === 403 && /本署頻道/.test(e.message));
  await assert.rejects(ai.route('POST', '/ai/youtube-captions', { youtubeId: 'bad' }, {}), (e) => e.status === 400);
  assert.equal(calls.filter((c) => c[0].includes('oauth2')).length, 1, '存取權杖會快取');
  assert.equal(ai.pickTrack([{ id: 'a', snippet: { language: 'zh-TW', trackKind: 'asr' } }]).id, 'a', '只有自動字幕時用自動字幕');
  assert.ok(audit.rows.every(([k, v]) => k === 'ai-assist' && !JSON.stringify(v).includes('你好')), '稽核不記內容');
});

test('影片聽寫（OpenAI 相容 verbose_json）：送 WAV、語言、提示詞；不是 WAV 拒收；示範模式依長度切段', async () => {
  let form;
  const fetchImpl = async (u, init) => { form = init.body; assert.equal(init.headers.authorization, 'Bearer K'); return new Response(JSON.stringify({ text: '全部', segments: [{ start: 0, end: 1.5, text: '登革熱' }] })); };
  const ai = createAiAssist(aiAssistFromEnv({ ASR_URL: 'http://asr.local/v1/audio/transcriptions', ASR_KEY: 'K', ASR_MODEL: 'large-v3' }), { fetchImpl });
  const r = await ai.route('POST', '/ai/transcribe', { audio: wavB64(), title: '登革熱', terms: ['登革熱'] }, {});
  assert.deepEqual(r.segments, [{ start: 0, end: 1.5, text: '登革熱' }]);
  assert.equal(form.get('model'), 'large-v3'); assert.equal(form.get('language'), 'zh'); assert.equal(form.get('response_format'), 'verbose_json'); assert.match(form.get('prompt'), /登革熱/);
  await assert.rejects(ai.route('POST', '/ai/transcribe', { audio: imgB64 }, {}), (e) => e.code === 'bad_audio');
  const mock = createAiAssist(aiAssistFromEnv({}, { dev: true }));
  const m = await mock.route('POST', '/ai/transcribe', { audio: wavB64(10) }, {});
  assert.equal(m.provider, 'mock'); assert.equal(m.segments.at(-1).end, 10);
  const off = createAiAssist(aiAssistFromEnv({}));
  await assert.rejects(off.route('POST', '/ai/transcribe', { audio: wavB64() }, {}), (e) => e.status === 503 && /尚未啟用/.test(e.message));
});

test('摘要與替代文字（模型路徑）：數字不在逐字稿 ⇒ 退回抽取式；替代文字經清理；模型沒接時摘要仍回抽取式', async () => {
  let bodies = [];
  const reply = (obj) => new Response(JSON.stringify({ model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(obj) }] }));
  let next = null;
  const fetchImpl = async (u, init) => { bodies.push(JSON.parse(init.body)); return reply(next); };
  const ai = createAiAssist(aiAssistFromEnv({ AI_LLM_KEY: 'sk' }), { fetchImpl });
  const transcript = '旁白：建議出國前 2 到 4 週到旅遊醫學門診評估接種一劑 MMR 疫苗。回國後 21 天內發燒出疹請就醫。';
  next = { summary: '出國前 2 到 4 週評估接種 MMR，回國 21 天內發燒出疹要就醫。', keyPoints: ['出國前評估'] };
  const ok = await ai.route('POST', '/ai/summarize', { title: 'MMR', transcript }, {});
  assert.equal(ok.provider, 'llm'); assert.equal(ok.model, 'claude-x');
  assert.match(bodies[0].messages[0].content, /<transcript>/); assert.equal(bodies[0].output_config.format.type, 'json_schema');
  next = { summary: '出國前 8 週要打兩劑。', keyPoints: [] };
  const bad = await ai.route('POST', '/ai/summarize', { title: 'MMR', transcript }, {});
  assert.equal(bad.provider, 'extractive'); assert.match(bad.note, /8/);
  next = { kind: 'complex', alt: '這是一張圖片顯示2026年登革熱病例逐週上升', textInImage: '登革熱本土病例', longDescription: '- 第 30 週 5 例' };
  bodies = [];
  const alt = await ai.route('POST', '/ai/alt-text', { image: imgB64, mime: 'image/png', title: '登革熱疫情', caption: '圖一' }, {});
  assert.equal(alt.alt, '2026年登革熱病例逐週上升'); assert.equal(alt.kind, 'complex');
  assert.equal(bodies[0].messages[0].content[0].type, 'image'); assert.match(bodies[0].messages[0].content[1].text, /登革熱疫情/);
  await assert.rejects(ai.route('POST', '/ai/alt-text', { image: imgB64, mime: 'image/svg+xml' }, {}), (e) => e.code === 'bad_mime');
  const noLlm = createAiAssist(aiAssistFromEnv({}));
  assert.equal((await noLlm.route('POST', '/ai/summarize', { title: 'MMR', transcript }, {})).provider, 'extractive');
  await assert.rejects(noLlm.route('POST', '/ai/alt-text', { image: imgB64, mime: 'image/png' }, {}), (e) => e.status === 503);
});

test('HTTP 層：/api/gateway/ai/* 走閘道的身分與 CSRF；GET /ai/status 回各服務狀態；本機開發身分預設示範回應', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r86-'));
  fs.mkdirSync(path.join(d, 'seed'));
  const api = createGatewayApi({ stateFile: path.join(d, 'state.json'), auditFile: path.join(d, 'audit.jsonl'), outboxDir: path.join(d, 'outbox'), gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: path.join(d, 'seed') }), csrfSecret: 't' });
  const acct = DEMO_ACCOUNTS.find((a) => a.sub === 'demo-001');
  const p = principalFrom({ account: normAccount('demo-001'), name: acct.name, email: 'x@cdc-prototype.invalid', groups: adGroupsOf(acct) }, 'dev');
  const call = async (method, sub, body, extra = {}) => {
    const chunks = body ? [Buffer.from(JSON.stringify(body))] : [];
    const req = Object.assign((async function* () { for (const c of chunks) yield c; })(), { method, headers: { 'content-type': 'application/json', origin: 'http://localhost:4173', host: 'localhost:4173', 'sec-fetch-site': 'same-origin', 'x-csrf-token': api.csrfFor(p), [api.DEV_SESSION_HEADER]: Buffer.from(JSON.stringify(makeSession(acct))).toString('base64url'), ...extra }, socket: { remoteAddress: '127.0.0.1' } });
    const r = { headers: {}, statusCode: 0, body: '', setHeader(k, v) { r.headers[k] = v; }, end(b) { r.body = String(b ?? ''); } };
    await api.handle(req, r, `/api/gateway${sub}`, new URLSearchParams());
    return { status: r.statusCode, data: r.body ? JSON.parse(r.body) : null };
  };
  const st = await call('GET', '/ai/status');
  assert.equal(st.status, 200);
  assert.ok(['mock', 'off'].includes(st.data.asr));
  if (st.data.youtube === 'mock') {
    const yt = await call('POST', '/ai/youtube-captions', { youtubeId: 'AAAAAAAAAAA' });
    assert.equal(yt.status, 200); assert.match(yt.data.text, /^WEBVTT/);
    const tr = C.cuesToTranscript(C.parseCaptions(yt.data.text).cues);
    assert.match(C.summarizeTranscript(tr, { title: 'MMR' }).summary, /MMR/);
  }
  const noCsrf = await call('POST', '/ai/summarize', { title: 'x', transcript: 'y'.repeat(30) }, { 'x-csrf-token': 'bad' });
  assert.equal(noCsrf.status, 403);
  assert.equal((await call('POST', '/ai/nope', {})).status, 404);
  assert.match(fs.readFileSync(path.join(d, 'audit.jsonl'), 'utf8'), /ai-assist|csrf/);
});
