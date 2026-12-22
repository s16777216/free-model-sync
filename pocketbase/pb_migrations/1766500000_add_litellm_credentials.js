/// <reference path="../pb_data/types.d.ts" />
// 改為不需要供應商金鑰：
// - providers.litellm_credential：LiteLLM 具名憑證（Credentials）名稱，deployment 以 litellm_credential_name 引用
// - sync_runs.rejected：試探加入後沒通過 LiteLLM 健康檢查而撤回的 deployment

migrate((app) => {
  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.add(new TextField({ name: "litellm_credential" }));
  app.save(providers);

  // 既有紀錄預設與供應商同名（沒填時程式也會退回供應商名稱）
  for (const record of app.findAllRecords("providers")) {
    if (!record.getString("litellm_credential")) {
      record.set("litellm_credential", record.getString("name"));
      app.save(record);
    }
  }

  const runs = app.findCollectionByNameOrId("sync_runs");
  runs.fields.add(new JSONField({ name: "rejected" }));
  app.save(runs);
}, (app) => {
  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.removeByName("litellm_credential");
  app.save(providers);

  const runs = app.findCollectionByNameOrId("sync_runs");
  runs.fields.removeByName("rejected");
  app.save(runs);
});
