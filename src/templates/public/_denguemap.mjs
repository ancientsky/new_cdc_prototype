// 第五十七輪（docs/denguemap-integration.md 第 3 節）：登革熱地圖的「疫情小卡」與嵌入區塊。
//
// 小卡是建置時的 HTML（不需要 client JS）：數字來自 data/snapshots/denguemap-summary.json（site.snapshots.denguemap），
// 要不要顯示數字由 scripts/lib/denguemap.mjs 的 denguemapState 決定（48 小時、病例來源 stale、今年有 cases-shortfall 警示 ⇒ 不顯示），
// 模板不自己重算治理邏輯。鄉鎮名稱：本站主檔沒有鄉鎮代碼表，所以不列鄉鎮名，只列「近 14 天有本土病例的鄉鎮市區數」並連到聚集警示。
//
// 嵌入區塊只放在專區頁（content/topics/denguemap.json 的 embed 欄位），不放在一般疾病頁（vaxmap 整合方案 3.1 的原則）。
// 切換視圖用 <a target="denguemap-frame">：沒有 JS 也能切；inline script 只負責更新 aria-current、iframe title 與「開新視窗」連結（CSP 以雜湊放行）。
import { html, raw } from '../../../scripts/lib/render.mjs';
import { denguemapState, taipeiMinute } from '../../../scripts/lib/denguemap.mjs';
import { denguemapLink, denguemapButton, sourceCard, unitName, hrefFor, DENGUEMAP_OF_DISEASE } from './_partials.mjs';

export const DENGUEMAP_OWNER = 'unit.epidemic-intelligence';
export const DENGUEMAP_TOPIC_ID = 'topic.denguemap';
const FRAME = 'denguemap-frame';
/** 哪些疾病頁有登革熱地圖入口：定義在 _partials.mjs（態勢卡 sitCard 也要用，避免循環匯入），這裡轉出 */
export { DENGUEMAP_OF_DISEASE };

/** 快照＋過期判斷（模板共用）；now 預設 site.now（建置的真實時間，不受 BUILD_TODAY 影響） */
export function denguemapCardData(site, { now = site.now ?? Date.now() } = {}) {
  const snap = site.snapshots?.denguemap ?? null;
  const st = denguemapState(snap, { now, maxAgeHours: site.config.denguemapMaxAgeHours ?? 48 });
  return { snap, ...st };
}

const topicOf = (site) => {
  const tp = site.byId?.get(DENGUEMAP_TOPIC_ID);
  return tp && tp.status === 'published' ? tp : null;
};

function stat(ctx, label, n, sub = '') {
  return html`<div class="c-dmcard__stat">
    <dt>${label}</dt>
    <dd>
      <b class="c-dmcard__n">${n.toLocaleString('en-US')}</b
      >${ctx.t('denguemap.unit') ? html` <span class="c-dmcard__u">${ctx.t('denguemap.unit')}</span>` : ''}${sub ? html`<span class="c-dmcard__sub">${sub}</span>` : ''}
    </dd>
  </div>`;
}

/**
 * 疫情小卡。opts.heading（h2／h3，預設 h3）、opts.topicLink（是否附「登革熱地圖專區」連結，預設 true）、opts.now（測試用）。
 * state ok ⇒ 數字＋資料時間＋來源卡；stale／missing ⇒「資料更新中」＋原因＋開地圖按鈕。
 */
export function denguemapCard(ctx, { heading = 'h3', topicLink = true, now } = {}) {
  const { site, t, url } = ctx;
  const d = denguemapCardData(site, now === undefined ? {} : { now });
  const H = heading === 'h2' ? 'h2' : 'h3';
  const tp = topicLink ? topicOf(site) : null;
  const topicA = tp ? html`<a href="${hrefFor(ctx, tp)}">${t('denguemap.topic')} →</a>` : '';
  const head = html`<header class="c-dmcard__head"><${raw(H)} id="dmcard-h" class="c-dmcard__t">${t('denguemap.card.t')}</${raw(H)}><span class="c-pill c-pill--info">${t('denguemap.card.badge')}</span></header>`;
  const lastTime = taipeiMinute(d.dataTime ?? d.snap?.manifest?.sources?.cases?.fetchedAt ?? d.snap?.manifest?.generatedAt ?? '');
  if (d.state !== 'ok') {
    const why =
      d.state === 'missing'
        ? [t('denguemap.stale.why.missing')]
        : d.reasons.map((r) => t(`denguemap.stale.why.${r}`, { h: site.config.denguemapMaxAgeHours ?? 48 }));
    return html`<section
      class="c-dmcard c-dmcard--stale"
      id="denguemap-card"
      aria-labelledby="dmcard-h"
      data-denguemap-state="${d.state}"
      data-denguemap-reasons="${d.reasons.join(' ')}"
    >
      ${head}
      <p class="c-dmcard__stale" role="status"><strong>${t('denguemap.stale')}</strong></p>
      <ul class="c-dmcard__why muted">
        ${why.map((w) => html`<li>${w}</li>`)}${lastTime ? html`<li>${t('denguemap.stale.last', { time: lastTime })}${t('denguemap.tpe')}</li>` : ''}
      </ul>
      <p class="c-linkrow c-dmcard__links">${denguemapButton(ctx, { view: 'map', label: t('denguemap.open') })} ${topicA}</p>
    </section>`;
  }
  const s = d.snap.summary;
  const localTowns = s.topTowns14.filter((r) => r[1] > 0);
  const towns = localTowns.length;
  // 第五十七輪（之三）：summary.townNames 有名稱 ⇒ 列最多 3 個本土鄉鎮（每個連到地圖該縣市的本土病例）；任一缺名稱 ⇒ 退回只列鄉鎮數
  const top3 = localTowns.slice(0, 3);
  const named = top3.length && top3.every((r) => s.townNames?.[r[0]]);
  const townLabel = (r) => {
    const n = s.townNames[r[0]];
    if (ctx.lang === 'zh-TW') return `${n.countyZh}${n.zh} ${r[1]} 例`;
    const en = `${n.en}, ${n.countyEn} (${r[1]})`;
    return ctx.lang === 'en' ? en : html`<span lang="en">${en}</span>`;
  };
  const townLinks = named
    ? html`<p class="c-dmcard__towns">
        <b>${t('denguemap.towns')}</b>
        ${top3.map(
          (r, i) =>
            html`${i ? (ctx.lang === 'zh-TW' ? '、' : '; ') : ''}${denguemapButton(ctx, { view: 'map', county: s.townNames[r[0]].county, type: 'local', label: townLabel(r), cls: 'c-dmcard__town' })}`,
        )}${towns > 3 ? html` <span class="muted">${ctx.lang === 'zh-TW' ? '（' : '('}${t('denguemap.towns.more', { n: towns })}${ctx.lang === 'zh-TW' ? '）' : ')'}</span>` : ''}
      </p>`
    : '';
  // 第八十輪：每縣市今年累計的資料島（只有 state ok 才走到這裡；過期／缺失時整段不產生，client 就不會顯示任何縣市數字）。
  // 沒有 JS：整段 hidden，只看得到全國數字；有 JS：county-card.js 依「我的縣市」顯示一行並連到該縣市的地圖
  const byCounty = s.byCounty ?? {};
  // 介面字串由伺服器端依頁面語言寫進資料島（{name}／{year}／{local}／{imported} 由 client 代入）：
  // 不放進 client 的 i18n.<lang>.js，因為那份每頁都載入，而縣市小卡只有登革熱頁才用得到（答案引擎頁的 JS 預算很緊）
  const countyStrings = Object.fromEntries(
    ['line', 'none', 'open', 'pick', 'change', 'choose', 'label'].map((k) => [
      k,
      t(k === 'label' ? 'county.dm.pick.label' : `county.dm.${k}`, { name: '{name}', year: '{year}', local: '{local}', imported: '{imported}' }),
    ]),
  );
  const countyIsland = Object.keys(byCounty).length
    ? html`<div class="c-dmcard__meta" data-dm-county data-href="${denguemapLink(ctx, { view: 'map', type: 'local' })}" hidden>
        <script type="application/json" data-dm-county-data>
          ${raw(JSON.stringify({ y: s.year, c: Object.fromEntries(Object.entries(byCounty).map(([k, v]) => [k, [v.local, v.imported]])), s: countyStrings }).replace(/</g, '\\u003c'))}
        </script>
        <p data-dm-county-line aria-live="polite" hidden></p>
        <p class="c-linkrow" data-dm-county-act></p>
      </div>`
    : '';
  const prev = (type) =>
    d.prevIncomplete?.[type] ? t('denguemap.prev.incomplete') : t('denguemap.prev', { year: s.year - 1, n: s.prevYtd[type].toLocaleString('en-US') });
  const owner = unitName(ctx, DENGUEMAP_OWNER);
  const note = html`${t('source')}${ctx.lang === 'zh-TW' ? '：' : ': '}${t('denguemap.source.name')} · ${t('denguemap.datatime')}
  ${lastTime}${t('denguemap.tpe')} · ${t('denguemap.latest')} ${ctx.fmtDate(s.latestOnset)} ·
  ${t('denguemap.snapshot.at', { time: taipeiMinute(d.snap.fetchedAt) })}`;
  const ds = site.byId?.get('dataset.denguemap-summary');
  const links = [
    { label: 'summary.json', href: site.config.denguemapDataUrl + 'summary.json' },
    { label: 'manifest.json', href: site.config.denguemapDataUrl + 'manifest.json' },
    ...(ds ? [{ label: t('disease.dataset'), href: `${url('/data/')}#${ds.id}` }] : []),
  ];
  return html`<section class="c-dmcard" id="denguemap-card" aria-labelledby="dmcard-h" data-denguemap-state="ok">
    ${head}
    <dl class="c-dmcard__stats">
      ${stat(ctx, t('denguemap.ytd.local', { year: s.year }), s.ytd.local, prev('local'))}
      ${stat(ctx, t('denguemap.ytd.imported', { year: s.year }), s.ytd.imported, prev('imported'))} ${stat(ctx, t('denguemap.d14.local'), s.last14.local)}
      ${stat(ctx, t('denguemap.d14.imported'), s.last14.imported)}
    </dl>
    <p class="c-dmcard__meta">
      <span><b>${t('denguemap.latest')}</b> <time datetime="${s.latestOnset}">${ctx.fmtDate(s.latestOnset)}</time></span>
      ${named ? '' : html`<span><b>${t('denguemap.towns14')}</b> ${towns}</span>`}
      <span><b>${t('denguemap.datatime')}</b> <time datetime="${d.dataTime}">${lastTime}</time>${t('denguemap.tpe')}</span>
    </p>
    ${townLinks} ${countyIsland}
    ${d.casesStale ? html`<p class="c-dmcard__kept" role="note">${t('denguemap.kept', { time: lastTime })}${t('denguemap.tpe')}</p>` : ''}
    <p class="c-dmcard__note muted">${t('denguemap.note')}</p>
    <p class="c-linkrow c-dmcard__links">
      ${denguemapButton(ctx, { view: 'map', type: 'local', label: t('denguemap.view.map') })}
      ${denguemapButton(ctx, { view: 'clusters', label: t('denguemap.view.clusters'), cls: 'c-btn c-btn--ghost' })}
      ${denguemapButton(ctx, { view: 'vector', label: t('denguemap.view.vector'), cls: 'c-btn c-btn--ghost' })} ${topicA}
    </p>
    ${sourceCard(ctx, { canonicalUrl: site.config.denguemapDataUrl + 'summary.json', dataDate: lastTime.slice(0, 10), owner, license: ds?.license ?? 'OGDL-1.0', links, note })}
  </section>`;
}

/** 嵌入地圖可切換的視圖（白名單；順序即按鈕順序） */
export const EMBED_VIEWS = ['map', 'clusters', 'vector', 'trends', 'imported'];

const EMBED_JS = `(function(){var nav=document.querySelector('[data-dm-tabs]');if(!nav)return;var f=document.getElementById('${FRAME}');var full=document.getElementById('dm-full');
nav.addEventListener('click',function(e){var a=e.target.closest('a[data-dm-view]');if(!a)return;[].forEach.call(nav.querySelectorAll('a[data-dm-view]'),function(x){x.removeAttribute('aria-current');});a.setAttribute('aria-current','true');if(f&&a.dataset.dmTitle)f.title=a.dataset.dmTitle;if(full&&a.dataset.dmFull)full.href=a.dataset.dmFull;});})();`;

/**
 * 嵌入區塊。opts: { views（EMBED_VIEWS 子集）, view（預設第一個）, heading }。
 * iframe：title、loading=lazy、referrerpolicy=no-referrer、allow=fullscreen、sandbox（allow-scripts：地圖本身；allow-same-origin：Web Worker 與 storage；
 *   allow-popups＋allow-popups-to-escape-sandbox：「開啟完整地圖 ↗」；allow-downloads：蚊媒地圖的 CSV）。
 *   注意：原型的地圖與本站同在 ancientsky.github.io（同源），allow-scripts＋allow-same-origin 等於沒有隔離；換到專用網域後 sandbox 才真正生效
 *   （docs/denguemap-integration.md §3.3）；
 * 高度由 CSS 依視窗決定（.c-dmembed__frame）。iframe 載不出來時，下方的「在新視窗開啟」連結一直看得到；沒有 JS 時另有 noscript 說明。
 */
export function denguemapEmbed(ctx, { views = ['map', 'vector', 'imported'], view, heading = '' } = {}) {
  const { t } = ctx;
  const vs = views.filter((v) => EMBED_VIEWS.includes(v));
  if (!vs.length) vs.push('map');
  const cur = vs.includes(view) ? view : vs[0];
  const label = (v) => t(`denguemap.view.${v}`);
  const src = (v) => denguemapLink(ctx, { view: v, embed: true, theme: 'light' });
  const full = (v) => denguemapLink(ctx, { view: v });
  const title = (v) => t('denguemap.embed.title', { view: label(v) });
  const nw = t('denguemap.newwin');
  return html`<section class="c-dmembed" id="denguemap-embed" aria-labelledby="dmembed-h">
      <h2 id="dmembed-h">${heading || t('denguemap.embed.h')}</h2>
      <a class="skip-link c-dmembed__skip" href="#dmembed-after">${t('denguemap.embed.skip')}</a>
      ${vs.length > 1 ? html`<nav class="c-dmembed__tabs" aria-label="${t('denguemap.embed.label')}" data-dm-tabs>${vs.map((v) => html`<a class="c-dmembed__tab" href="${src(v)}" target="${FRAME}" data-dm-view="${v}" data-dm-title="${title(v)}" data-dm-full="${full(v)}" ${v === cur ? raw(' aria-current="true"') : ''}>${label(v)}</a>`)}</nav>` : ''}
      <div class="c-dmembed__box">
        <iframe
          class="c-dmembed__frame"
          id="${FRAME}"
          name="${FRAME}"
          src="${src(cur)}"
          title="${title(cur)}"
          loading="lazy"
          referrerpolicy="strict-origin"
          data-dm-sync
          allow="fullscreen"
          allowfullscreen
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
        ></iframe>
      </div>
      <noscript><p class="c-dmembed__noscript" role="note">${t('denguemap.embed.noscript')}</p></noscript>
      <p class="c-dmembed__fallback" id="dmembed-after">
        ${t('denguemap.embed.fallback')}
        <a id="dm-full" href="${full(cur)}" target="_blank" rel="noopener" title="${nw}"
          >${t('denguemap.open')} ↗<span class="sr-only">${ctx.lang === 'zh-TW' ? `（${nw}）` : ` (${nw})`}</span></a
        >
      </p>
      <p class="c-dmembed__hint muted">${t('denguemap.embed.hint')} ${t('denguemap.embed.unofficial')}</p>
    </section>
    <script>
      ${raw(EMBED_JS)};
    </script>`;
}
