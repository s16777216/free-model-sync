/**
 * 供應商模型 id → LiteLLM 上的短名稱：
 * - 只留最後一段：google/gemma-4-31b-it:free → gemma-4-31b-it
 * - 去掉免費後綴（OpenRouter 的 :free、OpenCode Zen 的 -free）與「最新版別名」的 ~ 開頭：
 *   ~z-ai/glm-latest:free → glm-latest、nemotron-3.5-lightning-free → nemotron-3.5-lightning
 *
 * 不同供應商的同一個模型會得到相同名稱，也可能和手動加的模型同名；
 * 這是刻意的：LiteLLM 會把同名的 deployment 當成同一組輪流分配請求。
 */
export function shortModelName(modelId: string): string {
  const last = modelId.split('/').filter(Boolean).pop() ?? modelId;
  const name = last.replace(/^~/, '').replace(/[:-]free$/i, '');
  return name || modelId;
}
