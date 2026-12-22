import { z } from 'zod';

export const applyRequestSchema = z.object({
  /** true：不改動 LiteLLM、不寫入 models、不做健康檢查，只列出候選 */
  dryRun: z.boolean().default(false),
});

export type ApplyRequestDto = z.infer<typeof applyRequestSchema>;
