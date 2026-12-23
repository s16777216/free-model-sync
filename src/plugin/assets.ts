// plugin 頁面的 HTML 外殼。畫面由 src/plugin/client（hono/jsx/dom）打包成 app.js、app.css 提供；
// CSP 只允許同源的 script 與 style，所以這裡不寫任何 inline script 或 style。

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function renderIndexHtml(config: { title: string; allowedOrigins: string[] }): string {
  // type="application/json" 不會被執行；把 < 轉義避免提早結束 script 標籤
  const json = JSON.stringify({ allowedOrigins: config.allowedOrigins }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(config.title)}</title>
<link rel="stylesheet" href="app.css">
<script src="app.js" defer></script>
</head>
<body>
<script id="plugin-config" type="application/json">${json}</script>
<div id="app"></div>
<noscript>This page needs JavaScript.</noscript>
</body>
</html>
`;
}
