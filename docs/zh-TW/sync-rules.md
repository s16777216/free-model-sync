# 同步規則

[English](../sync-rules.md) | **繁體中文**

## discover

| 情況 | 處理 |
| :--- | :--- |
| 新出現在清單上 | 建立 `models` 紀錄（`listed = true`、`status = discovered`），記在 `sync_runs.newly_listed` |
| 從清單消失，或被 `exclude_pattern`、模型類型白名單排除 | `listed = false`，記在 `sync_runs.delisted` |
| 模型類型不在白名單 | 不收錄；在 `sync_runs.providers.<供應商>.skippedByModality` 依類型統計略過的數量 |
| 清單 API 失敗 | 寫入 `providers.last_discovery_error`，保留上次成功的時間，不改動任何模型 |

## apply

| 情況 | 處理 |
| :--- | :--- |
| 候選模型（`listed` 或 `pinned`，且沒有 `blocked`）第一次出現 | 先「試探加入」LiteLLM（只用主要名稱，不加入 model group），再呼叫 LiteLLM 的 `/health?model_id=`；沒通過就撤回，記在 `sync_runs.rejected` |
| 不再是候選（`listed = false` 或被封鎖） | **立即**移除，避免被收費 |
| 已上線模型健康檢查失敗 | 下次 apply 立即複查，連續失敗達 `HEALTHCHECK_FAIL_THRESHOLD` 次才移除 |
| 健康檢查沒通過的模型（unhealthy） | 等 `HEALTHCHECK_INTERVAL_HOURS` 後才重試，避免反覆加入又撤回 |
| 健康檢查遇到暫時性錯誤 | 狀態不變，下次 apply 再試（見下方） |
| 供應商改用另一個具名憑證 | 還引用舊憑證的 deployment 會先移除，再用新憑證重新加入並立即健康檢查（不受 `HEALTHCHECK_INTERVAL_HOURS` 限制）。報告的「移除」和「新增」都會列出它們 |
| LiteLLM 連不上 | 整次中止，不改動任何狀態 |
| 停用供應商 | 移除它所有的模型 |

### 供應商凍結

遇到下列情況時，apply 不增刪這家的模型（已在 LiteLLM 的保留不動），只在報告記錄原因：

- LiteLLM 找不到它的具名憑證
- （auto 模式）還沒 discover 過、最近一次 discover 失敗，或清單超過 `DISCOVERY_MAX_AGE_HOURS` 沒更新

這樣供應商暫時故障時，不會把它的模型全部刪光。

> **注意**：模型變成付費後，要等下一次 **discover + apply** 才會從 LiteLLM 移除。請在 plugin 頁面開啟自動同步，或自己定期執行 `run`。

### 暫時性錯誤

限流（429、rate limit、too many requests）、配額（quota）、服務過載（503、overloaded、high demand、temporarily unavailable）與逾時都算暫時性錯誤：狀態維持不變、不更新 `last_checked`，下次 apply 再試。新模型因此暫時不會加入，在報告裡會出現在 `rejected`。

免費方案沒有配額的模型（例如部分 Gemini Pro）通常回 429，會每次 apply 都再試一次。確定用不了的話，在 Admin UI 把它設成 `blocked`。

### 只動自己建立的模型

寫進 LiteLLM 的每個 deployment 都會在 `model_info` 帶上 `managed_by: free-model-sync`。同步時只增刪有這個標記的，手動加的模型不會被碰到，即使同名也一樣。

## LiteLLM 裡的模型名稱

模型在 LiteLLM 的名稱（`model_name`）是「`SYNC_MODEL_PREFIX` + 短名稱」。短名稱只留模型 id 的最後一段，並去掉 `:free` / `-free` 後綴與 `~` 開頭：

| 供應商模型 id | LiteLLM 名稱（前綴空白時） |
| :--- | :--- |
| `google/gemma-4-31b-it:free`（OpenRouter） | `gemma-4-31b-it` |
| `~z-ai/glm-latest:free`（OpenRouter） | `glm-latest` |
| `openai/gpt-oss-120b`（Groq） | `gpt-oss-120b` |

**同名會合併成同一組**：不同供應商的同一個模型，或和手動加的模型同名時，LiteLLM 會把這些 deployment 當成同一組、輪流分配請求，等於自動多了免費的備援。不想合併時，設定 `SYNC_MODEL_PREFIX`（例如 `free/` → `free/gemma-4-31b-it`）。

**額外的 model group**：設定 `SYNC_GROUP_NAME=free-chat` 後，通過健康檢查的免費模型也會加入 `free-chat`。用戶端只要呼叫 `free-chat`，LiteLLM 就會在所有免費模型間做負載平衡；其中一家額度用完時，會由其他家接手。試探加入時只用主要名稱，還沒驗證的模型不會接到 group 的流量。

## 模型類型白名單

每家供應商的 `allowed_modalities` 設定要收錄哪些模型類型，預設是 `["text->text", "text+image->text"]`。類型格式是「輸入以 `+` 連接，`->` 之後是輸出」，順序與大小寫不影響。discover 會把每個模型的類型記在 `models.modality`。

比對規則是「支援即可」：**模型的輸出必須和白名單項目完全相同，輸入只要包含白名單項目的所有輸入**。

| 模型類型 | 預設白名單 | 說明 |
| :--- | :--- | :--- |
| `text->text` | ✅ | |
| `text+image->text` | ✅ | |
| `text+image+video->text`（例如 Gemma 4） | ✅ | 多支援影片不影響 |
| `text+audio->text+audio` | ❌ | 多輸出音訊 |
| `audio->text`（語音轉文字）、`text->audio`（TTS） | ❌ | |

- `text->text` 已經涵蓋所有「能接受文字、只輸出文字」的模型（包括看圖模型）。想只收能看圖的模型時，白名單只留 `["text+image->text"]`。
- 白名單含 `"*"` 時不過濾類型；空值時用預設值；格式錯誤時該供應商的 discover 會失敗並記錄錯誤。
- 各家的類型來源見[供應商](providers.md)。

## 自動同步

開啟自動同步後，hono 會在 cron 排程的每個時間點執行一次完整同步（`run`，正式執行，不是試跑）：

- 如果當下還有工作在跑，這一次會略過，不會提前下一次。
- hono 停機期間錯過的排程不會補跑。
- 最多每小時執行一次：完整同步要跑好幾分鐘，健康檢查也會用到供應商的免費額度。
- 它寫入的紀錄 `trigger = cron`，plugin 的工作紀錄分頁會標上**排程**。

在 plugin 頁面（**自動同步**按鈕）或 PocketBase Admin UI（`sync_schedule`）修改，見[架構](architecture.md#sync_schedule)。
