# Configuration

**English** | [繁體中文](zh-TW/configuration.md)

Environment variables go in `.env` (copied from `.env.example`) and are passed into the containers by `docker-compose.yml`.

> After changing `.env`, run `docker compose up -d` so compose recreates the containers with the new values; restarting a container doesn't re-read `.env`. After changing code, add `--build`.

## Required

| Variable | Description |
| :--- | :--- |
| `INTERNAL_SECRET` | Secret shared by PocketBase and Hono |
| `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD` | Admin UI sign-in, and Hono's writes to PocketBase |
| `LITELLM_URL` / `LITELLM_MASTER_KEY` | LiteLLM Proxy address and master key. When LiteLLM runs on the host, use `http://host.docker.internal:4000` from inside the container |

## Sync

| Variable | Default | Description |
| :--- | :--- | :--- |
| `SYNC_MODEL_PREFIX` | (empty) | Prefix for LiteLLM `model_name`, prepended to the short name; see [Model names](sync-rules.md#model-names-in-litellm) |
| `SYNC_GROUP_NAME` | (empty) | Name of an extra model group to add every free model to |
| `HEALTHCHECK_INTERVAL_HOURS` | `24` | How often live and unhealthy models are rechecked |
| `HEALTHCHECK_FAIL_THRESHOLD` | `2` | Consecutive failures before a live model is removed |
| `DISCOVERY_MAX_AGE_HOURS` | `24` | During apply, freeze a provider whose list is older than this |

## LiteLLM plugin

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PLUGIN_AUTH_KEY` | (empty) | `base64url(HMAC-SHA256(LITELLM_SALT_KEY, PLUGIN_NAME))`; see [LiteLLM plugin](litellm-plugin.md#setup) for how to compute it. When empty, the plugin doesn't start; when invalid, only the plugin is disabled and the internal API keeps running |
| `PLUGIN_NAME` | `free-model-sync` | Must match the plugin name registered in LiteLLM |
| `PLUGIN_DISPLAY_NAME` | `Free Model Sync` | Page title |
| `PLUGIN_ALLOWED_ORIGINS` | (empty, no restriction) | LiteLLM UI origins allowed to embed the page, comma-separated |
| `PLUGIN_ALLOWED_ROLES` | `proxy_admin` | LiteLLM roles allowed to use the plugin, comma-separated |
| `PLUGIN_SESSION_HOURS` | `8` | Session token lifetime in hours |
| `PLUGIN_PORT` | `3100` | Host port for the plugin page |

## List sources

Normally left alone, unless you want a mirror or a fake server for testing.

| Variable | Default | Description |
| :--- | :--- | :--- |
| `MODEL_COST_MAP_URL` | The JSON on LiteLLM's GitHub | Source of the LiteLLM model list (Groq, Gemini, Mistral, Cloudflare) |
| `COST_MAP_CACHE_SECONDS` | `300` | How long the LiteLLM model list is cached, in seconds |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter list source |
| `OPENCODE_ZEN_BASE_URL` | `https://opencode.ai/zen/v1` | OpenCode Zen list source |
| `OPENCODE_API_BASE` | `https://opencode.ai/inference/openai/v1` | `api_base` for OpenCode Zen models (written on the deployment) |
| `NVIDIA_NIM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | NVIDIA NIM list source |
| `MODELS_DEV_URL` | `https://models.dev/api.json` | Supplementary modality data for NVIDIA models |

## Ports and deployment

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PB_PORT` | `8090` | Host port for PocketBase (`.env.example` uses `8091`) |
| `HONO_PORT` | `3000` | Port of the internal API, on the Docker network only |

- `docker-compose.yml` stores `pb_data` in a named volume.
- `pb_hooks` and `pb_migrations` are copied into the PocketBase image at build time, so after changing them run `docker compose up -d --build pocketbase`. New migrations are applied automatically when PocketBase starts.

## Provider settings

Provider enablement, filters, modality allowlists and credential names are not environment variables. They are set in the `providers` collection in the PocketBase Admin UI; see [Architecture](architecture.md#providers).
