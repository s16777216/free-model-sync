# 安全性政策

[English](SECURITY.md) | **繁體中文**

## 回報漏洞

**安全性漏洞**請私下回報，不要開公開的 issue：到 repo 的 **Security** 分頁，選 **Report a vulnerability**。只有維護者看得到回報內容。公開的 issue 會在修正之前就讓問題曝光，常常還附帶利用方法。

不涉及可利用漏洞的一般安全建議，例如建議更安全的預設值、文件補充強化設定，歡迎照常開 issue。

請盡量附上：

- 問題是什麼、攻擊者可以拿來做什麼。
- 重現步驟或概念驗證（PoC）。
- 測試的 commit 或版本，以及你的環境（Docker Compose 或本機、LiteLLM 版本）。

這是利用空閒時間維護的個人專案，無法保證回覆時間，但每一份回報都會認真看待並盡快修正。修正發布後，如果你願意，會在公告裡註明你的貢獻。

## 支援的版本

目前還沒有正式版本，只有最新的 `main` 會收到安全性修正。

## 安全模型

這個服務持有哪些東西、怎麼保護，方便你判斷某個問題算不算漏洞：

- **不經手供應商金鑰。** 模型以名稱引用 LiteLLM 的具名憑證，健康檢查也由 LiteLLM 執行。服務不會讀取、儲存或回傳供應商金鑰。plugin 只能選擇供應商要用哪個既有的憑證，不能建立、讀取或修改憑證。
- **機密都在 `.env`**：LiteLLM master key、PocketBase 管理員帳密、`INTERNAL_SECRET`、`PLUGIN_AUTH_KEY`。`.env` 絕對不能 commit。
- **內部 API（`:3000`）沒有對外開放**，`docker-compose.yml` 不會發布這個 port。只有 PocketBase 會透過 Compose 內部網路、帶 `X-Webhook-Secret` 呼叫它。
- **PocketBase（`:8090`）**：Admin UI 和 `/api/sync/*` 都需要管理員（superuser）身分。
- **plugin（`:3100`）開放給瀏覽器連線。** 所有資料 API 都需要工作階段 token；只有通過驗證的 LiteLLM session claim（Fernet，金鑰由 `LITELLM_SALT_KEY` 衍生），且角色在 `PLUGIN_ALLOWED_ROLES`（預設 `proxy_admin`）裡，才會發給 token。token 會過期（預設 8 小時），hono 重啟後也會失效。`PLUGIN_ALLOWED_ORIGINS` 限制哪些網站可以嵌入這個頁面，預設是空的（不限制），正式環境請設成你的 LiteLLM UI 網址。完整流程見 [LiteLLM plugin](docs/zh-TW/litellm-plugin.md)。

如果不是在可信任的網路裡執行，請把 PocketBase 和 plugin 放在 HTTPS 後面，並限制能連線的對象。

## 不在範圍內

- LiteLLM、PocketBase 或模型供應商本身的漏洞：請回報給各自的專案。
- 需要先取得 `.env` 機密、LiteLLM master key 或 PocketBase 管理員帳號才能利用的問題。
- 供應商免費方案的速率限制或使用條款。
