// 第九十輪：上架表單的 AI 輔助（docs/media-ai-assist.md）——影音「自動取得逐字稿 → 摘要」、圖片「模型建議替代文字」。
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

// ───────── 影音逐字稿面板（逐字稿小幫手）─────────
// 介面（docs/media-ai-assist.md §5.1）：三張來源卡片（也可把檔案拖進框）、三步驟指示、進度條（可取消）、結果卡（開始校對／復原）。
// 無障礙：卡片是 <button>（鍵盤可操作、焦點框明顯、說明以 aria-describedby 連到描述與可用狀態）；拖放只是捷徑，按鈕一定能完成；
// 進度與結果放在 role="status" 的文字裡；不用 window.confirm（會打斷報讀與鍵盤），改成可「復原」。
const SRC_LABEL = { 'captions-file': '字幕檔', 'youtube-captions': 'YouTube 人工字幕', 'youtube-asr': 'YouTube 自動字幕', asr: '影片自動聽寫', manual: '人工輸入' };
const MACHINE = new Set(['asr', 'youtube-asr']);
const CAPTION_RE = /\.(srt|vtt|sbv|txt)$/i;

/**
 * opts: { getTitle(), getTerms(), getChapters() → [{t,label}], getTranscript(), setTranscript(md), onChange() }
 */
export function initMediaAssist(opts) {
  const root = $('#x-txa');
  if (!root) return null;
  const msg = $('#x-txa-msg'), prog = $('#x-txa-prog'), run = $('#x-txa-run'), runLabel = $('#x-txa-runlabel');
  const src = $('#x-txsource'), proof = $('#x-proof'), proofCb = $('#x-proofread');
  const result = $('#x-txa-result');
  const opts3 = ['#x-txa-cap', '#x-txa-yt', '#x-txa-video'].map((s) => $(s));
  let undo = null, cancelled = false;
  /** 上一次上傳、看起來像滾動但沒去重的字幕檔（#222：讓同事自己決定要不要去重） */
  let capFile = null;

  const say = (t, tone = '') => { msg.textContent = t; msg.className = `adm-txa__msg${tone ? ` is-${tone}` : ''}`; };
  function busy(label) {
    for (const b of opts3) b.disabled = !!label;
    run.hidden = !label;
    if (label) { runLabel.textContent = label; prog.removeAttribute('value'); cancelled = false; result.hidden = true; }
  }
  const step = (n) => {
    [1, 2, 3].forEach((i) => { const li = $(`#x-txa-s${i}`); li.classList.toggle('is-done', i < n); if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
  };
  function paintSource() {
    const s = src.value, machine = MACHINE.has(s);
    proof.classList.toggle('is-needed', machine);
    proof.classList.toggle('is-done', machine && proofCb.checked);
    $('#x-txsource-note').textContent = s && s !== 'manual'
      ? `逐字稿來源：${SRC_LABEL[s] ?? s}。${machine ? (proofCb.checked ? '已校對。' : '機器產生，勾選後才能送出；專有名詞與數字最容易聽錯。') : '仍請快速對照一次。'}`
      : '自動聽寫或 YouTube 自動字幕必勾；專有名詞與數字最容易聽錯。';
    step(!opts.getTranscript().trim() ? 1 : machine && !proofCb.checked ? 2 : proofCb.checked || (s && !machine) ? 3 : 2);
  }
  /** 填入逐字稿：不跳確認視窗，原本的內容留著可「復原」 */
  function apply(md, source, detail) {
    if (!md.trim()) { say('沒有取得任何文字。', 'err'); return false; }
    undo = { md: opts.getTranscript(), source: src.value, proofread: proofCb.checked };
    opts.setTranscript(md);
    src.value = source; proofCb.checked = false;
    paintSource();
    const simp = C.simplifiedChars(md);
    const machine = MACHINE.has(source);
    result.hidden = false;
    result.classList.toggle('is-warn', machine || simp.length > 0);
    $('#x-txa-restitle').textContent = `已填入逐字稿：${md.length.toLocaleString('en-US')} 字`;
    $('#x-txa-resdetail').textContent = `${detail}${simp.length ? `。偵測到簡體字「${simp.slice(0, 8).join('')}」，請改成繁體` : ''}${machine ? '。這是機器產生的，校對後請勾選下方「我已逐句校對」' : '。請對照影片快速看一次'}。`;
    $('#x-txa-undo').hidden = !undo.md.trim();
    $('#x-txa-dedupe').hidden = !capFile;
    say(`已填入逐字稿 ${md.length} 字。${simp.length ? '有簡體字要改。' : ''}`, '');
    opts.onChange?.();
    return true;
  }

  // ── 可用狀態：一開始就讓同事知道哪張卡片在這個環境能用 ──
  const chip = (id, text, tone) => { const c = $(id); c.textContent = text; c.className = `adm-txa__chip${tone ? ` adm-txa__chip--${tone}` : ''}`; };
  aiEnv().then(({ gw, status }) => {
    const st = (k, okText) => (!gw ? ['示範站不提供・改用字幕檔', 'off'] : status?.[k] === 'off' ? ['資訊室尚未設定', 'off'] : status?.[k] === 'mock' ? ['示範資料', 'warn'] : [okText, 'ok']);
    chip('#x-txa-yt-st', ...st('youtube', '可用'));
    chip('#x-txa-video-st', ...st('asr', '可用・需校對'));
  });

  // 1. 字幕檔
  async function fromCaptionFile(f) {
    if (f.size > 5 * 1024 * 1024) { say('字幕檔超過 5 MB，請確認選的是字幕檔而不是影片。', 'err'); return; }
    const raw = await f.text();
    const r = C.parseCaptions(raw, f.name);
    if (!r.cues.length) { say('這個檔案讀不到字幕內容（支援 .srt、.vtt、.sbv、純文字）。', 'err'); return; }
    const lang = C.captionLangFrom(f.name, raw);
    // #222：手動上傳的檔案預設保留原句；只有檔案帶自動字幕的逐字時間標記才自動去重。「看起來像滾動」只提示，由同事按鈕決定
    capFile = r.rollingSuspect ? { raw, name: f.name } : null;
    const rollNote = r.rolling ? '，檔案帶自動字幕的逐字時間標記，已去掉滾動重複' : r.rollingSuspect ? '。有些相連段落重複上一段；已保留原句，若確定是自動滾動字幕可按「去掉滾動重複」' : '';
    if (apply(C.cuesToTranscript(r.cues, { chapters: opts.getChapters() }), 'captions-file', `${f.name}：${r.format.toUpperCase()} ${r.cues.length} 段${r.errors.length ? `，${r.errors.length} 段格式有誤已略過` : ''}${rollNote}${lang ? `，已勾選字幕語言 ${lang}` : ''}`) && lang) {
      const cb = document.querySelector(`input[name="captions"][value="${lang}"]`);
      if (cb && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  }
  $('#x-txa-dedupe').addEventListener('click', () => {
    if (!capFile) return;
    const r = C.parseCaptions(capFile.raw, capFile.name, { rolling: true });
    const name = capFile.name;
    capFile = null;
    apply(C.cuesToTranscript(r.cues, { chapters: opts.getChapters() }), 'captions-file', `${name}：依你的選擇當作自動滾動字幕，已去掉滾動重複（剩 ${r.cues.length} 段）。可按「復原」回到保留原句的版本`);
  });
  $('#x-txa-cap').addEventListener('click', () => $('#x-txa-capfile').click());
  $('#x-txa-capfile').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromCaptionFile(f); });

  // 2. YouTube
  $('#x-txa-yt').addEventListener('click', async () => {
    const id = youtubeIdFrom($('#x-ytid').value);
    if (!id) { say('請先在「YouTube id 或網址」欄貼上影片網址，再按一次。', 'warn'); $('#x-ytid').focus(); return; }
    const { gw, status } = await aiEnv();
    if (!gw) { say('從 YouTube 取字幕需要機關系統用本署頻道的授權下載；示範站請改用字幕檔：YouTube 工作室 → 字幕 → 下載 .srt。', 'warn'); return; }
    if (status?.youtube === 'off') { say('資訊室尚未設定 YouTube 頻道授權；請先從 YouTube 工作室下載字幕檔再上傳。', 'warn'); return; }
    busy('正在向 YouTube 下載字幕…');
    try {
      const res = await gw.post('/ai/youtube-captions', { youtubeId: id });
      if (!res.ok) throw fail(res);
      const asr = res.data.track?.kind === 'asr';
      // #222：只有 YouTube 回報是自動字幕軌（asr）才去重；人工上傳到 YouTube 的字幕軌保留原句
      const r0 = C.parseCaptions(res.data.text, 'x.vtt', { rolling: false });
      const r = asr && r0.rollingSuspect ? C.parseCaptions(res.data.text, 'x.vtt', { rolling: true }) : r0;
      capFile = null;
      apply(C.cuesToTranscript(r.cues, { chapters: opts.getChapters() }), asr ? 'youtube-asr' : 'youtube-captions', `字幕軌：${res.data.track?.name || res.data.track?.language || '—'}${asr ? '（YouTube 自動字幕）' : ''}${res.data.provider === 'mock' ? '（示範資料）' : ''}`);
    } catch (e) { say(e.message, 'err'); } finally { busy(''); }
  });

  // 3. 影片自動聽寫
  /** 這個環境不能聽寫 ⇒ 說明原因並回 true */
  async function asrUnavailable() {
    const { gw, status } = await aiEnv();
    if (!gw) { say('影片自動聽寫需要機關系統的語音辨識服務；示範站請改用字幕檔。', 'warn'); return true; }
    if (status?.asr === 'off') { say('資訊室尚未設定語音辨識服務；請改用字幕檔。', 'warn'); return true; }
    return false;
  }
  async function fromVideo(f) {
    if (await asrUnavailable()) return;
    const { gw } = await aiEnv();
    busy(`正在從「${f.name}」抽出聲音（影片不會上傳）…`);
    try {
      const samples = await extractAudio(f);
      const chunks = C.planChunks(samples, 16000);
      const cues = [];
      for (let i = 0; i < chunks.length; i++) {
        if (cancelled) { say('已取消，逐字稿沒有變動。'); return; }
        const c = chunks[i];
        prog.max = chunks.length; prog.value = i;
        runLabel.textContent = `語音辨識中：第 ${i + 1} / ${chunks.length} 段（影片長 ${C.fmtTime(samples.length / 16000)}）`;
        const wav = C.encodeWav(samples.subarray(c.start, c.end), 16000);
        const res = await gw.post('/ai/transcribe', { audio: C.bytesToBase64(wav), offsetSec: c.start / 16000, title: opts.getTitle(), terms: opts.getTerms() });
        if (!res.ok) throw fail(res);
        cues.push(...C.segmentsToCues(res.data.segments, c.start / 16000));
      }
      if (cancelled) { say('已取消，逐字稿沒有變動。'); return; }
      apply(C.cuesToTranscript(cues, { chapters: opts.getChapters() }), 'asr', `${f.name}：影片長 ${C.fmtTime(samples.length / 16000)}，分 ${chunks.length} 段辨識`);
    } catch (err) { say(err.message, 'err'); } finally { busy(''); }
  }
  $('#x-txa-video').addEventListener('click', async () => { if (!(await asrUnavailable())) $('#x-txa-videofile').click(); });
  $('#x-txa-videofile').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromVideo(f); });
  $('#x-txa-cancel').addEventListener('click', () => { cancelled = true; runLabel.textContent = '取消中（這一段辨識完就停）…'; });

  // 拖放捷徑：字幕檔或影片拖進框就自動判斷（鍵盤使用者用上面的卡片按鈕，功能一樣）
  ['dragenter', 'dragover'].forEach((t) => root.addEventListener(t, (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); root.classList.add('is-over'); } }));
  ['dragleave', 'drop'].forEach((t) => root.addEventListener(t, (e) => { if (t === 'dragleave' && root.contains(/** @type {Node} */ (e.relatedTarget))) return; root.classList.remove('is-over'); }));
  root.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault(); e.stopPropagation();
    if (CAPTION_RE.test(f.name)) fromCaptionFile(f);
    else if (/^(video|audio)\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|m4a|mp3|wav|aac)$/i.test(f.name)) fromVideo(f);
    else say(`「${f.name}」不是字幕檔或影片。`, 'err');
  });

  // 結果卡
  $('#x-txa-goto').addEventListener('click', () => { const x = $('#x-transcript'); x.focus(); x.setSelectionRange?.(0, 0); x.scrollIntoView({ block: 'center' }); });
  $('#x-txa-undo').addEventListener('click', () => {
    if (!undo) return;
    opts.setTranscript(undo.md); src.value = undo.source; proofCb.checked = undo.proofread; undo = null;
    result.hidden = true; paintSource(); opts.onChange?.();
    say('已復原成原本的逐字稿。');
    $('#x-txa-cap').focus();
  });
  proofCb.addEventListener('change', () => { paintSource(); opts.onChange?.(); });
  $('#x-transcript').addEventListener('input', () => paintSource());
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
  const g = C.guardSummary(json?.summary, transcript, { keyPoints: json?.keyPoints });
  if (!g.ok) return { summary: C.summarizeTranscript(transcript, { title }).summary, provider: 'extractive', model, note: `模型摘要未通過檢查（${g.problems.join('；')}），改用抽取式摘要` };
  return { summary: g.summary, keyPoints: g.keyPoints, provider: 'llm', model, via: 'BYOK' };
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
