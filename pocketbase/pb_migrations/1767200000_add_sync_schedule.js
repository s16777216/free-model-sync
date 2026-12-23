/// <reference path="../pb_data/types.d.ts" />
// 新增排程同步的設定：sync_schedule 只有一筆紀錄，預設關閉（每天 04:00 UTC）。
// hono 每分鐘讀一次，所以在 Admin UI 直接修改也會生效；LiteLLM plugin 頁面也能修改。
// 排程觸發的工作在 sync_runs.trigger 記為 cron（這個選項在建立 sync_runs 時就有了）。

migrate((app) => {
  const collection = new Collection({
    name: "sync_schedule",
    type: "base",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "enabled", type: "bool" },
      { name: "cron", type: "text", required: true, max: 100 },
      { name: "timezone", type: "text", required: true, max: 100 },
      // 最後修改的 LiteLLM 使用者 id；在 Admin UI 修改時不會更新
      { name: "updated_by", type: "text", max: 200 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
  });
  app.save(collection);

  const record = new Record(collection);
  record.set("enabled", false);
  record.set("cron", "0 4 * * *");
  record.set("timezone", "UTC");
  record.set("updated_by", "");
  app.save(record);
}, (app) => {
  try {
    app.delete(app.findCollectionByNameOrId("sync_schedule"));
  } catch (_) {
    // 已不存在
  }
});
