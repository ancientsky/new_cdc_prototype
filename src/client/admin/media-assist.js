// 第八十六輪：上架表單的 AI 輔助（docs/media-ai-assist.md）——影音「自動取得逐字稿 → 摘要」、圖片「模型建議替代文字」。
// 純規則在 media-assist-core.js；這裡只有 DOM、讀檔、抽音軌、呼叫閘道。
//
// 三種環境，按鈕行為不同（同事看到的訊息會說清楚為什麼）：
//   有閘道（正式環境、npm run dev）：YouTube 字幕、影片聽寫、摘要改寫、圖片說明都走 /api/gateway/ai/*（金鑰與服務設定只在伺服器）
//   沒閘道但這個分頁有 BYOK 金鑰（同事示範用，/ask/「進階」輸入）：摘要改寫與圖片說明直接呼叫模型；YouTube／聽寫不提供
//   都沒有（GitHub Pages 示範站）：只有字幕檔與抽取式摘要（這兩個本來就不需要模型）
import { $, url } from './common.js';
import { detectGateway } from './gateway-client.js';
import * as C from './media-assist-core.js';
import { youtubeIdFrom } from './preprocess.js';

let gwP = null;
/** 閘道與 AI 服務狀態（只問一次） */
export function aiEnv() {
  gwP ??= (async () => {
    const gw = await detectGateway();
    if (!gw?.user) return { gw: null, status: null };
    const s = await gw.get('/ai/status');
    return { gw, status: s.ok ? s.data : null };
  })();
  return gwP;
}
function byokKey() { try { return sessionStorage.getItem('cdc.llmKey') || ''; } catch { return ''; } }
async function byokCall(args) {
  const mod = await import(url('/assets/js/answer/llm.js'));
  return mod.callClaude({ key: byokKey(), model: mod.getModel?.() ?? undefined, ...args });
}
const fail = (res) => new Error(res?.data?.message || (res?.status ? `系統回應錯誤（${res.status}）` : '連不上系統'));

// ───────── 抽音軌（瀏覽器內）─────────
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024; // 1 GB：瀏覽器要把整支影片的聲音解碼在記憶體裡
const MAX_SECONDS = 90 * 60;
/** 影片／聲音檔 → 16 kHz 單聲道 Float32（瀏覽器自己解碼與重新取樣；影片畫面不離開這台電腦） */
export async function extractAudio(file) {
  if (file.size > MAX_VIDEO_BYTES) throw new Error('影片超過 1 GB，請先請廠商提供字幕檔，或用剪輯軟體只匯出聲音（.m4a／.mp3）再上傳');
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !window.OfflineAudioContext) throw new Error('這個瀏覽器不支援抽取聲音，請改用新版 Edge 或 Chrome');
  const ac = new AC();
  let decoded;
  try { decoded = await ac.decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('讀不到這個檔案的聲音（格式不支援或沒有音軌）；可改上傳 .mp4（H.264／AAC）、.m4a、.mp3、.wav'); } finally { ac.close?.(); }
  if (decoded.duration > MAX_SECONDS) throw new Error('影片超過 90 分鐘，請分段上傳或改用字幕檔');
  const oac = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = oac.createBufferSource(); src.buffer = decoded; src.connect(oac.destination); src.start();
  return (await oac.startRendering()).getChannelData(0);
}

// ───────── 影音逐字稿面板 ─────────
/**
 * opts: { getTitle(), getTerms(), getChapters() → [{t,label}], getTranscript(), setTranscript(md), onChange() }
 */
export function initMediaAssist(opts) {
  const root = $('#x-txa');
  if (!root) return null;
  const msg = $('#x-txa-msg'), prog = $('#x-txa-prog'), src = $('#x-txsource'), note = $('#x-txsource-note');
  const say = (t, tone = '') => { msg.textContent = t; msg.className = `adm-hint${tone ? ` adm-${tone}` : ''}`; };
  const busy = (on) => { for (const b of root.querySelectorAll('button')) b.disabled = on; prog.hidden = !on; if (!on) prog.value = 0; };
  function paintSource() {
    const s = src.value;
    note.textContent = s ? `逐字稿來源：${{ 'captions-file': '字幕檔', 'youtube-captions': 'YouTube 人工字幕', 'youtube-asr': 'YouTube 自動字幕', asr: '影片自動聽寫', manual: '人工輸入' }[s] ?? s}${s === 'asr' || s === 'youtube-asr' ? '（機器產生，未勾選校對前不能送出）' : ''}` : '';
  }
  /** 填入逐字稿：原本已有內容就先問；來源記在隱藏欄位 */
  function apply(md, source, extra = '') {
    if (!md.trim()) { say('沒有取得任何文字。', 'red'); return false; }
    const cur = opts.getTranscript().trim();
    if (cur && !window.confirm('逐字稿欄位已有內容，要用新取得的逐字稿取代嗎？（取消＝保留原本的）')) { say('已取消，保留原本的逐字稿。'); return false; }
    opts.setTranscript(md);
    src.value = source;
    $('#x-proofread').checked = false;
    paintSource();
    const simp = C.simplifiedChars(md);
    say(`已填入逐字稿（${md.length} 字）${extra}。${simp.length ? `偵測到簡體字（${simp.slice(0, 8).join('')}），請改成繁體。` : ''}請對照影片校對後勾選「我已逐句校對」。`, simp.length ? 'yellow' : 'green');
    opts.onChange?.();
    return true;
  }

  // 1. 字幕檔
  $('#x-txa-cap').addEventListener('click', () => $('#x-txa-capfile').click());
  $('#x-txa-capfile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { say('字幕檔超過 5 MB，請確認選的是字幕檔而不是影片。', 'red'); return; }
    const raw = await f.text();
    const r = C.parseCaptions(raw, f.name);
    if (!r.cues.length) { say('這個檔案讀不到字幕內容（支援 .srt、.vtt、.sbv、純文字）。', 'red'); return; }
    const md = C.cuesToTranscript(r.cues, { chapters: opts.getChapters() });
    const lang = C.captionLangFrom(f.name, raw);
    if (apply(md, 'captions-file', `，${r.format.toUpperCase()} ${r.cues.length} 段${r.errors.length ? `，${r.errors.length} 段格式有誤已略過` : ''}`) && lang) {
      const cb = document.querySelector(`input[name="captions"][value="${lang}"]`);
      if (cb && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  });

  // 2. YouTube
  $('#x-txa-yt').addEventListener('click', async () => {
    const id = youtubeIdFrom($('#x-ytid').value);
    if (!id) { say('請先在「YouTube id 或網址」欄填影片網址。', 'red'); $('#x-ytid').focus(); return; }
    const { gw, status } = await aiEnv();
    if (!gw) { say('從 YouTube 取字幕需要機關系統（閘道）用本署頻道的授權下載；示範站沒有閘道，請改用「上傳字幕檔」：在 YouTube 工作室 → 字幕 → 下載 .srt。', 'yellow'); return; }
    if (status?.youtube === 'off') { say('資訊室尚未設定 YouTube 頻道授權；請先用 YouTube 工作室下載字幕檔後上傳。', 'yellow'); return; }
    busy(true); prog.removeAttribute('value'); say('正在向 YouTube 下載字幕…');
    try {
      const res = await gw.post('/ai/youtube-captions', { youtubeId: id });
      if (!res.ok) throw fail(res);
      const r = C.parseCaptions(res.data.text, 'x.vtt');
      const asr = res.data.track?.kind === 'asr';
      apply(C.cuesToTranscript(r.cues, { chapters: opts.getChapters() }), asr ? 'youtube-asr' : 'youtube-captions', `，字幕軌：${res.data.track?.name || res.data.track?.language || '—'}${asr ? '（YouTube 自動字幕）' : ''}${res.data.provider === 'mock' ? '，示範資料' : ''}`);
    } catch (e) { say(e.message, 'red'); } finally { busy(false); }
  });

  // 3. 影片自動聽寫
  $('#x-txa-video').addEventListener('click', async () => {
    const { gw, status } = await aiEnv();
    if (!gw) { say('影片自動聽寫需要機關系統（閘道）的語音辨識服務；示範站沒有閘道，請改用字幕檔。', 'yellow'); return; }
    if (status?.asr === 'off') { say('資訊室尚未設定語音辨識服務；請改用字幕檔。', 'yellow'); return; }
    $('#x-txa-videofile').click();
  });
  $('#x-txa-videofile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    const { gw } = await aiEnv();
    busy(true); prog.removeAttribute('value'); say(`正在從「${f.name}」抽出聲音（影片不會上傳）…`);
    try {
      const samples = await extractAudio(f);
      const chunks = C.planChunks(samples, 16000);
      const cues = [];
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        prog.max = chunks.length; prog.value = i;
        say(`語音辨識中：第 ${i + 1} / ${chunks.length} 段（每段約 5 分鐘）…`);
        const wav = C.encodeWav(samples.subarray(c.start, c.end), 16000);
        const res = await gw.post('/ai/transcribe', { audio: C.bytesToBase64(wav), offsetSec: c.start / 16000, title: opts.getTitle(), terms: opts.getTerms() });
        if (!res.ok) throw fail(res);
        cues.push(...C.segmentsToCues(res.data.segments, c.start / 16000));
      }
      prog.value = chunks.length;
      apply(C.cuesToTranscript(cues, { chapters: opts.getChapters() }), 'asr', `，影片長 ${C.fmtTime(samples.length / 16000)}`);
    } catch (err) { say(err.message, 'red'); } finally { busy(false); }
  });
  $('#x-proofread').addEventListener('change', () => opts.onChange?.());
  paintSource();
  return { paintSource };
}

// ───────── 摘要改寫（模型）─────────
/** 有閘道就走閘道（閘道沒接模型時回抽取式）；沒有閘道但有 BYOK 金鑰就直接呼叫；都沒有回 null（呼叫端維持抽取式） */
export async function modelSummary({ title, transcript }) {
  const { gw, status } = await aiEnv();
  if (gw) {
    const res = await gw.post('/ai/summarize', { title, transcript });
    if (!res.ok) throw fail(res);
    return { ...res.data, via: status?.llm ?? '' };
  }
  if (!byokKey()) return null;
  const { json, model } = await byokCall({ system: C.SUMMARY_SYSTEM_PROMPT, user: C.summaryUserText({ title, transcript }), schema: C.SUMMARY_SCHEMA, maxTokens: 1024 });
  const g = C.guardSummary(json?.summary, transcript);
  if (!g.ok) return { summary: C.summarizeTranscript(transcript, { title }).summary, provider: 'extractive', model, note: `模型摘要未通過檢查（${g.problems.join('；')}），改用抽取式摘要` };
  return { summary: g.summary, keyPoints: json.keyPoints ?? [], provider: 'llm', model, via: 'BYOK' };
}
/** 摘要改寫按鈕要不要出現：有閘道且接了模型、或有 BYOK 金鑰 */
export async function canModelSummary() {
  const { gw, status } = await aiEnv();
  return gw ? status?.llm !== 'off' && status?.llm !== 'mock' : !!byokKey();
}

// ───────── 圖片替代文字 ─────────
/** 圖片縮到長邊 ≤ 1568 px 的 JPEG（模型看圖的建議上限；也讓上傳很小）。SVG 不送（向量圖請直接描述，或看原始碼裡的文字） */
async function shrink(blobUrl) {
  const im = new Image();
  im.src = blobUrl;
  await im.decode();
  const k = Math.min(1, 1568 / Math.max(im.naturalWidth, im.naturalHeight));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(im, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
  return C.bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

/** 這個環境能不能建議圖片說明 → { ok, why } */
export async function altAvailability() {
  const { gw, status } = await aiEnv();
  if (gw) return status?.llm === 'off' ? { ok: false, why: '資訊室尚未設定模型服務' } : { ok: true, mock: status?.llm === 'mock' };
  return byokKey() ? { ok: true, byok: true } : { ok: false, why: '示範站沒有接模型：請到 /ask/「進階」輸入自己的金鑰（只存在這個分頁），或在正式環境使用' };
}

/**
 * asset：{ file, blobUrl, mime }；ctx：{ title, caption, bodyExcerpt }
 * 回 { alt, kind, warnings[], textInImage, longDescription, note?, provider }
 */
export async function suggestAlt(asset, ctx = {}) {
  if (!asset?.blobUrl) throw new Error('瀏覽器沒有這張圖的檔案內容，請重新選取圖片');
  if (/\.svg$/i.test(asset.file)) throw new Error('SVG 是向量圖，請直接描述（圖中文字通常就在 SVG 原始碼裡）');
  const image = await shrink(asset.blobUrl);
  const body = { image, mime: 'image/jpeg', fileName: asset.file, title: ctx.title ?? '', caption: ctx.caption ?? '', bodyExcerpt: ctx.bodyExcerpt ?? '' };
  const { gw } = await aiEnv();
  if (gw) {
    const res = await gw.post('/ai/alt-text', body);
    if (!res.ok) throw fail(res);
    return res.data;
  }
  if (!byokKey()) throw new Error('沒有可用的模型服務');
  const { json, model } = await byokCall({
    system: C.ALT_SYSTEM_PROMPT, schema: C.ALT_SCHEMA, maxTokens: 800,
    user: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }, { type: 'text', text: C.altContextText(body) }],
  });
  const c = C.cleanAltText(json?.alt);
  return { kind: json?.kind ?? 'informative', alt: c.alt, warnings: c.warnings, textInImage: json?.textInImage ?? '', longDescription: json?.longDescription ?? '', provider: 'llm', model };
}
