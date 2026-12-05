// @ts-check
// MCP 工具回應的小工具：成功回 JSON 文字（也放 structuredContent），失敗回白話訊息（isError），不丟例外給用戶端。
export const short = (s, n = 200) => {
  const t = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
/** @param {any} data */
export const ok = (data) => ({ content: [{ type: /** @type {const} */ ('text'), text: JSON.stringify(data, null, 2) }] });
/** @param {any} e */
export const fail = (e) => ({
  isError: true,
  content: [
    {
      type: /** @type {const} */ ('text'),
      text: JSON.stringify(
        {
          error: e?.code ?? 'error',
          message: e?.message ?? String(e),
          ...(e?.body?.fields ? { fields: e.body.fields } : {}),
          ...(e?.body?.stale ? { stale: e.body.stale } : {}),
        },
        null,
        2,
      ),
    },
  ],
});
