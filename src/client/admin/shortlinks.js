// /admin/shortlinks/（第七十八輪，docs/shortlinks.md 第 7 節）：短網址清單的搜尋，與「產生短網址」表單。
// 碼在瀏覽器裡產生（shortlink-rules.js 的 generateToken：避開既有、退役、只差大小寫的碼），送出時寫入閘道再用建置同一套規則檢查一次
// （另一位同事同時產生同一個碼的機率極低，但閘道與 CI 仍會擋下重複）。輸出整筆 JSON（下載／複製），有寫入閘道時交給 publish-gateway.js。
// QR code 不在這裡算：建置時產生 /qr/{碼}.svg（QR 套件只在建置端），上線後清單上就有下載連結。
import { $, $$, copyText, downloadText, today } from './common.js';
import { initPublishGateway } from './publish-gateway.js';
import { NEW_VERSION } from './content-version.js';
import { generateToken, shortlinkIdOf, shortUrlOf, shortLabelOf, hostAllowed, shortlinkProblems } from '../shortlink-rules.js';

const D = JSON.parse(document.getElementById('adm-sl-data')?.textContent ?? '{}');
const contentById = new Map((D.contents ?? []).map((c) => [c.id, c]));
const taken = new Set(D.taken ?? []);
let token = generateToken(taken);
let savedVersion = null; // { id, hash }：這頁上次經閘道存好的版本

/* ───────── 清單搜尋 ───────── */
const rows = $$('tr[data-sl-row]');
function filter() {
  const q = ($('#sl-search')?.value ?? '').trim().toLowerCase();
  let n = 0;
  for (const tr of rows) {
    const hit = !q || (tr.dataset.text ?? '').includes(q);
    tr.hidden = !hit;
    if (hit) n++;
  }
  $('#sl-count').textContent = q ? `找到 ${n} 筆` : `共 ${rows.length} 筆`;
}
$('#sl-search')?.addEventListener('input', filter);
filter();

/* ───────── 產生短網址 ───────── */
const kind = () => $('input[name="sl-kind"]:checked')?.value ?? 'content';
const slugOf = (id) => String(id ?? '').replace(/^shortlink\./, '');

/** 表單 → 一筆短網址（content/shortlinks/<slug>.json） */
function exported() {
  const it = {
    id: shortlinkIdOf(token),
    type: 'shortlink',
    token,
    title: $('#sl-title').value.trim(),
    owner: $('#sl-owner').value,
    status: 'published',
    purpose: $('#sl-purpose').value,
  };
  if (kind() === 'content') it.target = { contentId: $('#sl-content').value.trim() };
  else it.target = { url: $('#sl-url').value.trim() };
  it.createdAt = today();
  const exp = $('#sl-expires').value;
  if (exp) it.expiresAt = exp;
  return it;
}

function problems(it) {
  const w = [];
  if (!it.title) w.push('請填名稱（給同事看的，例：登革熱防治海報 2027 年版）');
  if (kind() === 'content') {
    if (!it.target.contentId) w.push('請選要指向的站內內容');
    else if (!contentById.has(it.target.contentId)) w.push(`找不到內容 ${it.target.contentId}，或它不是已上線的現行版（請從清單選）`);
  } else if (!it.target.url) w.push('請填站外網址');
  else if (!hostAllowed(it.target.url, D.allowedHosts)) w.push(`站外網址必須是 https，且網域在白名單（${(D.allowedHosts ?? []).join('、')}）`);
  if (it.expiresAt && it.expiresAt < it.createdAt) w.push('有效期限不能早於今天');
  if (it.expiresAt && it.purpose === 'print') w.push('印刷品原則上不設有效期限：單張發出去就收不回來，到期後民眾掃到的會是「已失效」');
  w.push(...shortlinkProblems(it));
  return w;
}

function paint() {
  const it = exported();
  $('#sl-content-wrap').hidden = kind() !== 'content';
  $('#sl-url-wrap').hidden = kind() !== 'url';
  const c = contentById.get(it.target?.contentId);
  $('#sl-content-path').textContent = c ? `目前網址：${c.path}（${c.title}）` : '';
  $('#sl-short').textContent = shortLabelOf(token, D.host);
  $('#sl-file').textContent = `content/shortlinks/${slugOf(it.id)}.json`;
  const qr = $('#sl-qr');
  qr.textContent = '';
  const live = D.active?.[token];
  if (live) {
    const img = document.createElement('img');
    img.src = live.qr;
    img.alt = `QR code：${shortUrlOf(token, D.host)}`;
    img.width = 160;
    img.height = 160;
    const a = Object.assign(document.createElement('a'), { href: live.qr, download: `qr-${token}.svg`, textContent: '下載 QR code（SVG）' });
    qr.append(img, document.createElement('br'), a);
  } else {
    qr.append(`QR code 會在送出並上線後自動產生（${D.base ?? ''}/qr/${token}.svg，SVG 向量檔，放大印刷不會糊）；上線後在上方清單按「下載 SVG」。`);
  }
  const w = problems(it);
  const box = $('#sl-warn');
  box.textContent = '';
  if (w.length) {
    const div = Object.assign(document.createElement('div'), { className: 'adm-box adm-box--warn' });
    div.append(Object.assign(document.createElement('strong'), { textContent: '還不能送出' }));
    const ul = Object.assign(document.createElement('ul'), { className: 'adm-list' });
    for (const x of w) ul.append(Object.assign(document.createElement('li'), { textContent: x }));
    div.append(ul);
    box.append(div);
  }
  $('#sl-out').textContent = JSON.stringify(it, null, 2);
}

// 選了內容：名稱與權責單位帶入預設值（同事可改）
$('#sl-content').addEventListener('change', () => {
  const c = contentById.get($('#sl-content').value.trim());
  if (!c) return;
  if (!$('#sl-title').value.trim()) $('#sl-title').value = c.title;
  if (c.owner && $(`#sl-owner option[value="${CSS.escape(c.owner)}"]`)) $('#sl-owner').value = c.owner;
  paint();
});
$('#sl-form').addEventListener('input', paint);
$('#sl-form').addEventListener('change', paint);
$('#sl-regen').addEventListener('click', () => {
  token = generateToken(taken);
  savedVersion = null;
  $('#sl-msg').textContent = `換成新的碼 ${token}。`;
  paint();
  document.dispatchEvent(new CustomEvent('adm:gw-target'));
});
$('#sl-copy-short').addEventListener('click', (e) => copyText(shortUrlOf(token, D.host), e.currentTarget));
$('#sl-copy').addEventListener('click', (e) => copyText(`${$('#sl-out').textContent}\n`, e.currentTarget));
$('#sl-dl').addEventListener('click', () => downloadText(`${slugOf(shortlinkIdOf(token))}.json`, `${$('#sl-out').textContent}\n`));
paint();

initPublishGateway({
  exportObj: () => exported(),
  getContentId: () => shortlinkIdOf(token),
  loadItem: (item, meta = {}) => {
    if (!item?.token) return;
    token = item.token;
    $('#sl-title').value = item.title ?? '';
    $('#sl-owner').value = item.owner ?? $('#sl-owner').value;
    $('#sl-purpose').value = item.purpose ?? 'qr';
    $('#sl-expires').value = item.expiresAt ?? '';
    const isUrl = !!item.target?.url;
    $(`input[name="sl-kind"][value="${isUrl ? 'url' : 'content'}"]`).checked = true;
    $('#sl-content').value = item.target?.contentId ?? '';
    $('#sl-url').value = item.target?.url ?? '';
    if (meta.contentHash) savedVersion = { id: item.id, hash: meta.contentHash };
    paint();
  },
  fieldInput: { title: '#sl-title', owner: '#sl-owner', purpose: '#sl-purpose', target: '#sl-content', expiresAt: '#sl-expires', token: '#sl-regen' },
  // 新碼：網站上還沒有這個檔（NEW_VERSION）；同一頁存過一次後改用閘道回的版本碼
  getBaseHash: () => (savedVersion?.id === shortlinkIdOf(token) ? savedVersion.hash : NEW_VERSION),
  getEditTarget: () => null,
  downloadName: () => `${slugOf(shortlinkIdOf(token))}.json`,
  onSaved: (sub) => {
    if (sub?.contentHash) savedVersion = { id: sub.contentId, hash: sub.contentHash };
    taken.add(token);
    $('#sl-msg').textContent = sub?.status === 'published' ? `已上線（下次建置生效）：${shortLabelOf(token, D.host)}。QR code 隨建置產生。` : '已存到閘道。';
  },
});
window.__admShortlinks = {
  exported,
  problems,
  get token() {
    return token;
  },
}; // 供自動化測試
