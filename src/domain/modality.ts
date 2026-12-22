// 模型類型（modality），格式與 OpenRouter 相同：輸入以 + 連接，-> 之後是輸出，例如 text+image->text

export interface Modality {
  inputs: string[];
  outputs: string[];
}

/** 預設白名單：純文字對話，以及看圖回答 */
export const DEFAULT_ALLOWED_MODALITIES = ['text->text', 'text+image->text'];

/** 白名單中的萬用字元：不過濾類型 */
export const ANY_MODALITY = '*';

/** 正規化：去重、小寫，text 排第一、其餘依字母排序，讓相同組合永遠是同一個字串 */
function normalize(list: string[]): string[] {
  const unique = [...new Set(list.map((m) => m.trim().toLowerCase()).filter(Boolean))];
  return unique.sort((a, b) => (a === 'text' ? -1 : b === 'text' ? 1 : a.localeCompare(b)));
}

export function modality(inputs: string[], outputs: string[]): Modality {
  return { inputs: normalize(inputs), outputs: normalize(outputs) };
}

export function formatModality(m: Modality): string {
  return `${m.inputs.join('+') || '?'}->${m.outputs.join('+') || '?'}`;
}

/** 解析 text+image->text；格式不對時拋出錯誤 */
export function parseModality(value: string): Modality {
  const parts = value.split('->');
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
    throw new Error(`模型類型格式錯誤「${value}」，應為像 text+image->text 的格式`);
  }
  return modality(parts[0].split('+'), parts[1].split('+'));
}

/**
 * 「支援即可」的比對：模型的輸出必須和白名單項目完全相同，輸入則只要包含白名單項目的所有輸入。
 * 例如 text+image+video->text 符合 text+image->text（多支援影片不影響）；
 * text+image->text+audio 不符合（多輸出音訊）。
 * 白名單含 * 時不過濾；空白名單視為預設值。
 */
export function matchesAllowedModalities(model: Modality, allowed: string[]): boolean {
  const list = allowed.length > 0 ? allowed : DEFAULT_ALLOWED_MODALITIES;
  if (list.some((a) => a.trim() === ANY_MODALITY)) return true;
  return list.some((entry) => {
    const want = parseModality(entry);
    const sameOutputs =
      want.outputs.length === model.outputs.length &&
      want.outputs.every((o) => model.outputs.includes(o));
    return sameOutputs && want.inputs.every((i) => model.inputs.includes(i));
  });
}
