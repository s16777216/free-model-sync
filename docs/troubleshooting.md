# Troubleshooting

**English** | [繁體中文](zh-TW/troubleshooting.md)

Start with the state and logs of both containers:

```bash
docker compose ps
docker logs --tail 50 free-model-sync-hono
docker logs --tail 50 free-model-sync-pocketbase
```

The service's log messages are in Traditional Chinese; this page quotes them with an English translation. The plugin page is in English or Traditional Chinese (switch in its ⋯ menu); this page quotes the English text.

## Startup

### Port already in use

PocketBase uses host port 8090 by default. If it's taken, change `PB_PORT` in `.env` (for example to `8091`) and run `docker compose up -d`. If the plugin's 3100 is taken, change `PLUGIN_PORT`, and update the `url` registered in LiteLLM to match.

### Changes to `.env` have no effect

Containers read `.env` only when they're created. After editing it, run `docker compose up -d` (compose recreates containers whose settings changed); `docker restart` doesn't re-read it. After changing code, add `--build`.

### `/api/sync/*` returns 502

PocketBase can't reach hono. Usually hono failed to start and keeps restarting; check `docker logs free-model-sync-hono` for the error. The most common cause is a missing required environment variable.

## Syncing

### A provider is frozen with "LiteLLM 找不到具名憑證" (LiteLLM can't find the named credential)

The name in PocketBase's `providers.litellm_credential` must match the name on the LiteLLM Credentials page **exactly** (case and spaces included). The plugin page flags this with a banner; click **Choose credential** to pick one of the credentials LiteLLM has.

### The report says "尚未取得模型清單" (no model list yet) or "模型清單已超過 N 小時沒有更新" (the list hasn't been updated for N hours)

apply only trusts recent lists. Run discover first, or just use `run` (discover + apply).

### The same models show up as "rejected" on every apply

Their health checks are hitting temporary errors (rate limits, quota, overload, timeouts), so their status stays the same and they're retried next time. They usually get added once quota recovers. If a model can never be used (for example a Gemini Pro model with no free-tier quota that always returns 429), set it to `blocked` in the Admin UI so it isn't retried.

### A model stays unhealthy

Check "Last error" in the Models tab of the plugin page, or `models.last_error`. Common causes:

| Error | Cause | Fix |
| :--- | :--- | :--- |
| Mistral `tier_not_allowed` | The free tier doesn't include this model | Set it to `blocked` |
| NVIDIA `404` | The model isn't enabled for your account | Set it to `blocked` |
| Cloudflare: deprecated, license terms required, not on the free plan | Restrictions of the model itself | Accept the terms in Cloudflare where required; otherwise set it to `blocked` |
| Groq asks you to accept terms | Some models require accepting terms in the Groq Console first | Accept them in the Groq Console, or set it to `blocked` |
| No access | Your account can't use this model | Set it to `blocked` |

Unhealthy models are rechecked every `HEALTHCHECK_INTERVAL_HOURS` (24 hours by default) and go live automatically once the problem is fixed.

### You don't want a particular model

Set it to `blocked` in the Admin UI. The next apply removes it from LiteLLM and it won't be added again. To exclude a whole class of models, change that provider's `exclude_pattern`.

## LiteLLM plugin

### The LiteLLM page says "localhost refused to connect"

The browser reached the plugin URL, but nothing is listening. Check in order:

1. Whether `docker logs free-model-sync-hono` contains `LiteLLM plugin "free-model-sync" listening on http://0.0.0.0:3100`.
   - "PLUGIN_AUTH_KEY 未設定" (PLUGIN_AUTH_KEY is not set): `.env` has no key, or the container hasn't been recreated with the new `.env`.
   - "LiteLLM plugin 設定錯誤" (LiteLLM plugin configuration error): the key has the wrong format; it should be 44 characters ending in `=`. A common mistake is pasting a self-chosen `plugin_key` or `LITELLM_SALT_KEY` itself; paste the output of the command in [Setup](litellm-plugin.md#setup) instead.
2. Whether `docker compose ps` shows `0.0.0.0:3100->3100/tcp` for hono.
3. Whether the `url` registered in LiteLLM is reachable from the **browser**. When LiteLLM and the browser are on different machines, `localhost` means the browser's machine.

### The page says "Can't reach LiteLLM sign-in"

LiteLLM didn't pass a session claim in:

- LiteLLM has no `LITELLM_SALT_KEY` (LiteLLM's `/api/plugins/auth-token` returns 503).
- The plugin name registered in LiteLLM differs from `PLUGIN_NAME` (returns 404).
- `PLUGIN_ALLOWED_ORIGINS` doesn't include the LiteLLM UI origin, so the page ignores the message.

### The page says "Couldn't verify your LiteLLM sign-in"

The claim couldn't be decrypted because `PLUGIN_AUTH_KEY` doesn't match LiteLLM's key:

- The key was computed from a different `LITELLM_SALT_KEY` (for example, LiteLLM's salt key was changed).
- The name used to compute the key differs from `PLUGIN_NAME`.
- The two hosts' clocks are too far apart (a claim is valid for only 30 seconds).

### The page says "Needs the proxy_admin role"

The user signed in to LiteLLM isn't a `proxy_admin`. Sign in as an admin, or add other roles to `PLUGIN_ALLOWED_ROLES`.

### The iframe is blank and the browser console says it was blocked by `frame-ancestors`

`PLUGIN_ALLOWED_ORIGINS` doesn't match the LiteLLM UI origin. The origin is `scheme://host:port` from the browser's address bar; `localhost` and `127.0.0.1` are different origins.

### The page says "Your session expired"

The session token expired (8 hours by default) or hono restarted. Click **Reload**, or reload the LiteLLM page.

### The Auto sync button says "Auto sync: check settings"

The setting in `sync_schedule` is invalid (usually after editing it in the PocketBase Admin UI), or hono couldn't read it. Hover over the button to see why, then open it and save a valid schedule. Scheduled syncs don't run until it's fixed.

### A scheduled sync didn't run

- It is skipped if another job is still running at that time; the Jobs tab then shows no **Scheduled** job for that time, and `GET /api/sync/status` shows `lastTrigger.started: false`.
- Runs missed while hono was down are not made up.
- Check that the time zone is the one you meant; the dialog shows the next run times in that time zone.
