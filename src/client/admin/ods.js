// ODS（OpenDocument 試算表）匯出（第九十二輪，規格 BE-04）：後台的清單除了 CSV，也能下載 .ods。
// 為什麼要 ODS：政府機關文件交換以 ODF 為標準格式（國發會推動），CSV 在 Excel 開啟時中文、前導零、日期常走樣，ODS 沒有這個問題。
// 作法：ODS 就是一個 ZIP（mimetype 必須是第一個檔且不壓縮）＋ content.xml＋ manifest；沿用 zip-store.js（store-only，正好符合 mimetype 不壓縮的規定）。
// 純函式、零依賴，瀏覽器與 Node 共用（測試直接解 ZIP 驗證）。數字欄存成數值、其餘存文字；公式注入不適用（ODS 文字儲存格不會被當公式執行）。
import { createZip } from './zip-store.js';

export const ODS_MIME = 'application/vnd.oasis.opendocument.spreadsheet';
const x = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const sheetName = (s, i) => (String(s ?? '').replace(/[[\]*?:/\\']/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`);

function cell(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return `<table:table-cell office:value-type="float" office:value="${v}"><text:p>${v}</text:p></table:table-cell>`;
  const lines = String(v ?? '').split(/\r?\n/);
  return `<table:table-cell office:value-type="string">${lines.map((l) => `<text:p>${x(l)}</text:p>`).join('')}</table:table-cell>`;
}

/**
 * @param {{ name: string, rows: (string|number|null|undefined)[][] }[]} sheets 第一列通常是欄名（會套粗體樣式）
 * @returns {string} content.xml
 */
export function odsContentXml(sheets) {
  const body = sheets.map((s, i) => {
    const rows = s.rows.map((r, j) => `<table:table-row${j === 0 ? ' table:default-cell-style-name="head"' : ''}>${r.map(cell).join('')}</table:table-row>`).join('');
    return `<table:table table:name="${x(sheetName(s.name, i))}">${rows}</table:table>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
<office:automatic-styles><style:style style:name="head" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles>
<office:body><office:spreadsheet>${body}</office:spreadsheet></office:body></office:document-content>`;
}

const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:full-path="/" manifest:media-type="${ODS_MIME}"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

/** 整份 .ods 的位元組 */
export function odsBytes(sheets, opts = {}) {
  return createZip([
    { name: 'mimetype', data: ODS_MIME },
    { name: 'content.xml', data: odsContentXml(sheets) },
    { name: 'META-INF/manifest.xml', data: MANIFEST },
  ], opts);
}

/** 瀏覽器：下載 .ods */
export function downloadOds(filename, sheets) {
  const blob = new Blob([odsBytes(sheets)], { type: ODS_MIME });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
