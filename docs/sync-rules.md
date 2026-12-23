# Sync rules

**English** | [繁體中文](zh-TW/sync-rules.md)

## discover

| Situation | Result |
| :--- | :--- |
| A model newly appears on the list | A `models` record is created (`listed = true`, `status = discovered`) and recorded in `sync_runs.newly_listed` |
| A model disappears from the list, or is excluded by `exclude_pattern` or the modality allowlist | `listed = false`, recorded in `sync_runs.delisted` |
| A model's modality is not on the allowlist | Not recorded; the number skipped per modality is counted in `sync_runs.providers.<provider>.skippedByModality` |
| The list API fails | The error goes to `providers.last_discovery_error`; the last successful time is kept and no model is changed |

## apply

| Situation | Result |
| :--- | :--- |
| A candidate (`listed` or `pinned`, and not `blocked`) appears for the first time | It is first "probed": added to LiteLLM under its primary name only (not the model group), then checked through LiteLLM's `/health?model_id=`. If it fails, it is withdrawn and recorded in `sync_runs.rejected` |
| A model is no longer a candidate (`listed = false` or blocked) | Removed **immediately** to avoid charges |
| A live model fails its health check | Rechecked on the next apply; removed only after `HEALTHCHECK_FAIL_THRESHOLD` consecutive failures |
| A model that failed its health check (unhealthy) | Retried only after `HEALTHCHECK_INTERVAL_HOURS`, so it doesn't get added and withdrawn over and over |
| A health check hits a temporary error | Status unchanged; retried on the next apply (see below) |
| The provider now uses a different named credential | Its deployments that still reference the old credential are removed, re-added with the new one and health-checked right away, even within `HEALTHCHECK_INTERVAL_HOURS`. The report lists them under both removed and added |
| LiteLLM is unreachable | The whole run aborts without changing any state |
| A provider is disabled | All of its models are removed |

### Frozen providers

In the following cases apply neither adds nor removes the provider's models (the ones already in LiteLLM stay), and only records the reason in the report:

- LiteLLM has no named credential with the configured name
- (auto mode) the provider has never been discovered, its last discover failed, or its list is older than `DISCOVERY_MAX_AGE_HOURS`

This way a temporary provider outage does not wipe out all of its models.

> **Note**: when a model becomes paid, it is removed from LiteLLM only after the next **discover + apply**. Turn on auto sync on the plugin page, or run `run` regularly yourself.

### Temporary errors

Rate limits (429, rate limit, too many requests), quota errors, overloads (503, overloaded, high demand, temporarily unavailable) and timeouts count as temporary errors: the status stays the same, `last_checked` is not updated, and the model is retried on the next apply. New models therefore aren't added yet, and show up under `rejected` in the report.

Models with no quota on the free tier (some Gemini Pro models, for example) usually return 429 and are retried on every apply. If you're sure a model can't be used, set it to `blocked` in the Admin UI.

### Only its own models

Every deployment written to LiteLLM carries `managed_by: free-model-sync` in `model_info`. Syncing only adds or removes deployments with that tag, so models you add by hand are never touched, even when they share a name.

## Model names in LiteLLM

A model's name in LiteLLM (`model_name`) is `SYNC_MODEL_PREFIX` + its short name. The short name is the last segment of the model id, with any `:free` / `-free` suffix and leading `~` removed:

| Provider model id | LiteLLM name (empty prefix) |
| :--- | :--- |
| `google/gemma-4-31b-it:free` (OpenRouter) | `gemma-4-31b-it` |
| `~z-ai/glm-latest:free` (OpenRouter) | `glm-latest` |
| `openai/gpt-oss-120b` (Groq) | `gpt-oss-120b` |

**Same names merge into one group**: when the same model comes from several providers, or shares a name with a model you added by hand, LiteLLM treats the deployments as one group and spreads requests across them, which gives you free fallbacks. If you don't want merging, set `SYNC_MODEL_PREFIX` (for example `free/` → `free/gemma-4-31b-it`).

**Extra model group**: with `SYNC_GROUP_NAME=free-chat`, every free model that passes its health check is also added to `free-chat`. Clients can call `free-chat` and LiteLLM load-balances across all free models; when one provider runs out of quota, the others take over. Probes use only the primary name, so unverified models never receive group traffic.

## Modality allowlist

Each provider's `allowed_modalities` sets which model modalities to collect. The default is `["text->text", "text+image->text"]`. The format is inputs joined with `+`, then `->`, then outputs; order and case don't matter. discover records each model's modality in `models.modality`.

Matching uses "supports at least" semantics: **the model's outputs must equal the allowlist entry exactly, and its inputs must include all of the entry's inputs**.

| Model modality | Default allowlist | Notes |
| :--- | :--- | :--- |
| `text->text` | ✅ | |
| `text+image->text` | ✅ | |
| `text+image+video->text` (e.g. Gemma 4) | ✅ | Extra video input doesn't matter |
| `text+audio->text+audio` | ❌ | Extra audio output |
| `audio->text` (speech-to-text), `text->audio` (TTS) | ❌ | |

- `text->text` already covers every model that accepts text and outputs only text (vision models included). To collect only vision models, keep just `["text+image->text"]`.
- An allowlist containing `"*"` disables modality filtering; an empty value falls back to the default; an invalid format makes that provider's discover fail with an error.
- See [Providers](providers.md) for where each provider's modality data comes from.

## Auto sync

When auto sync is on, hono starts a full sync (`run`, for real, not a dry run) at each time in the cron schedule:

- If another job is still running at that moment, this run is skipped; the next one is not moved earlier.
- Runs missed while hono is down are not made up.
- It can run at most once an hour: a full sync takes several minutes, and health checks use the providers' free quota.
- The records it writes have `trigger = cron`, and the plugin's Jobs tab marks them **Scheduled**.

Change it on the plugin page (**Auto sync** button) or in the PocketBase Admin UI (`sync_schedule`); see [Architecture](architecture.md#sync_schedule).
