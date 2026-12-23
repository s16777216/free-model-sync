# LiteLLM plugin

[English](../litellm-plugin.md) | **繁體中文**

選用功能：在 LiteLLM Admin UI 的側邊欄多一個「Free Model Sync」頁面。需要 LiteLLM v1.89.3 以後的版本（[LiteLLM Plugins](https://docs.litellm.ai/docs/proxy/plugins)）。

頁面的樣式和 LiteLLM Admin UI 一致（支援淺色、深色），內容包括：

- 四張摘要卡片：上線模型、供應商（含取得失敗數）、健康檢查未通過、最近同步。點卡片會切到對應的分頁或工作。
- **供應商**：啟用狀態、具名憑證、各狀態的模型數、最近一次取得清單的時間。取得失敗時會顯示錯誤。
  - 具名憑證欄會標出 LiteLLM 有沒有這個憑證。啟用中的供應商憑證不存在時會出現橫幅，因為 apply 會跳過這家。
  - 鉛筆按鈕可以從 LiteLLM 現有的憑證中改選一個。只會把**名稱**寫進 PocketBase（`providers.litellm_credential`）；API 金鑰不會經過本服務，建立或更換金鑰請到 LiteLLM 的 **Credentials** 頁面。
  - 下次同步時生效：LiteLLM 上既有的模型會先移除，再用新憑證重新加入並重新做健康檢查。
  - 狀態欄的開關可以啟用或停用供應商。停用會先確認，因為下次同步會從 LiteLLM 移除它的所有模型（模型紀錄和設定會保留）。啟用後請執行完整同步，取得它的清單並加入模型。
- **模型**：搜尋名稱、模型 id 或錯誤；依供應商、狀態篩選；依 context 長度排序。點錯誤可以看完整內容或複製。
- **工作紀錄**：最近 10 筆工作（來自 `sync_runs`）。完整同步的兩步會標成「第 1／2 步」「第 2／2 步」，自動同步觸發的工作會標上**排程**。點一列看新增、刪除、撤回了哪些。
- 動作：
  - **預覽變更**：試跑 apply。
  - **立即同步**：完整同步，會先確認。
  - **自動同步**：按鈕會顯示下一次排程同步的時間，或顯示已關閉。點開對話框可以開關自動同步、選擇頻率或輸入 cron 運算式、選擇時區；輸入時會即時檢查運算式並預覽接下來的執行時間。排程同步怎麼執行見[同步規則](sync-rules.md#自動同步)。
  - ⋯ 選單：**只取得清單**、**套用目前清單…**（會先確認）和語言。
  - 工作執行中會有橫幅顯示進度，結束時跳出通知說明結果。

頁面有英文和正體中文。預設跟瀏覽器語言，可以在 ⋯ 選單切換，選擇會存在瀏覽器裡。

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
| `GET /app.js`、`/app.css`、`/assets/*` | 不需要 | 打包好的前端（建置在 `dist/plugin/public`） |
| `GET /api/plugin-manifest` | 不需要 | 名稱、版本與側邊欄項目 |
| `POST /api/plugin-auth` `{"session_claim": "..."}` | session claim | 換發工作階段 token |
| `GET /api/overview` | 工作階段 token | 供應商、模型、最近 10 筆工作紀錄與自動同步狀態 |
| `POST /api/sync/discover`、`/api/sync/apply`、`/api/sync/run` | 工作階段 token | 觸發工作，參數同 [API](api.md) |
| `PUT /api/providers/:name/enabled` `{"enabled": true}` | 工作階段 token | 啟用或停用供應商，下次同步時生效 |
| `PUT /api/schedule` `{"enabled": true, "cron": "0 4 * * *", "timezone": "Asia/Taipei"}` | 工作階段 token | 修改自動同步，立即生效，回傳新的狀態（含 `nextRunAt`） |
| `POST /api/schedule/preview` `{"cron": "...", "timezone": "..."}` | 工作階段 token | 檢查運算式並回傳接下來的執行時間，不會儲存（一律回 200，`ok` 表示是否有效） |
| `PUT /api/providers/:name/credential` `{"credentialName": "..."}` | 工作階段 token | 讓這家供應商改用另一個 LiteLLM 已有的具名憑證（只改名稱） |
| `GET /health` | 不需要 | 存活檢查 |

工作階段 token 的簽章金鑰在啟動時隨機產生，hono 重啟後舊 token 會失效，重新整理 LiteLLM 頁面即可。

## 相關設定

`PLUGIN_AUTH_KEY`、`PLUGIN_NAME`、`PLUGIN_DISPLAY_NAME`、`PLUGIN_ALLOWED_ORIGINS`、`PLUGIN_ALLOWED_ROLES`、`PLUGIN_SESSION_HOURS`、`PLUGIN_PORT`，見[設定](configuration.md#litellm-plugin)。
