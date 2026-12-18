// /volunteer/ 母語志工校閱（第一百一十三輪；docs/volunteer-translation.md）。
// 示範後端：狀態存在這個瀏覽器的 localStorage（STORE_KEY），規則在 volunteer-service.js（與日後伺服器端共用）。
// 任務與段落讀建置產生的 v1/volunteer/*.json。畫面一律用 textContent，不用 innerHTML（譯文是使用者輸入）。
import { createVolunteerService, demoSeed, STORE_KEY } from './volunteer-service.js';
import { qaCheck, FIELD_LABEL_EN } from './volunteer-rules.js';

const WHO_KEY = 'cdc.volunteer.who';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') n.textContent = String(v);
    else if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
const $ = (r, s) => r.querySelector(s);
const $$ = (r, s) => [...r.querySelectorAll(s)];

function storage() {
  let mem = null;
  return {
    load() { try { const s = localStorage.getItem(STORE_KEY); if (s) return JSON.parse(s); } catch { /* 私密模式 */ } return mem; },
    save(d) { mem = d; try { localStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch { /* 記憶體 */ } },
  };
}
const getWho = () => { try { return localStorage.getItem(WHO_KEY) ?? ''; } catch { return ''; } };
const setWho = (v) => { try { localStorage.setItem(WHO_KEY, v); } catch { /* ignore */ } };

async function boot() {
  const root = document.querySelector('[data-vol-app]');
  const dataEl = document.getElementById('vol-data');
  if (!root || !dataEl) return;
  const D = JSON.parse(dataEl.textContent);
  const S = (k, vars = {}) => String(D.strings[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => String(vars[x] ?? ''));
  const live = $(root, '[data-vol-live]');
  const say = (m) => { live.textContent = ''; setTimeout(() => { live.textContent = m; }, 30); };

  const fetchJson = async (p) => { const r = await fetch(`${D.base}/v1/volunteer/${p}`, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };
  let index, glossary = [];
  try { index = await fetchJson('index.json'); glossary = await fetchJson('glossary.json').catch(() => []); } catch (e) { root.hidden = false; root.prepend(el('p', { class: 'c-alert c-alert--overdue', text: S('err.generic', { m: e.message }) })); return; }
  const metaOf = new Map(Object.values(index.langs).flat().map((m) => [m.id, m]));
  const items = new Map();
  const loadItem = async (taskId) => {
    if (items.has(taskId)) return items.get(taskId);
    const m = metaOf.get(taskId);
    const j = await fetchJson(`items/${m.lang}/${m.itemId}.json`);
    items.set(taskId, j);
    return j;
  };

  const store = storage();
  if (!store.load()) store.save(demoSeed(new Date().toISOString()));
  const svc = createVolunteerService({ load: store.load, save: store.save, catalog: (id) => items.get(id) ?? (metaOf.has(id) ? { ...metaOf.get(id), segments: [] } : null) });

  /* ───── 身分 ───── */
  const whoSel = $(root, '[data-vol-who]');
  const badge = $(root, '[data-vol-badge]');
  let who = getWho();
  const fillWho = () => {
    const keep = who;
    clear(whoSel).append(el('option', { value: '', text: S('who.none') }));
    for (const v of svc.roster()) whoSel.append(el('option', { value: v.vid, text: `${v.vid} · ${v.nickname} · ${v.langs.join('/')} · L${v.level}` }));
    whoSel.value = keep;
    if (whoSel.value !== keep) who = '';
    const p = who ? svc.profile(who) : null;
    badge.hidden = !p?.ok;
    if (p?.ok) badge.textContent = `${S(`lv.${p.level}`)} · ${S('who.points')} ${p.contribution.points}`;
  };
  whoSel.addEventListener('change', () => { who = whoSel.value; setWho(who); fillWho(); const p = who && svc.profile(who); if (p?.ok && p.volunteer.langs[0] && !p.volunteer.langs.includes(langSel.value)) langSel.value = p.volunteer.langs[0]; renderTasks(); renderMe(); });

  const reg = $(root, '[data-vol-register]');
  $(root, '[data-vol-register-open]').addEventListener('click', () => { reg.hidden = !reg.hidden; if (!reg.hidden) $(reg, 'input').focus(); });
  reg.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(reg);
    const err = $(reg, '[data-vol-reg-err]');
    if (!f.get('agree')) { err.hidden = false; err.textContent = S('reg.agree'); return; }
    const email = String(f.get('contact') ?? '').trim();
    const masked = email.includes('@') ? `${email[0]}***@${email.split('@')[1]}` : '';
    const r = svc.register({ nickname: f.get('nickname'), langs: f.getAll('langs'), credit: !!f.get('credit'), contactMasked: masked });
    if (!r.ok) { err.hidden = false; err.textContent = r.message; return; }
    err.hidden = true; reg.reset(); reg.hidden = true;
    who = r.volunteer.vid; setWho(who); fillWho();
    langSel.value = r.volunteer.langs[0];
    say(S('reg.done', { vid: who })); renderTasks();
  });

  /* ───── 分頁 ───── */
  const views = $$(root, '[data-vol-view]');
  const show = (name) => {
    for (const v of views) v.hidden = v.dataset.volView !== name;
    for (const b of $$(root, '[data-vol-tab]')) b.setAttribute('aria-pressed', String(b.dataset.volTab === name || (name === 'work' && b.dataset.volTab === 'tasks')));
  };
  for (const b of $$(root, '[data-vol-tab]')) b.addEventListener('click', () => { show(b.dataset.volTab); if (b.dataset.volTab === 'me') renderMe(); if (b.dataset.volTab === 'board') renderBoard(); if (b.dataset.volTab === 'tasks') renderTasks(); });

  /* ───── 任務清單 ───── */
  const langSel = $(root, '[data-vol-lang]');
  const onlySel = $(root, '[data-vol-only]');
  const list = $(root, '[data-vol-tasks]');
  const params = new URLSearchParams(location.search);
  langSel.value = params.get('lang') && index.langs[params.get('lang')] ? params.get('lang') : D.defaultLang;
  const focusItem = params.get('item');
  function renderTasks() {
    const lang = langSel.value;
    const metas = index.langs[lang] ?? [];
    const states = new Map(svc.tasks(metas.map((m) => m.id), who).map((s) => [s.id, s]));
    clear(list);
    const shown = metas.filter((m) => !onlySel.checked || states.get(m.id)?.action);
    $(root, '[data-vol-tasks-note]').textContent = `${S('tasks.count', { n: shown.length })}${who ? '' : ` · ${S('tasks.pickWho')}`}`;
    if (!shown.length) { list.append(el('li', { text: S('tasks.none') })); return; }
    for (const m of shown.slice(0, 200)) {
      const st = states.get(m.id);
      const li = el('li', { class: `c-vol__task${focusItem === m.itemId ? ' is-focus' : ''}`, id: `task-${m.itemId}` },
        el('div', { class: 'c-vol__taskmain' },
          el('strong', { lang: 'zh-TW', text: m.title }),
          m.titleLocal ? el('span', { class: 'c-vol__local', lang: m.lang, text: m.titleLocal }) : null,
          el('span', { class: 'muted', text: `${S(m.tier === 1 ? 'tasks.tier1' : 'tasks.tier2')} · ${S('tasks.segs', { n: m.segments, w: m.words })} · ` }, el('span', { lang: 'zh-TW', text: m.ownerName ?? '' }))),
        el('span', { class: `c-vol__st c-vol__st--${st.state}`, text: S(`st.${st.state}`) }),
        st.action ? el('button', { type: 'button', class: 'c-btn c-btn--sm', text: S(`tasks.go.${st.action}`), onclick: () => openTask(m.id, st.action) }) : null);
      list.append(li);
    }
    if (focusItem) document.getElementById(`task-${focusItem}`)?.scrollIntoView({ block: 'center' });
  }
  langSel.addEventListener('change', renderTasks);
  onlySel.addEventListener('change', renderTasks);

  /* ───── 工作畫面 ───── */
  const work = $(root, '[data-vol-work]');
  const segsEl = $(root, '[data-vol-segs]');
  const done = $(root, '[data-vol-work-done]');
  const werr = $(root, '[data-vol-work-err]');
  let cur = null; // { taskId, mode, item, task, startedAt }
  $(root, '[data-vol-back]').addEventListener('click', () => { show('tasks'); renderTasks(); });

  const radios = (name, opts, onChange) => el('fieldset', { class: 'c-vol__verdict' }, el('legend', { class: 'sr-only', text: name }),
    opts.map(([v, label]) => el('label', { class: 'c-checkrow' }, el('input', { type: 'radio', name, value: v, onchange: onChange }), el('span', { text: label }))));

  function qaBox(seg, getText) {
    const box = el('ul', { class: 'c-vol__qa', 'aria-label': S('qa.h') });
    const run = () => {
      clear(box);
      for (const w of qaCheck({ source: seg.source, machine: seg.machine, text: getText(), lang: cur.item.lang, glossary })) box.append(el('li', { text: `${D.qa[w.code] ?? w.code}${w.detail ? `：${w.detail}` : ''}` }));
    };
    return { box, run };
  }

  async function openTask(taskId, action) {
    werr.hidden = true; done.hidden = true; work.hidden = false;
    let item;
    try { item = await loadItem(taskId); } catch (e) { say(S('err.generic', { m: e.message })); return; }
    if (action === 'review' || action === 'check') {
      const r = svc.claim(taskId, who);
      if (!r.ok) { show('work'); werr.hidden = false; werr.textContent = r.message; clear(segsEl); return; }
    }
    const task = svc.get(taskId, who).task;
    cur = { taskId, mode: action, item, task, startedAt: Date.now() };
    $(root, '[data-vol-work-title]').textContent = item.title;
    $(root, '[data-vol-work-title]').setAttribute('lang', 'zh-TW');
    $(root, '[data-vol-work-page]').href = item.path ? `${D.zhBase}${item.path}` : `${D.zhBase}/`;
    $(root, '[data-vol-work-meta]').textContent = `${D.langNames[item.lang]} · ${S(item.tier === 1 ? 'tasks.tier1' : 'tasks.tier2')} · ${S(`st.${task.state}`)}`;
    $(root, '[data-vol-submit]').textContent = S(`work.submit.${action}`);
    clear(segsEl);
    const segs = action === 'resolve' ? item.segments.filter((s) => (task.disputes ?? []).includes(s.key)) : item.segments;
    segs.forEach((seg, i) => segsEl.append(segmentCard(seg, i, action, task)));
    updateProgress();
    show('work');
    $(root, '[data-vol-work-title]').focus();
  }

  function segmentCard(seg, i, mode, task) {
    const machine = task.goldOverride?.key === seg.key ? task.goldOverride.text : seg.machine;
    const name = `seg-${i}`;
    const li = el('li', { class: 'c-vol__seg', 'data-key': seg.key });
    li.append(el('p', { class: 'c-vol__label muted', text: `${i + 1}. ${D.appLang === 'zh-TW' ? seg.label : (FIELD_LABEL_EN[seg.field] ?? seg.field)}${seg.para != null ? ` ¶${seg.para + 1}` : ''}` }));
    const cols = el('div', { class: 'c-vol__cols' },
      el('div', {}, el('p', { class: 'c-vol__h', text: S('work.source') }), seg.source == null ? el('p', { class: 'muted', text: S('work.nosrc') }) : el('p', { class: 'c-vol__text', lang: 'zh-TW', text: seg.source })),
      el('div', {}, el('p', { class: 'c-vol__h', text: S('work.machine') }), el('p', { class: 'c-vol__text', lang: cur.item.lang, text: machine })));
    li.append(cols);
    const ta = el('textarea', { class: 'c-input c-vol__ta', rows: Math.min(8, Math.max(2, Math.ceil(machine.length / 70))), lang: cur.item.lang, 'aria-label': `${S('v.text')} ${i + 1}`, hidden: true });
    const qa = qaBox(seg, () => ta.value);
    ta.addEventListener('input', qa.run);
    if (mode === 'review') {
      ta.value = machine;
      const reason = el('select', { class: 'c-input', 'aria-label': `${S('v.reason')} ${i + 1}`, hidden: true, 'data-reason': '' }, el('option', { value: '', text: S('v.reason') }), ['meaning', 'omission', 'term', 'number', 'fluency', 'grammar'].map((r) => el('option', { value: r, text: S(`r.${r}`) })));
      li.append(radios(name, [['ok', S('v.ok')], ['fix', S('v.fix')], ['unsure', S('v.unsure')]], (e) => { const fix = e.target.value === 'fix'; ta.hidden = !fix; reason.hidden = !fix; qa.box.hidden = !fix; if (fix) { qa.run(); ta.focus(); } updateProgress(); }), ta, reason, qa.box);
      qa.box.hidden = true;
    } else if (mode === 'check') {
      const a = task.review?.[seg.key] ?? { v: 'ok' };
      const aText = a.v === 'fix' ? a.text : seg.machine;
      li.append(el('div', { class: `c-vol__prev c-vol__prev--${a.v}` }, el('p', { class: 'c-vol__h', text: `${S('work.byA', { vid: task.reviewBy })}：${S(`v.${a.v}`)}` }), a.v === 'fix' ? el('p', { class: 'c-vol__text', lang: cur.item.lang, text: a.text }) : null));
      if (a.v === 'unsure') li.append(el('p', { class: 'c-vol__warn', text: S('work.unsureA') }));
      ta.value = aText;
      li.append(radios(name, [['agree', S('v.agree')], ['edit', S('v.edit')]], (e) => { const ed = e.target.value === 'edit'; ta.hidden = !ed; qa.box.hidden = !ed; if (ed) { qa.run(); ta.focus(); } updateProgress(); }), ta, qa.box);
      qa.box.hidden = true;
      if (a.v !== 'unsure') li.querySelector('input[value="agree"]').checked = true;
    } else if (mode === 'resolve') {
      const a = task.review?.[seg.key] ?? { v: 'ok' };
      const aText = a.v === 'fix' ? a.text : seg.machine;
      const bText = task.check?.[seg.key]?.text ?? '';
      li.append(el('div', { class: 'c-vol__prev' }, el('p', { class: 'c-vol__h', text: S('work.byA', { vid: task.reviewBy }) }), el('p', { class: 'c-vol__text', lang: cur.item.lang, text: aText })),
        el('div', { class: 'c-vol__prev c-vol__prev--fix' }, el('p', { class: 'c-vol__h', text: S('work.byB', { vid: task.checkBy }) }), el('p', { class: 'c-vol__text', lang: cur.item.lang, text: bText })));
      ta.value = bText;
      li.append(radios(name, [['a', S('res.a')], ['b', S('res.b')], ['own', S('res.own')]], (e) => { const own = e.target.value === 'own'; ta.hidden = !own; qa.box.hidden = !own; if (own) { qa.run(); ta.focus(); } updateProgress(); }), ta, qa.box);
      qa.box.hidden = true;
    }
    return li;
  }

  const picked = (li) => li.querySelector('input[type=radio]:checked')?.value ?? null;
  function updateProgress() {
    const lis = $$(segsEl, '.c-vol__seg');
    $(root, '[data-vol-progress]').textContent = S('work.progress', { n: lis.filter(picked).length, t: lis.length });
  }

  work.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!cur) return;
    const lis = $$(segsEl, '.c-vol__seg');
    const minutes = (Date.now() - cur.startedAt) / 60000;
    let r;
    if (cur.mode === 'review') {
      const review = {};
      for (const li of lis) { const v = picked(li); if (!v) continue; review[li.dataset.key] = { v, ...(v === 'fix' ? { text: li.querySelector('textarea').value, reason: li.querySelector('[data-reason]').value } : {}) }; }
      r = svc.submitReview(cur.taskId, who, { review, minutes });
    } else if (cur.mode === 'check') {
      const check = {};
      for (const li of lis) { const v = picked(li); if (v) check[li.dataset.key] = { v, ...(v === 'edit' ? { text: li.querySelector('textarea').value } : {}) }; }
      r = svc.submitCheck(cur.taskId, who, { check, minutes });
    } else {
      const choice = {};
      for (const li of lis) { const v = picked(li); if (v) choice[li.dataset.key] = v === 'own' ? { text: li.querySelector('textarea').value } : v; }
      r = svc.resolve(cur.taskId, who, { choice });
    }
    if (!r.ok) { werr.hidden = false; werr.textContent = r.message; werr.focus?.(); say(r.message); return; }
    werr.hidden = true; work.hidden = true; done.hidden = false;
    clear(done);
    done.append(el('p', { class: 'c-alert c-alert--info', role: 'status', text: S(cur.mode === 'review' ? 'done.review' : 'done.check') + ` ${S(`st.${r.task.state}`)}` }));
    if (r.gold) done.append(el('p', { class: r.gold.caught ? 'c-alert c-alert--info' : 'c-alert c-alert--overdue', text: S(r.gold.caught ? 'gold.caught' : 'gold.missed', { was: r.gold.was, wrong: r.gold.wrong }) }));
    done.append(el('p', {}, el('button', { type: 'button', class: 'c-btn', text: S('work.back'), onclick: () => { show('tasks'); renderTasks(); } })));
    fillWho();
    say(done.textContent);
  });

  /* ───── 我的貢獻、致謝榜 ───── */
  function renderMe() {
    const box = clear($(root, '[data-vol-me]'));
    if (!who) { box.append(el('p', { text: S('tasks.pickWho') })); return; }
    const p = svc.profile(who);
    if (!p.ok) return;
    const c = p.contribution;
    const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
    const rows = [['me.points', c.points], ['me.segments', c.segments], ['me.checks', c.checks], ['me.kept', c.fixesKept], ['me.over', c.fixesOverruled], ['me.acc', pct(c.accuracy)], ['me.gold', `${c.goldCaught} / ${c.goldCaught + c.goldMissed}`], ['me.words', c.words], ['me.hours', c.hours], ['me.pub', c.published]];
    box.append(el('p', {}, el('strong', { text: `${p.volunteer.vid} · ${p.volunteer.nickname}` }), ` · ${S(`lv.${p.level}`)}`));
    box.append(el('dl', { class: 'c-vol__stats' }, rows.map(([k, v]) => el('div', {}, el('dt', { text: S(k) }), el('dd', { text: String(v) })))));
    if (p.level < 2) box.append(el('p', { class: 'muted', text: S('me.next', { s: D.l2.segments, a: Math.round(D.l2.accuracy * 100), g: D.l2.golds, r: Math.round(D.l2.goldRate * 100) }) }));
    box.append(el('p', { class: 'muted', text: S('me.formula', { v: D.scoreVersion }) }));
  }
  const boardLang = $(root, '[data-vol-board-lang]');
  function renderBoard() {
    const box = clear($(root, '[data-vol-board]'));
    const b = svc.leaderboard(boardLang.value);
    if (!b.named.length && !b.anonymous) { box.append(el('p', { text: S('board.empty') })); return; }
    box.append(el('ol', { class: 'c-vol__board' }, b.named.map((r) => el('li', {}, el('strong', { text: r.nickname }), ` · ${r.langs.map((l) => D.langNames[l]).join(' / ')} · L${r.level} · ${r.points} ${S('who.points')}`))));
    if (b.anonymous) box.append(el('p', { class: 'muted', text: S('board.anon', { n: b.anonymous }) }));
  }
  boardLang.addEventListener('change', renderBoard);

  fillWho();
  renderTasks();
  root.hidden = false;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}
