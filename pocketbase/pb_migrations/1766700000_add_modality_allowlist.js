/// <reference path="../pb_data/types.d.ts" />
// 模型類型白名單：
// - providers.allowed_modalities：JSON 字串陣列，例如 ["text->text", "text+image->text"]；含 "*" 代表不過濾
// - models.modality：discover 記錄的模型類型，方便在 Admin UI 檢視

const DEFAULT_ALLOWED = ["text->text", "text+image->text"];

migrate((app) => {
  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.add(new JSONField({ name: "allowed_modalities" }));
  app.save(providers);

  for (const record of app.findAllRecords("providers")) {
    record.set("allowed_modalities", DEFAULT_ALLOWED);
    app.save(record);
  }

  const models = app.findCollectionByNameOrId("models");
  models.fields.add(new TextField({ name: "modality" }));
  app.save(models);
}, (app) => {
  const providers = app.findCollectionByNameOrId("providers");
  providers.fields.removeByName("allowed_modalities");
  app.save(providers);

  const models = app.findCollectionByNameOrId("models");
  models.fields.removeByName("modality");
  app.save(models);
});
