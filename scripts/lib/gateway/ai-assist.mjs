// @ts-check
// 第九十輪：寫入閘道的「AI 輔助」端點（docs/media-ai-assist.md）。掛在 /api/gateway/ai/*，與存草稿、送審同一套身分、CSRF、限流與稽核。
//
// 為什麼放在閘道、不讓瀏覽器直接打模型服務：
//   1. 金鑰只在伺服器（同 docs/ask-search-llm.md §7 的代理設計）；同事不用自己申請 key，也不會把 key 留在瀏覽器。
//   2. 尚未公開的影片、圖片會送去辨識 ⇒ 送去哪裡要由機關決定（自架 Whisper、機關簽約的雲端服務），不能是每個人瀏覽器裡各自設定的服務。
//   3. YouTube 字幕要用「本署頻道」的授權才能下載，授權只能放伺服器。
//   4. 稽核：誰、什麼時候、送了多大的檔去哪個服務（只記大小與服務名，不記內容）。
//
// 端點（POST 皆 JSON；GET /ai/status 給後台決定要顯示哪些按鈕）：
//   GET  /api/gateway/ai/status            → { youtube, asr, llm }：每項 'off' | 'mock' | 服務名稱
//   POST /api/gateway/ai/youtube-captions  { youtubeId }                         → { format:'vtt', text, track:{ language, kind, name } }
//   POST /api/gateway/ai/transcribe        { audio(base64 WAV), offsetSec?, title?, terms?[] } → { segments:[{start,end,text}], provider }
//   POST /api/gateway/ai/summarize         { title, transcript }                  → { summary, keyPoints[], provider, model }
//   POST /api/gateway/ai/back-translate    { lang, segments:[{key,source,text}] } → { items:[{key, backTranslation, differences[]}], provider, model }（第一百一十三輪：志工譯文回譯給權責單位看）
//   POST /api/gateway/ai/alt-text          { image(base64), mime, title?, caption?, fileName?, bodyExcerpt? } → { kind, alt, textInImage, longDescription, provider, model }
//
// 服務（環境變數；沒設＝off，本機開發身分 dev 時預設 mock，讓整條流程不接外部服務也能示範）：
//   AI_ASSIST=off|mock            整個關掉，或強制全部用示範回應
//   YOUTUBE_CLIENT_ID／YOUTUBE_CLIENT_SECRET／YOUTUBE_REFRESH_TOKEN   本署頻道擁有者授權（youtube.force-ssl）的 refresh token
//   ASR_URL（OpenAI 相容的 /v1/audio/transcriptions；whisper.cpp server、faster-whisper-server、Azure OpenAI 皆可）、ASR_KEY、ASR_MODEL
//   AI_LLM_URL（預設 Anthropic Messages API；正式環境改機關代理）、AI_LLM_KEY、AI_LLM_MODEL
import {
  ALT_SYSTEM_PROMPT, ALT_SCHEMA, altContextText, cleanAltText, SUMMARY_SYSTEM_PROMPT, SUMMARY_SCHEMA, summaryUserText,
  guardSummary, summarizeTranscript, asrPrompt,
} from '../../../src/client/admin/media-assist-core.js';
import { BACK_SYSTEM_PROMPT, BACK_SCHEMA, BACK_MAX_SEGMENTS, VOL_LANGS, backUserText, cleanBack } from '../../../src/client/volunteer-rules.js';

export const AI_MAX_BODY = 16 * 1024 * 1024;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 5 分鐘 16 kHz 單聲道 WAV ≈ 9.6 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export class AiAssistError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** 環境變數 → 設定。dev：閘道身分是本機開發模式（沒接任何外部服務時用示範回應） */
export function aiAssistFromEnv(env = process.env, { dev = false } = {}) {
  const forced = String(env.AI_ASSIST ?? '').trim();
  const pick = (configured) => (forced === 'off' ? 'off' : forced === 'mock' ? 'mock' : configured ? 'real' : dev ? 'mock' : 'off');
  return {
    youtube: { mode: pick(env.YOUTUBE_REFRESH_TOKEN && env.YOUTUBE_CLIENT_ID), clientId: env.YOUTUBE_CLIENT_ID || '', clientSecret: env.YOUTUBE_CLIENT_SECRET || '', refreshToken: env.YOUTUBE_REFRESH_TOKEN || '' },
    asr: { mode: pick(env.ASR_URL), url: env.ASR_URL || '', key: env.ASR_KEY || '', model: env.ASR_MODEL || 'whisper-1', language: env.ASR_LANGUAGE || 'zh' },
    llm: { mode: pick(env.AI_LLM_KEY || env.AI_LLM_URL), url: env.AI_LLM_URL || 'https://api.anthropic.com/v1/messages', key: env.AI_LLM_KEY || '', model: env.AI_LLM_MODEL || 'claude-sonnet-5-5' },
  };
}

const b64Bytes = (s) => Math.floor((String(s).replace(/=+$/, '').length * 3) / 4);
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
function decodeB64(s, max, what) {
  if (typeof s !== 'string' || !s || !B64.test(s.slice(0, 4096)) || !B64.test(s.slice(-4096))) throw new AiAssistError(400, 'bad_file', `沒有收到${what}，或格式不對`);
  if (b64Bytes(s) > max) throw new AiAssistError(413, 'too_large', `${what}太大（上限 ${Math.round(max / 1024 / 1024)} MB）`);
  return Buffer.from(s, 'base64');
}
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

// ───────── 示範回應（本機開發、或 AI_ASSIST=mock）─────────
const MOCK_VTT = `WEBVTT
Kind: captions
Language: zh-TW

00:00:00.000 --> 00:00:03.500
大家好，歡迎收看疾管署衛教影片

00:00:03.600 --> 00:00:08.000
出國前如果要去麻疹流行地區

00:00:08.000 --> 00:00:12.500
1966 年以後出生、不具免疫力的成人

00:00:12.600 --> 00:00:17.000
建議出國前 2 到 4 週到旅遊醫學門診評估接種一劑 MMR 疫苗

00:00:20.000 --> 00:00:25.000
回國後 21 天內如果出現發燒、出疹

00:00:25.000 --> 00:00:29.000
請戴口罩儘速就醫，並告知醫師旅遊史

00:00:29.500 --> 00:00:32.000
謝謝收看，我們下次見
`;
const MOCK_ASR = [
  '大家好，今天要跟大家談登革熱。',
  '登革熱是由埃及斑蚊和白線斑蚊傳播。',
  '防治的關鍵是清除孳生源，記住巡、倒、清、刷四個步驟。',
  '容器內壁要刷洗，因為斑蚊的卵會黏在壁上。',
  '如果出現發燒、頭痛、後眼窩痛或出疹，請儘速就醫並告知旅遊史。',
];

/**
 * @param {ReturnType<typeof aiAssistFromEnv>} cfg
 * @param {{ fetchImpl?: typeof fetch, audit?: { write: Function }, now?: () => number }} [deps]
 */
export function createAiAssist(cfg, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const now = deps.now ?? (() => Date.now());
  let ytToken = { value: '', exp: 0 };

  const status = () => ({
    youtube: cfg.youtube.mode === 'real' ? 'YouTube Data API（本署頻道授權）' : cfg.youtube.mode,
    asr: cfg.asr.mode === 'real' ? `語音辨識（${cfg.asr.model}）` : cfg.asr.mode,
    llm: cfg.llm.mode === 'real' ? cfg.llm.model : cfg.llm.mode,
  });
  const need = (svc, label) => { if (cfg[svc].mode === 'off') throw new AiAssistError(503, 'ai_off', `${label}尚未啟用（資訊室尚未設定服務）；請改用上傳字幕檔或手動填寫`); };

  async function ytAccessToken() {
    if (ytToken.value && ytToken.exp > now() + 60_000) return ytToken.value;
    const r = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: cfg.youtube.clientId, client_secret: cfg.youtube.clientSecret, refresh_token: cfg.youtube.refreshToken }).toString(),
    });
    if (!r.ok) throw new AiAssistError(502, 'youtube_auth', 'YouTube 頻道授權失效，請資訊室重新授權（refresh token）');
    const j = await r.json();
    ytToken = { value: String(j.access_token ?? ''), exp: now() + Number(j.expires_in ?? 3000) * 1000 };
    return ytToken.value;
  }

  /** 挑字幕軌：人工上傳的繁中 > 其他人工中文 > 任何人工字幕 > YouTube 自動字幕（asr） */
  function pickTrack(items) {
    const rank = (it) => {
      const s = it?.snippet ?? {}; const lang = String(s.language ?? '').toLowerCase(); const asr = s.trackKind === 'asr' || s.trackKind === 'ASR';
      return (asr ? 100 : 0) + (/^zh-(tw|hant)/.test(lang) ? 0 : /^zh/.test(lang) ? 10 : 20) + (s.status && s.status !== 'serving' ? 500 : 0);
    };
    return [...(items ?? [])].sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }

  async function youtubeCaptions(body) {
    need('youtube', '從 YouTube 取字幕');
    const id = str(body.youtubeId, 20);
    if (!YT_ID.test(id)) throw new AiAssistError(400, 'bad_youtube_id', 'YouTube id 應為 11 碼英數、底線或連字號');
    if (cfg.youtube.mode === 'mock') return { format: 'vtt', text: MOCK_VTT, track: { language: 'zh-TW', kind: 'standard', name: '示範字幕（未連線 YouTube）' }, provider: 'mock' };
    const tok = await ytAccessToken();
    const h = { authorization: `Bearer ${tok}` };
    const list = await fetchImpl(`https://www.googleapis.com/youtube/v3/captions?part=snippet&videoId=${encodeURIComponent(id)}`, { headers: h });
    if (list.status === 404) throw new AiAssistError(404, 'youtube_notfound', '找不到這支影片');
    if (list.status === 403) throw new AiAssistError(403, 'youtube_forbidden', '這支影片不在本署頻道（或頻道沒有授權），只能下載本署自己影片的字幕；其他影片請上傳字幕檔');
    if (!list.ok) throw new AiAssistError(502, 'youtube_error', `YouTube 回應錯誤（${list.status}）`);
    const track = pickTrack((await list.json())?.items);
    if (!track) throw new AiAssistError(404, 'youtube_no_captions', '這支影片還沒有任何字幕軌（YouTube 自動字幕可能還在產生，通常上傳後數小時才有）；請稍後再試，或上傳影片檔自動聽寫');
    const dl = await fetchImpl(`https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(track.id)}?tfmt=vtt`, { headers: h });
    if (dl.status === 403) throw new AiAssistError(403, 'youtube_forbidden', '這條字幕軌不允許下載（只有影片擁有者可以下載）；請確認影片在本署頻道');
    if (!dl.ok) throw new AiAssistError(502, 'youtube_error', `下載字幕失敗（${dl.status}）`);
    const text = await dl.text();
    const s = track.snippet ?? {};
    return { format: 'vtt', text, track: { language: String(s.language ?? ''), kind: s.trackKind === 'asr' || s.trackKind === 'ASR' ? 'asr' : 'standard', name: String(s.name ?? '') }, provider: 'youtube' };
  }

  async function transcribe(body) {
    need('asr', '影片自動聽寫');
    const audio = decodeB64(body.audio, MAX_AUDIO_BYTES, '聲音檔');
    if (audio.subarray(0, 4).toString('latin1') !== 'RIFF' || audio.subarray(8, 12).toString('latin1') !== 'WAVE') throw new AiAssistError(400, 'bad_audio', '聲音檔格式不對（應為瀏覽器轉出的 WAV）');
    const offset = Number.isFinite(Number(body.offsetSec)) ? Math.max(0, Number(body.offsetSec)) : 0;
    if (cfg.asr.mode === 'mock') {
      const secs = Math.max(1, (audio.length - 44) / 32000);
      const n = MOCK_ASR.length, step = secs / n;
      return { segments: MOCK_ASR.map((t, i) => ({ start: +(i * step).toFixed(2), end: +((i + 1) * step).toFixed(2), text: t })), provider: 'mock', offsetSec: offset };
    }
    const fd = new FormData();
    fd.append('file', new Blob([audio], { type: 'audio/wav' }), 'audio.wav');
    fd.append('model', cfg.asr.model);
    fd.append('language', cfg.asr.language);
    fd.append('response_format', 'verbose_json');
    fd.append('prompt', asrPrompt({ title: str(body.title, 100), terms: Array.isArray(body.terms) ? body.terms.slice(0, 40).map((x) => str(x, 20)) : [] }));
    const r = await fetchImpl(cfg.asr.url, { method: 'POST', headers: cfg.asr.key ? { authorization: `Bearer ${cfg.asr.key}` } : {}, body: fd });
    if (!r.ok) throw new AiAssistError(502, 'asr_error', `語音辨識服務回應錯誤（${r.status}）`);
    const j = await r.json();
    const segments = Array.isArray(j.segments) && j.segments.length ? j.segments.map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: String(s.text ?? '') })) : [{ start: 0, end: (audio.length - 44) / 32000, text: String(j.text ?? '') }];
    return { segments, provider: 'asr', offsetSec: offset };
  }

  async function callLlm({ system, user, schema, maxTokens = 1024 }) {
    const r = await fetchImpl(cfg.llm.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...(cfg.llm.key ? { 'x-api-key': cfg.llm.key } : {}) },
      body: JSON.stringify({ model: cfg.llm.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }], output_config: { effort: 'low', format: { type: 'json_schema', schema } } }),
    });
    if (r.status === 429) throw new AiAssistError(429, 'llm_rate', '模型服務忙碌，請稍後再試');
    if (!r.ok) throw new AiAssistError(502, 'llm_error', `模型服務回應錯誤（${r.status}）`);
    const b = await r.json();
    if (b.stop_reason === 'refusal') throw new AiAssistError(422, 'llm_refusal', '模型拒絕處理這份內容，請人工填寫');
    const text = (b.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('');
    try { return { json: JSON.parse(text), model: String(b.model ?? cfg.llm.model) }; } catch { throw new AiAssistError(502, 'llm_parse', '模型輸出格式不對，請再試一次'); }
  }

  async function summarize(body) {
    const transcript = str(body.transcript, 60000), title = str(body.title, 200);
    if (transcript.trim().length < 20) throw new AiAssistError(400, 'no_transcript', '請先取得或貼上逐字稿');
    const extractive = summarizeTranscript(transcript, { title });
    if (cfg.llm.mode !== 'real') return { summary: extractive.summary, keyPoints: [], provider: 'extractive', model: '', note: cfg.llm.mode === 'mock' ? '示範模式：未接模型，這是抽取式摘要' : '模型服務未啟用，這是抽取式摘要' };
    const { json, model } = await callLlm({ system: SUMMARY_SYSTEM_PROMPT, user: summaryUserText({ title, transcript }), schema: SUMMARY_SCHEMA });
    const kps = Array.isArray(json?.keyPoints) ? json.keyPoints.slice(0, 6).map((x) => String(x).slice(0, 80)) : [];
    const g = guardSummary(json?.summary, transcript, { keyPoints: kps });
    if (!g.ok) return { summary: extractive.summary, keyPoints: [], provider: 'extractive', model, note: `模型摘要未通過檢查（${g.problems.join('；')}），改用抽取式摘要` };
    return { summary: g.summary, keyPoints: g.keyPoints, provider: 'llm', model };
  }

  async function altText(body) {
    need('llm', '圖片說明建議');
    const mime = str(body.mime, 40);
    if (!IMAGE_MIME.has(mime)) throw new AiAssistError(400, 'bad_mime', '只支援 JPG、PNG、WebP、GIF（SVG 請直接描述內容）');
    const img = decodeB64(body.image, MAX_IMAGE_BYTES, '圖片');
    if (cfg.llm.mode === 'mock') return { kind: 'informative', alt: '', textInImage: '', longDescription: '', provider: 'mock', model: '', note: '示範模式：未接模型，請依圖片內容自行填寫（正式環境會由模型產生建議）' };
    const ctx = altContextText({ title: str(body.title, 100), caption: str(body.caption, 200), fileName: str(body.fileName, 80), bodyExcerpt: str(body.bodyExcerpt, 400) });
    const { json, model } = await callLlm({ system: ALT_SYSTEM_PROMPT, user: [{ type: 'image', source: { type: 'base64', media_type: mime, data: img.toString('base64') } }, { type: 'text', text: ctx }], schema: ALT_SCHEMA, maxTokens: 800 });
    const c = cleanAltText(json?.alt);
    return { kind: ['informative', 'complex', 'decorative'].includes(json?.kind) ? json.kind : 'informative', alt: c.alt, warnings: c.warnings, textInImage: String(json?.textInImage ?? '').slice(0, 300), longDescription: String(json?.longDescription ?? '').slice(0, 1500), provider: 'llm', model };
  }

  // 第一百一十三輪：志工譯文回譯成中文並列出意思差異（docs/volunteer-translation.md §6）
  async function backTranslate(body) {
    const lang = str(body.lang, 5);
    if (!VOL_LANGS.includes(lang)) throw new AiAssistError(400, 'bad_lang', '語言不對');
    const segs = Array.isArray(body.segments) ? body.segments.slice(0, BACK_MAX_SEGMENTS).map((s) => ({ key: str(s?.key, 120), source: typeof s?.source === 'string' ? s.source.slice(0, 4000) : null, text: str(s?.text, 4000) })).filter((s) => s.key && s.text) : [];
    if (!segs.length) throw new AiAssistError(400, 'no_segments', '沒有要回譯的段落');
    if (cfg.llm.mode === 'mock') return { items: segs.map((s) => ({ key: s.key, backTranslation: '', differences: [] })), provider: 'mock', model: '', note: '示範模式：未接模型，沒有回譯（正式環境由機關的模型服務產生）' };
    need('llm', '譯文回譯');
    const { json, model } = await callLlm({ system: BACK_SYSTEM_PROMPT, user: backUserText({ lang, segments: segs }), schema: BACK_SCHEMA, maxTokens: 4000 });
    return { items: cleanBack(json, segs.map((s) => s.key)), provider: 'llm', model };
  }

  /**
   * 路由：sub 是 /ai/ 之後的路徑。回傳 null ＝ 不是 AI 端點。
   * @returns {Promise<any> | null}
   */
  function route(method, sub, body, actor) {
    const go = async (name, fn, size) => {
      const t0 = now();
      try {
        const out = await fn(body ?? {});
        deps.audit?.write('ai-assist', { actor, detail: { op: name, provider: out.provider ?? '', bytes: size, ms: now() - t0 } });
        return out;
      } catch (e) {
        deps.audit?.write('ai-assist', { actor, result: 'error', detail: { op: name, code: e?.code ?? 'server', bytes: size } });
        throw e;
      }
    };
    const size = (v) => (typeof v === 'string' ? b64Bytes(v) : 0);
    if (method === 'GET' && sub === '/ai/status') return Promise.resolve(status());
    if (method !== 'POST') return null;
    if (sub === '/ai/youtube-captions') return go('youtube-captions', youtubeCaptions, 0);
    if (sub === '/ai/transcribe') return go('transcribe', transcribe, size(body?.audio));
    if (sub === '/ai/summarize') return go('summarize', summarize, typeof body?.transcript === 'string' ? body.transcript.length : 0);
    if (sub === '/ai/alt-text') return go('alt-text', altText, size(body?.image));
    if (sub === '/ai/back-translate') return go('back-translate', backTranslate, Array.isArray(body?.segments) ? body.segments.length : 0);
    return null;
  }

  return { route, status, pickTrack };
}
