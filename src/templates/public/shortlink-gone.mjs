// /shortlink-gone/：「這個短網址已失效」說明頁（第七十八輪，docs/shortlinks.md 第 3 節）。
// at.cdc.gov.tw 對未知與退役的碼回 410，內文（redirects/at/gone.html）立即帶到這一頁：搜尋框、首頁、1922、可能的原因。
// 只出中文版：短網址印在中文的衛教單張、海報上；noindex（不該被搜尋到）。不加 JS：表單是一般的 GET /search/。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead } from './_partials.mjs';

export function pages() {
  return [{ path: '/shortlink-gone/', noindex: true, props: {} }];
}

export function meta() {
  return {
    title: '這個短網址已失效',
    description: '你開啟的 at.cdc.gov.tw 短網址已停用或不存在。可以用站內搜尋找相關內容，或回到首頁。',
    noindex: true,
    bodyClass: 'page-shortlink-gone',
    styles: ['/assets/styles/search.css'],
  };
}

export function render(ctx) {
  const { url } = ctx;
  return html`${pageHead(ctx, { trail: [{ label: '這個短網址已失效' }], h1: '這個短網址已失效', lead: '你開啟或掃描的 at.cdc.gov.tw 短網址已停用或不存在。' })}
    <section class="c-callout" aria-labelledby="slg-h">
      <h2 id="slg-h">找你要的內容</h2>
      <form class="c-search__form" action="${url('/search/')}" method="get" role="search" aria-label="站內搜尋">
        <label class="c-search__label" for="slg-q">輸入關鍵字（例：登革熱、結核病、流感疫苗）</label>
        <div class="c-search__row">
          <input class="c-input c-search__q" id="slg-q" name="q" type="search" autocomplete="off" enterkeyhint="search" />
          <button type="submit" class="c-btn c-search__go">搜尋</button>
        </div>
      </form>
    </section>
    <ul class="c-linklist">
      <li><a href="${url('/')}">回到首頁</a></li>
      <li><a href="${url('/diseases/')}">傳染病介紹（依疾病查）</a></li>
      <li><a href="tel:1922">撥打防疫專線 1922</a></li>
    </ul>
    <section class="c-block" aria-labelledby="slg-why">
      <h2 id="slg-why">為什麼會看到這頁？</h2>
      <ul>
        <li>短網址只能用一段時間（例如活動或簡報用的），已經到期。</li>
        <li>短網址印錯或已停用；停用的碼不會再指到別的內容，不用擔心被帶到奇怪的網站。</li>
        <li>網址輸入時大小寫打錯了：短網址的英文字母分大小寫（例如 Ab3xYz 和 ab3xyz 是不同的）。</li>
      </ul>
      <p class="muted">印刷品上的短網址失效，歡迎<a href="${url('/report/')}">回報給我們</a>，請附上單張名稱或照片。</p>
    </section>`;
}
