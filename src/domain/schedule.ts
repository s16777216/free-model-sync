/** 排程同步的設定（PocketBase sync_schedule 的唯一一筆紀錄） */
export interface ScheduleSettings {
  enabled: boolean;
  /** 5 欄位的 cron 運算式：分 時 日 月 星期 */
  cron: string;
  /** IANA 時區，例如 Asia/Taipei */
  timezone: string;
}

export const DEFAULT_SCHEDULE: ScheduleSettings = { enabled: false, cron: '0 4 * * *', timezone: 'UTC' };

/** 兩次排程之間至少要隔多久：完整同步要跑好幾分鐘，健康檢查也會用掉供應商的免費額度 */
export const MIN_INTERVAL_MINUTES = 60;

export type ScheduleProblem =
  | { field: 'timezone'; reason: 'invalid' }
  | { field: 'cron'; reason: 'fields' | 'invalid' | 'never' | 'too_frequent'; detail?: string };

export type ScheduleCheck = { ok: true; next: Date[] } | ({ ok: false } & ScheduleProblem);

// 這個檔案不依賴 croner，plugin 前端也會引用；計算執行時間在 schedule-check.ts

export function isValidTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** 給錯誤訊息用的英文說明（plugin 前端會改用自己的翻譯） */
export function describeProblem(p: ScheduleProblem): string {
  if (p.field === 'timezone') return 'Unknown time zone';
  switch (p.reason) {
    case 'fields':
      return 'A cron expression needs 5 fields: minute hour day month weekday';
    case 'never':
      return 'This cron expression never runs';
    case 'too_frequent':
      return `Scheduled syncs can run at most once every ${MIN_INTERVAL_MINUTES} minutes`;
    default:
      return p.detail ? `Invalid cron expression: ${p.detail}` : 'Invalid cron expression';
  }
}
