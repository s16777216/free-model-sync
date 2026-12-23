# Development

**English** | [繁體中文](zh-TW/development.md)

## Local development and tests

```bash
npm install
npm run typecheck
npm test          # unit and route tests
npm run dev       # builds the plugin front end, then runs the server (reads .env, watches for changes)
npm run dev:client  # in a second terminal: rebuild the front end on change (reload the page to see it)
npm run build     # front end (dist/plugin/public) + server (dist/)
```

The plugin front end (`src/plugin/client/`) uses `hono/jsx/dom` and is bundled with esbuild by `scripts/build-client.mjs` into `dist/plugin/public` (`app.js`, `app.css` and the Inter font). It has its own `tsconfig.client.json` (DOM types); `npm run typecheck` checks it too. Strings live in `src/plugin/client/i18n.ts`: add every new key to both `en` and `zhTW`.

The E2E tests start a real PocketBase plus a fake server that mimics OpenRouter, the LiteLLM public model list and the LiteLLM admin API, so no external service is called. The PocketBase version must match `pocketbase/Dockerfile` (`0.40.6`):

```powershell
$env:PB_BIN="C:\path\to\pocketbase.exe"; npm run test:e2e
```

## Internal API

PocketBase's `pb_hooks/sync.pb.js` checks the superuser and forwards the request to Hono's internal API with `X-Webhook-Secret`:

| Route | Description |
| :--- | :--- |
| `POST /discover` | Start discover |
| `POST /apply` `{"dryRun"}` | Start apply |
| `POST /run` `{"dryRun"}` | Start discover, then apply |
| `GET /status` | Job status and latest reports |
| `GET /health` | Liveness check |

## Adding a provider

1. Implement a `ProviderAdapter` in `src/clients/`:
   - `listFreeModels()`: return the free models (id, context length, modality). Prefer a list source that needs no key; health checks are always done by LiteLLM.
   - `toLitellmModel(id)`: convert to a LiteLLM `model`, for example `groq/<id>`.
   - `litellmParams(id)` (optional): extra parameters to write into the deployment's `litellm_params`, such as a per-deployment `api_base`.
   - If the list source is the LiteLLM model list, just add an entry to `COST_MAP_PROVIDERS`.
2. Register it in `createAdapters()` in `src/container.ts`.
3. Add a new migration (never edit one that has already been applied):
   - Add the name to the select options of `providers.name` and `models.provider`.
   - Create a default `providers` record (disabled by default is recommended, with `litellm_credential` and `exclude_pattern`).
   - Write the down migration.
4. Create a named credential in LiteLLM whose name matches `litellm_credential`.
5. Document the provider in [Providers](providers.md) (and the [Traditional Chinese version](zh-TW/providers.md)).

## Project layout

```text
free-model-sync/
├── docs/                             # documentation (English); docs/zh-TW/ has the Traditional Chinese version
├── scripts/build-client.mjs          # bundles the plugin front end
├── pocketbase/
│   ├── pb_hooks/
│   │   ├── sync.pb.js                # /api/sync/* (superuser only)
│   │   └── hono.js                   # shared forwarding helper (required inside handlers)
│   └── pb_migrations/                # collections, default providers and later schema changes
├── src/
│   ├── index.ts                      # starts the internal API and the plugin
│   ├── app.ts                        # internal API: /discover, /apply, /run, /status
│   ├── plugin/                       # LiteLLM plugin: routes, claim verification (Fernet), sessions, static files
│   │   └── client/                   # the page (hono/jsx/dom): components, i18n, pure derive/labels helpers
│   ├── container.ts                  # manual DI and environment variables
│   ├── domain/                       # domain types, modalities, short-name rules
│   ├── ports/                        # ProviderAdapter / LitellmAdmin / ModelStore
│   ├── clients/                      # provider adapters and the LiteLLM admin API client
│   ├── repos/pb-model-store.repo.ts  # PocketBase implementation
│   └── services/
│       ├── discovery.service.ts      # discover model lists
│       ├── apply.service.ts          # update LiteLLM
│       ├── sync-jobs.ts              # background execution, mutual exclusion, sync_runs
│       ├── status.service.ts         # read-only overview for the plugin page
│       └── reconcile.ts              # pure functions: diffing, filtering, health transitions
└── test/
    ├── support/                      # E2E launcher and fake external services
    └── e2e/sync.test.ts
```
