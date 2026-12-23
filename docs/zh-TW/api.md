# API

[English](../api.md) | **繁體中文**

PocketBase 提供的同步 API。都需要 superuser token（`Authorization: <token>`）。

工作在背景執行，API 會立刻回 `202`；已經有工作在跑時回 `409`（discover 和 apply 不會同時執行）。結果寫在 `sync_runs`。

| API | 說明 |
| :--- | :--- |
| `POST /api/sync/discover` | 取得模型清單，只更新 PocketBase，不碰 LiteLLM，也不吃免費額度 |
| `POST /api/sync/apply` `{"dryRun": false}` | 依 PocketBase 的狀態更新 LiteLLM |
| `POST /api/sync/run` `{"dryRun": false}` | 依序執行 discover 與 apply（`dryRun` 只影響 apply） |
| `GET /api/sync/status` | 目前在跑的工作，以及 discover、apply 各自最近一次的報告 |

`dryRun: true` 時，apply 不改動 LiteLLM、不寫入 `models`，也不做健康檢查（健康檢查要先加入 LiteLLM 才能做），列出的新增只是候選。

## 範例

取得 superuser token：

```bash
curl -X POST http://localhost:8091/api/collections/_superusers/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"admin@example.com","password":"..."}'
```

```bash
# 取得模型清單
curl -X POST http://localhost:8091/api/sync/discover -H "Authorization: <token>"

# 試跑更新
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{"dryRun": true}'

# discover + apply 一起跑
curl -X POST http://localhost:8091/api/sync/run -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# 狀態與最近一次報告
curl http://localhost:8091/api/sync/status -H "Authorization: <token>"
```

## 回應

啟動成功：

```json
{ "ok": true, "started": "run", "dryRun": false }
```

已有工作在跑（`409`）：

```json
{ "ok": false, "error": "已有工作正在執行（apply）" }
```

`GET /api/sync/status`：

```json
{
  "running": null,
  "last": {
    "discover": { "status": "success", "newlyListed": [], "delisted": [], "providers": {}, "errors": [] },
    "apply": { "status": "success", "added": [], "removed": [], "rejected": [], "providers": {}, "errors": [] }
  },
  "schedule": {
    "enabled": true,
    "cron": "0 4 * * *",
    "timezone": "Asia/Taipei",
    "nextRunAt": "2026-12-23T20:00:00.000Z",
    "lastTrigger": null,
    "error": "",
    "updatedAt": "2026-12-23T08:00:00.000Z",
    "updatedBy": "admin"
  }
}
```

`schedule` 是自動同步的狀態：關閉或設定無效時 `nextRunAt` 是 null；`lastTrigger` 表示上一次排程時間到時有沒有啟動工作（`started: false` 表示因為已有工作在跑而略過）；`error` 說明設定為什麼無效。`last` 只保存在記憶體裡，服務重啟後會清空；完整歷史看 `sync_runs`，或 plugin 頁面的「最近的工作」。

LiteLLM plugin 也能觸發相同的工作，路由見 [LiteLLM plugin](litellm-plugin.md#路由)。
