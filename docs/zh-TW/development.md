# 開發

[English](../development.md) | **繁體中文**

## 本機開發與測試

```bash
npm install
npm run typecheck
npm test          # 單元測試與路由測試
npm run dev       # 讀 .env，監看檔案變更
```

E2E 測試會啟動真的 PocketBase，加上一個模擬 OpenRouter、LiteLLM 公開模型清單和 LiteLLM 管理 API 的假伺服器，不會呼叫任何外部服務。PocketBase 版本要和 `pocketbase/Dockerfile` 一致（`0.40.6`）：

```powershell
$env:PB_BIN="C:\path\to\pocketbase.exe"; npm run test:e2e
```

## 內部 API

PocketBase 的 `pb_hooks/sync.pb.js` 驗證 superuser 後，帶著 `X-Webhook-Secret` 轉給 Hono 的內部 API：

| 路由 | 說明 |
| :--- | :--- |
| `POST /discover` | 啟動 discover |
| `POST /apply` `{"dryRun"}` | 啟動 apply |
| `POST /run` `{"dryRun"}` | 依序啟動 discover 與 apply |
| `GET /status` | 執行狀態與最近一次報告 |
| `GET /health` | 存活檢查 |

## 新增供應商

1. 在 `src/clients/` 實作 `ProviderAdapter`：
   - `listFreeModels()`：回傳免費模型（id、context 長度、模型類型）。最好找不需要金鑰的清單來源；健康檢查一律由 LiteLLM 處理。
   - `toLitellmModel(id)`：轉成 LiteLLM 的 `model`，例如 `groq/<id>`。
   - `litellmParams(id)`（選用）：要額外寫在 deployment `litellm_params` 的參數，例如 OpenCode 的 `api_base`。
   - 清單來源是 LiteLLM 模型清單時，在 `COST_MAP_PROVIDERS` 加一筆即可。
2. 在 `src/container.ts` 的 `createAdapters()` 註冊。
3. 新增一個 migration（不要改已經套用過的）：
   - 把名稱加進 `providers.name` 和 `models.provider` 的 select 選項。
   - 建立預設的 `providers` 紀錄（建議預設停用，含 `litellm_credential` 與 `exclude_pattern`）。
   - 寫好 down migration。
4. 在 LiteLLM 建立具名憑證，名稱和 `litellm_credential` 一致。
5. 在 [供應商](providers.md) 和[英文版](../providers.md)補上這家的說明。

## 目錄結構

```text
free-model-sync/
├── docs/                             # 文件（英文）；docs/zh-TW/ 是繁體中文版
├── pocketbase/
│   ├── pb_hooks/
│   │   ├── sync.pb.js                # /api/sync/*（superuser 專用）
│   │   └── hono.js                   # 共用的轉發函式（handler 內 require）
│   └── pb_migrations/                # collections、預設供應商與後續欄位變更
├── src/
│   ├── index.ts                      # 啟動內部 API 與 plugin
│   ├── app.ts                        # 內部 API：/discover、/apply、/run、/status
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
