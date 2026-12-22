# free-model-sync

找出各家供應商目前的免費 LLM 模型，做過健康檢查後同步進 LiteLLM Proxy。不再免費或壞掉的模型會自動移除。

- **不需要供應商金鑰**：模型引用 LiteLLM 裡的具名憑證（Credentials），健康檢查也請 LiteLLM 用它的憑證執行。這個服務只需要 LiteLLM 的 master key。
- **兩個獨立的工作**：「取得模型清單（discover）」和「更新 LiteLLM（apply）」可以分開呼叫，也可以一起跑。
- **POC 階段沒有排程**，一律透過 API 手動觸發。

以 [pocketbase-hono](https://github.com/s16777216/pocketbase-hono) 範本為基礎：PocketBase 負責 Admin UI 和狀態儲存，Hono 負責同步邏輯。

## 架構

```mermaid
flowchart LR
    ADMIN["管理者"]

    subgraph PB["PocketBase（PB_PORT）"]
        API["pb_hooks/sync.pb.js<br/>/api/sync/*（superuser）"]
        DB["providers / models / sync_runs"]
    end

    subgraph HONO["Hono（內網 :3000）"]
        DISC["DiscoveryService<br/>取得模型清單"]
        APPLY["ApplyService<br/>試探加入 → 健康檢查 → 比對增刪"]
    end

    LIST["公開模型清單<br/>OpenRouter、OpenCode Zen、NVIDIA NIM、models.dev<br/>LiteLLM 模型清單（Groq、Gemini、Mistral、Cloudflare）"]
    LLM["LiteLLM Proxy<br/>/model/* /credentials /health"]

    ADMIN -->|"Admin UI：調整設定、釘選/封鎖"| DB
    ADMIN -->|"discover / apply / run"| API
    API -->|"X-Webhook-Secret"| HONO
    DISC -->|"不需金鑰"| LIST
    DISC -->|"寫入 listed、last_seen"| DB
    APPLY -->|"讀取候選、寫入健康狀態"| DB
    APPLY -->|"master key"| LLM
```

PocketBase 是「應該有哪些模型」的唯一依據：discover 負責寫入清單結果，apply 只負責讓 LiteLLM 和 PocketBase 一致。

## API

都需要 superuser token（`Authorization: <token>`）。工作在背景執行，API 會立刻回 `202`；已經有工作在跑時回 `409`（discover 和 apply 不會同時執行）。結果寫在 `sync_runs`。

| API | 說明 |
| :--- | :--- |
| `POST /api/sync/discover` | 取得模型清單，只更新 PocketBase，不碰 LiteLLM，也不吃免費額度 |
| `POST /api/sync/apply` `{"dryRun": false}` | 依 PocketBase 的狀態更新 LiteLLM |
| `POST /api/sync/run` `{"dryRun": false}` | 依序執行 discover 與 apply（`dryRun` 只影響 apply） |
| `GET /api/sync/status` | 目前在跑的工作，以及 discover、apply 各自最近一次的報告 |

`dryRun: true` 時，apply 不改動 LiteLLM、不寫入 `models`，也不做健康檢查（健康檢查要先加入 LiteLLM 才能做），新增清單只是候選。

## LiteLLM plugin

選用功能：在 LiteLLM Admin UI 的側邊欄多一個「Free Model Sync」頁面，可以看供應商、模型狀態和最近的工作紀錄，並觸發 discover、試跑、apply 與 run。需要 LiteLLM v1.89.3 以後的版本（[LiteLLM Plugins](https://docs.litellm.ai/docs/proxy/plugins)）。

**運作方式**

1. LiteLLM UI 用 iframe 直接載入 plugin 的網址，所以這個網址必須**讓瀏覽器連得到**（例如 `http://localhost:3100`），不是容器之間的內網位址。
2. LiteLLM UI 向 LiteLLM 取得 30 秒有效的 session claim，用 postMessage 傳進 iframe。claim 用 `HMAC-SHA256(LITELLM_SALT_KEY, plugin 名稱)` 推導出的 Fernet 金鑰加密，只帶使用者 id 和角色，不帶 LiteLLM 金鑰。
3. 頁面把 claim 交給 `POST /api/plugin-auth`，驗證通過、角色是 `proxy_admin`（`PLUGIN_ALLOWED_ROLES`）才發本服務的工作階段 token（預設 8 小時），之後用它呼叫 `/api/overview` 與 `/api/sync/*`。

plugin 和內部 API 分開監聽：內部 API（`:3000`）仍然只給 PocketBase 呼叫；plugin（`:3100`）對瀏覽器開放，所有 API 都要工作階段 token。

**設定步驟**

1. LiteLLM 要設定 `LITELLM_SALT_KEY`（沒設時 LiteLLM 無法發 claim）。
2. 在 LiteLLM 的容器裡算出 plugin 金鑰，貼到 free-model-sync 的 `.env` 的 `PLUGIN_AUTH_KEY`。plugin 名稱要和 `PLUGIN_NAME` 相同：
   ```bash
   docker exec <litellm 容器> python -c "import os,hmac,hashlib,base64; print(base64.urlsafe_b64encode(hmac.new(os.environ['LITELLM_SALT_KEY'].encode(), b'free-model-sync', hashlib.sha256).digest()).decode())"
   ```
   這個金鑰只能解開給這個 plugin 的 claim，推不回 `LITELLM_SALT_KEY`。
3. `.env` 的 `PLUGIN_ALLOWED_ORIGINS` 填 LiteLLM Admin UI 的 origin（例如 `http://localhost:4000`），只允許它嵌入頁面。
4. 重建並啟動 hono：`docker compose up -d --build hono`。
5. 在 LiteLLM 註冊 plugin（`config.yaml`，或 Admin Settings > Plugins）：
   ```yaml
   general_settings:
     plugins:
       - name: free-model-sync          # 與 PLUGIN_NAME 相同
         display_name: Free Model Sync
         url: http://localhost:3100     # 瀏覽器連得到的網址
   ```
   LiteLLM 的 `plugin_key` **留空**。它只在 LiteLLM 透過 `/plugin-proxy/<name>/*` 轉發時使用，這個 plugin 用不到；它和 `PLUGIN_AUTH_KEY` 不是同一把金鑰，`PLUGIN_AUTH_KEY` 不能自己取，一定要依步驟 2 算出來。

| plugin 路由 | 驗證 | 說明 |
| :--- | :--- | :--- |
| `GET /` | 不需要 | 頁面本身（未登入時不會顯示任何資料） |
| `GET /api/plugin-manifest` | 不需要 | 名稱、版本與側邊欄項目 |
| `POST /api/plugin-auth` | session claim | 換發工作階段 token |
| `GET /api/overview` | 工作階段 token | 供應商、模型與最近 10 筆工作紀錄 |
| `POST /api/sync/discover`、`/api/sync/apply`、`/api/sync/run` | 工作階段 token | 觸發工作，參數同上面的 API |

## 同步規則

**discover**

| 情況 | 處理 |
| :--- | :--- |
| 新出現在清單上 | 建立 `models` 紀錄（`listed = true`、`status = discovered`），記在 `sync_runs.newly_listed` |
| 從清單消失，或被 `exclude_pattern`、模型類型白名單排除 | `listed = false`，記在 `sync_runs.delisted` |
| 模型類型不在白名單 | 不收錄；在 `sync_runs.providers.<供應商>.skippedByModality` 依類型統計略過的數量 |
| 清單 API 失敗 | 寫入 `providers.last_discovery_error`，保留上次成功的時間，不改動任何模型 |

**apply**

| 情況 | 處理 |
| :--- | :--- |
| 候選模型（`listed` 或 `pinned`，且沒有 `blocked`）第一次出現 | 先「試探加入」LiteLLM（只用主要名稱，不加入 model group），再呼叫 LiteLLM 的 `/health?model_id=`；沒通過就撤回，記在 `sync_runs.rejected` |
| 不再是候選（`listed = false` 或被封鎖） | **立即**移除，避免被收費 |
| 已上線模型健康檢查失敗 | 下次 apply 立即複查，連續失敗達 `HEALTHCHECK_FAIL_THRESHOLD` 次才移除 |
| 健康檢查沒通過的模型（unhealthy） | 等 `HEALTHCHECK_INTERVAL_HOURS` 後才重試，避免反覆加入又撤回 |
| 健康檢查遇到暫時性錯誤（限流 429、過載 503、逾時） | 狀態不變，下次再試 |
| LiteLLM 連不上 | 整次中止，不改動任何狀態 |
| 停用供應商 | 移除它所有的模型 |

**供應商凍結**：遇到下列情況時，apply 不增刪這家的模型，只在報告記錄原因：

- LiteLLM 找不到它的具名憑證
- （auto 模式）還沒 discover 過、最近一次 discover 失敗，或清單超過 `DISCOVERY_MAX_AGE_HOURS` 沒更新

> **注意**：模型變成付費後，要等下一次 **discover + apply** 才會從 LiteLLM 移除。POC 沒有排程，請記得定期呼叫 `run`。

**只動自己建立的模型**：寫進 LiteLLM 的每個 deployment 都會在 `model_info` 帶上 `managed_by: free-model-sync`。同步時只增刪有這個標記的，你手動加的模型不會被碰到。

**模型類型白名單**

每家供應商的 `allowed_modalities` 設定要收錄哪些模型類型，預設是 `["text->text", "text+image->text"]`。類型格式是「輸入以 `+` 連接，`->` 之後是輸出」，順序與大小寫不影響。discover 會把每個模型的類型記在 `models.modality`。

比對規則是「支援即可」：**模型的輸出必須和白名單項目完全相同，輸入只要包含白名單項目的所有輸入**。

| 模型類型 | 預設白名單 | 說明 |
| :--- | :--- | :--- |
| `text->text` | ✅ | |
| `text+image->text` | ✅ | |
| `text+image+video->text`（例如 Gemma 4） | ✅ | 多支援影片不影響 |
| `text+audio->text+audio`（例如 Lyria） | ❌ | 多輸出音訊 |
| `audio->text`（語音轉文字）、`text->audio`（TTS） | ❌ | |

- 因為 `text->text` 已經涵蓋所有「能接受文字、只輸出文字」的模型（包括看圖模型），想只收能看圖的模型時，白名單只留 `["text+image->text"]`。
- 白名單含 `"*"` 時不過濾類型；空值時用預設值；格式錯誤時該供應商的 discover 會失敗並記錄錯誤。
- 類型來源：OpenRouter 用 `architecture.input_modalities` / `output_modalities`；Groq 由 LiteLLM 模型清單的 `mode` 與 `supports_vision` 等欄位換算。

**判斷免費的方式**

| 供應商（`providers.name`） | 清單來源（都不需要金鑰） | 怎麼算免費 | LiteLLM model | 預設 |
| :--- | :--- | :--- | :--- | :--- |
| `openrouter` | OpenRouter `/models` | `pricing.prompt` 與 `pricing.completion` 都剛好是 `0` | `openrouter/<id>` | 啟用 |
| `groq` | LiteLLM 模型清單 | 免費方案可用所有模型 | `groq/<id>` | 啟用 |
| `opencode` | OpenCode Zen `/models` | 文字輸入與輸出價格都是 `0`，且支援 chat completions | `openai/<id>`，deployment 帶 `api_base` | 停用 |
| `nvidia` | NVIDIA NIM `/models`，類型與 context 由 models.dev 補 | 開發者方案可用所有模型 | `nvidia_nim/<id>` | 停用 |
| `gemini` | LiteLLM 模型清單 | 免費方案可用的模型（不在免費方案內的會被健康檢查擋掉） | `gemini/<id>` | 停用 |
| `mistral` | LiteLLM 模型清單 | 免費（Experiment）方案可用所有模型 | `mistral/<id>` | 停用 |
| `cloudflare` | LiteLLM 模型清單（只取 `@cf/` 路徑） | 每日免費額度內可用所有模型 | `cloudflare/<id>`（帳號網址放在憑證的 `api_base`） | 停用 |

- **LiteLLM 模型清單**是 LiteLLM 公開維護的 [`model_prices_and_context_window.json`](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)。這幾家的 `/models` 都需要金鑰，所以改讀這份清單，取出該供應商、有前綴且未過棄用日期的模型。它比官方慢一點才更新，已下架的模型會被健康檢查擋掉。多家共用同一份，預設快取 5 分鐘（`COST_MAP_CACHE_SECONDS`）。
- **OpenCode Zen** 的免費模型主要給 OpenCode 自己的工具使用；透過 API 呼叫很快會回「Free usage limit reached… subscribe to OpenCode Go」，被當成限流而每次 apply 都重試。實測無法穩定使用，建議保持停用。
- **OpenRouter** 預設的 `exclude_pattern` 是 `^openrouter/free$`：`openrouter/free` 會把每次請求隨機轉給某個免費模型，能力不固定，預設不加入。想加入的話，把它從 `exclude_pattern` 拿掉。
- **NVIDIA** 的清單只有 id；models.dev 查不到的模型當成 `text->text`，embedding、安全防護這類非聊天模型靠預設的 `exclude_pattern` 排除。
- **新增的 5 家預設停用**，也各有預設的 `exclude_pattern`，排除別名重複與特殊用途的模型（例如 Mistral 帶日期的版本、Gemini 的 TTS 與研究代理）。啟用前先在 LiteLLM 建好具名憑證，並確認 `litellm_credential` 名稱一致。
- **暫時性錯誤**：限流（429）、配額、服務過載（503、high demand）與逾時都算暫時性錯誤，狀態維持不變、下次 apply 再試。免費方案沒有配額的模型（例如部分 Gemini Pro）通常回 429，會每次 apply 都再試一次；確定用不了的話，在 Admin UI 設成 `blocked`。

## PocketBase collections

所有 API Rules 都是 `null`，只有 superuser 能讀寫。

**`providers`**：供應商設定（migration 已預先建好 openrouter 和 groq）

| 欄位 | 說明 |
| :--- | :--- |
| `enabled` | 是否同步這家 |
| `mode` | `auto`：從清單探索；`manual`：只同步 `models` 裡 `pinned` 的模型 |
| `include_pattern` / `exclude_pattern` | 不分大小寫的正規表示式，過濾模型 id |
| `allowed_modalities` | 模型類型白名單（JSON 字串陣列），見上方說明 |
| `healthcheck` | 關閉時，候選模型直接加入 |
| `litellm_credential` | LiteLLM 具名憑證名稱（預設 `openrouter`、`groq`），要和 LiteLLM Credentials 頁面上的名稱一致 |
| `last_discovered_at` / `last_discovery_error` | discover 寫入，apply 據此判斷清單是否可信 |

**`models`**：每個模型的追蹤狀態。欄位分屬不同工作，不會互相覆寫：

| 欄位 | 由誰寫入 | 說明 |
| :--- | :--- | :--- |
| `listed`、`modality`、`last_seen`、`context_length` | discover | 是否在免費清單上（且符合過濾規則）、模型類型 |
| `status`、`fail_count`、`last_checked`、`last_error` | apply | `discovered` / `active` / `unhealthy` / `removed` |
| `pinned`、`blocked` | 人（Admin UI） | 手動釘選（不在清單上也同步）／手動封鎖（永遠不同步） |

**`sync_runs`**：每個工作一筆。`kind` 是 `discover` 或 `apply`；discover 記錄 `newly_listed`、`delisted`，apply 記錄 `added`、`removed`、`rejected`；兩者都有各供應商摘要與 `errors`。

## 快速啟動

### 1. LiteLLM 端設定

- 開啟資料庫模式（`store_model_in_db: true`，或環境變數 `STORE_MODEL_IN_DB=True`），同步服務才能透過 API 增刪模型。
- 在 LiteLLM UI 的 **Credentials** 頁面建立各家的具名憑證。名稱預設和 `providers.name` 相同（`openrouter`、`groq`、`opencode`…）；如果你用了別的名稱，到 PocketBase Admin UI 修改 `providers.litellm_credential`。
  - Cloudflare 的憑證要帶 `api_base: https://api.cloudflare.com/client/v4/accounts/<帳號 ID>/ai/run/`。
  - OpenCode Zen 的憑證只需要金鑰：LiteLLM 不會把憑證裡的 `api_base` 套用到 `openai/` 模型（請求會送到 OpenAI 官方），所以同步服務直接在 deployment 上寫 `api_base`（預設 `https://opencode.ai/inference/openai/v1`，可用 `OPENCODE_API_BASE` 修改）。

### 2. 設定環境變數並啟動

```bash
cp .env.example .env   # 填入 INTERNAL_SECRET、superuser 帳密、LiteLLM master key
docker compose up -d --build
```

- Admin UI：`http://localhost:<PB_PORT>/_/`（`.env.example` 預設 8091），用 `PB_SUPERUSER_EMAIL` 登入
- `docker-compose.yml` 用具名 volume 存 `pb_data`；`pb_hooks`、`pb_migrations` 在建置時 COPY 進 image，修改後要 `--build`

### 3. 呼叫 API

先用 superuser 登入取得 token：

```bash
curl -X POST http://localhost:8091/api/collections/_superusers/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"admin@example.com","password":"..."}'
```

建議第一次這樣跑：

```bash
# 1. 取得模型清單（只寫 PocketBase），到 Admin UI 的 models 看結果、視需要封鎖
curl -X POST http://localhost:8091/api/sync/discover -H "Authorization: <token>"

# 2. 試跑：看 sync_runs 裡 apply 的候選
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{"dryRun": true}'

# 3. 正式更新 LiteLLM
curl -X POST http://localhost:8091/api/sync/apply -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# 之後定期：discover + apply 一起跑
curl -X POST http://localhost:8091/api/sync/run -H "Authorization: <token>" \
  -H 'Content-Type: application/json' -d '{}'

# 查看狀態與最近一次報告
curl http://localhost:8091/api/sync/status -H "Authorization: <token>"
```

### 4. 在 LiteLLM 使用

模型在 LiteLLM 的名稱（`model_name`）是「`SYNC_MODEL_PREFIX` + 短名稱」。短名稱只留模型 id 的最後一段，並去掉 OpenRouter 的 `:free` 後綴與 `~` 開頭：

| 供應商模型 id | LiteLLM 名稱（前綴空白時） |
| :--- | :--- |
| `google/gemma-4-31b-it:free` | `gemma-4-31b-it` |
| `~z-ai/glm-latest:free` | `glm-latest` |
| `openai/gpt-oss-120b`（Groq） | `gpt-oss-120b` |

**同名會合併成同一組**：不同供應商的同一個模型，或和你手動加的模型同名時，LiteLLM 會把這些 deployment 當成同一組、輪流分配請求，等於自動多了免費的備援。同步只會新增與刪除自己的 deployment（`model_info.managed_by = free-model-sync`），永遠不會動到手動加的同名模型。不想合併時，設定 `SYNC_MODEL_PREFIX`（例如 `free/` → `free/gemma-4-31b-it`）。

設定 `SYNC_GROUP_NAME=free-chat` 後，通過健康檢查的免費模型也會加入 `free-chat` 這個 model group。用戶端只要呼叫 `free-chat`，LiteLLM 就會在所有免費模型間做負載平衡；其中一家額度用完時，會由其他家接手。

## 環境變數

| 變數 | 預設 | 說明 |
| :--- | :--- | :--- |
| `INTERNAL_SECRET` | （必填） | PocketBase 與 Hono 共用的密鑰 |
| `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD` | （必填） | Admin UI 登入，以及 Hono 寫入 PocketBase |
| `LITELLM_URL` / `LITELLM_MASTER_KEY` | （必填） | LiteLLM Proxy 位址與 master key |
| `PB_PORT` | `8090` | PocketBase 對外的宿主機連接埠 |
| `SYNC_MODEL_PREFIX` | （空） | LiteLLM `model_name` 前綴，接在短名稱前面 |
| `SYNC_GROUP_NAME` | （空） | 額外加入的 model group 名稱 |
| `HEALTHCHECK_INTERVAL_HOURS` | `24` | 已上線、unhealthy 的模型多久重新檢查一次 |
| `HEALTHCHECK_FAIL_THRESHOLD` | `2` | 已上線模型連續失敗幾次才移除 |
| `DISCOVERY_MAX_AGE_HOURS` | `24` | apply 時，清單超過幾小時沒更新就凍結該供應商 |
| `PLUGIN_AUTH_KEY` | （空） | LiteLLM plugin 金鑰；留空時不啟動 plugin |
| `PLUGIN_NAME` / `PLUGIN_DISPLAY_NAME` | `free-model-sync` / `Free Model Sync` | plugin 名稱（與 LiteLLM 註冊的相同）與頁面標題 |
| `PLUGIN_ALLOWED_ORIGINS` | （空，不限制） | 允許嵌入 plugin 頁面的 LiteLLM UI origin，逗號分隔 |
| `PLUGIN_ALLOWED_ROLES` | `proxy_admin` | 可以使用 plugin 的 LiteLLM 角色，逗號分隔 |
| `PLUGIN_SESSION_HOURS` | `8` | 工作階段 token 的有效時數 |
| `PLUGIN_PORT` | `3100` | plugin 頁面對宿主機開放的連接埠 |
| `MODEL_COST_MAP_URL` | LiteLLM GitHub 上的 json | LiteLLM 模型清單來源（Groq、Gemini、Mistral、Cloudflare），可改成鏡像 |
| `COST_MAP_CACHE_SECONDS` | `300` | LiteLLM 模型清單的快取秒數 |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter 清單來源 |
| `OPENCODE_ZEN_BASE_URL` | `https://opencode.ai/zen/v1` | OpenCode Zen 清單來源 |
| `OPENCODE_API_BASE` | `https://opencode.ai/inference/openai/v1` | OpenCode Zen 模型的 `api_base`（寫在 deployment 上） |
| `NVIDIA_NIM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | NVIDIA NIM 清單來源 |
| `MODELS_DEV_URL` | `https://models.dev/api.json` | NVIDIA 模型類型的補充資料 |

> **注意 OpenRouter 的免費額度**：免費模型每天約 50 次請求（儲值滿 10 美元後提高到 1,000 次），LiteLLM 做的健康檢查也算在內。discover 不吃額度，可以常跑；apply 不要太頻繁。

## 新增供應商

1. 在 `src/clients/` 實作 `ProviderAdapter`（`listFreeModels`、`toLitellmModel`）。最好找不需要金鑰的清單來源；健康檢查一律由 LiteLLM 處理。
2. 在 `src/container.ts` 的 `createAdapters()` 註冊。
3. 新增一個 migration：把名稱加進 `providers.name` 和 `models.provider` 的 select 選項，並建立預設的 providers 紀錄（含 `litellm_credential`）。
4. 在 LiteLLM 建立同名的具名憑證。

## 開發與測試

```bash
npm install
npm run typecheck
npm test          # 單元測試與路由測試
npm run dev
```

E2E 測試會啟動真的 PocketBase，加上一個模擬 OpenRouter、LiteLLM 公開模型清單和 LiteLLM 管理 API 的假伺服器，不會呼叫任何外部服務。PocketBase 版本要和 `pocketbase/Dockerfile` 一致（`0.40.6`）：

```powershell
$env:PB_BIN="C:\path\to\pocketbase.exe"; npm run test:e2e
```

## 目錄結構

```text
free-model-sync/
├── pocketbase/
│   ├── pb_hooks/
│   │   ├── sync.pb.js                # /api/sync/*（superuser 專用）
│   │   └── hono.js                   # 共用的轉發函式（handler 內 require）
│   └── pb_migrations/                # collections、預設供應商與後續欄位變更
├── src/
│   ├── app.ts                        # /discover、/apply、/run、/status
│   ├── plugin/                       # LiteLLM plugin：頁面、claim 驗證（Fernet）、工作階段
│   ├── container.ts                  # 手動 DI 與環境變數
│   ├── domain/                       # 領域物件、模型類型、短名稱規則
│   ├── ports/                        # ProviderAdapter / LitellmAdmin / ModelStore
│   ├── clients/                      # 各供應商 adapter 與 LiteLLM 管理 API client
│   ├── repos/pb-model-store.repo.ts  # PocketBase 實作
│   └── services/
│       ├── discovery.service.ts      # 取得模型清單
│       ├── apply.service.ts          # 更新 LiteLLM
│       ├── sync-jobs.ts              # 背景執行、互斥、寫入 sync_runs
│       ├── status.service.ts         # plugin 頁面用的唯讀狀態彙整
│       └── reconcile.ts              # 純函式：差異比對、過濾、健康狀態轉換
└── test/
    ├── support/                      # E2E 啟動器與假的外部服務
    └── e2e/sync.test.ts
```
