// @ts-check
// 第七十七輪：在 Node 裡讀疫情報導 PDF（給 MCP 工具 bulletin_read_pdf 用）。
// 只做「跟 pdf.js 講話」這一層，輸出格式與瀏覽器的 src/client/admin/pdf-read.js 相同（pages[].items、images[]），
// 排版成稿件、配圖說都交給同一份純函式 pdf-manuscript.js——後台與 AI 助理讀同一份 PDF，得到同一套欄位。
// 為什麼另寫一份而不是直接 import pdf-read.js：那份要 document.createElement('canvas') 與 toBlob 產 PNG，Node 沒有 DOM；
//   這裡改從 pdf.js 物件表拿「解碼後的原始像素」（RGB／RGBA／1 bit 灰階），自己用 node:zlib 編 PNG（PNG 只需要 deflate 與 CRC32）。
import { deflateSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PDFJS_DIR = path.join(ROOT, 'node_modules/pdfjs-dist');
/** 單張圖上限與後台一致（assets.mjs 的 image 2 MB）；超過就縮一半再編，最多縮 4 次 */
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** @type {any} */
let lib = null;
async function loadPdfjs() {
  if (!lib) lib = await import(pathToFileURL(path.join(PDFJS_DIR, 'legacy/build/pdf.mjs')).href);
  return lib;
}

/* ───────── PNG 編碼（無外部套件） ───────── */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/**
 * 像素 → PNG。channels：1 灰階、3 RGB、4 RGBA（8 bit）。每列用 Up 濾波（圖表多半上下相同，壓得比較小）。
 * @param {Uint8Array} px @param {number} width @param {number} height @param {1|3|4} channels
 */
export function encodePng(px, width, height, channels) {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (stride + 1);
    raw[o] = 2; // Up
    for (let x = 0; x < stride; x++) {
      const cur = px[y * stride + x];
      const up = y ? px[(y - 1) * stride + x] : 0;
      raw[o + 1 + x] = (cur - up) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 1 ? 0 : channels === 3 ? 2 : 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * pdf.js 解好的圖（{ width, height, kind, data }）→ 統一成 8 bit 像素 { px, channels }。
 * kind：1＝1 bit 灰階（每列補齊到整數 byte）、2＝RGB、3＝RGBA。RGBA 全不透明時降成 RGB（檔案小一點）。認不得回 null。
 */
export function pixelsOf(img) {
  const { width: w, height: h, kind, data } = img ?? {};
  if (!w || !h || !data) return null;
  if (kind === 1) {
    const rowBytes = (w + 7) >> 3;
    if (data.length < rowBytes * h) return null;
    const px = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
    return { px, channels: /** @type {1} */ (1) };
  }
  if (kind === 2 && data.length >= w * h * 3) return { px: data.subarray(0, w * h * 3), channels: /** @type {3} */ (3) };
  if (kind === 3 && data.length >= w * h * 4) {
    let opaque = true;
    for (let i = 3; i < w * h * 4; i += 4)
      if (data[i] !== 255) {
        opaque = false;
        break;
      }
    if (!opaque) return { px: data.subarray(0, w * h * 4), channels: /** @type {4} */ (4) };
    const px = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < w * h * 4; i += 4, j += 3) {
      px[j] = data[i];
      px[j + 1] = data[i + 1];
      px[j + 2] = data[i + 2];
    }
    return { px, channels: /** @type {3} */ (3) };
  }
  return null;
}
/** 長寬各縮一半（2×2 平均） */
function halve(px, w, h, ch) {
  const nw = Math.max(1, w >> 1),
    nh = Math.max(1, h >> 1);
  const out = new Uint8Array(nw * nh * ch);
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++)
      for (let c = 0; c < ch; c++) {
        const at = (yy, xx) => px[(Math.min(h - 1, yy) * w + Math.min(w - 1, xx)) * ch + c];
        out[(y * nw + x) * ch + c] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1) + 2) >> 2;
      }
  return { px: out, w: nw, h: nh };
}
/** 指紋：寬高之外抽樣 64 個像素（與 pdf-read.js 同一個想法：判斷刊頭圖是否在每頁重複） */
function fingerprintOf(px, w, h, ch) {
  const step = Math.max(1, Math.floor(Math.min(w, h) / 8));
  const parts = [];
  for (let y = 0; y < h && parts.length < 64; y += step)
    for (let x = 0; x < w && parts.length < 64; x += step) {
      const i = (y * w + x) * ch;
      const r = px[i],
        g = ch >= 3 ? px[i + 1] : r,
        b = ch >= 3 ? px[i + 2] : r;
      parts.push((r >> 5) * 64 + (g >> 5) * 8 + (b >> 5));
    }
  return parts.join(',');
}
/**
 * 一張圖 → PNG，必要時縮小到 maxBytes 以內。回傳 { png, width, height, scaled }；縮了 4 次還太大回 null。
 * @param {{ px: Uint8Array, channels: 1|3|4 }} p @param {number} width @param {number} height
 */
export function pngWithin(p, width, height, maxBytes = IMAGE_MAX_BYTES) {
  let px = p.px,
    w = width,
    h = height;
  for (let i = 0; i <= 4; i++) {
    const png = encodePng(px, w, h, p.channels);
    if (png.length <= maxBytes) return { png, width: w, height: h, scaled: i > 0 };
    ({ px, w, h } = halve(px, w, h, p.channels));
  }
  return null;
}

/** pdf.js 物件表：已解好直接拿；還沒解好就用回呼等（逾時回 null）——與 pdf-read.js 相同 */
function objOf(objs, name, ms = 8000) {
  if (!objs) return Promise.resolve(null);
  try {
    if (objs.has(name)) return Promise.resolve(objs.get(name));
  } catch {
    /* 還沒解好 */
  }
  return new Promise((res) => {
    let done = false;
    const t = setTimeout(() => {
      if (!done) {
        done = true;
        res(null);
      }
    }, ms);
    try {
      objs.get(name, (o) => {
        if (!done) {
          done = true;
          clearTimeout(t);
          res(o);
        }
      });
    } catch {
      clearTimeout(t);
      done = true;
      res(null);
    }
  });
}

/**
 * 讀一份 PDF → { pages:[{ items, width, height }], images:[{ key, page, order, width, height, fingerprint, pixels }], numPages }
 * 與 pdf-read.js 的 extractPdf 同形（瀏覽器版的 blob 換成 pixels：要用時再 pngWithin 編碼，沒配到圖說的圖不必編）。
 * @param {Uint8Array} bytes
 * @param {{ maxPages?: number, images?: boolean }} [opts]
 */
export async function extractPdfNode(bytes, { maxPages = 60, images: wantImages = true } = {}) {
  const pdfjs = await loadPdfjs();
  // 複製一份：pdf.js 會把 buffer 轉移走，原本的 bytes 之後還要當附件上傳
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
    standardFontDataUrl: `${path.join(PDFJS_DIR, 'standard_fonts')}${path.sep}`,
    cMapUrl: `${path.join(PDFJS_DIR, 'cmaps')}${path.sep}`,
    cMapPacked: true,
    wasmUrl: `${path.join(PDFJS_DIR, 'wasm')}${path.sep}`,
  });
  try {
    const doc = await task.promise;
    const pages = [];
    const images = [];
    const total = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const t of tc.items) {
        if (!('str' in t)) continue;
        const [a, b, , d, e, f] = t.transform;
        if (Math.abs(b) > Math.abs(a)) continue; // 直排側標（「疫情描述」）會黏進同一基線的橫排行，略過（同 pdf-read.js）
        const size = Math.hypot(a, b) || Math.abs(d) || t.height || 10;
        items.push({ str: t.str, x: e, y: vp.height - f, w: t.width, h: t.height || size, size });
      }
      pages.push({ items, width: vp.width, height: vp.height });
      if (wantImages) {
        try {
          const ops = await page.getOperatorList();
          let order = 0;
          for (let i = 0; i < ops.fnArray.length; i++) {
            const fn = ops.fnArray[i];
            let img = null;
            if (fn === pdfjs.OPS.paintImageXObject) {
              const name = ops.argsArray[i][0];
              img = (await objOf(page.objs, name)) ?? (await objOf(page.commonObjs, name));
            } else if (fn === pdfjs.OPS.paintInlineImageXObject) img = ops.argsArray[i][0];
            const p = pixelsOf(img);
            if (!p) continue;
            images.push({
              key: `p${n}-${order}`,
              page: n,
              order: order++,
              width: img.width,
              height: img.height,
              fingerprint: fingerprintOf(p.px, img.width, img.height, p.channels),
              pixels: p,
            });
          }
        } catch {
          /* 圖抽不出來不影響文字 */
        }
      }
      page.cleanup?.();
    }
    return { pages, images, numPages: doc.numPages ?? total };
  } finally {
    await task.destroy();
  }
}
