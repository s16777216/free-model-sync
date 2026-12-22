# Providers

**English** | [繁體中文](zh-TW/providers.md)

## How free models are identified

| Provider (`providers.name`) | List source (no keys needed) | What counts as free | LiteLLM model | Default |
| :--- | :--- | :--- | :--- | :--- |
| `openrouter` | OpenRouter `/models` | `pricing.prompt` and `pricing.completion` are both exactly `0` | `openrouter/<id>` | Enabled |
| `groq` | LiteLLM model list | Every model is available on the free tier | `groq/<id>` | Enabled |
| `opencode` | OpenCode Zen `/models` | Text input and output prices are both `0`, and chat completions are supported | `openai/<id>`, with `api_base` on the deployment | Disabled |
| `nvidia` | NVIDIA NIM `/models`, with modality and context from models.dev | Every model is available on the developer program | `nvidia_nim/<id>` | Disabled |
| `gemini` | LiteLLM model list | Models available on the free tier (others are caught by the health check) | `gemini/<id>` | Disabled |
| `mistral` | LiteLLM model list | Every model is available on the free (Experiment) tier | `mistral/<id>` | Disabled |
| `cloudflare` | LiteLLM model list (`@cf/` paths only) | Every model is available within the daily free allowance | `cloudflare/<id>` | Disabled |

The **LiteLLM model list** is LiteLLM's public [`model_prices_and_context_window.json`](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json). The `/models` endpoints of Groq, Gemini, Mistral and Cloudflare all require a key, so this list is used instead: it takes that provider's prefixed models whose deprecation date hasn't passed. It updates a bit later than the providers themselves; models that have been retired are caught by the health check. The providers share one copy, cached for 5 minutes by default (`COST_MAP_CACHE_SECONDS`).

## Where modality data comes from

| Provider | Source |
| :--- | :--- |
| OpenRouter | `architecture.input_modalities` / `output_modalities` |
| OpenCode Zen | The MIME types each model supports (image, audio, video, PDF) |
| NVIDIA NIM | models.dev; models not found there are treated as `text->text` |
| Groq, Gemini, Mistral, Cloudflare | `mode`, `supports_vision` and similar fields in the LiteLLM model list |

## Default `exclude_pattern`

These exclude duplicate aliases and special-purpose models. You can change them in the Admin UI.

| Provider | Default | What it excludes |
| :--- | :--- | :--- |
| `openrouter` | `^openrouter/free$` | `openrouter/free` routes each request to a random free model, so its capabilities aren't stable |
| `groq` | `whisper\|tts\|guard\|orpheus` | Speech and safety models |
| `nvidia` | `embed\|guard\|nemoguard\|clip\|retriever\|rerank\|…` | Embedding, safety, detection and other non-chat models (the list has no modality data, so names are the only signal) |
| `gemini` | `deep-research\|robotics\|tts\|learnlm\|…` | Research agents, robotics, TTS, experimental versions |
| `mistral` | `-\d{4}$\|fim\|vibe-cli\|labs-\|mamba` | Dated versions (aliases like `-latest` are kept), FIM completion, CLI-only models |
| `cloudflare` | `lora\|guard\|llama-2-\|fp16\|int8` | LoRA base models, safety models, older quantized models |

## LiteLLM named credentials

Create a named credential for each provider on the **Credentials** page of the LiteLLM UI, and put its name in PocketBase's `providers.litellm_credential`.

- **Cloudflare**: the credential needs `api_base: https://api.cloudflare.com/client/v4/accounts/<account ID>/ai/run/`.
- **OpenCode Zen**: the credential only needs the key. LiteLLM does not apply a credential's `api_base` to `openai/` models (requests would go to OpenAI itself), so the sync service writes `api_base` on the deployment instead (default `https://opencode.ai/inference/openai/v1`, configurable with `OPENCODE_API_BASE`).

## Provider caveats

- **OpenRouter**: free models allow about 50 requests per day (1,000 after a $10 top-up), and LiteLLM's health checks count toward that. discover uses no quota and can run often; don't run apply too frequently.
- **OpenCode Zen**: the free models are mainly for OpenCode's own tools. Calling them through the API quickly returns "Free usage limit reached… subscribe to OpenCode Go", which is treated as a rate limit and retried on every apply. In testing they couldn't be used reliably, so keep this provider disabled.
- **NVIDIA NIM**: the list includes every public model, but not all of them are enabled for your account; those return 404 and become unhealthy. Some models respond slowly, so health checks may time out; timeouts are treated as temporary errors and retried.
- **Gemini**: some Pro models aren't on the free tier and return 429 (no quota), so they're retried on every apply. If you're sure you can't use them, set them to `blocked`.
- **Mistral**: the free tier doesn't include every model; excluded ones return `tier_not_allowed` and become unhealthy.
- **Cloudflare**: deprecated models, models that require accepting license terms first, and models outside the free plan become unhealthy.

See [Troubleshooting](troubleshooting.md#a-model-stays-unhealthy) for how to handle more error messages.
