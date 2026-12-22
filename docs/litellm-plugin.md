# LiteLLM plugin

**English** | [繁體中文](zh-TW/litellm-plugin.md)

Optional: adds a "Free Model Sync" page to the LiteLLM Admin UI sidebar. Requires LiteLLM v1.89.3 or later ([LiteLLM Plugins](https://docs.litellm.ai/docs/proxy/plugins)).

The page shows:

- Providers: enabled state, named credential, model counts by status, last discovery time and error
- The 10 most recent jobs (from `sync_runs`); click a row to see the full lists of additions, removals and withdrawals
- A models table you can filter by provider and status, or search by model id and error message
- Buttons: discover, dry-run update, update LiteLLM, full sync (the two that change LiteLLM ask for confirmation first)

The page itself is in Traditional Chinese.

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
| `GET /api/plugin-manifest` | None | Name, version and sidebar items |
| `POST /api/plugin-auth` `{"session_claim": "..."}` | Session claim | Exchange the claim for a session token |
| `GET /api/overview` | Session token | Providers, models and the 10 most recent jobs |
| `POST /api/sync/discover`, `/api/sync/apply`, `/api/sync/run` | Session token | Trigger a job; same parameters as the [API](api.md) |
| `GET /health` | None | Liveness check |

The session token signing key is generated randomly at startup, so old tokens stop working after hono restarts. Reload the LiteLLM page to sign in again.

## Related settings

`PLUGIN_AUTH_KEY`, `PLUGIN_NAME`, `PLUGIN_DISPLAY_NAME`, `PLUGIN_ALLOWED_ORIGINS`, `PLUGIN_ALLOWED_ROLES`, `PLUGIN_SESSION_HOURS` and `PLUGIN_PORT`; see [Configuration](configuration.md#litellm-plugin).
