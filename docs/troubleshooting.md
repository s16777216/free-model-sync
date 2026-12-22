# Troubleshooting

**English** | [繁體中文](zh-TW/troubleshooting.md)

Start with the state and logs of both containers:

```bash
docker compose ps
docker logs --tail 50 free-model-sync-hono
docker logs --tail 50 free-model-sync-pocketbase
```

Messages shown by the service and the plugin page are in Traditional Chinese; this page quotes them with an English translation.

## Startup

### Port already in use

PocketBase uses host port 8090 by default. If it's taken, change `PB_PORT` in `.env` (for example to `8091`) and run `docker compose up -d`. If the plugin's 3100 is taken, change `PLUGIN_PORT`, and update the `url` registered in LiteLLM to match.

### Changes to `.env` have no effect

Containers read `.env` only when they're created. After editing it, run `docker compose up -d` (compose recreates containers whose settings changed); `docker restart` doesn't re-read it. After changing code, add `--build`.

### `/api/sync/*` returns 502

PocketBase can't reach hono. Usually hono failed to start and keeps restarting; check `docker logs free-model-sync-hono` for the error. The most common cause is a missing required environment variable.

## Syncing

### A provider is frozen with "LiteLLM 找不到具名憑證" (LiteLLM can't find the named credential)

The name in PocketBase's `providers.litellm_credential` must match the name on the LiteLLM Credentials page **exactly** (case and spaces included).

### The report says "尚未取得模型清單" (no model list yet) or "模型清單已超過 N 小時沒有更新" (the list hasn't been updated for N hours)

apply only trusts recent lists. Run discover first, or just use `run` (discover + apply).

### The same models show up as "rejected" on every apply

Their health checks are hitting temporary errors (rate limits, quota, overload, timeouts), so their status stays the same and they're retried next time. They usually get added once quota recovers. If a model can never be used (for example a Gemini Pro model with no free-tier quota that always returns 429), set it to `blocked` in the Admin UI so it isn't retried.

### A model stays unhealthy

Check "最近錯誤" (last error) in the models table on the plugin page, or `models.last_error`. Common causes:

| Error | Cause | Fix |
| :--- | :--- | :--- |
| Mistral `tier_not_allowed` | The free tier doesn't include this model | Set it to `blocked` |
| NVIDIA `404` | The model isn't enabled for your account | Set it to `blocked` |
| Cloudflare: deprecated, license terms required, not on the free plan | Restrictions of the model itself | Accept the terms in Cloudflare where required; otherwise set it to `blocked` |
| Groq asks you to accept terms | Some models require accepting terms in the Groq Console first | Accept them in the Groq Console, or set it to `blocked` |
| OpenCode "Free usage limit reached… subscribe to OpenCode Go" | The free models are only for OpenCode's own tools | Disable the `opencode` provider |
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

### The page says "一直沒有收到 LiteLLM 的登入資訊" (never received sign-in info from LiteLLM)

LiteLLM didn't pass a session claim in:

- LiteLLM has no `LITELLM_SALT_KEY` (LiteLLM's `/api/plugins/auth-token` returns 503).
- The plugin name registered in LiteLLM differs from `PLUGIN_NAME` (returns 404).
- `PLUGIN_ALLOWED_ORIGINS` doesn't include the LiteLLM UI origin, so the page ignores the message.

### The page says "無法驗證 LiteLLM 的身分" (couldn't verify the LiteLLM identity)

The claim couldn't be decrypted because `PLUGIN_AUTH_KEY` doesn't match LiteLLM's key:

- The key was computed from a different `LITELLM_SALT_KEY` (for example, LiteLLM's salt key was changed).
- The name used to compute the key differs from `PLUGIN_NAME`.
- The two hosts' clocks are too far apart (a claim is valid for only 30 seconds).

### The page says "需要 proxy_admin 角色" (proxy_admin role required)

The user signed in to LiteLLM isn't a `proxy_admin`. Sign in as an admin, or add other roles to `PLUGIN_ALLOWED_ROLES`.

### The iframe is blank and the browser console says it was blocked by `frame-ancestors`

`PLUGIN_ALLOWED_ORIGINS` doesn't match the LiteLLM UI origin. The origin is `scheme://host:port` from the browser's address bar; `localhost` and `127.0.0.1` are different origins.

### The page says "工作階段無效或已過期" (session invalid or expired)

The session token expired (8 hours by default) or hono restarted. Reload the LiteLLM page.
