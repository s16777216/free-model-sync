# 架構

[English](../architecture.md) | **繁體中文**

以 [pocketbase-hono](https://github.com/s16777216/pocketbase-hono) 範本為基礎：PocketBase 負責 Admin UI 與狀態儲存，Hono 負責同步邏輯。

```mermaid
flowchart LR
    ADMIN["管理者"]

    subgraph PB["PocketBase（PB_PORT）"]
        API["pb_hooks/sync.pb.js<br/>/api/sync/*（superuser）"]
        DB["providers / models / sync_runs"]
    end

    subgraph HONO["Hono"]
        INTERNAL["內部 API（內網 :3000）<br/>只給 PocketBase 呼叫"]
        PLUGIN["LiteLLM plugin（:3100）<br/>狀態頁面、觸發 sync、自動同步設定"]
        DISC["DiscoveryService<br/>取得模型清單"]
        APPLY["ApplyService<br/>試探加入 → 健康檢查 → 比對增刪"]
    end

    LIST["公開模型清單<br/>OpenRouter、NVIDIA NIM、models.dev<br/>LiteLLM 模型清單（Groq、Gemini、Mistral、Cloudflare）"]
    LLM["LiteLLM Proxy<br/>/model/* /credentials /health"]

    ADMIN -->|"Admin UI：調整設定、釘選/封鎖"| DB
    ADMIN -->|"discover / apply / run"| API
    ADMIN -->|"LiteLLM UI 側邊欄（iframe）"| PLUGIN
    API -->|"X-Webhook-Secret"| INTERNAL
    INTERNAL --> DISC & APPLY
    PLUGIN --> DISC & APPLY
    DISC -->|"不需金鑰"| LIST
    DISC -->|"寫入 listed、last_seen"| DB
    APPLY -->|"讀取候選、寫入健康狀態"| DB
    APPLY -->|"master key"| LLM
```

## 設計原則

- **PocketBase 是唯一依據**：「應該有哪些模型」只看 PocketBase。discover 寫入清單結果，apply 只負責讓 LiteLLM 和 PocketBase 一致。
- **discover 和 apply 分開**：discover 只讀公開清單、只寫 PocketBase，不碰 LiteLLM，也不吃免費額度，可以常跑。apply 才會改動 LiteLLM，並透過 LiteLLM 做健康檢查。兩個工作互斥，同一時間只會有一個在跑。
- **不需要供應商金鑰**：deployment 引用 LiteLLM 的具名憑證（Credentials），健康檢查也請 LiteLLM 用它的憑證執行。這個服務只需要 LiteLLM 的 master key。
- **只動自己建立的模型**：寫進 LiteLLM 的 deployment 都帶 `model_info.managed_by: free-model-sync`，同步時只增刪有這個標記的。
- **兩個入口分開監聽**：內部 API（`:3000`）只在 Docker 內網，用 `X-Webhook-Secret` 驗證；plugin（`:3100`）對瀏覽器開放，用 LiteLLM 的 session claim 換工作階段 token。見 [LiteLLM plugin](litellm-plugin.md)。
- **自動同步在 hono 裡執行**：開啟時，hono 依 `sync_schedule` 裡的 cron 排程執行完整同步（`run`），不會註冊成 PocketBase 的 cron。也可以照常從 API 或 plugin 頁面手動觸發。

## PocketBase collections

所有 API Rules 都是 `null`，只有 superuser 能讀寫。

### `providers`

供應商設定。migration 已建好 6 家：`openrouter`、`groq` 預設啟用；`nvidia`、`gemini`、`mistral`、`cloudflare` 預設停用。（OpenCode Zen 已移除：它的免費模型只給 OpenCode 自己的工具使用，透過 API 呼叫會被限流。）

| 欄位 | 說明 |
| :--- | :--- |
| `enabled` | 是否同步這家。停用時，apply 會移除它所有的模型 |
| `mode` | `auto`：從清單探索；`manual`：只同步 `models` 裡 `pinned` 的模型 |
| `include_pattern` / `exclude_pattern` | 不分大小寫的正規表示式，過濾模型 id |
| `allowed_modalities` | 模型類型白名單（JSON 字串陣列），見[同步規則](sync-rules.md#模型類型白名單) |
| `healthcheck` | 關閉時，候選模型不做健康檢查就直接加入 |
| `litellm_credential` | LiteLLM 具名憑證名稱，要和 LiteLLM Credentials 頁面上的名稱完全一致。空白時用供應商名稱 |
| `last_discovered_at` / `last_discovery_error` | discover 寫入，apply 據此判斷清單是否可信 |

### `models`

每個模型的追蹤狀態。欄位分屬不同工作，不會互相覆寫：

| 欄位 | 由誰寫入 | 說明 |
| :--- | :--- | :--- |
| `listed`、`modality`、`last_seen`、`context_length` | discover | 是否在免費清單上（且符合過濾規則）、模型類型 |
| `status`、`fail_count`、`last_checked`、`last_error` | apply | `discovered` / `active` / `unhealthy` / `removed` |
| `pinned`、`blocked` | 人（Admin UI） | 手動釘選（不在清單上也同步）／手動封鎖（永遠不同步） |

### `sync_runs`

每個工作一筆。`kind` 是 `discover` 或 `apply`（`run` 會產生兩筆）。

- discover 記錄 `newly_listed`、`delisted`。
- apply 記錄 `added`、`removed`、`rejected`（試探加入後沒通過健康檢查而撤回的）。
- 兩者都有各供應商摘要（`providers`）與 `errors`。`status` 是 `running`、`success`、`partial`（有錯誤但完成）或 `failed`。
- `request` 是觸發的動作（`discover`、`apply` 或 `run`）。同一次觸發的紀錄共用 `group_id`，`step` 是順序（`run` 會寫入第 1 步 discover、第 2 步 apply）。加上這些欄位之前的舊紀錄，這幾欄是空的。
- `trigger` 是 `manual`（API 或 plugin 頁面）或 `cron`（自動同步）。

### `sync_schedule`

自動同步的設定：只有一筆紀錄，由 migration 建立，預設關閉。

| 欄位 | 說明 |
| :--- | :--- |
| `enabled` | 是否執行自動同步 |
| `cron` | 5 個欄位的 cron 運算式（分 時 日 月 星期），例如 `0 4 * * *`。最多每小時執行一次 |
| `timezone` | 解讀運算式用的 IANA 時區，例如 `Asia/Taipei` |
| `updated_by` | 最後在 plugin 頁面修改的 LiteLLM 使用者 id（在 Admin UI 修改時是空的） |

hono 至少每分鐘讀一次這筆紀錄，所以在 Admin UI 修改，一分鐘內就會生效。值無效時自動同步會停止，plugin 頁面會說明原因。
