/// <reference path="../pb_data/types.d.ts" />
// 移除 OpenCode Zen：免費模型只給 OpenCode 自己的工具使用，透過 API 很快就被限流，無法穩定使用。
// 刪掉 opencode 的模型與供應商紀錄，並從選單欄位拿掉這個名稱。
// LiteLLM 上若還有由本服務建立的 opencode deployment，下一次 apply 會自動移除。

const NAME = "opencode";

function setSelectValues(app, collectionName, fieldName, update) {
  const collection = app.findCollectionByNameOrId(collectionName);
  const field = collection.fields.getByName(fieldName);
  field.values = update(field.values);
  app.save(collection);
}

migrate((app) => {
  for (const model of app.findRecordsByFilter("models", "provider = {:p}", "", 0, 0, { p: NAME })) {
    app.delete(model);
  }
  try {
    app.delete(app.findFirstRecordByData("providers", "name", NAME));
  } catch (_) {
    // 已不存在
  }
  const remove = (values) => values.filter((v) => v !== NAME);
  setSelectValues(app, "providers", "name", remove);
  setSelectValues(app, "models", "provider", remove);
}, (app) => {
  // 只還原選項與停用的供應商紀錄；刪掉的模型紀錄下次 discover 不會再回來（程式已沒有 adapter）
  const add = (values) => (values.includes(NAME) ? values : [...values, NAME]);
  setSelectValues(app, "providers", "name", add);
  setSelectValues(app, "models", "provider", add);
  try {
    app.findFirstRecordByData("providers", "name", NAME);
  } catch (_) {
    const record = new Record(app.findCollectionByNameOrId("providers"));
    record.set("name", NAME);
    record.set("enabled", false);
    record.set("mode", "auto");
    record.set("include_pattern", "");
    record.set("exclude_pattern", "");
    record.set("allowed_modalities", ["text->text", "text+image->text"]);
    record.set("healthcheck", true);
    record.set("litellm_credential", NAME);
    app.save(record);
  }
});
