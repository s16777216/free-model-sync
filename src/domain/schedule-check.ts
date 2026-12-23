import { Cron } from 'croner';
import { isValidTimezone, MIN_INTERVAL_MINUTES, type ScheduleCheck } from './schedule.js';

/**
 * 檢查 cron 運算式與時區，通過時回傳接下來的執行時間（最多 count 次）。
 * 只接受 5 個欄位（不接受秒與 @daily 之類的別名），並要求每次至少間隔 MIN_INTERVAL_MINUTES。
 */
export function checkSchedule(cron: string, timezone: string, from: Date = new Date(), count = 3): ScheduleCheck {
  if (!isValidTimezone(timezone)) return { ok: false, field: 'timezone', reason: 'invalid' };
  const pattern = cron.trim();
  if (pattern.split(/\s+/).length !== 5) return { ok: false, field: 'cron', reason: 'fields' };

  let runs: Date[];
  try {
    // 只用來計算時間，不會真的排程（paused）
    runs = new Cron(pattern, { timezone, paused: true }).nextRuns(Math.max(count, 25), from);
  } catch (err) {
    return { ok: false, field: 'cron', reason: 'invalid', detail: err instanceof Error ? err.message : String(err) };
  }
  if (runs.length === 0) return { ok: false, field: 'cron', reason: 'never' };
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].getTime() - runs[i - 1].getTime() < MIN_INTERVAL_MINUTES * 60_000) {
      return { ok: false, field: 'cron', reason: 'too_frequent' };
    }
  }
  return { ok: true, next: runs.slice(0, count) };
}
