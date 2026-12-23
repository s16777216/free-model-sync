# Architecture

**English** | [繁體中文](zh-TW/architecture.md)

Built on the [pocketbase-hono](https://github.com/s16777216/pocketbase-hono) template: PocketBase provides the Admin UI and state storage, Hono runs the sync logic.

```mermaid
flowchart LR
    ADMIN["Admin"]

    subgraph PB["PocketBase (PB_PORT)"]
        API["pb_hooks/sync.pb.js<br/>/api/sync/* (superuser)"]
        DB["providers / models / sync_runs"]
    end

    subgraph HONO["Hono"]
        INTERNAL["Internal API (private :3000)<br/>called by PocketBase only"]
        PLUGIN["LiteLLM plugin (:3100)<br/>status page, sync triggers, auto sync settings"]
        DISC["DiscoveryService<br/>discover model lists"]
        APPLY["ApplyService<br/>probe → health check → reconcile"]
    end

    LIST["Public model lists<br/>OpenRouter, NVIDIA NIM, models.dev<br/>LiteLLM model list (Groq, Gemini, Mistral, Cloudflare)"]
    LLM["LiteLLM Proxy<br/>/model/* /credentials /health"]

    ADMIN -->|"Admin UI: settings, pin/block"| DB
    ADMIN -->|"discover / apply / run"| API
    ADMIN -->|"LiteLLM UI sidebar (iframe)"| PLUGIN
    API -->|"X-Webhook-Secret"| INTERNAL
    INTERNAL --> DISC & APPLY
    PLUGIN --> DISC & APPLY
    DISC -->|"no keys needed"| LIST
    DISC -->|"writes listed, last_seen"| DB
    APPLY -->|"reads candidates, writes health"| DB
    APPLY -->|"master key"| LLM
```

## Design principles

- **PocketBase is the source of truth**: which models should exist is decided by PocketBase alone. discover writes the list results; apply only makes LiteLLM match PocketBase.
- **discover and apply are separate**: discover reads public lists and writes only to PocketBase. It never touches LiteLLM and uses no free quota, so it can run often. Only apply changes LiteLLM, and it health-checks models through LiteLLM. The two jobs are mutually exclusive; only one runs at a time.
- **No provider API keys**: deployments reference LiteLLM named credentials, and health checks run through LiteLLM with those credentials. This service only needs the LiteLLM master key.
- **Only touches its own models**: every deployment written to LiteLLM carries `model_info.managed_by: free-model-sync`, and syncing only adds or removes deployments with that tag.
- **Two entry points on separate ports**: the internal API (`:3000`) stays on the Docker network and is authenticated with `X-Webhook-Secret`. The plugin (`:3100`) is open to the browser and exchanges a LiteLLM session claim for a session token. See [LiteLLM plugin](litellm-plugin.md).
- **Auto sync runs inside hono**: when it is on, hono starts a full sync (`run`) on the cron schedule stored in `sync_schedule`. Nothing is registered as a PocketBase cron. Jobs can still be triggered manually from the API or the plugin page.

## PocketBase collections

Every API rule is `null`, so only superusers can read or write.

### `providers`

Provider settings. The migrations set up 6 providers: `openrouter` and `groq` are enabled; `nvidia`, `gemini`, `mistral` and `cloudflare` are disabled. (OpenCode Zen was removed: its free models are only for OpenCode's own tools and get rate-limited through the API.)

| Field | Description |
| :--- | :--- |
| `enabled` | Whether to sync this provider. When disabled, apply removes all of its models |
| `mode` | `auto`: discover from the provider's list; `manual`: sync only the `pinned` models in `models` |
| `include_pattern` / `exclude_pattern` | Case-insensitive regular expressions that filter model ids |
| `allowed_modalities` | Modality allowlist (JSON array of strings); see [Sync rules](sync-rules.md#modality-allowlist) |
| `healthcheck` | When off, candidates are added without a health check |
| `litellm_credential` | Name of the LiteLLM named credential. Must match the name on the LiteLLM Credentials page exactly. Falls back to the provider name when empty |
| `last_discovered_at` / `last_discovery_error` | Written by discover; apply uses them to decide whether the list can be trusted |

### `models`

Tracked state of each model. Fields belong to different jobs and never overwrite each other:

| Fields | Written by | Description |
| :--- | :--- | :--- |
| `listed`, `modality`, `last_seen`, `context_length` | discover | Whether the model is on the free list (and passes the filters), and its modality |
| `status`, `fail_count`, `last_checked`, `last_error` | apply | `discovered` / `active` / `unhealthy` / `removed` |
| `pinned`, `blocked` | You (Admin UI) | Pin (sync even when not listed) / block (never sync) |

### `sync_runs`

One record per job. `kind` is `discover` or `apply` (`run` produces one of each).

- discover records `newly_listed` and `delisted`.
- apply records `added`, `removed` and `rejected` (deployments that were probed but failed the health check and were withdrawn).
- Both record a per-provider summary (`providers`) and `errors`. `status` is `running`, `success`, `partial` (finished with errors) or `failed`.
- `request` is what was triggered (`discover`, `apply` or `run`). Records from the same trigger share a `group_id`, and `step` is their order (a `run` writes step 1 discover and step 2 apply). Records from before these fields existed have them empty.
- `trigger` is `manual` (the API or the plugin page) or `cron` (auto sync).

### `sync_schedule`

Auto sync settings: a single record, created by the migration with auto sync off.

| Field | Description |
| :--- | :--- |
| `enabled` | Whether auto sync runs |
| `cron` | 5-field cron expression (minute hour day month weekday), for example `0 4 * * *`. It may run at most once an hour |
| `timezone` | IANA time zone the expression is read in, for example `Asia/Taipei` |
| `updated_by` | LiteLLM user id of the last change made on the plugin page (empty when changed in the Admin UI) |

hono reads this record at least once a minute, so a change made in the Admin UI takes effect within a minute. An invalid value stops auto sync, and the plugin page says why.
