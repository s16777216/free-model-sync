# 第二輪評審｜codex

**有條件同意。** 三個操作入口、四張同源統計卡、每頁 50 筆且可調整、右側抽屜、集中管理的英文文案，都接受。七家供應商的四種模型狀態已與總數對上。剩下的問題集中在預覽承諾與工作紀錄的可信度。

## 必須修改

1. **畫面 1、5、6｜把清單來源寫在動作當下。** 完整同步確認框的「Cancel and use Preview changes first」暗示可預覽這次完整同步。把這句移到 Preview 入口，改成可見說明「Uses saved lists. No new fetch or LiteLLM writes.」，結果用「Would add / remove」。完整同步確認框明寫可能新增與移除，將「Right now」改為「Before sync」，避免把目前 30 筆待檢查讀成這次預計處理的數字。套用現有清單遇到取單失敗時，確認框列出會沿用舊資料的供應商及其最後成功時間。
2. **畫面 3、4、7｜步驟與明細用同一個完整同步識別碼。** 單有 trigger 類型只能知道兩筆紀錄都由完整同步觸發。新增共用執行 ID，並保留觸發類型與步驟，讓橫幅的 View job、完成通知與紀錄指向同一次執行。舊紀錄或後端尚無執行 ID 時，各自顯示 Discover／Apply，省略「step N of 2」與跨步連結。Last sync 的結果與耗時取同一工作範圍。
3. **畫面 4｜當前錯誤移出歷史撤回清單的因果敘事。** 「Current error」緊貼每筆歷史撤回，容易被當成當時原因。撤回區標明「Rollback reasons were not recorded」，每筆提供「View current model」連到現況；若保留當前錯誤，放在可展開的「Current model status」區塊，附觀測時間。

## nice-to-have

- 畫面 1、2 的四張卡共用可辨識的連結樣式，包含常駐的小箭頭與清楚的焦點環，方便預先辨識哪些摘要能點。
- 畫面 7 的執行中按鈕移除轉圈，讓橫幅承擔唯一的進度指示，與 HTML 規格一致。
