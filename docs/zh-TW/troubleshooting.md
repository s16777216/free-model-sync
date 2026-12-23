# 疑難排解

[English](../troubleshooting.md) | **繁體中文**

先看兩個容器的狀態與 log：

```bash
docker compose ps
docker logs --tail 50 free-model-sync-hono
docker logs --tail 50 free-model-sync-pocketbase
```

## 啟動

### 連接埠被占用

PocketBase 預設用宿主機的 8090。被占用時，在 `.env` 改 `PB_PORT`（例如 `8091`），再執行 `docker compose up -d`。plugin 的 3100 被占用時改 `PLUGIN_PORT`，記得 LiteLLM 註冊的 `url` 也要跟著改。

### 改了 `.env` 卻沒有生效

容器只在建立時讀 `.env`。改完要執行 `docker compose up -d`（compose 發現設定變了會重建容器）；只用 `docker restart` 不會重新讀取。改了程式碼要加 `--build`。

### `/api/sync/*` 回 502

PocketBase 連不到 hono。通常是 hono 啟動失敗而一直重啟，看 `docker logs free-model-sync-hono` 的錯誤，最常見的是必填的環境變數沒設。

## 同步

### 供應商被凍結，報告寫「LiteLLM 找不到具名憑證」

PocketBase `providers.litellm_credential` 的名稱要和 LiteLLM Credentials 頁面上的名稱**完全一致**（大小寫、空白都算）。plugin 頁面會用橫幅提醒，按**選擇憑證**就能從 LiteLLM 現有的憑證中挑一個。

### 報告寫「尚未取得模型清單」或「模型清單已超過 N 小時沒有更新」

apply 只相信最近的清單。先執行 discover，或直接用 `run`（discover + apply）。

### 同一批模型每次 apply 都出現在「撤回」

它們的健康檢查遇到暫時性錯誤（限流、配額、過載、逾時），狀態不變、下次再試。等額度恢復後通常就會加入。如果是永久用不了（例如免費方案沒有配額的 Gemini Pro 一直回 429），在 Admin UI 把它設成 `blocked`，就不會再試。

### 模型一直是 unhealthy

看 plugin 頁面模型表的「最近錯誤」，或 `models.last_error`。常見原因：

| 錯誤 | 原因 | 處理 |
| :--- | :--- | :--- |
| Mistral `tier_not_allowed` | 免費方案不包含這個模型 | 設成 `blocked` |
| NVIDIA `404` | 模型沒有對你的帳號開放 | 設成 `blocked` |
| Cloudflare 已棄用、需要同意授權條款、不在免費方案 | 模型本身的限制 | 需要同意條款的先到 Cloudflare 同意；其他設成 `blocked` |
| Groq 要求接受條款 | 部分模型要先在 Groq Console 接受使用條款 | 到 Groq Console 接受，或設成 `blocked` |
| 沒有存取權限 | 帳號不能用這個模型 | 設成 `blocked` |

unhealthy 的模型每隔 `HEALTHCHECK_INTERVAL_HOURS`（預設 24 小時）會再檢查一次，問題排除後會自動上線。

### 不想要某個模型

在 Admin UI 把它設成 `blocked`，下次 apply 就會從 LiteLLM 移除，之後也不會再加入。想排除一整類模型，改該供應商的 `exclude_pattern`。

## LiteLLM plugin

### LiteLLM 頁面顯示「localhost 拒絕連線」

瀏覽器連到了 plugin 網址，但沒有程式在監聽。依序檢查：

1. `docker logs free-model-sync-hono` 有沒有 `LiteLLM plugin "free-model-sync" listening on http://0.0.0.0:3100`。
   - 看到「PLUGIN_AUTH_KEY 未設定」：`.env` 沒有設金鑰，或容器還沒用新的 `.env` 重建。
   - 看到「LiteLLM plugin 設定錯誤」：金鑰格式不對，應該是 44 個字元、以 `=` 結尾。常見的錯誤是把自己取的 `plugin_key` 或 `LITELLM_SALT_KEY` 本身貼進去，要貼的是[設定步驟](litellm-plugin.md#設定步驟)那行指令的輸出。
2. `docker compose ps` 的 hono 有沒有 `0.0.0.0:3100->3100/tcp`。
3. LiteLLM 註冊的 `url` 要是**瀏覽器**連得到的網址。LiteLLM 和瀏覽器不在同一台電腦時，`localhost` 指的是瀏覽器那台。

### 頁面顯示「收不到 LiteLLM 的登入資訊」

LiteLLM 沒有把 session claim 傳進來：

- LiteLLM 沒設定 `LITELLM_SALT_KEY`（LiteLLM 的 `/api/plugins/auth-token` 會回 503）。
- LiteLLM 註冊的 plugin 名稱和 `PLUGIN_NAME` 不同（回 404）。
- `PLUGIN_ALLOWED_ORIGINS` 沒有包含 LiteLLM UI 的 origin，頁面會忽略傳進來的訊息。

### 頁面顯示「無法驗證 LiteLLM 的登入身分」

claim 解不開。`PLUGIN_AUTH_KEY` 和 LiteLLM 的金鑰不一致：

- 金鑰是用別的 `LITELLM_SALT_KEY` 算的（例如 LiteLLM 換過 salt key）。
- 算金鑰時用的名稱和 `PLUGIN_NAME` 不同。
- 兩邊主機的時鐘差太多（claim 只有 30 秒有效）。

### 頁面顯示「需要 proxy_admin 角色」

目前登入 LiteLLM 的使用者不是 `proxy_admin`。用管理者帳號登入，或在 `PLUGIN_ALLOWED_ROLES` 加入其他角色。

### iframe 一片空白，瀏覽器主控台寫被 `frame-ancestors` 擋下

`PLUGIN_ALLOWED_ORIGINS` 和 LiteLLM UI 的 origin 不一致。origin 是瀏覽器網址列的 `協定://主機:連接埠`，`localhost` 和 `127.0.0.1` 算不同的 origin。

### 頁面顯示「工作階段已過期」

工作階段 token 過期（預設 8 小時），或 hono 重啟過。重新整理 LiteLLM 頁面即可。

### 自動同步按鈕顯示「自動同步：請檢查設定」

`sync_schedule` 裡的設定無效（通常是在 PocketBase Admin UI 改錯），或 hono 讀不到它。把滑鼠移到按鈕上可以看到原因，點開後存一個有效的排程即可。修正之前排程同步不會執行。

### 排程同步沒有執行

- 時間到時如果還有工作在跑，這一次會略過；工作紀錄分頁就不會有那個時間的**排程**工作，`GET /api/sync/status` 會顯示 `lastTrigger.started: false`。
- hono 停機期間錯過的排程不會補跑。
- 確認時區是不是你要的；對話框會用那個時區顯示接下來的執行時間。
