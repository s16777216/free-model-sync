# Free Model Sync Plugin UI 線稿評審（agy）

整體評價：這份線稿的骨架方向是對的——PageHeader + 4 張統計卡 + Line Tabs + 表格 + 右側明細抽屜，確實抓到了 LiteLLM Dashboard（shadcn/ui）的版面節奏。但細看資訊架構、操作心智模型、原生一致性與無障礙細節，有幾個會直接影響日常維運體驗的硬傷。以下直說。

---

## 一、最嚴重的 5 個問題與具體改法

### 1. 操作心智模型混亂：「試跑」到底有沒有先 `discover`？（操作流程）
- **問題**：後端只有 `apply` 支援 `dry-run`（線稿畫面 3 也證實工作紀錄是 `apply（試跑）`，耗時 1 秒，新出現/消失為 `—`）。但頁首把「試跑」跟預設代表 `run (discover + apply)` 的「同步」並排；更糟的是畫面 5 確認框針對「完整同步」提供「改成試跑」按鈕。使用者按下去會以為「先抓最新清單再 dry-run」，結果其實只是拿舊清單試跑。
- **改法**：
  1. 明確區分「依目前清單試跑」與「完整同步」的語意：按鈕文案改成 **`Dry-run Apply`**（或繁中 **`試跑套用`**），並加 `title`/tooltip 說明「依目前清單預覽將新增/刪除的模型，不改動 LiteLLM」。
  2. 確認對話框（畫面 5）若是由「完整同步（run）」觸發，**移除「改成試跑」按鈕**，或明確標示為「先僅試跑目前清單（不重新取得清單）」，避免使用者誤以為 dry-run 會更新供應商清單。
  3. 拿掉非 shadcn 原生的 Split Button（`同步 | ▾`），改為 **獨立主按鈕 `Sync`（觸發 `run`）+ 次按鈕 `Dry-run Apply` + 圖示按鈕 `⋯`（`DropdownMenu` 放 `Discover Only`、`Apply Only`）**。

### 2. 「需要處理：44 unhealthy」是誤導性的假行動呼籲（資訊架構）
- **問題**：這一版明確「只看狀態、不做供應商/模型設定編輯」。但第 3 張統計卡用警告圖示寫「需要處理：44（unhealthy 的模型）」。看畫面 2 可知，免費模型出現 `tier_not_allowed`、`quota exceeded`、`deprecated`、`HTTP 404 not enabled` 是常態，佔比高達 44/120，而且管理者在這個介面**根本無從處理**。這會造成持續性的警報疲勞（alert fatigue），反而掩蓋真正該處理的事（例如某家供應商的 API Key 失效導致取得清單錯誤，或最近一次 sync 出現 `partial`/`failed`）。
- **改法**：
  1. 第 3 張統計卡改名為 **`健康檢查未通過`（`Unhealthy`）**，移除「需要處理」這種錯誤的行動暗示；副標題可改顯示 `待試探 22（discovered）` 或 `佔清單上模型 38%`，讓數字有比例脈絡。
  2. 把「真正需要注意的異常」上提到更顯眼的位置：若任一供應商有 `last_error`（取得清單失敗）或最新一次工作為 `failed / partial`，在 PageHeader 下方顯示一條可點擊的 inline Alert Banner（或在第 2 張供應商卡副標明確標紅 `1 家取得失敗`）。

### 3. 中英夾雜與非標準元件，破壞「像 LiteLLM 原生」的目標（原生一致性）
- **問題**：左側 LiteLLM 側邊欄是全英文（`Virtual Keys`、`Models`、`Usage`、`Logs`、`Teams`、`Settings`），右側 iframe 卻是繁中標題 + 英文 enum 混搭：`unhealthy 的模型`、`apply（試跑）`、同一張表裡左邊寫 `清單上` 右邊寫 `blocked`、表頭混用 `類型` 與 `context`。這種雙語縫合感會讓頁面一眼就像外掛 iframe，而不是 LiteLLM 的一部分。此外，Split Button（`同步 | ▾`）也不是 shadcn/ui 標準元件，圓角在線稿中也未統一（卡片 12px、表格 10px、對話框 14px、按鈕 8px）。
- **改法**：
  1. **強烈建議全英文介面**（詳見第三節第 5 點），直接對齊 LiteLLM Admin UI。若團隊硬性要求繁中，則必須定好規則：表頭與一般文字一律繁中（例如 `context` → `上下文`、`blocked` → `已封鎖`），僅保留模型狀態 badge 與工作類型（`active` / `apply` 等）使用等寬英文 code pill，徹底消除隨意漏翻。
  2. 嚴格沿用 LiteLLM 的 `--radius: 0.5rem`（8px）系統變數，卡片/按鈕/輸入框/表格容器/對話框圓角全部從 token 派生。
  3. 用 shadcn 標準元件替換自創變體：Split Button → `Button` + `DropdownMenuTrigger (Button size="icon")`；確認框嚴格使用兩顆按鈕的 `AlertDialog` 結構。

### 4. 關鍵除錯資訊藏在 Hover Tooltip 且抽屜截斷 Model ID（可用性與無障礙）
- **問題**：
  1. 畫面 1 的供應商錯誤、畫面 2 的模型錯誤都靠「滑過顯示全文（tooltip）」。工程師看到錯誤時最常做的是**選取複製錯誤訊息或完整 model ID**，tooltip 無法選取複製、會遮擋下一列文字（畫面 2 已直接蓋住 `muse-spark-open`），且鍵盤使用者（Tab）與觸控螢幕完全無法存取。
  2. 畫面 3 明細抽屜都開了 440px，結果清單裡的 `gemini-3.1-pro-preview ← gemini/…` 還是被截斷！打開抽屜就是為了看完整清單，截斷等於白開。
  3. 統計卡可點擊、工作紀錄整列可點擊，但完全沒有視覺互動提示（affordance）與鍵盤焦點設計，鍵盤使用者無法操作。
- **改法**：
  1. 模型表的「最近錯誤」欄與供應商表的錯誤改為：**點擊展開 Popover（可選取、附一鍵複製按鈕）**，或直接點擊模型列開啟簡易詳情抽屜 / 展開列顯示完整錯誤與完整 ID。
  2. 工作明細抽屜寬度放寬至 `min(520px, 90vw)`，每筆紀錄改為**兩行排版**（上行粗體短名稱 + 右側複製按鈕，下行等寬小字完整 model ID 且允許 `break-all` 換行，絕不截斷）。
  3. 可點擊的統計卡加上 `<button>` 語意、hover 邊框高亮與細微 `↗` 或互動狀態；工作紀錄列使用可聚焦按鈕或支援 `Enter/Space` 開啟抽屜並管理焦點（關閉後焦點回到觸發列）。

### 5. iframe 窄寬度下的表格欄位過載與工作紀錄語意割裂（資訊架構 / RWD）
- **問題**：
  1. 這個頁面在 LiteLLM 側邊欄右方的 iframe 內運作，1280px 螢幕下實際寬度約 1020px，1366px 筆電或縮窄視窗可能只有 800–900px。畫面 1 有 9 欄、畫面 2 有 8 欄、畫面 3 高達 **11 欄**，在實作上極易擠壓斷行或出現難用的橫向捲軸。
  2. 畫面 3 把 `run` 拆成 `discover` 與 `apply` 兩列，表格卻把兩者的指標硬塞在同一張表裡，導致 `apply` 列的「新出現 / 消失」永遠是 `—`，`discover` 列的「新增 / 刪除 / 撤回」永遠是 `—`，每一列都有近半欄位是無意義的破折號。
- **改法**：
  1. **工作紀錄表精簡至 6 欄**：`開始時間`、`工作`（帶 `試跑` badge）、`結果`、`耗時`、`變更摘要`（把數字合併成緊湊語意膠囊：discover 顯示 `+0 / -1`，apply 顯示 `+1 / -1 · 撤回 22 · 錯 0`，零噪音且一眼讀懂）、`箭頭/操作`。
  2. **模型表精簡至 6 欄**：移除常態都是「清單上」的 `標記` 欄（只在例外如 `blocked` 或 `不在清單` 時以次要 badge 顯示在狀態旁）；移除 `失敗` 獨立欄（只在失敗次數 > 0 時以小字顯示在 `unhealthy` 旁，如 `unhealthy · 2次` 或整合在最近錯誤前）；短名稱與完整 ID 相同時不要重複印兩行。
  3. 表格容器加上 `overflow-x: auto` 作為安全網，確保窄螢幕不破版。

---

## 二、逐畫面短評（1–7）

### 畫面 1：供應商（預設分頁）
- **優點**：整體乾淨，資訊層級（頁首 → KPI → Tabs → 表）很清楚。
- **問題**：
  1. 頁首的 `閒置` badge 在平時純屬噪音，沒有在跑不需要特別宣告「閒置」。
  2. 統計卡「最近同步：`16:49`」缺日期或相對時間（`16:49` 是今天還是上週？），應改成相對時間（如 `12 分前`）+ hover 顯示完整時間。
  3. 供應商表數字邏輯容易混淆：`openrouter` 清單上 `14`，但四個狀態加總 `8+4+2+4=18`（因為 `removed` 不在清單上），並列五個數字沒有視覺區隔會讓人懷疑算錯。建議把 `removed` 放在分隔後或弱化顯示，或將欄位改為 `清單上` | `active` / `discovered` / `unhealthy` | `removed（歷史）`。
  4. **缺少最直覺的 drill-down**：點某個供應商列應該要能直接切到「模型」分頁並預套該供應商篩選。
  5. Tabs 右側「每 30 秒自動更新 · 3 秒前」缺少一顆手動 **重新整理（Refresh icon button）**，維運人員常想立刻拉最新狀態。

### 畫面 2：模型
- **優點**：搜尋 + 供應商 + 狀態下拉 + 清除篩選 + 命中筆數的 toolbar 很標準實用。
- **問題**：
  1. 當短名稱與完整 ID 一模一樣（如 `mistral-medium-latest`、`gemini-pro-latest`）時重複顯示兩行，徒增視覺雜訊；相同時應只顯示一行。
  2. `標記` 欄佔了一整個欄位，卻 90% 都是無意義的「清單上」，只有例外才是 `blocked`，而且中英混用。應該拿掉這欄，僅在例外狀態加 badge。
  3. 錯誤訊息用 hover tooltip 蓋住下方資料列且無法複製（見問題 4）。
  4. 沒有排序功能（至少應支援依 `context` 或 `失敗次數` 排序，方便找大 context 的免費模型或查連續失敗最多的模型）。

### 畫面 3：工作紀錄 + 明細抽屜
- **優點**：右側抽屜不撐開表格的決定正確，跟 LiteLLM Logs 體驗一致。
- **問題**：
  1. 表格 11 欄太擠，且 `discover` 與 `apply` 互相留下一堆 `—`（見問題 5）。
  2. 抽屜裡「試探後撤回（22）」每筆都被截斷（`gemini/…`），看不出完整 model ID，也看不到撤回原因。
  3. 抽屜底部「供應商摘要」只列 `active 8`、`active 12` 看不出這次工作對該供應商是「變多還是變少」，資訊價值偏低；若後端沒給 diff，至少應放齊所有啟用供應商或折疊起來，優先把空間留給「錯誤清單」與「新增/刪除/撤回」完整 ID。
  4. 抽屜標題寫 `run 的第 2 步`，但在主表裡根本看不出哪兩列屬於同一次 `run`（同時間 `12/22 16:49` 靠人眼猜）。

### 畫面 4：同步選單
- **優點**：三個動作都有兩行文案（標題 + 簡短說明），比光寫 `discover`/`apply` 友善。
- **問題**：
  1. Split Button 在 shadcn 不是標準樣式，且下拉選單第一項又放了跟主按鈕一樣的「完整同步」，造成冗餘。
  2. 選單裡沒有「試跑（Dry-run）」的位置，與左側獨立的「試跑」按鈕之間的階層關係不夠清晰。

### 畫面 5：確認對話框
- **優點**：會寫入 LiteLLM 的操作做二次確認是對的，且提醒「可能需要幾分鐘」很貼心。
- **問題**：
  1. 標題「要更新 LiteLLM 嗎？」太泛用，應依觸發動作明確寫出（`執行完整同步？` 或 `套用目前清單到 LiteLLM？`）。
  2. 「改成試跑」按鈕放在「完整同步」的確認框裡有語意陷阱（見問題 1），且三顆按鈕並排在 460px 對話框裡偏擠。
  3. 缺少「目前狀態摘要」輔助決策（例如：若已知目前有 `22` 個 `discovered` 模型待試探，直接寫在對話框裡會更有安全感）。

### 畫面 6：執行中與完成通知
- **優點**：進度橫幅明確告知「可以離開這個頁面，工作會在背景繼續」，這句文案非常好，能大幅降低等待焦慮。
- **問題**：
  1. 資訊重複：頁首已經有一個轉圈的 `執行中：apply` badge，下方緊接著又是一個轉圈的 52px 進度橫幅，兩個地方同時轉圈很干擾。執行中時有橫幅就夠了，頁首把主按鈕本身改成 loading 狀態（`同步中…`）並停用即可，不需要額外一顆 badge。
  2. 右下角 Toast 的「查看明細」只是灰色純文字，看不出是可點擊按鈕；應比照 Sonner 標準做成右側獨立 outline/ghost 小按鈕，且點擊後直接打開該次工作的抽屜。
  3. 沒交代「失敗（failed）」或「部分失敗（partial）」時的 Toast 樣式與停留時間（失敗通知不應自動快速消失）。

### 畫面 7：其他狀態
- **優點**：有考慮到 iframe 握手（等待登入）、RBAC 權限不足與骨架屏，工程思維完整。
- **問題**：
  1. **骨架屏 Layout Shift**：載入中只畫了 3 張統計卡，實際畫面是 4 張！骨架必須精確對應 4 張卡 + Tabs + 表格列，否則載入完會跳動。
  2. **缺少關鍵邊界狀態**：沒有畫出「初次使用 / 空狀態（尚無任何模型或工作紀錄）」、「搜尋/篩選無結果（附一鍵清除篩選）」、「API 請求失敗（500 / 網路中斷，附重試按鈕）」。
  3. 「沒有權限」畫面的「疑難排解」按鈕目的不明，不如直接內嵌 2 句具體排查提示，少一次點擊。
  4. 「等待 LiteLLM 登入」8 秒超時後的檢查清單畫面應該附一顆「重新連接」按鈕，而不是只能叫使用者重整整個 LiteLLM。

---

## 三、對 5 個待決定事項的選擇與理由

| 待決定事項 | 我的選擇 | 理由 |
| :--- | :--- | :--- |
| **1. 操作按鈕** | **兩顆按鈕 + `⋯` 選單**（不要四顆並排，也不要非標準 Split Button） | 四顆並排在 iframe 內太擠且視覺權重打架（使用者不知道平常該按哪顆）。日常 90% 的操作是「試跑套用」或「完整同步」，這兩顆放頁首；低頻的「只取得清單」「只套用目前清單」收進標準 shadcn `DropdownMenu`（`⋯` 圖示按鈕）。 |
| **2. 統計卡** | **維持四張架構，不換「今天新增/移除」，但修改第 3、4 張內容** | 「今天新增/移除」大多數時候都是 `0`，沒有監控價值。保留「上線模型」「供應商」「最近同步」，將第 3 張「需要處理」改為「健康檢查未通過（Unhealthy）」去除誤導，並把第 4 張主數值改為相對時間。 |
| **3. 模型表** | **分頁，預設每頁 50 筆（可切換 25 / 50 / 100）** | 在 iframe 內整頁捲動幾百筆模型體驗差且效能不佳；但每頁 25 筆對 120 筆資料來說翻頁太頻繁。50 筆剛好在 1–3 頁內看完，並搭配搜尋/篩選使用。 |
| **4. 工作明細** | **右側抽屜（Sheet）** | 撤回清單常有 20–60 筆，表格內展開會把 10 筆紀錄表撐爆且難對照其他列。右側抽屜符合 LiteLLM Logs 的原生習慣，只要修掉抽屜內 model ID 被截斷的問題即可。 |
| **5. 介面語言** | **單一語言，不做切換；強烈建議改全英文** | 這是單純的 Admin plugin，做 i18n 切換是過度設計。既然目標是「看起來像 LiteLLM 原生」，而 LiteLLM 全站與本系統所有狀態值（`active`、`unhealthy`、`apply`、`discover`）都是英文，全英文才能徹底消除中英縫合感。若團隊堅持繁中，則只做繁中並嚴格統一表頭詞彙，不做切換。 |

---

## 四、心中「滿意版本」的具體規格

以下以**「全英文對齊 LiteLLM 原生」**為推薦規格（若最終決議採繁中，括號內為對應繁中文案），可直接對應 `hono/jsx/dom` + shadcn CSS token 實作。

### 1. 全域設計系統與版面
- **Token**：直接對齊 LiteLLM `globals.css`（`--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--border`, `--primary`, `--destructive`, `--radius: 0.5rem`），深淺色跟隨系統 `prefers-color-scheme`。
- **字型**：`Inter, system-ui, sans-serif`；所有 model ID、數值、時間、耗時使用 `font-variant-numeric: tabular-nums`（ID 用 `ui-monospace`）。
- **語意色（克制使用）**：
  - `active` / `success` / `enabled`：subtle emerald dot + neutral/emerald tint badge
  - `unhealthy` / `partial`：subtle amber dot + amber tint badge
  - `failed` / `provider error`：destructive red dot + destructive tint badge
  - `discovered` / `removed` / `disabled`：muted gray outline badge

### 2. PageHeader（保留並精簡）
- **左側**：`Boxes`（lucide, 20px）+ `Free Model Sync`（24px, `font-semibold`）；副標題一行簡述（`Discover free models across providers, health-check, and sync into LiteLLM.` / `探索各供應商免費模型，經健康檢查後同步至 LiteLLM`）。
- **右側操作區（刪掉「閒置」與「執行中」獨立 badge）**：
  1. **`Dry-run Apply`**（`Button variant="outline"`，FlaskConical icon）：點下去直接執行 `apply (dry-run)`，不跳確認框；`title` 註明 `Preview LiteLLM changes from current discovered list (no discover, no writes)`.
  2. **`Sync Now`**（`Button variant="default"`，RefreshCw icon）：點下去跳確認框，確認後執行 `run (discover + apply)`。執行中按鈕變為 disabled 並顯示旋轉 spinner + `Syncing…`。
  3. **`⋯`**（`Button variant="outline" size="icon"`，MoreHorizontal icon，標準 `DropdownMenu`）：
     - `Discover Only` — `Fetch free model lists from providers (does not touch LiteLLM)`（點擊直接執行，不需確認）
     - `Apply Only` — `Sync current list to LiteLLM without re-discovering`（點擊跳確認框）

### 3. 執行中與錯誤橫幅（PageHeader 正下方，有狀態才出現）
- **執行中 Banner**（背景 `var(--muted)`，border `var(--border)`，radius `var(--radius)`）：
  - 左側 spinner + 標題 `Running: apply (probe & health check)` + 副標 `Elapsed 1m 12s · Safe to leave this page, job continues in background.`
  - 出現此橫幅時，自動輪詢頻率切為每 3 秒，Tabs 右側文案同步變成 `Auto-refreshing every 3s`。
- **異常警示 Banner**（僅在任一供應商有 `last_error` 或最新一次工作為 `failed` 時出現，destructive subtle 樣式）：
  - 例：`1 provider failed to fetch models (openrouter).` + 右側按鈕 `View Providers`。

### 4. 四張統計卡（保留 4 格 Grid，改為可點擊 `<button>` 元件）
每張卡統一為可聚焦 `<button>`，hover 時邊框加深（`border-foreground/20`），右上角 icon 固定 16px：
1. **Active Models（上線模型）**：主數值 `50`，副標 `Across 6 providers` → 點擊切到 `Models` 分頁並篩選 `status = active`。
2. **Providers（供應商）**：主數值 `6 / 7`，副標 `Enabled / Total`（若有抓取錯誤則顯示紅字 `· 1 error`）→ 點擊切到 `Providers` 分頁。
3. **Unhealthy Models（未通過健檢）**：主數值 `44`，副標 `22 discovered · 4 removed` → 點擊切到 `Models` 分頁並篩選 `status = unhealthy`。
4. **Last Sync（最近同步）**：主數值相對時間 `12m ago`（`title` 顯示精確時間 `2026-12-22 16:49:12`），副標 `apply · success · 6.2m` → 點擊切到 `Runs` 分頁並直接開啟最新一筆明細抽屜。

### 5. Line Tabs + 更新列（保留並補上手動重新整理）
- 左側 Line Tabs：`Providers (7)`、`Models (120)`、`Runs (10)`。
- 右側：`Updated 3s ago · Auto 30s`（執行中改為 `Auto 3s`）+ 一顆 **`Refresh` 圖示按鈕**（`Button variant="ghost" size="icon-sm"`，手動立即重拉資料）。

### 6. 分頁 1：Providers 表格（保留並增強互動）
- **欄位（7 欄，比線稿精簡且數字邏輯清楚）**：
  - `Provider`（供應商名稱 + 若有 `last_error` 在名稱旁顯示紅色 `AlertCircle` 按鈕，點擊彈出可複製的 Error Popover）
  - `Status`（`Enabled` / `Disabled` badge）
  - `Credential`（具名憑證）
  - `In Catalog`（清單上總數）
  - `Breakdown`（或維持 `Active` / `Discovered` / `Unhealthy` 三欄右對齊，但與 `Removed` 中間以視覺弱化區隔）
  - `Removed`（muted 數字，避免讓人誤以為要加進 `In Catalog`）
  - `Last Fetched`（相對時間 + `title` 精確時間）
- **互動**：整列可點擊，點擊後直接跳轉至 `Models` 分頁並預選該供應商。

### 7. 分頁 2：Models 表格（精簡欄位、修掉 Tooltip 陷阱）
- **工具列**：
  - 搜尋框（`Search model ID or error…`）
  - 下拉：`All Providers`
  - 下拉：`All Statuses`（`active` / `discovered` / `unhealthy` / `removed`）
  - 有任一篩選時出現 `Reset` 按鈕
  - 右側顯示 `44 / 120 models`
- **欄位（6 欄，刪除 `標記` 欄與獨立 `失敗` 欄）**：
  1. `Model`：上行短名稱（粗體）；**僅在完整 ID 與短名稱不同時**於下行顯示等寬小字完整 ID；hover 出現極簡 `Copy` 圖示按鈕複製完整 ID。
  2. `Provider`
  3. `Status`：狀態 badge；若為 `blocked` 或 `off-catalog` 在旁邊補一個小 outline tag；若連續失敗次數 > 0，顯示 muted 次數如 `×2`。
  4. `Modality`（`text->text`、`text+image->text`，等寬字）
  5. `Context`（右對齊，可點擊表頭排序）
  6. `Last Error`：單行截斷 + **點擊開啟 Popover（顯示完整錯誤訊息 + 一鍵複製按鈕）**，不依賴 hover tooltip。
- **分頁列**：底部顯示 `1–50 of 120`，右側提供每頁筆數選擇（`25 / 50 / 100`，預設 `50`）與 `Previous / Next`。

### 8. 分頁 3：Runs 表格 + 右側明細抽屜（精簡表格、不截斷抽屜）
- **表格欄位（6 欄，從 11 欄大瘦身）**：
  1. `Started`（時間）
  2. `Job`（`run` / `discover` / `apply`，若為試跑則附 `dry-run` outline badge）
  3. `Status`（`success` / `partial` / `failed` badge）
  4. `Duration`（右對齊）
  5. `Summary`（依工作類型顯示精簡摘要：discover 顯示 `Found +0 · Lost -1`；apply 顯示 `+1 added · -1 removed · 22 rolled back`；有錯誤時附加紅色 `· 2 errors`）
  6. `ChevronRight`（提示可開啟抽屜）
- **右側明細抽屜（Sheet，寬度 `min(520px, 90vw)`）**：
  - 支援 `Esc` 關閉、點擊遮罩關閉、關閉後焦點回到原表格列。
  - Header：`apply · 12/22 16:49` + Status badge + `6.2m` + 關閉鈕。
  - 4 格摘要數字卡（依 `discover` 或 `apply` 動態顯示對應的 4 個指標，不要顯示一堆無意義的 `—`）。
  - 清單區塊順序：**`Errors`（置頂，若有）→ `Added` → `Removed` → `Rolled Back`（預設顯示前 5 筆，按鈕展開全部）**。
  - **每筆模型卡片改兩行不截斷**：上行短名稱 + 右側 `Copy` 按鈕，下行等寬完整 model ID（`word-break: break-all`）。
  - 底部 `Provider Summary` 保留但預設可折疊或精簡列表。

### 9. 確認對話框與 Toast
- **確認對話框（AlertDialog，兩顆按鈕）**：
  - 依動作區分文案：
    - `run`：標題 `Run full sync?` / 說明 `Fetches latest free model lists from enabled providers, probes new candidates with health checks, and adds/removes models in LiteLLM. This may take several minutes.` / 按鈕：`Cancel`、`Run Sync`。
    - `apply`：標題 `Apply current list to LiteLLM?` / 說明 `Uses the currently discovered list (without re-fetching providers) to add/remove models in LiteLLM.` / 按鈕：`Cancel`、`Apply Now`。
  - **刪除「改成試跑」第三顆按鈕**，改於說明末行提供次要文字提示（`Not sure? Cancel and use "Dry-run Apply" first.`）。
- **完成通知（Toast，右下角）**：
  - 成功：`Sync completed` / `+1 added, -1 removed, 22 rolled back` + 右側獨立按鈕 **`View details`**（自動 6 秒消失）。
  - 失敗或部分失敗：`Sync finished with errors`（destructive/amber 圖示）+ **`View details`**，**不自動消失**直到手動關閉。

### 10. 邊界與載入狀態（補齊畫面 7 缺口）
- **Skeleton**：精確對應 **4 張統計卡** + Tabs + 5 列佔位表格，避免 CLS。
- **Waiting for LiteLLM**：保留 8 秒超時展開檢查清單（`LITELLM_SALT_KEY`、plugin 名稱），補上 **`Retry connection`** 按鈕。
- **Unauthorized (`proxy_admin` required)**：直接內嵌 2 行說明（目前角色、所需角色與聯絡管理員提示），移除不明去向的「疑難排解」按鈕。
- **補上三個 Empty / Error 狀態**：
  1. 尚未執行過同步：顯示引導空狀態 + 直接觸發 `Discover Only` 或 `Sync Now` 的按鈕。
  2. 模型篩選無結果：`No models match your filters` + `Reset filters` 按鈕。
  3. API 載入失敗：顯示錯誤訊息 + `Retry` 按鈕。
