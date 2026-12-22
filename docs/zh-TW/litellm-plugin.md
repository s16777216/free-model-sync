# LiteLLM plugin

[English](../litellm-plugin.md) | **繁體中文**

選用功能：在 LiteLLM Admin UI 的側邊欄多一個「Free Model Sync」頁面。需要 LiteLLM v1.89.3 以後的版本（[LiteLLM Plugins](https://docs.litellm.ai/docs/proxy/plugins)）。

頁面內容：

- 供應商：啟用狀態、具名憑證、各狀態的模型數、最近一次取得清單的時間與錯誤
- 最近 10 筆工作（來自 `sync_runs`），點一列看新增、刪除、撤回的完整清單
- 模型表：依供應商、狀態篩選，或搜尋模型 id 與錯誤訊息
- 按鈕：取得清單、試跑更新、更新 LiteLLM、完整同步（會改動 LiteLLM 的兩個會先確認）

## 運作方式

1. LiteLLM UI 用 iframe **直接**載入 plugin 的網址，所以這個網址必須讓**瀏覽器**連得到（例如 `http://localhost:3100`），不是容器之間的內網位址。
2. LiteLLM UI 向 LiteLLM 取得 30 秒有效的 session claim，用 postMessage 傳進 iframe。claim 用 `HMAC-SHA256(LITELLM_SALT_KEY, plugin 名稱)` 推導出的 Fernet 金鑰加密，只帶使用者 id 和角色，不帶 LiteLLM 金鑰。
3. 頁面把 claim 交給 `POST /api/plugin-auth`。驗證通過、且角色在 `PLUGIN_ALLOWED_ROLES`（預設 `proxy_admin`）內，才發本服務的工作階段 token（預設 8 小時），之後用它呼叫 `/api/overview` 與 `/api/sync/*`。

plugin 和內部 API 分開監聽：內部 API（`:3000`）仍然只給 PocketBase 呼叫；plugin（`:3100`）對瀏覽器開放，所有資料 API 都要工作階段 token。

頁面只允許 `PLUGIN_ALLOWED_ORIGINS` 列出的網站嵌入（CSP `frame-ancestors`），也只接受這些 origin 傳來的 postMessage。

## 設定步驟

1. **LiteLLM 設定 `LITELLM_SALT_KEY`**。沒設時 LiteLLM 無法發 claim。
2. **算出 plugin 金鑰**，貼到 free-model-sync `.env` 的 `PLUGIN_AUTH_KEY`。在 LiteLLM 的容器裡執行（`free-model-sync` 要和 `PLUGIN_NAME` 相同）：
   ```bash
   docker exec <litellm 容器> python -c "import os,hmac,hashlib,base64; print(base64.urlsafe_b64encode(hmac.new(os.environ['LITELLM_SALT_KEY'].encode(), b'free-model-sync', hashlib.sha256).digest()).decode())"
   ```
   輸出是 44 個字元、以 `=` 結尾的字串，整串都要貼上。這個金鑰只能解開給這個 plugin 的 claim，推不回 `LITELLM_SALT_KEY`。
3. **設定 `PLUGIN_ALLOWED_ORIGINS`**：填 LiteLLM Admin UI 的 origin（瀏覽器網址列的 `協定://主機:連接埠`，例如 `http://localhost:4000`）。
4. **重建 hono**：`docker compose up -d --build hono`。確認 log 有這行：
   ```text
   LiteLLM plugin "free-model-sync" listening on http://0.0.0.0:3100
   ```
5. **在 LiteLLM 註冊 plugin**（`config.yaml`，或 Admin Settings > Plugins）：
   ```yaml
   general_settings:
     plugins:
       - name: free-model-sync          # 與 PLUGIN_NAME 相同
         display_name: Free Model Sync
         url: http://localhost:3100     # 瀏覽器連得到的網址
   ```

> **LiteLLM 的 `plugin_key` 留空。** 它是 plugin 自己的憑證，只在 LiteLLM 透過 `/plugin-proxy/<name>/*` 轉發請求時才會帶給 plugin，這個 plugin 用不到。它和 `PLUGIN_AUTH_KEY` 不是同一把金鑰：`PLUGIN_AUTH_KEY` 不能自己取，一定要依步驟 2 算出來。

設定有問題時見[疑難排解](troubleshooting.md#litellm-plugin)。

## 路由

| 路由 | 驗證 | 說明 |
| :--- | :--- | :--- |
| `GET /` | 不需要 | 頁面本身（未登入時不顯示任何資料） |
| `GET /api/plugin-manifest` | 不需要 | 名稱、版本與側邊欄項目 |
| `POST /api/plugin-auth` `{"session_claim": "..."}` | session claim | 換發工作階段 token |
| `GET /api/overview` | 工作階段 token | 供應商、模型與最近 10 筆工作紀錄 |
| `POST /api/sync/discover`、`/api/sync/apply`、`/api/sync/run` | 工作階段 token | 觸發工作，參數同 [API](api.md) |
| `GET /health` | 不需要 | 存活檢查 |

工作階段 token 的簽章金鑰在啟動時隨機產生，hono 重啟後舊 token 會失效，重新整理 LiteLLM 頁面即可。

## 相關設定

`PLUGIN_AUTH_KEY`、`PLUGIN_NAME`、`PLUGIN_DISPLAY_NAME`、`PLUGIN_ALLOWED_ORIGINS`、`PLUGIN_ALLOWED_ROLES`、`PLUGIN_SESSION_HOURS`、`PLUGIN_PORT`，見[設定](configuration.md#litellm-plugin)。
