// 第一百一十三輪：母語志工翻譯校閱（docs/volunteer-translation.md）。
// 規則（切段、機器檢查、注意力檢查、共識、貢獻度、寫回內容、同事權限）、狀態機的整個流程、AI 回譯端點與建置產物。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadSite } from '../scripts/lib/load.mjs';
import {
  flattenStrings, segmentsFor, qaCheck, numbersIn, makeGold, goldCaught, combine, resolveDisputes, afterConsensus, contribution, levelFor,
  applyFinal, canStaffDecide, canManageVolunteers, capMinutes, TIER1_MULTIPLIER, POINTS, L2_RULE, cleanBack, backUserText,
} from '../src/client/volunteer-rules.js';
import { createVolunteerService, demoSeed, taskIdOf } from '../src/client/volunteer-service.js';
import { volunteerTasks, needsVolunteer } from '../scripts/lib/volunteer-tasks.mjs';
import { createAiAssist, aiAssistFromEnv } from '../scripts/lib/gateway/ai-assist.mjs';
import { INTRO, APP, VOL_ORDER } from '../src/client/i18n.volunteer.js';

const FAQ = {
  id: 'faq.demo', type: 'faq', owner: 'unit.acute-infectious', question: '發燒幾天要就醫？', answerMarkdown: '第一段：發燒 2 天內就醫。\n\n第二段：[看說明](/x/) 24 小時內。',
  languages: { 'zh-TW': { status: 'source' }, vi: { status: 'machine' } },
  i18n: { vi: { question: 'Sốt mấy ngày thì đi khám?', answerMarkdown: 'Đoạn một: đi khám trong 2 ngày.\n\nĐoạn hai: [xem](/x/) trong 24 giờ.', machineTranslated: true, machineTranslatedAt: '2026-10-14' } },
};
const DIS = { ...FAQ, id: 'disease.demo', type: 'disease' };

test('切段：長欄位段落數相同就逐段配對，網址與旗標不算', () => {
  const segs = segmentsFor(FAQ, 'vi');
  assert.deepEqual(segs.map((s) => s.key), ['question', 'answerMarkdown#0', 'answerMarkdown#1']);
  assert.equal(segs[2].source, '第二段：[看說明](/x/) 24 小時內。');
  assert.equal(segs[1].field, 'answerMarkdown');
  assert.ok(!flattenStrings({ url: '/a/', machineTranslated: true, href: 'https://x', t: '1' }).length);
  const merged = { ...FAQ, i18n: { vi: { ...FAQ.i18n.vi, answerMarkdown: 'Một đoạn duy nhất 2 và 24.' } } };
  assert.deepEqual(segmentsFor(merged, 'vi').map((s) => s.key), ['question', 'answerMarkdown'], '段落數不同 ⇒ 整欄一段');
});

test('切段：陣列元素有 key 時依 key 配中文（疾病頁 blocks 只翻了幾塊）', () => {
  const item = { blocks: [{ key: 'what', heading: '我該怎麼辦' }, { key: 'prev', heading: '預防' }], i18n: { vi: { blocks: [{ key: 'prev', heading: 'Phòng ngừa' }] } } };
  const [seg] = segmentsFor(item, 'vi');
  assert.equal(seg.source, '預防');
  const out = applyFinal({ ...item, languages: {} }, 'vi', { [seg.key]: 'Phòng bệnh' }, { date: '2026-12-18', reviewer: 'V-1' });
  assert.deepEqual(out.i18n.vi.blocks, [{ key: 'prev', heading: 'Phòng bệnh' }]);
});

test('機器檢查：數字缺漏或多出、連結、術語、過短', () => {
  assert.deepEqual(numbersIn('２–12 天，1,500 人'), ['2', '12', '1500']);
  const codes = (a) => qaCheck(a).map((w) => w.code);
  assert.deepEqual(codes({ source: '24 小時內', machine: 'trong 24 giờ', text: 'trong 48 giờ', lang: 'vi' }), ['number-missing', 'number-extra']);
  assert.ok(codes({ source: '[看](/x/)', machine: '[xem](/x/)', text: 'xem', lang: 'vi' }).includes('link-count'));
  assert.ok(codes({ source: '流感疫苗', machine: 'vắc-xin cúm mùa', text: 'vắc-xin', lang: 'vi', glossary: [{ 'zh-TW': '流感', vi: 'Cúm mùa' }] }).includes('term'));
  assert.ok(codes({ source: 'x', machine: 'a long machine translation here', text: 'a', lang: 'vi' }).includes('too-short'));
  assert.deepEqual(codes({ source: '24 小時內', machine: 'trong 24 giờ', text: 'trong vòng 24 giờ', lang: 'vi' }), []);
});

test('注意力檢查：一定改掉一個數字；標修改或不確定都算抓到', () => {
  const g = makeGold('trong 24 giờ và 3 ngày', 1);
  assert.ok(g && g.text !== 'trong 24 giờ và 3 ngày' && g.was !== g.wrong);
  assert.equal(makeGold('không có số', 0), null);
  assert.ok(goldCaught('fix') && goldCaught('unsure') && !goldCaught('ok'));
});

test('共識：複核同意採校閱版本；複核改了就交召集人；召集人可選 a／b／自己的版本', () => {
  const segs = segmentsFor(FAQ, 'vi');
  const review = { question: { v: 'fix', text: 'Sốt bao nhiêu ngày thì cần đi khám?' } };
  const ok = combine(segs, review, {});
  assert.equal(ok.final.question, 'Sốt bao nhiêu ngày thì cần đi khám?');
  assert.equal(ok.final['answerMarkdown#0'], segs[1].machine);
  const d = combine(segs, review, { question: { v: 'edit', text: 'Sốt mấy ngày cần khám?' } });
  assert.deepEqual(d.disputes, ['question']);
  assert.equal(resolveDisputes(segs, review, { question: { v: 'edit', text: 'B' } }, { question: 'b' }).final.question, 'B');
  assert.deepEqual(resolveDisputes(segs, review, { question: { v: 'edit', text: 'B' } }, {}).left, ['question']);
  assert.equal(afterConsensus('disease'), 'unit-review');
  assert.equal(afterConsensus('faq'), 'ready');
});

test('寫回內容：languages 改 reviewed（只記志工代號）、拿掉機器翻譯旗標、段落合回去', () => {
  const segs = segmentsFor(FAQ, 'vi');
  const final = { question: 'Q mới', 'answerMarkdown#1': 'Đoạn hai mới: [xem](/x/) trong 24 giờ.' };
  const out = applyFinal(FAQ, 'vi', final, { date: '2026-12-18', reviewer: '母語志工 V-0004、V-0001', sourceHash: 'abc123' });
  assert.deepEqual(out.languages.vi, { status: 'reviewed', reviewedAt: '2026-12-18', reviewer: '母語志工 V-0004、V-0001', sourceHash: 'abc123' });
  assert.equal(out.i18n.vi.machineTranslated, undefined);
  assert.equal(out.i18n.vi.answerMarkdown, `${segs[1].machine}\n\n${final['answerMarkdown#1']}`);
  assert.equal(FAQ.i18n.vi.machineTranslated, true, '不改原物件');
  assert.equal(out.languages['zh-TW'].status, 'source');
});

test('貢獻度：一級內容加倍、注意力檢查漏掉扣分但總分不為負；升 L2 的門檻', () => {
  const ev = [
    { vid: 'A', kind: 'reviewed', tier: 1, lang: 'vi' }, { vid: 'A', kind: 'fix-kept', tier: 2, lang: 'vi' }, { vid: 'A', kind: 'gold-missed', tier: 2, lang: 'vi' },
    { vid: 'A', kind: 'session', minutes: 12, lang: 'vi' }, { vid: 'B', kind: 'gold-missed', tier: 2 },
  ];
  const a = contribution(ev, 'A');
  assert.equal(a.points, POINTS.reviewed * TIER1_MULTIPLIER + POINTS['fix-kept'] + POINTS['gold-missed']);
  assert.equal(a.minutes, 12);
  assert.equal(contribution(ev, 'B').points, 0);
  assert.equal(levelFor(a, {}), 0);
  assert.equal(levelFor(a, { passedOnboarding: true }), 1);
  assert.equal(levelFor(a, { appointed: true }), 3);
  const many = contribution(Array.from({ length: L2_RULE.segments }, () => ({ vid: 'C', kind: 'reviewed' })).concat(Array.from({ length: L2_RULE.golds }, () => ({ vid: 'C', kind: 'gold-caught' }))), 'C');
  assert.equal(levelFor(many, { passedOnboarding: true }), 2);
  assert.equal(capMinutes(600, 2), 10, '每段最多算 5 分鐘');
});

test('同事權限：一級內容只有權責單位的科長；二級內容公關室總編輯也可以', () => {
  const chief = { roles: ['editor', 'reviewer', 'chief-editor'], unit: 'unit.pr' };
  const ownerChief = { roles: ['editor', 'reviewer'], unit: 'unit.acute-infectious' };
  const ownerEditor = { roles: ['editor'], unit: 'unit.acute-infectious' };
  const t1 = { tier: 1, owner: 'unit.acute-infectious' }, t2 = { tier: 2, owner: 'unit.acute-infectious' };
  assert.ok(canStaffDecide(ownerChief, t1));
  assert.ok(!canStaffDecide(chief, t1), '公關室不能代替權責單位確認一級內容（業主 2026-12-18）');
  assert.ok(!canStaffDecide(ownerEditor, t1));
  assert.ok(canStaffDecide(chief, t2) && canStaffDecide(ownerChief, t2));
  assert.ok(canManageVolunteers(chief) && !canManageVolunteers(ownerChief));
});

function harness(items = [FAQ, DIS]) {
  let data = demoSeed('2026-12-18T00:00:00Z');
  let t = Date.parse('2026-12-18T00:00:00Z');
  const cat = new Map(items.map((it) => [taskIdOf(it.id, 'vi'), { itemId: it.id, lang: 'vi', type: it.type, segments: segmentsFor(it, 'vi') }]));
  const svc = createVolunteerService({ load: () => structuredClone(data), save: (d) => { data = d; }, catalog: (id) => cat.get(id) ?? null, now: () => (t += 1000) });
  const answer = (id, vid, v = 'ok') => {
    const task = svc.get(id, vid).task;
    return Object.fromEntries(cat.get(id).segments.map((s) => [s.key, task.goldOverride?.key === s.key ? { v: 'unsure' } : { v }]));
  };
  return { svc, answer, data: () => data };
}

test('狀態機：新手校閱（含注意力檢查）→ L2 複核同意 → 二級待上架 → 同事核可', () => {
  const { svc, answer } = harness();
  const id = taskIdOf(FAQ.id, 'vi');
  const r0 = svc.register({ nickname: 'Test', langs: ['vi'], credit: true });
  assert.ok(r0.ok);
  const me = r0.volunteer.vid;
  assert.equal(svc.claim(id, me).ok, true);
  assert.equal(svc.claim(id, 'V-0001').error, 'locked', '別人認領中不能搶');
  assert.equal(svc.submitReview(id, me, { review: {} }).error, 'incomplete');
  const r = svc.submitReview(id, me, { review: answer(id, me), minutes: 3 });
  assert.ok(r.ok, r.message);
  assert.equal(r.gold.caught, true);
  assert.equal(svc.profile(me).level, 1, '抓到注意力檢查 ⇒ 通過入門 ⇒ L1');
  assert.equal(svc.claim(id, me).error, 'level', 'L1 不能複核（也不能複核自己的）');
  assert.ok(svc.claim(id, 'V-0001').ok);
  const c = svc.submitCheck(id, 'V-0001', { check: { question: { v: 'agree' }, 'answerMarkdown#0': { v: 'agree' }, 'answerMarkdown#1': { v: 'agree' } } });
  assert.ok(c.ok, c.message);
  assert.equal(c.task.state, 'ready');
  assert.equal(svc.decide(id, { by: 'demo-004', result: 'return', note: '' }).error, 'note', '退回要寫原因');
  assert.equal(svc.decide(id, { by: 'demo-004', result: 'publish' }).task.state, 'published');
  assert.ok(svc.profile(me).contribution.published >= 1);
});

test('狀態機：一級內容意見不同 → 召集人裁決（參與者不能裁決）→ 待權責單位確認；退回後重開', () => {
  const { svc, answer } = harness();
  const id = taskIdOf(DIS.id, 'vi');
  assert.ok(svc.claim(id, 'V-0002').ok);
  assert.ok(svc.submitReview(id, 'V-0002', { review: answer(id, 'V-0002') }).ok);
  assert.ok(svc.claim(id, 'V-0001').ok);
  const check = { question: { v: 'edit', text: 'Sốt bao lâu thì phải đi khám?' }, 'answerMarkdown#0': { v: 'agree' }, 'answerMarkdown#1': { v: 'agree' } };
  const c = svc.submitCheck(id, 'V-0001', { check });
  assert.ok(c.ok, c.message);
  assert.equal(c.task.state, 'dispute');
  assert.equal(svc.resolve(id, 'V-0001', { choice: { question: 'a' } }).error, 'level');
  assert.equal(svc.resolve(id, 'V-0003', { choice: { question: 'a' } }).error, 'level', 'L2 不能裁決');
  const r = svc.resolve(id, 'V-0005', { choice: { question: 'b' } });
  assert.ok(r.ok, r.message);
  assert.equal(r.task.state, 'unit-review');
  assert.equal(r.task.final.question, 'Sốt bao lâu thì phải đi khám?');
  assert.ok(svc.events().some((e) => e.vid === 'V-0001' && e.kind === 'check-caught'));
  assert.ok(svc.decide(id, { by: 'demo-002', result: 'return', note: '第 2 段天數不對' }).ok);
  assert.equal(svc.tasks([id], 'V-0003')[0].action, null, '印尼文志工看不到越南文任務的動作（語言不符時 claim 會擋）');
  assert.equal(svc.claim(id, 'V-0003').error, 'lang');
  assert.equal(svc.tasks([id], 'V-0002')[0].action, 'review');
});

test('致謝榜只列願意具名的人；名冊有等級與貢獻', () => {
  const { svc } = harness();
  const b = svc.leaderboard('vi');
  assert.ok(b.named.every((r) => r.nickname));
  assert.ok(b.anonymous >= 1, 'V-0002 不公開暱稱');
  assert.ok(svc.roster().every((v) => typeof v.level === 'number' && v.contribution.version));
});

test('AI 回譯：示範模式不呼叫模型；模型模式只留送出的段落 key', async () => {
  const mock = createAiAssist(aiAssistFromEnv({}, { dev: true }));
  const r = await mock.route('POST', '/ai/back-translate', { lang: 'vi', segments: [{ key: 'q', source: '問', text: 'Hỏi' }] }, {});
  assert.equal(r.provider, 'mock');
  await assert.rejects(mock.route('POST', '/ai/back-translate', { lang: 'xx', segments: [{ key: 'q', text: 'a' }] }, {}), /語言/);
  let sent = null;
  const fetchImpl = async (u, init) => { sent = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ model: 'm', content: [{ type: 'text', text: JSON.stringify({ items: [{ key: 'q', backTranslation: '問', differences: [] }, { key: 'evil', backTranslation: 'x', differences: [] }] }) }] }) }; };
  const real = createAiAssist(aiAssistFromEnv({ AI_LLM_KEY: 'k' }), { fetchImpl });
  const out = await real.route('POST', '/ai/back-translate', { lang: 'vi', segments: [{ key: 'q', source: '問', text: 'Hỏi' }] }, {});
  assert.deepEqual(out.items.map((x) => x.key), ['q']);
  assert.ok(sent.messages[0].content.includes('譯文：Hỏi'));
  assert.equal(cleanBack({ items: [{ key: 'a', differences: ['x'.repeat(500)] }] }, ['a'])[0].differences[0].length, 200);
  assert.ok(backUserText({ lang: 'th', segments: [{ key: 'k', source: null, text: 't' }] }).includes('無對應欄位'));
});

test('任務清單：只列 machine 且有譯文的內容；一級排前面；每段都能寫回', () => {
  const site = loadSite();
  const { langs, files } = volunteerTasks(site);
  assert.ok(langs.vi.length > 50 && langs.en.length > 50);
  assert.equal(langs.vi[0].tier, 1);
  for (const f of files.slice(0, 40)) {
    const item = site.byId.get(f.itemId);
    assert.ok(needsVolunteer(item, f.lang));
    const final = Object.fromEntries(f.body.segments.map((s) => [s.key, s.machine]));
    const out = applyFinal(item, f.lang, final, { date: '2026-12-18', reviewer: 'V-0001' });
    assert.deepEqual(segmentsFor({ ...out, i18n: { ...out.i18n, [f.lang]: { ...out.i18n[f.lang], machineTranslated: true } } }, f.lang).map((s) => s.machine), f.body.segments.map((s) => s.machine), `${f.itemId}@${f.lang} 原樣寫回不變`);
  }
});

test('介面字串：頁首七語齊、操作區中英齊、佔位符一致', () => {
  for (const [k, v] of Object.entries(INTRO)) assert.equal(v.length, VOL_ORDER.length, `INTRO.${k}`);
  for (const [k, [zh, en]] of Object.entries(APP)) {
    assert.ok(zh && en, k);
    assert.deepEqual((zh.match(/\{\w+\}/g) ?? []).sort(), (en.match(/\{\w+\}/g) ?? []).sort(), `APP.${k} 佔位符`);
    assert.ok(!/[\u4e00-\u9fff]/.test(en), `APP.${k} 英文不得有中文`);
  }
});

test('建置產物：七語志工頁、任務 JSON、機器翻譯頁有校閱入口（沒有 dist 就略過）', (t) => {
  const dist = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'v1/volunteer/index.json'))) return t.skip('沒有 dist（先建置）');
  for (const p of ['volunteer', 'en/volunteer', 'vi/volunteer', 'th/volunteer']) assert.ok(fs.existsSync(path.join(dist, p, 'index.html')), p);
  const vi = fs.readFileSync(path.join(dist, 'vi/volunteer/index.html'), 'utf8');
  assert.ok(vi.includes('data-vol-app hidden lang="en"'), '越南文頁的操作區標 lang="en"');
  const idx = JSON.parse(fs.readFileSync(path.join(dist, 'v1/volunteer/index.json'), 'utf8'));
  const one = idx.langs.vi[0];
  const body = JSON.parse(fs.readFileSync(path.join(dist, `v1/volunteer/items/vi/${one.itemId}.json`), 'utf8'));
  assert.equal(body.draft, true);
  const faq = fs.readFileSync(path.join(dist, 'vi/faq/covid-antiviral/index.html'), 'utf8');
  assert.match(faq, /c-translation-bar__help[^>]*>|class="c-translation-bar__help"/);
});
