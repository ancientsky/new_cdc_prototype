// /admin/review/ 的線上審核（第三十輪）：有寫入閘道時，審核人在這裡看佇列、白話差異、預覽，按「核准上線」或「退回修改」（意見必填）。
// 沒有閘道（GitHub Pages）就不出現，複核區維持原本的瀏覽器示範。畫面文字全部以 textContent 寫入。
// 第五十二輪：送審期間網站上的同一頁被更新了（docs/deploy.md §23）⇒ 差異上方說明、「核准上線」停用，並預先填好退回意見。
//   疫情報導文章一起送的新卷期與分類主檔（§24.7）也列出來：審核人核准的不只是這一篇。
// 第五十三輪（§25）：職缺、採購的異動紀錄、甄試日程、甄選結果等逐項列出（type: rows）；接種時程主檔逐筆、逐欄列出，上方說明核准後哪些頁面會跟著變。
import { $ } from './common.js';
import { detectGateway, el, clear, fmtTime, errorText, STATUS_TONE } from './gateway-client.js';

const TYPE = { article: '疫情報導文章', disease: '疾病頁', faq: 'Q&A', news: '新聞稿', letter: '致醫界通函', clarification: '澄清', document: '文件', vaccine: '疫苗頁', media: '影音', topic: '專區', service: '申請服務', publication: '出版品', labtest: '檢驗項目', research: '研究計畫', job: '人才招募', tender: '採購公告', banner: '宣導 Banner', page: '一般頁', dataset: '資料集', master: '主檔' };

(async function init() {
  const box = $('#gw-review');
  if (!box) return;
  const gw = await detectGateway();
  if (!gw) return;
  document.body.classList.add('adm-gw');
  box.hidden = false;
  const tbody = $('#gw-queue'), count = $('#gw-rv-count'), empty = $('#gw-empty'), detail = $('#gw-detail'), msg = $('#gw-act-msg');
  if (!gw.user) {
    count.textContent = errorText({ data: gw.error });
    if (gw.error?.loginUrl) count.append(' ', el('a', { href: `${gw.error.loginUrl}?next=${encodeURIComponent('/admin/review/')}`, text: '用機關帳號登入' }));
    return;
  }
  $('#gw-rv-who').textContent = `${gw.user.name}（${gw.user.roles.join('、')}）`;
  let current = null;
  function closePreview() { const w = $('#gw-preview-wrap'); clear(w).hidden = true; $('#gw-preview-btn').setAttribute('aria-expanded', 'false'); $('#gw-preview-btn').textContent = '顯示送審版預覽'; }

  async function loadQueue() {
    const r = await gw.get('/items?view=queue');
    clear(tbody);
    if (!r.ok) { count.textContent = errorText(r); return; }
    const items = r.data.items;
    count.textContent = `待審核 ${items.length} 筆`;
    empty.hidden = items.length > 0;
    for (const it of items) {
      tbody.append(el('tr', { dataset: { sid: it.id } },
        el('td', { text: TYPE[it.type] ?? it.type }),
        el('td', {}, el('strong', { text: it.title }), el('div', { class: 'adm-muted', text: it.kind === 'rereview' ? '重新審閱（審閱期限到了）' : it.master ? '主檔修改' : it.isNew ? '新內容' : '修改既有內容' })),
        el('td', { text: it.ownerName }),
        el('td', { text: it.editors.map((e) => e.name).join('、') }),
        el('td', { text: it.submittedAt ? fmtTime(it.submittedAt) : '—' }),
        el('td', {}, el('span', { class: `adm-badge adm-badge--${STATUS_TONE[it.status] ?? 'gray'}`, text: it.statusLabel }), el('div', { class: 'adm-muted', text: `已核准 ${it.approvals.length}／${it.requiredApprovals}` })),
        el('td', {}, el('button', { type: 'button', class: 'adm-btn adm-btn--sm', dataset: { sid: it.id }, 'aria-label': `審核「${it.title}」`, text: '審核' }))));
    }
  }

  function seg(parts, tag) { return (parts ?? []).map((p) => (p.ch ? el(tag, { text: p.t }) : document.createTextNode(p.t))); }
  function sentences(list, side) {
    const ol = el('ol', { class: 'gw-sents' });
    for (const s of list) {
      const li = el('li', { class: s.mark ? `gw-s--${s.mark}` : '' });
      if (s.mark === 'changed') li.append(el('span', { class: 'adm-sr-only', text: side === 'before' ? '（改前）' : '（改後）' }), ...seg(s.parts, side === 'before' ? 'del' : 'ins'));
      else if (s.mark === 'added') li.append(el('ins', { text: s.t }));
      else if (s.mark === 'removed') li.append(el('del', { text: s.t }));
      else li.append(s.t);
      ol.append(li);
    }
    return ol;
  }
  /** 退回意見預設文字（網站版本已更新時）：審核人可以改 */
  const OUTDATED_COMMENT = '網站上的版本在送審期間已更新。請重新開啟這個送審件（系統會把網站上的更新併進來，你的修改會保留），確認後再送審。';
  function renderDiff(d) {
    const wrap = clear($('#gw-diff'));
    if (d.note) { wrap.append(el('p', { class: 'adm-muted', text: d.note })); return; }
    // 第五十二輪：送審件開始後網站版本變了——先說明，下面的差異是這個送審件自己改的
    if (d.outdated) wrap.append(el('div', { class: 'adm-box adm-box--warn', role: 'alert' }, el('strong', { text: '還不能核准：網站上的版本在送審期間已更新' }), el('p', { text: d.outdated.text })));
    if (d.master) wrap.append(el('div', { class: 'adm-box adm-box--info', id: 'gw-diff-master' }, el('strong', { text: `這是主檔的修改：${d.master.label}` }), el('p', { text: d.master.text })));
    if (d.categories?.changes?.length) wrap.append(el('div', { class: 'adm-box adm-box--info', id: 'gw-diff-cats' }, el('strong', { text: '核准後也會更新疫情報導的分類（所有文章共用）' }), el('ul', {}, ...d.categories.changes.map((t) => el('li', { text: t })))));
    // 第五十輪：重新審閱——先說清楚「這是確認內容仍正確」與核准後會發生什麼
    if (d.reReview) {
      wrap.append(el('div', { class: 'adm-box adm-box--info' }, el('strong', { text: '重新審閱' }), el('p', { text: d.reReview.text }), d.reReview.note ? el('p', { class: 'gw-comment', text: `承辦人說明：${d.reReview.note}` }) : null));
      if (!d.changes.length) return;
    }
    if (d.isNew) wrap.append(el('p', { class: 'adm-box adm-box--info', text: '這是新內容，網站上還沒有這一筆；下面列出填寫的欄位。' }));
    if (!d.changes.length) { wrap.append(el('p', { class: 'adm-muted', text: '與網站上的版本相同，沒有修改。' })); return; }
    for (const c of d.changes) {
      const sec = el('section', { class: 'gw-change' }, el('h4', {}, el('span', { text: `${c.label}：` }), el('span', { class: 'gw-change__sum', text: c.summary })));
      if (c.type === 'text' && !d.isNew) {
        sec.append(el('div', { class: 'gw-cols' },
          el('div', {}, el('p', { class: 'gw-col__h', text: d.outdated ? '送審開始時網站上的版本' : '網站上的版本' }), c.before.length ? sentences(c.before, 'before') : el('p', { class: 'adm-muted', text: '（空白）' })),
          el('div', {}, el('p', { class: 'gw-col__h', text: '送審的版本' }), c.after.length ? sentences(c.after, 'after') : el('p', { class: 'adm-muted', text: '（空白）' }))));
      } else if (c.type === 'text') sec.append(el('p', { class: 'gw-plain', text: c.after.map((s) => s.t).join('') }));
      else if (c.type === 'rows' && c.rows?.length) sec.append(el('ul', { class: 'gw-rows' }, ...c.rows.map((r) => el('li', { class: `gw-row--${r.kind}` }, r.kind === 'added' ? el('ins', { text: r.text }) : r.kind === 'removed' ? el('del', { text: r.text }) : r.text))));
      else if (c.type === 'value' && c.from && c.to && c.from.length > 40) sec.append(el('div', { class: 'gw-cols' }, el('pre', { class: 'adm-pre', tabindex: '0', text: c.from }), el('pre', { class: 'adm-pre', tabindex: '0', text: c.to })));
      wrap.append(sec);
    }
  }

  async function open(sid) {
    msg.textContent = '';
    const [d, diff] = await Promise.all([gw.get(`/items/${sid}`), gw.get(`/items/${sid}/diff`)]);
    if (!d.ok) { msg.textContent = errorText(d); return; }
    current = d.data;
    detail.hidden = false;
    $('#gw-d-title').textContent = current.title;
    const meta = clear($('#gw-d-meta'));
    const row = (k, v) => meta.append(el('dt', { text: k }), el('dd', { text: v }));
    row('狀態', current.statusLabel);
    row('送審類型', current.kind === 'rereview' ? '重新審閱（權責單位確認內容仍正確；核准後更新最後審閱日）' : current.master ? '主檔修改（所有使用這份主檔的頁面一起更新）' : current.isNew ? '新內容' : '修改既有內容');
    row('權責單位', current.ownerName);
    // 第七十三輪：權責單位移轉要原單位或指定審核單位核准（docs/deploy.md §14.10）
    if (current.ownerChange) row('權責單位變更', `${current.ownerChange.fromName} → ${current.ownerChange.toName}（要原單位「${current.ownerChange.fromName}」或指定的審核單位核准）`);
    row('承辦', current.editors.map((e) => e.name).join('、'));
    row('送審時間', current.submittedAt ? fmtTime(current.submittedAt) : '—');
    row('需要審核', `${current.requiredApprovals} 位（已核准 ${current.approvals.length} 位${current.approvals.length ? `：${current.approvals.map((a) => a.name).join('、')}` : ''}）`);
    // 第七十七輪：同事透過 AI 助理（MCP）起草或修改的送審件——提醒審核人逐字看過（docs/mcp.md）
    if (current.aiAssisted) row('AI 協助', `這份送審件由承辦人透過 AI 助理（${current.aiAssisted.agent}）起草或修改，請逐字確認內容與出處`);
    if (current.laneLabel) row('發布方式', [current.laneLabel, ...current.laneNotes].join('；'));
    if (current.scheduledFor) row('排程上線', current.scheduledFor);
    const along = [...(current.companions ?? []).map((c) => c.title), ...(current.categories ? ['疫情報導分類主檔'] : [])];
    if (along.length) row('一起上線', along.join('、'));
    const prev = (current.comments ?? []).filter((c) => c.kind === 'return');
    if (prev.length) row('之前的退回意見', prev.map((c) => `${c.name}：${c.text}`).join('\n'));
    if (diff.ok) renderDiff(diff.data); else clear($('#gw-diff')).append(el('p', { class: 'adm-red', text: errorText(diff) }));
    closePreview();
    const outdated = diff.ok && !!diff.data?.outdated;
    const can = current.can?.approve && !outdated;
    $('#gw-approve').disabled = !can; $('#gw-return').disabled = !current.can?.return;
    $('#gw-why').textContent = outdated && current.can?.approve ? '網站上的版本在送審期間已更新，請退回給承辦人（意見已預先填好，可以修改）。' : can ? '' : current.why?.review ?? '';
    $('#gw-comment').value = outdated && current.can?.return ? OUTDATED_COMMENT : '';
    $('#gw-d-h').focus();
  }

  async function act(kind) {
    if (!current) return;
    const comment = $('#gw-comment').value.trim();
    if (kind === 'return' && !comment) { msg.textContent = '請寫下退回原因，承辦人才知道要改什麼。'; msg.className = 'adm-red'; $('#gw-comment').focus(); return; }
    $('#gw-approve').disabled = true; $('#gw-return').disabled = true;
    msg.className = 'adm-muted'; msg.textContent = kind === 'return' ? '退回中…' : '核准中…';
    const r = await gw.post(`/items/${current.id}/${kind}`, { comment });
    if (!r.ok) {
      msg.className = 'adm-red'; msg.textContent = errorText(r);
      if (r.data?.fields?.some((f) => f.field === 'comment')) $('#gw-comment').focus();
      // 第五十二輪：網站版本已更新（outdated）或舊送審件合併不了（conflict）⇒ 不能核准；預先填好退回意見，焦點移到意見欄
      if (kind === 'approve' && r.status === 409 && ['outdated', 'conflict'].includes(r.data?.error)) {
        $('#gw-approve').disabled = true; $('#gw-return').disabled = !current.can?.return;
        if (!$('#gw-comment').value.trim()) $('#gw-comment').value = OUTDATED_COMMENT;
        $('#gw-comment').focus();
        return;
      }
      $('#gw-approve').disabled = !current.can?.approve; $('#gw-return').disabled = !current.can?.return; return;
    }
    current = r.data;
    msg.className = 'adm-green';
    // 第一百輪（#234）：只說做到哪一步——核准、併入網站版本、部署是否確認、通知是否排入；不說「已上線」（除非部署回報成功）、不說「對方已收到」
    const dv = current.delivery ?? {};
    const notice = dv.notice?.label ? `通知承辦人：${dv.notice.label}。` : '';
    const deploy = dv.deploy?.label ? `${dv.deploy.label}。` : '';
    msg.textContent = kind === 'return' ? `已退回「${current.title}」。${notice}`
      : current.status === 'published' && current.kind === 'rereview' ? `已核准，「${current.title}」最後審閱日已更新為 ${current.reviewedAt}；${deploy || '網站下次更新後回到 AI 引用範圍。'}${notice}`
      : current.status === 'published' ? `已核准「${current.title}」：${deploy || '已上線。'}${notice}`
        : current.status === 'approved' ? `已核准，「${current.title}」將於 ${current.scheduledFor} 上線（到時仍需部署確認）。${notice}`
          : `已核准（${current.approvals.length}／${current.requiredApprovals}），還需要 ${current.requiredApprovals - current.approvals.length} 位審核。${notice}`;
    $('#gw-d-meta dd').textContent = current.statusLabel;
    await loadQueue();
  }

  tbody.addEventListener('click', (e) => { const b = e.target.closest('button[data-sid]'); if (b) open(b.dataset.sid); });
  $('#gw-approve').addEventListener('click', () => act('approve'));
  $('#gw-return').addEventListener('click', () => act('return'));
  $('#gw-preview-btn').addEventListener('click', async () => {
    const wrap = $('#gw-preview-wrap');
    if (!wrap.hidden) { closePreview(); return; }
    const r = await gw.get(`/items/${current.id}/preview`);
    // 預覽頁由閘道以建置同一個淨化器產生，再放進無權限的 sandbox iframe（不執行任何腳本、與後台不同源、讀不到後台的登入資料）
    if (r.ok) {
      const frame = el('iframe', { id: 'gw-preview-frame', title: `「${current.title}」送審版預覽`, sandbox: '' });
      frame.srcdoc = String(r.data);
      clear(wrap).append(frame);
      wrap.hidden = false; $('#gw-preview-btn').setAttribute('aria-expanded', 'true'); $('#gw-preview-btn').textContent = '收起預覽';
    } else msg.textContent = errorText(r);
  });
  await loadQueue();
  const want = new URLSearchParams(location.search).get('item');
  if (want && /^gw-\d{8}-[0-9a-f]{6}$/.test(want)) await open(want);
})();
