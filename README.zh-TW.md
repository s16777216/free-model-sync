# free-model-sync

[![CI](https://github.com/s16777216/free-model-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/s16777216/free-model-sync/actions/workflows/ci.yml)

[English](README.md) | **繁體中文**

找出各家供應商目前的免費 LLM 模型，做過健康檢查後同步進 LiteLLM Proxy。不再免費或壞掉的模型會自動移除。

- **不需要供應商金鑰**：模型引用 LiteLLM 裡的具名憑證（Credentials），健康檢查也請 LiteLLM 用它的憑證執行。這個服務只需要 LiteLLM 的 master key。
- **兩個獨立的工作**：「取得模型清單（discover）」和「更新 LiteLLM（apply）」可以分開執行，也可以一起跑（run）。
- **只動自己建立的模型**：手動加在 LiteLLM 的模型不會被碰到。
- **6 家供應商**：OpenRouter、Groq（預設啟用），NVIDIA NIM、Google AI Studio、Mistral、Cloudflare Workers AI（預設停用）。
- **LiteLLM plugin**（選用）：在 LiteLLM Admin UI 的側邊欄看同步狀態、觸發 sync、設定自動同步、啟用或停用供應商、選擇具名憑證。
- **自動同步**（預設關閉）：依 cron 排程執行完整同步，可以在 plugin 頁面或 PocketBase Admin UI 設定。

![LiteLLM Admin UI 裡的 plugin 頁面：各供應商的狀態、具名憑證與模型數量](docs/images/plugin-providers.png)

<details>
<summary>模型分頁（深色模式）</summary>

![深色模式的模型分頁：搜尋、供應商與狀態篩選，以及每個模型的狀態、類型與最近的錯誤](docs/images/plugin-models-dark.png)

</details>

<sub>截圖使用範例資料，介面語言為英文（瀏覽器語言是中文時會自動切換成正體中文）。</sub>

以 [pocketbase-hono](https://github.com/s16777216/pocketbase-hono) 範本為基礎：PocketBase 負責 Admin UI 和狀態儲存，Hono 負責同步邏輯。

## 快速啟動

### 1. LiteLLM 端設定

- 開啟資料庫模式（`store_model_in_db: true`，或環境變數 `STORE_MODEL_IN_DB=True`），同步服務才能透過 API 增刪模型。
- 在 LiteLLM UI 的 **Credentials** 頁面建立各家的具名憑證。Cloudflare 的憑證要帶 `api_base`，見[供應商](docs/zh-TW/providers.md#litellm-具名憑證)。

### 2. 設定環境變數並啟動

```bash
cp .env.example .env   # 填入 INTERNAL_SECRET、superuser 帳密、LITELLM_URL、LITELLM_MASTER_KEY
docker compose up -d --build
```

### 3. 設定供應商

打開 PocketBase Admin UI：`http://localhost:<PB_PORT>/_/`（`.env.example` 預設 8091），用 `PB_SUPERUSER_EMAIL` 登入。

到 `providers` 表：

- `litellm_credential` 填成第 1 步在 LiteLLM 建立的憑證名稱（要完全一致）。
- 想用的供應商把 `enabled` 打開。

### 4. 第一次同步

先用 superuser 登入取得 token：

```bash
curl -X POST http://localhost:8091/api/collections/_superusers/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"admin@example.com","password":"..."}'
```

```bash
# 1. 取得模型清單（只寫 PocketBase），到 Admin UI 的 models 看結果、視需要封鎖
curl -X POST http://localhost:8091/api/sync/discover -H "Authorization: <token>"

# 2. 試跑：看 sync_runs 裡 apply 的候選
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{"dryRun": true}'

# 3. 正式更新 LiteLLM
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# 之後：discover + apply 一起跑（或在 plugin 頁面開啟自動同步）
curl -X POST http://localhost:8091/api/sync/run -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'
```

工作在背景執行，結果寫在 `sync_runs`，也可以用 `GET /api/sync/status` 查看。設定好 [LiteLLM plugin](docs/zh-TW/litellm-plugin.md) 之後，這些都能在 LiteLLM 的頁面上操作。

### 5. 在 LiteLLM 使用

同步進去的模型用短名稱，例如 OpenRouter 的 `google/gemma-4-31b-it:free` 在 LiteLLM 叫 `gemma-4-31b-it`。不同供應商的同一個模型、或和你手動加的模型同名時，會合併成同一組輪流使用，等於多了免費備援。命名與合併規則見[同步規則](docs/zh-TW/sync-rules.md#litellm-裡的模型名稱)。

> 注意 OpenRouter 的免費額度：每天約 50 次請求，健康檢查也算在內。discover 不吃額度，可以常跑；apply 不要太頻繁。

## 文件

| 文件 | 內容 |
| :--- | :--- |
| [架構](docs/zh-TW/architecture.md) | 架構圖、設計原則、PocketBase collections |
| [API](docs/zh-TW/api.md) | `/api/sync/*` 的用法與回應 |
| [同步規則](docs/zh-TW/sync-rules.md) | discover、apply 怎麼決定增刪，凍結、暫時性錯誤、模型名稱、模型類型白名單 |
| [供應商](docs/zh-TW/providers.md) | 各家判斷免費的方式、預設過濾規則、具名憑證、注意事項 |
| [LiteLLM plugin](docs/zh-TW/litellm-plugin.md) | 在 LiteLLM Admin UI 看狀態、觸發 sync 的設定方式 |
| [設定](docs/zh-TW/configuration.md) | 所有環境變數 |
| [疑難排解](docs/zh-TW/troubleshooting.md) | 常見錯誤與處理方式 |
| [開發](docs/zh-TW/development.md) | 本機開發、測試、新增供應商、目錄結構 |

## 參與貢獻

見 [CONTRIBUTING.zh-TW.md](CONTRIBUTING.zh-TW.md)。安全性漏洞請依 [SECURITY.zh-TW.md](SECURITY.zh-TW.md) 私下回報。
