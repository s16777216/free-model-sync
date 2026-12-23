/// <reference path="../pb_data/types.d.ts" />
// 把同一次觸發的工作紀錄串起來（plugin 頁面顯示「Full sync · step 2 of 2」用）：
// - request：觸發的請求（run 會依序產生 discover 與 apply 兩筆）
// - group_id：同一次觸發的紀錄共用
// - step：在這次觸發中的第幾步，從 1 開始
// 既有紀錄留空，畫面上照舊顯示單一工作。

migrate((app) => {
  const runs = app.findCollectionByNameOrId("sync_runs");
  runs.fields.add(
    new SelectField({ name: "request", maxSelect: 1, values: ["run", "discover", "apply"] }),
  );
  runs.fields.add(new TextField({ name: "group_id", max: 64 }));
  runs.fields.add(new NumberField({ name: "step", onlyInt: true, min: 0 }));
  app.save(runs);
}, (app) => {
  const runs = app.findCollectionByNameOrId("sync_runs");
  runs.fields.removeByName("request");
  runs.fields.removeByName("group_id");
  runs.fields.removeByName("step");
  app.save(runs);
});
