/// <reference path="../pb_data/types.d.ts" />
// Superuser 專用 API（POC 階段沒有排程，一律手動呼叫）：
//   POST /api/sync/discover              取得模型清單，只更新 PocketBase
//   POST /api/sync/apply   {"dryRun"}    依 PocketBase 的狀態更新 LiteLLM
//   POST /api/sync/run     {"dryRun"}    依序執行 discover 與 apply
//   GET  /api/sync/status                執行狀態與各工作最近一次報告
// 注意：handler 在獨立環境執行，讀不到檔案層的變數，共用邏輯放在 hono.js 並於 handler 內 require。

routerAdd(
  "POST",
  "/api/sync/discover",
  (e) => require(`${__hooks}/hono.js`).forward(e, "POST", "/discover", {}),
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "POST",
  "/api/sync/apply",
  (e) => {
    const body = e.requestInfo().body || {};
    return require(`${__hooks}/hono.js`).forward(e, "POST", "/apply", {
      dryRun: body.dryRun === true,
    });
  },
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "POST",
  "/api/sync/run",
  (e) => {
    const body = e.requestInfo().body || {};
    return require(`${__hooks}/hono.js`).forward(e, "POST", "/run", {
      dryRun: body.dryRun === true,
    });
  },
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "GET",
  "/api/sync/status",
  (e) => require(`${__hooks}/hono.js`).forward(e, "GET", "/status"),
  $apis.requireSuperuserAuth(),
);
