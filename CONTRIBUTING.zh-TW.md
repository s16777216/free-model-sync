# 參與貢獻

[English](CONTRIBUTING.md) | **繁體中文**

謝謝你有興趣參與！不論是回報問題、更新供應商資訊，還是發 pull request 都很歡迎。

## 開始之前

- **回報 bug**：開 issue，寫下你做了什麼、預期結果和實際結果。可以附上相關的 `sync_runs` 報告或 hono 日誌，但請先**移除 API 金鑰、master key 和帳號 ID**。
- **安全性漏洞**：請依 [SECURITY.zh-TW.md](SECURITY.zh-TW.md) 私下回報。一般安全建議可以照常開 issue。
- **新功能或新供應商**：請先開 issue 討論做法，避免花了時間卻方向不同。
- **供應商的免費方案有變動**（模型、限額或停止提供）：開 issue 並附上供應商官方頁面的連結會非常有幫助。第三方整理文常常過時。

## 開發環境

完整說明見[開發](docs/zh-TW/development.md)。簡單來說：

```bash
npm install
npm run typecheck   # 伺服器、測試和 plugin 前端
npm test            # 單元與路由測試
npm run build
```

E2E 測試需要跟 `pocketbase/Dockerfile` 同版本的 PocketBase 執行檔，見[開發](docs/zh-TW/development.md)。

## Pull request

- 一個 PR 只做一件事。
- `npm run typecheck`、`npm test`、`npm run build` 都要通過，CI 會在每個 PR 自動執行。有改到 sync、apply 或 PocketBase 資料結構時，也請跑 E2E 測試。
- 行為有變動時，請新增或更新測試。
- **Migration**：已經發布的 migration 不要修改，請新增一個，並寫好可用的 down migration。
- **新增供應商**：照[新增供應商](docs/zh-TW/development.md)的步驟。供應商必須有長期的免費方案（不是試用額度），而且能透過 LiteLLM 用具名憑證呼叫。這個服務本身不經手供應商金鑰。
- **plugin 介面文字**：每個新的 key 都要同時加到 `src/plugin/client/i18n.ts` 的 `en` 和 `zhTW`。
- **文件**：英文是主要版本。改了 `docs/` 底下的頁面，也請一併更新 `docs/zh-TW/`，或在 PR 裡註明還需要翻譯。
- commit 訊息遵循 [Conventional Commits](https://www.conventionalcommits.org/)（`feat:`、`fix:`、`docs:`、`chore:` …）。

參與貢獻即表示你同意你的貢獻以 [MIT 授權](LICENSE)釋出。
