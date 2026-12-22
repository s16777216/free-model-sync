/// <reference path="../pb_data/types.d.ts" />
// 建立 providers / models / sync_runs，並預設建立 openrouter 與 groq 兩個供應商。
// 所有 API Rules 皆為 null：只有 Superuser（Admin UI 與 Hono 後端）可讀寫。

const PROVIDERS = ["openrouter", "groq"];

migrate((app) => {
  const providers = new Collection({
    name: "providers",
    type: "base",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "name", type: "select", required: true, maxSelect: 1, values: PROVIDERS },
      { name: "enabled", type: "bool" },
      { name: "mode", type: "select", required: true, maxSelect: 1, values: ["auto", "manual"] },
      { name: "include_pattern", type: "text" },
      { name: "exclude_pattern", type: "text" },
      { name: "healthcheck", type: "bool" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_providers_name ON providers (name)"],
  });
  app.save(providers);

  const models = new Collection({
    name: "models",
    type: "base",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "provider", type: "select", required: true, maxSelect: 1, values: PROVIDERS },
      { name: "model_id", type: "text", required: true },
      { name: "pinned", type: "bool" },
      { name: "blocked", type: "bool" },
      {
        name: "status",
        type: "select",
        maxSelect: 1,
        values: ["discovered", "active", "unhealthy", "removed"],
      },
      { name: "context_length", type: "number", onlyInt: true, min: 0 },
      { name: "fail_count", type: "number", onlyInt: true, min: 0 },
      { name: "last_seen", type: "date" },
      { name: "last_checked", type: "date" },
      { name: "last_error", type: "text", max: 2000 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_models_provider_model ON models (provider, model_id)"],
  });
  app.save(models);

  const runs = new Collection({
    name: "sync_runs",
    type: "base",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["running", "success", "partial", "failed"],
      },
      { name: "trigger", type: "select", required: true, maxSelect: 1, values: ["cron", "manual"] },
      { name: "dry_run", type: "bool" },
      { name: "started", type: "date" },
      { name: "finished", type: "date" },
      { name: "providers", type: "json" },
      { name: "added", type: "json" },
      { name: "removed", type: "json" },
      { name: "errors", type: "json" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ],
    indexes: ["CREATE INDEX idx_sync_runs_created ON sync_runs (created)"],
  });
  app.save(runs);

  // 預設供應商設定（之後可在 Admin UI 調整）
  const seeds = [
    {
      name: "openrouter",
      enabled: true,
      mode: "auto",
      include_pattern: "",
      exclude_pattern: "",
      healthcheck: true,
    },
    {
      name: "groq",
      enabled: true,
      mode: "auto",
      include_pattern: "",
      // 排除語音、TTS、安全防護等非聊天模型
      exclude_pattern: "whisper|tts|guard|orpheus",
      healthcheck: true,
    },
  ];
  for (const seed of seeds) {
    const record = new Record(providers);
    for (const [key, value] of Object.entries(seed)) {
      record.set(key, value);
    }
    app.save(record);
  }
}, (app) => {
  for (const name of ["sync_runs", "models", "providers"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
