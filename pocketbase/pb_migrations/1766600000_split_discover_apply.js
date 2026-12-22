/// <reference path="../pb_data/types.d.ts" />
// 拆分「取得模型清單（discover）」與「更新 LiteLLM（apply）」：
// - models.listed：目前是否在免費清單上（discover 寫入，apply 依此決定候選）
// - providers.last_discovered_at / last_discovery_error：apply 據此判斷清單是否可信
// - sync_runs.kind / newly_listed / delisted：區分工作種類並記錄清單變化

migrate((app) => {
  const models = app.findCollectionByNameOrId("models");
  models.fields.add(new BoolField({ name: "listed" }));
  app.save(models);

  // 既有紀錄：還沒被移除的視為在清單上
  for (const record of app.findAllRecords("models")) {
    record.set("listed", record.getString("status") !== "removed");
    app.save(record);
  }

  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.add(new DateField({ name: "last_discovered_at" }));
  providers.fields.add(new TextField({ name: "last_discovery_error", max: 2000 }));
  app.save(providers);

  const runs = app.findCollectionByNameOrId("sync_runs");
  runs.fields.add(
    new SelectField({ name: "kind", maxSelect: 1, values: ["discover", "apply"] }),
  );
  runs.fields.add(new JSONField({ name: "newly_listed" }));
  runs.fields.add(new JSONField({ name: "delisted" }));
  app.save(runs);
}, (app) => {
  const models = app.findCollectionByNameOrId("models");
  models.fields.removeByName("listed");
  app.save(models);

  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.removeByName("last_discovered_at");
  providers.fields.removeByName("last_discovery_error");
  app.save(providers);

  const runs = app.findCollectionByNameOrId("sync_runs");
  for (const name of ["kind", "newly_listed", "delisted"]) {
    runs.fields.removeByName(name);
  }
  app.save(runs);
});
