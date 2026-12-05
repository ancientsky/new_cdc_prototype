#!/usr/bin/env node
// @ts-check
// 第七十七輪：疾管署網站後台的 MCP server（stdio）。讓同事在自己的 AI 助理（Claude Desktop 等）裡，用自然語言查詢、修改、送審網站內容，
// 疫情中心同事試算與上架國際疫情資訊、調整旅遊疫情建議等級，以及上架疫情報導 PDF。設計與限制見 docs/mcp.md。
//
//   CDC_SITE_URL   網站根（含 basePath），例：http://127.0.0.1:4179/new_cdc_prototype（閘道＝這個網址＋/api/gateway）
//   CDC_MCP_AUTH   dev:<示範帳號>（本機示範，例 dev:demo-001）或 bearer（正式：同事自己的 SSO token 放 CDC_MCP_TOKEN）
//   CDC_MCP_TOKEN  bearer 模式的 token
//   CDC_MCP_AGENT  送給閘道的 AI 代理人識別（預設 mcp:cdc-site；閘道看到就加上 AI 限制）
//   CDC_MCP_TOOLS  要開哪幾組工具（逗號分隔：site,intl,bulletin；預設全開。依同事的工作挑，工具越少模型越不會選錯）
//
// 刻意不提供：核准、退回、交接、上線、刪除——這些只能由本人在後台按（閘道也會拒絕帶 AI 標頭的這些請求）。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createGatewayClient } from './gateway-client.mjs';
import { registerSiteTools } from './tools-site.mjs';
import { registerIntlTools } from './tools-intl.mjs';

export const SERVER_INFO = { name: 'cdc-site', version: '0.1.0' };
export const INSTRUCTIONS = [
  '你在協助疾管署同事操作網站後台。你的權限與這位同事本人相同。',
  '規則：1. 修改前先用 get_content 讀取並帶回版本碼；2. 每次存草稿後，把修改摘要給同事看；3. 只有同事明確同意才送審或正式匯入；',
  '4. 你不能核准或上線內容，送審後請告訴同事要由另一位同事在後台核准；5. 國際疫情與旅遊疫情建議等級一律先試算，念摘要給同事確認後才正式寫入。',
].join('\n');

/** @param {{ env?: NodeJS.ProcessEnv, gw?: any, validator?: any }} [o] */
export async function buildServer({ env = process.env, gw, validator = null } = {}) {
  const client =
    gw ??
    createGatewayClient({
      siteUrl: env.CDC_SITE_URL ?? 'http://127.0.0.1:4173/new_cdc_prototype',
      auth: env.CDC_MCP_AUTH ?? 'dev:demo-001',
      token: env.CDC_MCP_TOKEN,
      agent: env.CDC_MCP_AGENT ?? 'mcp:cdc-site',
    });
  const groups = new Set(
    String(env.CDC_MCP_TOOLS ?? 'site,intl,bulletin')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });
  // 檢核規則與閘道同一套（validate-item.mjs）；createValidator 在第一次檢核時才載入整站
  if (groups.has('site')) registerSiteTools(server, client, validator ? { validator: () => validator } : {});
  if (groups.has('intl')) registerIntlTools(server, client);
  if (groups.has('bulletin')) {
    try {
      const { registerBulletinTools } = await import('./tools-bulletin.mjs');
      registerBulletinTools(server, client, { pdfRoots: env.CDC_MCP_PDF_ROOTS ? env.CDC_MCP_PDF_ROOTS.split(',') : undefined });
    } catch (e) {
      process.stderr.write(`疫情報導工具沒有載入：${/** @type {Error} */ (e).message}\n`);
    }
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { createValidator } = await import('../lib/gateway/validate-item.mjs');
  const server = await buildServer({ validator: createValidator() });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`cdc-site MCP server 已啟動（${process.env.CDC_MCP_AUTH ?? 'dev:demo-001'} → ${process.env.CDC_SITE_URL ?? '預設網址'}）\n`);
}
