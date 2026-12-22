/// <reference path="../pb_data/types.d.ts" />
// openrouter/free 是 OpenRouter 的免費模型路由器，每次請求會隨機轉給某個免費模型，
// 行為與能力都不固定，預設不加入 LiteLLM。
// exclude_pattern 是空的才設定；已經自訂過的就在後面附加，不覆寫使用者的設定。

const PATTERN = "^openrouter/free$";

migrate((app) => {
  let record;
  try {
    record = app.findFirstRecordByData("providers", "name", "openrouter");
  } catch (_) {
    return; // 沒有 openrouter 供應商
  }
  const current = (record.getString("exclude_pattern") || "").trim();
  if (current.includes(PATTERN)) return;
  record.set("exclude_pattern", current ? `${current}|${PATTERN}` : PATTERN);
  app.save(record);
}, (app) => {
  let record;
  try {
    record = app.findFirstRecordByData("providers", "name", "openrouter");
  } catch (_) {
    return;
  }
  const current = record.getString("exclude_pattern") || "";
  const next = current === PATTERN ? "" : current.replace(`|${PATTERN}`, "");
  if (next === current) return;
  record.set("exclude_pattern", next);
  app.save(record);
});
