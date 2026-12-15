// 第八十三輪：疫苗地圖嵌入網址（純函式，獨立成檔讓 node 測試不必載入會碰 document 的 map-sheet.js）。
// vaxmap 的深連結介面是 hash（#g=flu&city=…&lang=en），所以 embed=1 也放 hash（vaxmap-next docs/EMBEDDING.md）。
/** 原網址的 hash 加 embed=1，保留其他參數；不是合法網址就原樣回傳 */
export function vaxmapEmbedSrc(src) {
  try {
    const u = new URL(src);
    const p = new URLSearchParams(u.hash.slice(1));
    p.set('embed', '1');
    u.hash = p.toString();
    return u.href;
  } catch {
    return src;
  }
}
