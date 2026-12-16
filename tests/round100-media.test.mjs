// 第一百輪（ChatGPT Dot 複審 #222／#224／#235）：媒體小幫手的字幕匯入、摘要數字檢查、章節鍵盤焦點。
// 為什麼：改寫原文的處理寧可少做（#222）；數字「部分相同」或來自時間碼都不算有出處（#224）；示意影片的章節不能讓焦點留在畫面外（#235）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../src/client/admin/media-assist-core.js';
import { md } from '../scripts/lib/markdown.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const vtt = (...cues) => ['WEBVTT', '', ...cues.flatMap(([a, b, text]) => [`${a} --> ${b}`, text, ''])].join('\n');

/* ───────── #222 人工 WebVTT 保留原句 ───────── */
test('#222 人工 VTT：相連的「請等一下／請等一下／現在可以走了」三句都保留，不併段', () => {
  const r = C.parseCaptions(vtt(['00:00.000', '00:02.000', '請等一下'], ['00:02.000', '00:04.000', '請等一下'], ['00:04.000', '00:06.000', '現在可以走了']), 'manual.vtt');
  assert.deepEqual(r.cues.map((c) => c.text), ['請等一下', '請等一下', '現在可以走了']);
  assert.equal(r.rolling, false);
  assert.equal(r.rollingSuspect, true, '看起來像滾動 ⇒ 只提示，交給同事決定');
  assert.deepEqual(r.cues.map((c) => c.start), [0, 2, 4], '時間也保留');
});

test('#222 人工 VTT：共同開頭句不截字', () => {
  const r = C.parseCaptions(vtt(['00:00.000', '00:02.000', '先洗手'], ['00:02.000', '00:04.000', '先洗手再吃飯'], ['00:04.000', '00:06.000', '先洗手再吃飯，飯後刷牙']), 'manual.vtt');
  assert.deepEqual(r.cues.map((c) => c.text), ['先洗手', '先洗手再吃飯', '先洗手再吃飯，飯後刷牙']);
  assert.equal(r.rolling, false);
});

test('#222 帶逐字時間標記的 YouTube 自動字幕（明確標記）⇒ 自動去重，且回報 autoMarked', () => {
  const raw = vtt(
    ['00:00:00.000', '00:00:02.000', '防疫<00:00:00.500><c>人人</c><00:00:01.000><c>有責</c>'],
    ['00:00:02.000', '00:00:04.000', '防疫人人有責\n請<00:00:02.500><c>洗手</c>'],
    ['00:00:04.000', '00:00:06.000', '請洗手\n戴<00:00:04.500><c>口罩</c>'],
  );
  assert.equal(C.hasAutoCaptionMarks(raw), true);
  const r = C.parseCaptions(raw, 'auto.vtt');
  assert.equal(r.autoMarked, true);
  assert.equal(r.rolling, true);
  assert.deepEqual(r.cues.map((c) => c.text), ['防疫人人有責', '請洗手', '戴口罩']);
});

test('#222 使用者選定（或 YouTube 回報 asr）才對沒有標記的滾動字幕去重；rolling:false 一律不去', () => {
  const raw = vtt(['00:00:00.000', '00:00:02.000', '先看地圖'], ['00:00:02.000', '00:00:04.000', '先看地圖\n再找入口'], ['00:00:04.000', '00:00:06.000', '再找入口\n按下搜尋']);
  assert.equal(C.parseCaptions(raw, 'x.vtt').rolling, false, '預設不猜');
  const chosen = C.parseCaptions(raw, 'x.vtt', { rolling: true });
  assert.equal(chosen.rolling, true);
  assert.deepEqual(chosen.cues.map((c) => c.text), ['先看地圖', '再找入口', '按下搜尋']);
  assert.equal(C.parseCaptions(raw, 'x.vtt', { rolling: false }).cues.length, 3);
  const srt = '1\n00:00:00,000 --> 00:00:02,000\n請等一下\n\n2\n00:00:02,000 --> 00:00:04,000\n請等一下\n';
  assert.equal(C.parseCaptions(srt, 'a.srt', { rolling: true }).cues.length, 2, 'SRT 不會是滾動字幕，即使被要求也不去');
});

test('#222 畫面文字：手動上傳的檔案不再被稱為「YouTube 自動字幕」；看起來像滾動時給「去掉滾動重複」按鈕', () => {
  const js = fs.readFileSync(path.join(ROOT, 'src/client/admin/media-assist.js'), 'utf8');
  const fileFn = js.slice(js.indexOf('async function fromCaptionFile'), js.indexOf("$('#x-txa-cap').addEventListener"));
  assert.ok(!/YouTube 自動字幕/.test(fileFn), '字幕檔路徑的訊息不得把手動檔說成 YouTube 自動字幕');
  assert.match(js, /x-txa-dedupe/);
  assert.match(js, /rolling: asr|asr && r0\.rollingSuspect/, 'YouTube 路徑只在 trackKind=asr 時去重');
  const tpl = fs.readFileSync(path.join(ROOT, 'src/templates/admin/publish.mjs'), 'utf8');
  assert.match(tpl, /id="x-txa-dedupe" hidden>去掉滾動重複</);
});

/* ───────── #224 摘要數字：完整數值、排除時間碼 ───────── */
test('#224 numbersIn：完整數值、千分位、全形數字；時間碼可排除', () => {
  assert.deepEqual(C.numbersIn('共 12 人，1,200 劑，２週'), ['12', '1200', '2']);
  assert.deepEqual(C.numbersIn('**[00:30] 章節**\n\n出國前 2 週', { stripTimecodes: true }), ['2']);
  assert.deepEqual(C.numbersIn('[1:02:03] 片段', { stripTimecodes: true }), []);
});

test('#224 guardSummary：逐字稿有 12 不代表摘要的 2 有出處；[00:30] 的 30 不是正文數量', () => {
  const tr = '**[00:30] 接種建議**\n\n旁白：建議 12 歲以上接種一劑。';
  const partial = C.guardSummary('建議 2 歲以上接種。', tr);
  assert.equal(partial.ok, false, '部分數字（12 → 2）不算有出處');
  assert.match(partial.problems.join(), /2/);
  const tc = C.guardSummary('30 天內要接種。', tr);
  assert.equal(tc.ok, false, '時間碼裡的 30 不算正文');
  assert.equal(C.guardSummary('建議 12 歲以上接種一劑。', tr).ok, true, '真正的完整數值相符就通過');
});

test('#224 guardSummary 也檢查模型回傳的重點（keyPoints）；通過後回傳的重點就是檢查過的那份', () => {
  const tr = '[00:05] 出國前 2 到 4 週評估接種 MMR。';
  const bad = C.guardSummary('出國前 2 到 4 週評估接種。', tr, { keyPoints: ['出國前 6 週打'] });
  assert.equal(bad.ok, false);
  assert.match(bad.problems.join(), /重點.*6/);
  const ok = C.guardSummary('出國前 2 到 4 週評估接種。', tr, { keyPoints: ['2 到 4 週前評估'] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.keyPoints, ['2 到 4 週前評估']);
});

test('#224 閘道與 BYOK 兩條路都把 keyPoints 交給 guardSummary；通過訊息說明「只核對數字、不代表意思已查證」', () => {
  const gw = fs.readFileSync(path.join(ROOT, 'scripts/lib/gateway/ai-assist.mjs'), 'utf8');
  assert.match(gw, /guardSummary\(json\?\.summary, transcript, \{ keyPoints: kps \}\)/);
  const byok = fs.readFileSync(path.join(ROOT, 'src/client/admin/media-assist.js'), 'utf8');
  assert.match(byok, /guardSummary\(json\?\.summary, transcript, \{ keyPoints: json\?\.keyPoints \}\)/);
  const pub = fs.readFileSync(path.join(ROOT, 'src/client/admin/publish.js'), 'utf8');
  assert.match(pub, /不代表意思已查證/);
});

/* ───────── #235 章節焦點 ───────── */
test('#235 示意影片的章節：展開逐字稿後把焦點移到對應段落（tabIndex -1、preventScroll），找不到就移到逐字稿本文', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'src/client/ui.js'), 'utf8');
  const seek = ui.slice(ui.indexOf("const seek = e.target.closest('[data-seek]')"), ui.indexOf('function applyHashTime'));
  assert.match(seek, /tr\.open = true/);
  assert.match(seek, /tabIndex = -1/);
  assert.match(seek, /focus\(\{ preventScroll: true \}\)/);
  assert.match(seek, /tr\.lastElementChild/, '退路：逐字稿本文（details 的最後一個子元素；不能是 summary，否則 tabIndex -1 會讓它離開 Tab 順序）');
  assert.ok(seek.indexOf('scrollIntoView') < seek.indexOf('.focus('), '先捲到位再移焦點');
  const tpl = fs.readFileSync(path.join(ROOT, 'src/templates/public/media.mjs'), 'utf8');
  assert.match(tpl, /id="transcript-body"[^\n]*<\/div>\n\s*<\/details>/, '逐字稿本文是 details 的最後一個子元素');
});

test('#235 每支有章節的影音，逐字稿都有對應的 [mm:ss] 段落可當焦點目標（渲染後是 <strong> 開頭的段落）', () => {
  const dir = path.join(ROOT, 'content/media');
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (t) => `[${p2(Math.floor(t / 60))}:${p2(t % 60)}]`; // 與 ui.js 同一格式（示意影片都短於一小時）
  let checked = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (!m.chapters?.length || !m.transcriptMarkdown || m.youtubeId) continue;
    const htmlOut = String(md(m.transcriptMarkdown));
    for (const c of m.chapters) {
      assert.ok(htmlOut.includes(`<strong>${stamp(c.t)}`), `${f} 章節 ${c.t} 秒在逐字稿找不到 ${stamp(c.t)}`);
      checked++;
    }
  }
  assert.ok(checked > 0, '至少檢查到一支示意影片');
});
