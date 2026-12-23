# Free Model Sync Plugin UI 第二輪評審（agy）

## 1. 結論

**有條件同意**

v2 整體進步非常大，已經高度貼近 LiteLLM 原生體驗。對「分歧取捨」的 6 項決定我**全部接受**（包含 `Preview changes + Sync now + ⋯` 的三元按鈕結構、4 張同源可點擊統計卡、每頁 `50 (25/50/100)` 分頁、右側抽屜、全英文 + 集中字串模組、以及後端加 `trigger` 欄位關聯兩步工作）。

以下僅列 **2 項實作前必須明確的邊界規格**，補齊後即可直接進入開發，不需要再畫 v3 線稿。

---

## 2. 仍必須修改的項目（2 項）

### 1. 區分「首次載入失敗」與「背景更新失敗」的呈現方式（畫面 8：`v2-9-states.png`）
- **問題**：`v2-9-states.png` 把 `Refresh failed` 畫成全頁置中空狀態卡片，但註解寫 `"Refresh failed" keeps the last good data on screen.`，兩者互相矛盾。如果工程師照卡片實作，背景 30 秒輪詢偶發 502 時會把使用者正在看的表格整頁蓋掉。
- **具體改法**：實作規格明訂兩種情境：
  - **首次載入失敗（尚無任何資料）**：顯示 `v2-9` 的全頁空狀態卡片（`Couldn't load status` + 錯誤碼 + `Retry` 按鈕）。
  - **背景／手動刷新失敗（已有舊資料）**：**保留現有頁面與篩選狀態不覆蓋**，在 PageHeader 下方顯示一條頂部 Alert Banner（與 `v2-1` 的紅色橫幅同款）：`Couldn't refresh status (502 Bad Gateway). Showing data from 16:52.` + 右側 `Retry` 按鈕；下次刷新成功時自動消失。

### 2. 補齊 `Preview changes` 的防呆條件與清單來源提示（畫面 1、5、6）
- **問題**：`Preview changes` 緊鄰會重抓清單的 `Sync now`，但頁首與確認框的 `Not sure? Cancel and use Preview changes first.` 仍未明講「Preview 不會重新取得清單」；且在初次部署尚未 `discover` 過任何清單時，頁首的 `Preview changes` 與選單內的 `Apply current list...` 不應可點擊。
- **具體改法**：
  1. 當系統尚無任何供應商取得過清單時，停用頁首的 `Preview changes` 與 `⋯` 選單中的 `Apply current list...`（加 `title` 說明 `Fetch model lists first`）。
  2. `Preview changes` 按鈕加上 `title`：`Dry-run apply using the current lists (does not fetch providers or modify LiteLLM)`；確認框（`v2-6`）末行補上三字：`Not sure? Cancel and use Preview changes first (uses current lists).`。

---

## 3. 可有可無的建議（Nice-to-have）

1. **[Nice-to-have] 執行中狀態兩處小細節對齊（`v2-7-running.png`）**：
   - 執行中將 Tabs 右側文字同步改為 `Updated 16:52 · auto every 3s`（目前圖上仍寫 `30s`）。
   - 註解寫「One spinner only」，但圖上 Banner 與 `Syncing…` 按鈕同時各有一顆 spinner；實作時建議保留 Banner 轉圈、`Syncing…` 按鈕維持靜態 disabled 即可。
2. **[Nice-to-have] 撤回清單的 `Current error` 加註時效提示（`v2-4-sheet.png`）**：
   - 檢視較舊的工作紀錄時，`Current error` 顯示的是模型「現在」的錯誤而非當時快照。建議在 `Rolled back (22)` 標題下方補一行 muted 提示 `Showing each model's latest recorded error`，避免解讀舊紀錄時產生誤會。
3. **[Nice-to-have] 多家供應商同時取得失敗時的 Banner 複數文案（`v2-1-providers.png`）**：
   - 單家失敗寫 `nvidia couldn't fetch its model list.` + `View error` 很棒；實作字串模組時一併定義複數形（如 `2 providers couldn't fetch their model lists.`），點擊按鈕跳至 Providers 分頁並聚焦第一筆異常列。
