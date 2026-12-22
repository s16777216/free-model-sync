# 供應商

[English](../providers.md) | **繁體中文**

## 判斷免費的方式

| 供應商（`providers.name`） | 清單來源（都不需要金鑰） | 怎麼算免費 | LiteLLM model | 預設 |
| :--- | :--- | :--- | :--- | :--- |
| `openrouter` | OpenRouter `/models` | `pricing.prompt` 與 `pricing.completion` 都剛好是 `0` | `openrouter/<id>` | 啟用 |
| `groq` | LiteLLM 模型清單 | 免費方案可用所有模型 | `groq/<id>` | 啟用 |
| `opencode` | OpenCode Zen `/models` | 文字輸入與輸出價格都是 `0`，且支援 chat completions | `openai/<id>`，deployment 帶 `api_base` | 停用 |
| `nvidia` | NVIDIA NIM `/models`，類型與 context 由 models.dev 補 | 開發者方案可用所有模型 | `nvidia_nim/<id>` | 停用 |
| `gemini` | LiteLLM 模型清單 | 免費方案可用的模型（不在免費方案內的會被健康檢查擋掉） | `gemini/<id>` | 停用 |
| `mistral` | LiteLLM 模型清單 | 免費（Experiment）方案可用所有模型 | `mistral/<id>` | 停用 |
| `cloudflare` | LiteLLM 模型清單（只取 `@cf/` 路徑） | 每日免費額度內可用所有模型 | `cloudflare/<id>` | 停用 |

**LiteLLM 模型清單**是 LiteLLM 公開維護的 [`model_prices_and_context_window.json`](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)。Groq、Gemini、Mistral、Cloudflare 的 `/models` 都需要金鑰，所以改讀這份清單，取出該供應商、有前綴且未過棄用日期的模型。它比官方慢一點才更新，已下架的模型會被健康檢查擋掉。多家共用同一份，預設快取 5 分鐘（`COST_MAP_CACHE_SECONDS`）。

## 模型類型的來源

| 供應商 | 來源 |
| :--- | :--- |
| OpenRouter | `architecture.input_modalities` / `output_modalities` |
| OpenCode Zen | 模型支援的 MIME 類型（image、audio、video、PDF） |
| NVIDIA NIM | models.dev；查不到的當成 `text->text` |
| Groq、Gemini、Mistral、Cloudflare | LiteLLM 模型清單的 `mode` 與 `supports_vision` 等欄位 |

## 預設的 `exclude_pattern`

排除別名重複與特殊用途的模型。可在 Admin UI 修改。

| 供應商 | 預設 | 排除什麼 |
| :--- | :--- | :--- |
| `openrouter` | `^openrouter/free$` | `openrouter/free` 會把每次請求隨機轉給某個免費模型，能力不固定 |
| `groq` | `whisper\|tts\|guard\|orpheus` | 語音、安全防護模型 |
| `nvidia` | `embed\|guard\|nemoguard\|clip\|retriever\|rerank\|…` | embedding、安全防護、偵測等非聊天模型（清單沒有類型資料，只能靠名稱排除） |
| `gemini` | `deep-research\|robotics\|tts\|learnlm\|…` | 研究代理、機器人、TTS、實驗版 |
| `mistral` | `-\d{4}$\|fim\|vibe-cli\|labs-\|mamba` | 帶日期的版本（保留 `-latest` 等別名）、FIM 補全、CLI 專用 |
| `cloudflare` | `lora\|guard\|llama-2-\|fp16\|int8` | LoRA 基底、安全防護、舊版量化模型 |

## LiteLLM 具名憑證

每家要在 LiteLLM UI 的 **Credentials** 頁面建立具名憑證，名稱填進 PocketBase 的 `providers.litellm_credential`。

- **Cloudflare**：憑證要帶 `api_base: https://api.cloudflare.com/client/v4/accounts/<帳號 ID>/ai/run/`。
- **OpenCode Zen**：憑證只需要金鑰。LiteLLM 不會把憑證裡的 `api_base` 套用到 `openai/` 模型（請求會送到 OpenAI 官方），所以同步服務直接在 deployment 上寫 `api_base`（預設 `https://opencode.ai/inference/openai/v1`，可用 `OPENCODE_API_BASE` 修改）。

## 各家注意事項

- **OpenRouter**：免費模型每天約 50 次請求（儲值滿 10 美元後提高到 1,000 次），LiteLLM 做的健康檢查也算在內。discover 不吃額度，可以常跑；apply 不要太頻繁。
- **OpenCode Zen**：免費模型主要給 OpenCode 自己的工具使用。透過 API 呼叫很快會回「Free usage limit reached… subscribe to OpenCode Go」，被當成限流而每次 apply 都重試。實測無法穩定使用，建議保持停用。
- **NVIDIA NIM**：清單是所有公開模型，但不是每個模型都對你的帳號開放；沒開放的會回 404 而成為 unhealthy。部分模型回應很慢，健康檢查可能逾時，會被當成暫時性錯誤而重試。
- **Gemini**：部分 Pro 模型不在免費方案內，會回 429（沒有配額），每次 apply 都會重試。確定用不了就設成 `blocked`。
- **Mistral**：免費方案不包含所有模型，不包含的會回 `tier_not_allowed` 而成為 unhealthy。
- **Cloudflare**：已棄用、需要先同意授權條款，或不在免費方案內的模型會成為 unhealthy。

更多錯誤訊息的處理方式見[疑難排解](troubleshooting.md#模型一直是-unhealthy)。
