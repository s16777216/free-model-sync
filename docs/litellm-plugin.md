# LiteLLM plugin

**English** | [繁體中文](zh-TW/litellm-plugin.md)

Optional: adds a "Free Model Sync" page to the LiteLLM Admin UI sidebar. Requires LiteLLM v1.89.3 or later ([LiteLLM Plugins](https://docs.litellm.ai/docs/proxy/plugins)).

The page is styled to match the LiteLLM Admin UI (light and dark) and shows:

- Four summary cards: active models, providers (with fetch errors), unhealthy models and the last sync. Each card opens the matching tab or job.
- **Providers**: enabled state, named credential, model counts by status, and when the list was last fetched. A failed fetch shows the error.
  - The credential column shows whether LiteLLM has that named credential. A banner appears when an enabled provider's credential is missing, because apply skips that provider.
  - The pencil button picks a different credential from the ones LiteLLM already has. Only the **name** is written to PocketBase (`providers.litellm_credential`). API keys never pass through this service; create or rotate them on LiteLLM's **Credentials** page.
  - The change takes effect on the next sync: models already in LiteLLM are removed and re-added with the new credential, then health-checked again.
  - The switch in the status column enables or disables the provider. Disabling asks for confirmation, because the next sync removes all of its models from LiteLLM (their records and settings are kept). After enabling, run a full sync to fetch its list and add its models.
- **Models**: search by name, model id or error; filter by provider and status; sort by context length. Click an error to read or copy it in full.
- **Jobs**: the 10 most recent jobs (from `sync_runs`). The two steps of a full sync are labelled "step 1 of 2" and "step 2 of 2", and jobs started by auto sync are marked **Scheduled**. Click a row to see what was added, removed or rolled back.
- Actions:
  - **Preview changes**: a dry-run apply.
  - **Sync now**: a full sync, which asks for confirmation first.
  - **Auto sync**: the button shows when the next scheduled sync runs, or that auto sync is off. It opens a dialog to turn it on or off, pick a frequency or enter a cron expression, and choose the time zone. The dialog previews the next run times and checks the expression as you type. See [Sync rules](sync-rules.md#auto-sync) for how scheduled syncs run.
  - The ⋯ menu: **Fetch lists only**, **Apply current lists…** (asks for confirmation) and the language.
  - While a job runs, a banner shows its progress. When it finishes, a notification shows the result.

The page is in English or Traditional Chinese. It follows the browser language, and you can switch it in the ⋯ menu; the choice is saved in the browser.

## How it works

1. The LiteLLM UI loads the plugin URL **directly** in an iframe, so that URL must be reachable from the **browser** (for example `http://localhost:3100`), not an address on the Docker network.
2. The LiteLLM UI gets a session claim from LiteLLM, valid for 30 seconds, and passes it into the iframe with postMessage. The claim is encrypted with a Fernet key derived as `HMAC-SHA256(LITELLM_SALT_KEY, plugin name)`, and carries only the user id and role, never a LiteLLM key.
3. The page sends the claim to `POST /api/plugin-auth`. If it verifies and the role is in `PLUGIN_ALLOWED_ROLES` (default `proxy_admin`), the service issues its own session token (8 hours by default), which the page uses for `/api/overview` and `/api/sync/*`.

The plugin and the internal API listen on separate ports: the internal API (`:3000`) is still called only by PocketBase; the plugin (`:3100`) is open to the browser, and every data API requires a session token.

Only the sites listed in `PLUGIN_ALLOWED_ORIGINS` can embed the page (CSP `frame-ancestors`), and only postMessages from those origins are accepted.

## Setup

1. **Set `LITELLM_SALT_KEY` in LiteLLM.** Without it, LiteLLM can't issue claims.
2. **Compute the plugin key** and paste it into `PLUGIN_AUTH_KEY` in free-model-sync's `.env`. Run this in the LiteLLM container (`free-model-sync` must match `PLUGIN_NAME`):
   ```bash
   docker exec <litellm container> python -c "import os,hmac,hashlib,base64; print(base64.urlsafe_b64encode(hmac.new(os.environ['LITELLM_SALT_KEY'].encode(), b'free-model-sync', hashlib.sha256).digest()).decode())"
   ```
   The output is a 44-character string ending in `=`; paste all of it. This key can only decrypt claims for this plugin and can't be used to recover `LITELLM_SALT_KEY`.
3. **Set `PLUGIN_ALLOWED_ORIGINS`** to the LiteLLM Admin UI origin (`scheme://host:port` from the browser's address bar, for example `http://localhost:4000`).
4. **Rebuild hono**: `docker compose up -d --build hono`. Check that the log contains:
   ```text
   LiteLLM plugin "free-model-sync" listening on http://0.0.0.0:3100
   ```
5. **Register the plugin in LiteLLM** (`config.yaml`, or Admin Settings > Plugins):
   ```yaml
   general_settings:
     plugins:
       - name: free-model-sync          # same as PLUGIN_NAME
         display_name: Free Model Sync
         url: http://localhost:3100     # a URL the browser can reach
   ```

> **Leave LiteLLM's `plugin_key` empty.** It is the plugin's own credential, sent to the plugin only when LiteLLM reverse-proxies requests through `/plugin-proxy/<name>/*`, which this plugin doesn't use. It is not the same key as `PLUGIN_AUTH_KEY`: you can't choose `PLUGIN_AUTH_KEY` yourself; it must be computed as in step 2.

If something goes wrong, see [Troubleshooting](troubleshooting.md#litellm-plugin).

## Routes

| Route | Auth | Description |
| :--- | :--- | :--- |
| `GET /` | None | The page itself (shows no data until signed in) |
| `GET /app.js`, `/app.css`, `/assets/*` | None | The bundled front end (built into `dist/plugin/public`) |
| `GET /api/plugin-manifest` | None | Name, version and sidebar items |
| `POST /api/plugin-auth` `{"session_claim": "..."}` | Session claim | Exchange the claim for a session token |
| `GET /api/overview` | Session token | Providers, models, the 10 most recent jobs and the auto sync state |
| `POST /api/sync/discover`, `/api/sync/apply`, `/api/sync/run` | Session token | Trigger a job; same parameters as the [API](api.md) |
| `PUT /api/providers/:name/enabled` `{"enabled": true}` | Session token | Enable or disable the provider; takes effect on the next sync |
| `PUT /api/schedule` `{"enabled": true, "cron": "0 4 * * *", "timezone": "Asia/Taipei"}` | Session token | Change auto sync; takes effect immediately and returns the new state with `nextRunAt` |
| `POST /api/schedule/preview` `{"cron": "...", "timezone": "..."}` | Session token | Check an expression and return the next run times without saving (always 200; `ok` says whether it is valid) |
| `PUT /api/providers/:name/credential` `{"credentialName": "..."}` | Session token | Use another existing LiteLLM named credential for this provider (name only) |
| `GET /health` | None | Liveness check |

The session token signing key is generated randomly at startup, so old tokens stop working after hono restarts. The page then asks you to reload the LiteLLM page to sign in again.

Errors carry a `code` the page uses to show the right message: `claim_invalid` and `session_invalid` (401), `role_forbidden` (403, with `role` and `allowed`) and `job_running` (409, with the running job). Changing a credential can return `provider_not_found` (404), `credential_not_found` (422) or `litellm_unavailable` (502). Changing auto sync can return `schedule_invalid` (422, with `field` and `reason`: `fields`, `invalid`, `never` or `too_frequent`).

## Related settings

`PLUGIN_AUTH_KEY`, `PLUGIN_NAME`, `PLUGIN_DISPLAY_NAME`, `PLUGIN_ALLOWED_ORIGINS`, `PLUGIN_ALLOWED_ROLES`, `PLUGIN_SESSION_HOURS` and `PLUGIN_PORT`; see [Configuration](configuration.md#litellm-plugin).
