# API

**English** | [繁體中文](zh-TW/api.md)

Sync API provided by PocketBase. Every endpoint requires a superuser token (`Authorization: <token>`).

Jobs run in the background: the API returns `202` immediately, or `409` when a job is already running (discover and apply never run at the same time). Results are written to `sync_runs`.

| API | Description |
| :--- | :--- |
| `POST /api/sync/discover` | Discover the model lists. Updates PocketBase only; never touches LiteLLM and uses no free quota |
| `POST /api/sync/apply` `{"dryRun": false}` | Update LiteLLM to match PocketBase |
| `POST /api/sync/run` `{"dryRun": false}` | Run discover, then apply (`dryRun` only affects apply) |
| `GET /api/sync/status` | The running job, plus the latest discover and apply reports |

With `dryRun: true`, apply does not change LiteLLM, does not write to `models`, and does not run health checks (a model has to be added to LiteLLM before it can be checked). The additions it lists are only candidates.

## Examples

Get a superuser token:

```bash
curl -X POST http://localhost:8091/api/collections/_superusers/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"admin@example.com","password":"..."}'
```

```bash
# Discover the model lists
curl -X POST http://localhost:8091/api/sync/discover -H "Authorization: <token>"

# Dry-run an update
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{"dryRun": true}'

# Run discover + apply together
curl -X POST http://localhost:8091/api/sync/run -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# Status and latest reports
curl http://localhost:8091/api/sync/status -H "Authorization: <token>"
```

## Responses

Job started:

```json
{ "ok": true, "started": "run", "dryRun": false }
```

A job is already running (`409`):

```json
{ "ok": false, "error": "已有工作正在執行（apply）" }
```

The error message is in Traditional Chinese and names the running job.

`GET /api/sync/status`:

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

`schedule` is the auto sync state: `nextRunAt` is null when it is off or invalid, `lastTrigger` says whether the last scheduled time started a job (`started: false` means it was skipped because another job was running), and `error` explains an invalid setting. `last` lives in memory only and is cleared when the service restarts. For the full history, see `sync_runs` or "Recent jobs" on the plugin page.

The LiteLLM plugin can trigger the same jobs; see [LiteLLM plugin](litellm-plugin.md#routes) for its routes.
