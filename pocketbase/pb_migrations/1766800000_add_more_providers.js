/// <reference path="../pb_data/types.d.ts" />
// 新增 OpenCode Zen、NVIDIA NIM、Google AI Studio（gemini）、Mistral、Cloudflare Workers AI。
// 預設停用：先在 LiteLLM 建好具名憑證、把名稱填進 litellm_credential，再到 Admin UI 啟用。
// 已存在同名的供應商時不覆寫。

const DEFAULT_ALLOWED = ["text->text", "text+image->text"];

const SEEDS = [
  { name: "opencode", exclude_pattern: "" },
  // 清單混了 embedding、安全防護、偵測等非聊天模型，且 models.dev 不一定有類型資料
  {
    name: "nvidia",
    exclude_pattern:
      "embed|guard|nemoguard|clip|retriever|rerank|detector|detection|gliner|pii|calibration|reward|translate|parakeet|riva|starcoder",
  },
  // 排除研究代理、機器人、TTS、實驗版等特殊用途模型
  { name: "gemini", exclude_pattern: "deep-research|robotics|tts|learnlm|customtools|gemini-exp|gemini-gemma" },
  // 排除帶日期的版本（保留 -latest 等別名，避免同一模型重複試探）、FIM 補全與 CLI 專用模型
  { name: "mistral", exclude_pattern: "-\\d{4}$|fim|vibe-cli|labs-|mamba" },
  // 排除 LoRA 基底、安全防護與舊版量化模型
  { name: "cloudflare", exclude_pattern: "lora|guard|llama-2-|fp16|int8" },
];

const NEW_NAMES = SEEDS.map((s) => s.name);

/** providers.name 與 models.provider 是選單欄位，要先加入新的供應商名稱 */
function setSelectValues(app, collectionName, fieldName, update) {
  const collection = app.findCollectionByNameOrId(collectionName);
  const field = collection.fields.getByName(fieldName);
  field.values = update(field.values);
  app.save(collection);
}

migrate((app) => {
  const add = (values) => [...values, ...NEW_NAMES.filter((n) => !values.includes(n))];
  setSelectValues(app, "providers", "name", add);
  setSelectValues(app, "models", "provider", add);

  const providers = app.findCollectionByNameOrId("providers");
  for (const seed of SEEDS) {
    try {
      app.findFirstRecordByData("providers", "name", seed.name);
      continue; // 已存在
    } catch (_) {
      // 不存在才新增
    }
    const record = new Record(providers);
    record.set("name", seed.name);
    record.set("enabled", false);
    record.set("mode", "auto");
    record.set("include_pattern", "");
    record.set("exclude_pattern", seed.exclude_pattern);
    record.set("allowed_modalities", DEFAULT_ALLOWED);
    record.set("healthcheck", true);
    record.set("litellm_credential", seed.name);
    app.save(record);
  }
}, (app) => {
  for (const name of NEW_NAMES) {
    for (const model of app.findRecordsByFilter("models", "provider = {:p}", "", 0, 0, { p: name })) {
      app.delete(model);
    }
    try {
      app.delete(app.findFirstRecordByData("providers", "name", name));
    } catch (_) {
      // 已不存在
    }
  }
  const remove = (values) => values.filter((v) => !NEW_NAMES.includes(v));
  setSelectValues(app, "providers", "name", remove);
  setSelectValues(app, "models", "provider", remove);
});
