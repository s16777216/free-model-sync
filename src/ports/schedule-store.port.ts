import type { ScheduleSettings } from '../domain/schedule.js';

export interface StoredSchedule extends ScheduleSettings {
  /** 最後修改時間；沒有紀錄時是 null */
  updatedAt: string | null;
  /** 最後在 plugin 頁面修改的 LiteLLM 使用者 id；在 Admin UI 修改時是空字串 */
  updatedBy: string;
}

/** 排程同步設定（PocketBase sync_schedule） */
export interface ScheduleStore {
  /** 沒有紀錄時建立預設值（關閉）並回傳 */
  getSchedule(): Promise<StoredSchedule>;
  saveSchedule(settings: ScheduleSettings, userId: string): Promise<StoredSchedule>;
}
