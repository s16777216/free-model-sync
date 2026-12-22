# 設定

[English](../configuration.md) | **繁體中文**

環境變數寫在 `.env`（從 `.env.example` 複製），由 `docker-compose.yml` 傳進容器。

> 改了 `.env` 之後要執行 `docker compose up -d`，compose 才會用新的值重建容器；只重啟容器不會重新讀 `.env`。改了程式碼要加 `--build`。

## 必填

| 變數 | 說明 |
| :--- | :--- |
| `INTERNAL_SECRET` | PocketBase 與 Hono 共用的密鑰 |
| `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD` | Admin UI 登入，以及 Hono 寫入 PocketBase |
| `LITELLM_URL` / `LITELLM_MASTER_KEY` | LiteLLM Proxy 位址與 master key。LiteLLM 跑在宿主機時，容器內用 `http://host.docker.internal:4000` |

## 同步

| 變數 | 預設 | 說明 |
| :--- | :--- | :--- |
| `SYNC_MODEL_PREFIX` | （空） | LiteLLM `model_name` 前綴，接在短名稱前面，見[模型名稱](sync-rules.md#litellm-裡的模型名稱) |
| `SYNC_GROUP_NAME` | （空） | 額外加入的 model group 名稱 |
| `HEALTHCHECK_INTERVAL_HOURS` | `24` | 已上線、unhealthy 的模型多久重新檢查一次 |
| `HEALTHCHECK_FAIL_THRESHOLD` | `2` | 已上線模型連續失敗幾次才移除 |
| `DISCOVERY_MAX_AGE_HOURS` | `24` | apply 時，清單超過幾小時沒更新就凍結該供應商 |

## LiteLLM plugin

| 變數 | 預設 | 說明 |
| :--- | :--- | :--- |
| `PLUGIN_AUTH_KEY` | （空） | `base64url(HMAC-SHA256(LITELLM_SALT_KEY, PLUGIN_NAME))`，算法見 [LiteLLM plugin](litellm-plugin.md#設定步驟)。留空時不啟動 plugin；格式錯誤時只停用 plugin，內部 API 照常運作 |
| `PLUGIN_NAME` | `free-model-sync` | 與 LiteLLM 註冊的 plugin 名稱相同 |
| `PLUGIN_DISPLAY_NAME` | `Free Model Sync` | 頁面標題 |
| `PLUGIN_ALLOWED_ORIGINS` | （空，不限制） | 允許嵌入頁面的 LiteLLM UI origin，逗號分隔 |
| `PLUGIN_ALLOWED_ROLES` | `proxy_admin` | 可以使用 plugin 的 LiteLLM 角色，逗號分隔 |
| `PLUGIN_SESSION_HOURS` | `8` | 工作階段 token 的有效時數 |
| `PLUGIN_PORT` | `3100` | plugin 頁面對宿主機開放的連接埠 |

## 清單來源

一般不需要改，除非要換成鏡像或測試用的假伺服器。

| 變數 | 預設 | 說明 |
| :--- | :--- | :--- |
| `MODEL_COST_MAP_URL` | LiteLLM GitHub 上的 json | LiteLLM 模型清單來源（Groq、Gemini、Mistral、Cloudflare） |
| `COST_MAP_CACHE_SECONDS` | `300` | LiteLLM 模型清單的快取秒數 |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter 清單來源 |
| `OPENCODE_ZEN_BASE_URL` | `https://opencode.ai/zen/v1` | OpenCode Zen 清單來源 |
| `OPENCODE_API_BASE` | `https://opencode.ai/inference/openai/v1` | OpenCode Zen 模型的 `api_base`（寫在 deployment 上） |
| `NVIDIA_NIM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | NVIDIA NIM 清單來源 |
| `MODELS_DEV_URL` | `https://models.dev/api.json` | NVIDIA 模型類型的補充資料 |

## 連接埠與部署

| 變數 | 預設 | 說明 |
| :--- | :--- | :--- |
| `PB_PORT` | `8090` | PocketBase 對外的宿主機連接埠（`.env.example` 是 `8091`） |
| `HONO_PORT` | `3000` | 內部 API 的連接埠，只在 Docker 內網 |

- `docker-compose.yml` 用具名 volume 存 `pb_data`。
- `pb_hooks`、`pb_migrations` 在建置時 COPY 進 PocketBase image，修改後要 `docker compose up -d --build pocketbase`。新的 migration 會在 PocketBase 啟動時自動套用。

## 供應商設定

供應商的啟用、過濾規則、模型類型白名單與具名憑證名稱不在環境變數裡，而是在 PocketBase Admin UI 的 `providers` 表設定，見[架構](architecture.md#providers)。
