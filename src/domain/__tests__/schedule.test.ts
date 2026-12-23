import { describe, expect, it } from 'vitest';
import { checkSchedule } from '../schedule-check.js';
import { describeProblem, isValidTimezone } from '../schedule.js';

const from = new Date('2026-12-23T00:00:00Z');

describe('checkSchedule', () => {
  it('依時區計算接下來的執行時間', () => {
    const result = checkSchedule('0 4 * * *', 'Asia/Taipei', from);
    expect(result).toEqual({
      ok: true,
      next: [
        new Date('2026-12-23T20:00:00Z'),
        new Date('2026-12-24T20:00:00Z'),
        new Date('2026-12-25T20:00:00Z'),
      ],
    });
  });

  it('每小時一次可以，更頻繁的不行', () => {
    expect(checkSchedule('0 * * * *', 'UTC', from).ok).toBe(true);
    expect(checkSchedule('*/30 * * * *', 'UTC', from)).toMatchObject({ ok: false, field: 'cron', reason: 'too_frequent' });
    // 同一小時內跑兩次也算太頻繁
    expect(checkSchedule('0,10 4 * * *', 'UTC', from)).toMatchObject({ ok: false, reason: 'too_frequent' });
  });

  it('只接受 5 個欄位', () => {
    expect(checkSchedule('0 0 4 * * *', 'UTC', from)).toMatchObject({ ok: false, field: 'cron', reason: 'fields' });
    expect(checkSchedule('@daily', 'UTC', from)).toMatchObject({ ok: false, reason: 'fields' });
    expect(checkSchedule('  0   4 * *  * ', 'UTC', from).ok).toBe(true);
  });

  it('無效的運算式、不會執行的日期與未知時區', () => {
    expect(checkSchedule('61 * * * *', 'UTC', from)).toMatchObject({ ok: false, field: 'cron', reason: 'invalid' });
    expect(checkSchedule('0 4 30 2 *', 'UTC', from)).toMatchObject({ ok: false, field: 'cron', reason: 'never' });
    expect(checkSchedule('0 4 * * *', 'Nope/Zone', from)).toEqual({ ok: false, field: 'timezone', reason: 'invalid' });
    expect(isValidTimezone('')).toBe(false);
    expect(isValidTimezone('Europe/London')).toBe(true);
  });

  it('describeProblem 給出可讀的說明', () => {
    expect(describeProblem({ field: 'cron', reason: 'too_frequent' })).toContain('once every 60 minutes');
    expect(describeProblem({ field: 'timezone', reason: 'invalid' })).toBe('Unknown time zone');
  });
});
