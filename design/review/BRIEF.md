# 線稿評審說明（請用繁體中文回覆）

你是資深產品設計師兼前端工程師，請「銳評」一份 UI 線稿。直接、具體、不客套；指出問題就要給改法。

## 背景
- 專案：free-model-sync（本目錄的上一層）。找出各家 LLM 供應商的免費模型，透過 LiteLLM 健康檢查後同步進 LiteLLM Proxy。
- 要做的是 **LiteLLM Admin UI 側邊欄裡的 plugin 頁面**（iframe 嵌入）。目標：看起來像 LiteLLM 原生的一部分。
- LiteLLM dashboard 用 shadcn/ui（base-vega、gray）、Tailwind v4、lucide 圖示、Inter 字型、radius 0.5rem。
- 實作會用 hono/jsx/dom + 手寫 CSS（沿用 shadcn token），深淺主題跟系統。
- 這一版範圍：只看狀態、觸發同步。不做供應商 / 模型設定編輯。
- 後端已有的動作：discover（只向供應商取得免費模型清單，不碰 LiteLLM）、apply（把清單套用到 LiteLLM：新模型先試探加入、健康檢查，失敗撤回；可 dry-run）、run（discover + apply）。同一時間只能跑一個工作。
- 資料：每個供應商有 enabled、具名憑證、最近取得清單時間/錯誤、各狀態模型數（active / discovered / unhealthy / removed）；每個模型有短名稱、完整 id、狀態、modality、context、連續失敗數、最近錯誤；最近 10 筆工作紀錄（kind、dry-run、status、新增/刪除/撤回/錯誤清單）。

## 要看的東西
- 實際渲染畫面（PNG，請務必打開圖片看）：`design/review/v1-1-providers.png` … `v1-7-states.png`
- 線稿原始 HTML（含每張圖的編號說明與「想請你決定的地方」）：`design/plugin-ui-wireframe.html`

## 請回答
1. 最嚴重的 5 個問題（資訊架構、操作流程、像不像 LiteLLM 原生、可用性、無障礙），每個附具體改法。
2. 逐畫面的短評（1–7）。
3. 對 HTML 最下方 5 個待決定事項，各給你的選擇與理由。
4. 你心中「滿意版本」的具體規格：要保留什麼、改什麼、刪什麼（越具體越好，例如元件、文字、位置）。

## 規則
- 唯讀：不要修改任何檔案，除了寫你自己的報告檔。不要啟動子代理、不要裝套件、不要跑 git。
- 報告寫到 `design/review/<你的名字>.md`（codex 寫 codex.md，agy 寫 agy.md）。
- 寫完後執行：`hc send t1q6 "<你的名字> 評審完成：design/review/<你的名字>.md"`
