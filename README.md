# free-model-sync

[![CI](https://github.com/s16777216/free-model-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/s16777216/free-model-sync/actions/workflows/ci.yml)

**English** | [繁體中文](README.zh-TW.md)

Discovers the LLM models each provider currently offers for free, health-checks them, and syncs them into LiteLLM Proxy. Models that stop being free or stop working are removed automatically.

- **No provider API keys**: deployments reference LiteLLM named credentials, and health checks run through LiteLLM with those credentials. This service only needs the LiteLLM master key.
- **Two independent jobs**: "discover the model lists" (discover) and "update LiteLLM" (apply) can run separately or together (run).
- **Only touches its own models**: models you add to LiteLLM by hand are never modified.
- **6 providers**: OpenRouter and Groq (enabled by default); NVIDIA NIM, Google AI Studio, Mistral and Cloudflare Workers AI (disabled by default).
- **LiteLLM plugin** (optional): view sync status, trigger syncs, set up auto sync, enable or disable providers and pick their named credentials from the LiteLLM Admin UI sidebar.
- **Auto sync** (off by default): run a full sync on a cron schedule, set from the plugin page or the PocketBase Admin UI.

![The plugin page inside the LiteLLM Admin UI: providers with their status, credentials and model counts](docs/images/plugin-providers.png)

<details>
<summary>Models tab (dark mode)</summary>

![The models tab in dark mode: search, provider and status filters, and each model's status, modality and last error](docs/images/plugin-models-dark.png)

</details>

<sub>Screenshots use sample data.</sub>

Built on the [pocketbase-hono](https://github.com/s16777216/pocketbase-hono) template: PocketBase provides the Admin UI and state storage, Hono runs the sync logic.

## Quick start

### 1. Configure LiteLLM

- Enable database mode (`store_model_in_db: true`, or the environment variable `STORE_MODEL_IN_DB=True`) so models can be added and removed through the API.
- Create a named credential for each provider on the **Credentials** page of the LiteLLM UI. The Cloudflare credential needs an `api_base`; see [Providers](docs/providers.md#litellm-named-credentials).

### 2. Set environment variables and start

```bash
cp .env.example .env   # fill in INTERNAL_SECRET, superuser credentials, LITELLM_URL, LITELLM_MASTER_KEY
docker compose up -d --build
```

### 3. Configure providers

Open the PocketBase Admin UI at `http://localhost:<PB_PORT>/_/` (`.env.example` uses 8091) and sign in with `PB_SUPERUSER_EMAIL`.

In the `providers` collection:

- Set `litellm_credential` to the credential name you created in step 1 (it must match exactly).
- Turn on `enabled` for the providers you want to use.

### 4. First sync

Sign in as a superuser to get a token:

```bash
curl -X POST http://localhost:8091/api/collections/_superusers/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"admin@example.com","password":"..."}'
```

```bash
# 1. Discover the model lists (writes to PocketBase only); review `models` in the Admin UI and block any you don't want
curl -X POST http://localhost:8091/api/sync/discover -H "Authorization: <token>"

# 2. Dry run: check the apply candidates in sync_runs
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{"dryRun": true}'

# 3. Update LiteLLM for real
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# Afterwards, run discover + apply together (or turn on auto sync on the plugin page)
curl -X POST http://localhost:8091/api/sync/run -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'
```

Jobs run in the background. Results are written to `sync_runs` and are also available from `GET /api/sync/status`. Once the [LiteLLM plugin](docs/litellm-plugin.md) is set up, you can do all of this from a LiteLLM page.

### 5. Use the models in LiteLLM

Synced models use short names. For example, OpenRouter's `google/gemma-4-31b-it:free` is called `gemma-4-31b-it` in LiteLLM. When the same model comes from several providers, or shares a name with a model you added by hand, the deployments merge into one group and take turns serving requests, which gives you free fallbacks. See [Sync rules](docs/sync-rules.md#model-names-in-litellm) for the naming and merging rules.

> Mind OpenRouter's free quota: about 50 requests per day, and health checks count toward it. discover does not use quota and can run often; don't run apply too frequently.

## Documentation

| Document | Contents |
| :--- | :--- |
| [Architecture](docs/architecture.md) | Diagram, design principles, PocketBase collections |
| [API](docs/api.md) | Using `/api/sync/*` and its responses |
| [Sync rules](docs/sync-rules.md) | How discover and apply decide what to add and remove; freezing, temporary errors, model names, modality allowlist |
| [Providers](docs/providers.md) | How each provider's free models are identified, default filters, named credentials, caveats |
| [LiteLLM plugin](docs/litellm-plugin.md) | Setting up status and sync controls in the LiteLLM Admin UI |
| [Configuration](docs/configuration.md) | All environment variables |
| [Troubleshooting](docs/troubleshooting.md) | Common errors and fixes |
| [Development](docs/development.md) | Local development, tests, adding a provider, project layout |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
