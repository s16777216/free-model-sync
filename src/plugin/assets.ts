// plugin 頁面的 HTML、CSS 與 JavaScript。不用打包工具，直接以字串提供。
// CSP 只允許同源的 script 與 style，所以 JS 與 CSS 由 /app.js、/app.css 提供，不寫在 HTML 裡。
// APP_JS 用 String.raw 包起來，內容不能出現反引號與 ${。

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function renderIndexHtml(config: { title: string; allowedOrigins: string[] }): string {
  // type="application/json" 不會被執行；把 < 轉義避免提早結束 script 標籤
  const json = JSON.stringify({ allowedOrigins: config.allowedOrigins }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(config.title)}</title>
<link rel="stylesheet" href="app.css">
</head>
<body>
<script id="plugin-config" type="application/json">${json}</script>
<main id="app">
  <header class="top">
    <div>
      <h1>${escapeHtml(config.title)}</h1>
      <p class="sub" id="who">等待 LiteLLM 傳入登入資訊…</p>
    </div>
    <div class="actions" id="actions" hidden>
      <span class="pill" id="running"></span>
      <button type="button" data-job="discover" data-dry="false">取得清單</button>
      <button type="button" data-job="apply" data-dry="true">試跑更新</button>
      <button type="button" data-job="apply" data-dry="false" class="primary">更新 LiteLLM</button>
      <button type="button" data-job="run" data-dry="false" class="primary">完整同步</button>
    </div>
  </header>
  <div id="notice" class="notice" hidden></div>
  <div id="content" hidden>
    <section>
      <h2>供應商</h2>
      <div class="scroll"><table id="providers"></table></div>
    </section>
    <section>
      <h2>最近的工作 <span class="hint">點一列看明細</span></h2>
      <div class="scroll"><table id="runs"></table></div>
    </section>
    <section>
      <h2>模型 <span class="hint" id="model-count"></span></h2>
      <div class="filters">
        <select id="f-provider" aria-label="供應商"></select>
        <select id="f-status" aria-label="狀態">
          <option value="">全部狀態</option>
          <option value="active">active</option>
          <option value="discovered">discovered</option>
          <option value="unhealthy">unhealthy</option>
          <option value="removed">removed</option>
        </select>
        <input id="f-text" type="search" placeholder="搜尋模型 id 或錯誤訊息" aria-label="搜尋">
      </div>
      <div class="scroll"><table id="models"></table></div>
    </section>
  </div>
</main>
<script src="app.js"></script>
</body>
</html>
`;
}

export const APP_CSS = `
:root {
  color-scheme: light dark;
  --bg: #ffffff; --fg: #1f2328; --muted: #656d76; --line: #d8dee4; --soft: #f6f8fa;
  --accent: #2563eb; --ok: #1a7f37; --warn: #9a6700; --bad: #cf222e; --off: #8c959f;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0d1117; --fg: #e6edf3; --muted: #8d96a0; --line: #30363d; --soft: #161b22;
    --accent: #4493f8; --ok: #3fb950; --warn: #d29922; --bad: #f85149; --off: #6e7681;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg);
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", "Noto Sans TC", sans-serif; }
main { padding: 20px 24px 40px; max-width: 1400px; }
h1 { font-size: 20px; margin: 0; }
h2 { font-size: 15px; margin: 28px 0 8px; }
.sub, .hint { color: var(--muted); font-size: 12px; font-weight: normal; margin: 2px 0 0; }
.top { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; justify-content: space-between; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
button { font: inherit; padding: 6px 12px; border-radius: 6px; cursor: pointer;
  border: 1px solid var(--line); background: var(--soft); color: var(--fg); }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
button:disabled { opacity: .5; cursor: not-allowed; }
.pill { font-size: 12px; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
.pill.busy { color: var(--warn); border-color: var(--warn); }
.notice { margin-top: 16px; padding: 10px 12px; border-radius: 6px; border: 1px solid var(--line); background: var(--soft); }
.notice.error { border-color: var(--bad); color: var(--bad); }
.scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: 6px; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--line); vertical-align: top; white-space: nowrap; }
th { background: var(--soft); font-weight: 600; font-size: 12px; color: var(--muted); }
tr:last-child td { border-bottom: none; }
td.num { text-align: right; font-variant-numeric: tabular-nums; }
td.wrap { white-space: normal; min-width: 240px; max-width: 520px; word-break: break-word; }
td.err { color: var(--bad); }
tr.clickable { cursor: pointer; }
tr.clickable:hover td { background: var(--soft); }
tr.detail td { background: var(--soft); white-space: normal; }
.detail-block { margin: 4px 0 8px; }
.detail-block b { display: block; font-size: 12px; color: var(--muted); }
.detail-block ul { margin: 2px 0 0; padding-left: 18px; }
.mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.st { font-weight: 600; }
.st-active, .st-success { color: var(--ok); }
.st-discovered, .st-partial, .st-running { color: var(--warn); }
.st-unhealthy, .st-failed { color: var(--bad); }
.st-removed, .st-off { color: var(--off); }
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
select, input { font: inherit; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
input[type=search] { min-width: 260px; }
`;

export const APP_JS = String.raw`(function () {
  'use strict';

  var config = JSON.parse(document.getElementById('plugin-config').textContent || '{}');
  var allowedOrigins = config.allowedOrigins || [];
  var token = null;
  var authenticating = false;
  var data = null;
  var timer = null;
  var openRun = null;

  var $ = function (id) { return document.getElementById(id); };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] === undefined || attrs[k] === null) return;
        if (k === 'text') node.textContent = String(attrs[k]);
        else if (k === 'class') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function notice(message, isError) {
    var box = $('notice');
    if (!message) { box.hidden = true; return; }
    box.hidden = false;
    box.textContent = message;
    box.className = isError ? 'notice error' : 'notice';
  }

  function fmtTime(value) {
    if (!value) return '—';
    var d = new Date(value);
    return isNaN(d.getTime()) ? String(value) : d.toLocaleString('zh-TW', { hour12: false });
  }

  function fmtDuration(start, end) {
    if (!start || !end) return '—';
    var ms = new Date(end).getTime() - new Date(start).getTime();
    if (!(ms >= 0)) return '—';
    return ms < 60000 ? Math.round(ms / 1000) + ' 秒' : Math.round(ms / 6000) / 10 + ' 分';
  }

  function status(value) {
    return el('span', { class: 'st st-' + value, text: value });
  }

  function api(method, path, body) {
    var headers = { Authorization: 'Bearer ' + token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch('api/' + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (res.status === 401) {
          token = null;
          stopPolling();
          $('actions').hidden = true;
        }
        if (!res.ok) throw new Error(json.error || ('HTTP ' + res.status));
        return json;
      });
    });
  }

  // ── 登入：等 LiteLLM UI 用 postMessage 傳入 session claim ──

  function authenticate(claim) {
    if (authenticating) return;
    authenticating = true;
    fetch('api/plugin-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_claim: claim }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) throw new Error(json.error || ('HTTP ' + res.status));
        return json;
      });
    }).then(function (json) {
      token = json.token;
      $('who').textContent = '登入身分：' + (json.user.userId || '未知') + '（' + json.user.userRole + '）';
      $('actions').hidden = false;
      notice('');
      refresh();
    }).catch(function (err) {
      notice(err.message, true);
    }).then(function () {
      authenticating = false;
    });
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    if (allowedOrigins.length && allowedOrigins.indexOf(event.origin) < 0) return;
    var msg = event.data;
    if (!msg || msg.type !== 'litellm-auth' || typeof msg.session_claim !== 'string') return;
    if (token) return; // 已登入；LiteLLM 重新載入 iframe 時會再傳一次
    authenticate(msg.session_claim);
  });

  if (window.parent === window) {
    notice('這個頁面要從 LiteLLM Admin UI 的側邊欄開啟，才能取得登入身分。', true);
  } else {
    setTimeout(function () {
      if (!token && !authenticating && $('notice').hidden) {
        notice('一直沒有收到 LiteLLM 的登入資訊。請確認 LiteLLM 已設定 LITELLM_SALT_KEY，' +
          '且 plugin 名稱與本服務的 PLUGIN_NAME 相同。', true);
      }
    }, 8000);
  }

  // ── 資料 ──

  function stopPolling() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function refresh() {
    stopPolling();
    if (!token) return;
    api('GET', 'overview').then(function (json) {
      data = json;
      render();
    }).catch(function (err) {
      notice('讀取狀態失敗：' + err.message, true);
    }).then(function () {
      if (!token) return;
      timer = setTimeout(refresh, data && data.running ? 3000 : 30000);
    });
  }

  var JOB_LABEL = { discover: '取得清單', apply: '更新 LiteLLM', run: '完整同步' };

  function startJob(job, dryRun) {
    var label = (dryRun ? '試跑：' : '') + JOB_LABEL[job];
    if (!dryRun && job !== 'discover' &&
        !window.confirm(label + '會實際在 LiteLLM 新增或刪除模型，確定要執行嗎？')) {
      return;
    }
    api('POST', 'sync/' + job, job === 'discover' ? undefined : { dryRun: dryRun }).then(function () {
      notice('已開始：' + label);
      refresh();
    }).catch(function (err) {
      notice(err.message, true);
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-job]'), function (button) {
    button.addEventListener('click', function () {
      startJob(button.getAttribute('data-job'), button.getAttribute('data-dry') === 'true');
    });
  });

  // ── 畫面 ──

  function table(node, headers, rows) {
    node.replaceChildren(
      el('thead', null, [el('tr', null, headers.map(function (h) {
        return el('th', { text: h });
      }))]),
      el('tbody', null, rows)
    );
  }

  function td(content, cls) {
    var cell = el('td', cls ? { class: cls } : null);
    if (content instanceof Node) cell.appendChild(content);
    else cell.textContent = content === null || content === undefined || content === '' ? '—' : String(content);
    return cell;
  }

  function renderProviders() {
    var rows = data.providers.map(function (p) {
      return el('tr', null, [
        td(p.name, 'mono'),
        td(el('span', p.enabled ? { class: 'st st-active', text: '啟用' } : { class: 'st st-off', text: '停用' })),
        td(p.credentialName),
        td(p.listed, 'num'),
        td(p.counts.active, 'num'),
        td(p.counts.discovered, 'num'),
        td(p.counts.unhealthy, 'num'),
        td(p.counts.removed, 'num'),
        td(fmtTime(p.lastDiscoveredAt)),
        td(p.lastDiscoveryError, p.lastDiscoveryError ? 'wrap err' : 'wrap'),
      ]);
    });
    table($('providers'), ['供應商', '狀態', '具名憑證', '清單上', 'active', 'discovered', 'unhealthy', 'removed', '最近取得清單', '取得清單錯誤'], rows);
  }

  function detailList(title, items) {
    if (!items || !items.length) return null;
    return el('div', { class: 'detail-block' }, [
      el('b', { text: title + '（' + items.length + '）' }),
      el('ul', { class: 'mono' }, items.map(function (i) { return el('li', { text: i }); })),
    ]);
  }

  function renderRuns() {
    var rows = [];
    data.runs.forEach(function (r) {
      var row = el('tr', { class: 'clickable' }, [
        td(fmtTime(r.startedAt)),
        td(r.kind + (r.dryRun ? '（試跑）' : '')),
        td(status(r.status)),
        td(fmtDuration(r.startedAt, r.finishedAt)),
        td(r.newlyListed.length, 'num'),
        td(r.delisted.length, 'num'),
        td(r.added.length, 'num'),
        td(r.removed.length, 'num'),
        td(r.rejected.length, 'num'),
        td(r.errors.length, r.errors.length ? 'num err' : 'num'),
      ]);
      row.addEventListener('click', function () {
        openRun = openRun === r.runId ? null : r.runId;
        renderRuns();
      });
      rows.push(row);
      if (openRun === r.runId) {
        var blocks = [
          detailList('新出現在清單上', r.newlyListed),
          detailList('從清單消失', r.delisted),
          detailList(r.dryRun ? '會新增' : '新增', r.added),
          detailList(r.dryRun ? '會刪除' : '刪除', r.removed),
          detailList('試探後撤回', r.rejected),
          detailList('錯誤', r.errors),
        ].filter(Boolean);
        var cell = el('td', { colspan: '10' }, blocks.length ? blocks : ['沒有變化']);
        rows.push(el('tr', { class: 'detail' }, [cell]));
      }
    });
    table($('runs'), ['開始時間', '工作', '結果', '耗時', '新出現', '消失', '新增', '刪除', '撤回', '錯誤'], rows);
  }

  function renderModelFilters() {
    var select = $('f-provider');
    var current = select.value;
    var names = data.providers.map(function (p) { return p.name; });
    select.replaceChildren.apply(select, [el('option', { value: '', text: '全部供應商' })].concat(
      names.map(function (n) { return el('option', { value: n, text: n }); })
    ));
    select.value = names.indexOf(current) >= 0 ? current : '';
  }

  function renderModels() {
    var provider = $('f-provider').value;
    var st = $('f-status').value;
    var text = $('f-text').value.trim().toLowerCase();
    var list = data.models.filter(function (m) {
      if (provider && m.provider !== provider) return false;
      if (st && m.status !== st) return false;
      if (text && (m.modelId + ' ' + m.lastError).toLowerCase().indexOf(text) < 0) return false;
      return true;
    });
    $('model-count').textContent = list.length + ' / ' + data.models.length;
    var rows = list.map(function (m) {
      var flags = [m.listed ? '清單上' : '不在清單', m.pinned ? 'pinned' : '', m.blocked ? 'blocked' : '']
        .filter(Boolean).join('、');
      return el('tr', null, [
        td(m.provider, 'mono'),
        td(m.modelId, 'mono'),
        td(status(m.status)),
        td(flags),
        td(m.modality, 'mono'),
        td(m.contextLength ? m.contextLength.toLocaleString() : '', 'num'),
        td(m.failCount, 'num'),
        td(fmtTime(m.lastChecked)),
        td(m.lastError, m.lastError ? 'wrap err' : 'wrap'),
      ]);
    });
    table($('models'), ['供應商', '模型 id', '狀態', '標記', '類型', 'context', '失敗', '最近檢查', '最近錯誤'], rows);
  }

  ['f-provider', 'f-status', 'f-text'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (data) renderModels(); });
  });

  function render() {
    $('content').hidden = false;
    var pill = $('running');
    pill.textContent = data.running ? '執行中：' + data.running : '閒置';
    pill.className = data.running ? 'pill busy' : 'pill';
    Array.prototype.forEach.call(document.querySelectorAll('[data-job]'), function (b) {
      b.disabled = Boolean(data.running);
    });
    renderProviders();
    renderRuns();
    renderModelFilters();
    renderModels();
  }
})();
`;
