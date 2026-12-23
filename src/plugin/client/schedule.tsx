import { useEffect, useRef, useState } from 'hono/jsx/dom';
import { Info } from 'lucide';
import { MIN_INTERVAL_MINUTES, type ScheduleProblem, type ScheduleSettings } from '../../domain/schedule.js';
import type { SchedulePreview, ScheduleState } from '../../services/scheduler.service.js';
import { previewSchedule } from './api.js';
import { fmtInZone, t } from './i18n.js';
import { Select } from './select.js';
import { Button, Icon, Switch, useModal } from './ui.js';

export type { ScheduleState };

/** 儲存失敗的原因：欄位錯誤顯示在欄位下方，其他顯示在對話框底部 */
export type ScheduleSaveError = { field?: 'cron' | 'timezone'; message: string };

const normalizeCron = (cron: string) => cron.trim().replace(/\s+/g, ' ');

const CUSTOM = 'custom';

function presets() {
  return [
    { value: '0 4 * * *', label: t.presetDaily },
    { value: '0 */12 * * *', label: t.presetEvery12h },
    { value: '0 */6 * * *', label: t.presetEvery6h },
    { value: '0 4 * * 1', label: t.presetWeekly },
  ];
}

/** 瀏覽器支援的 IANA 時區清單；一定包含 UTC 與目前的值 */
function timezoneOptions(current: string): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set(['UTC', ...supported, ...(current ? [current] : [])])].sort((a, b) =>
    a === 'UTC' ? -1 : b === 'UTC' ? 1 : a.localeCompare(b),
  );
}

export function problemText(p: ScheduleProblem): string {
  if (p.field === 'timezone') return t.scheduleBadTimezone;
  if (p.reason === 'fields') return t.scheduleBadFields;
  if (p.reason === 'never') return t.scheduleNever;
  if (p.reason === 'too_frequent') return t.scheduleTooFrequent(MIN_INTERVAL_MINUTES);
  return t.scheduleBadCron;
}

/** 頁首按鈕的文字：下一次執行的相對時間，或目前的狀態 */
export function scheduleButtonLabel(s: ScheduleState, now: number, fmtAgo: (iso: string, now: number) => string): string {
  if (s.error) return t.autoSyncProblem;
  if (!s.enabled) return t.autoSyncOff;
  return s.nextRunAt ? t.autoSyncNext(fmtAgo(s.nextRunAt, now)) : t.autoSyncOff;
}

export function ScheduleDialog(p: {
  schedule: ScheduleState;
  /** 成功回傳 null（對話框會被關掉），失敗回傳原因 */
  onSave: (settings: ScheduleSettings) => Promise<ScheduleSaveError | null>;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, p.onCancel);
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [enabled, setEnabled] = useState(p.schedule.enabled);
  const [cron, setCron] = useState(p.schedule.cron || '0 4 * * *');
  // 第一次設定（還沒在 plugin 改過、仍是預設的 UTC 且關閉）時，先帶入瀏覽器的時區
  const firstSetup = !p.schedule.updatedBy && !p.schedule.enabled && (!p.schedule.timezone || p.schedule.timezone === 'UTC');
  const [timezone, setTimezone] = useState(firstSetup && browserTz ? browserTz : p.schedule.timezone || 'UTC');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ScheduleSaveError | null>(null);

  const normalized = normalizeCron(cron);
  // 伺服器端驗證與預覽：輸入停下 300 ms 後才送出，只採用最新一次的結果
  const [preview, setPreview] = useState<{ key: string; result: SchedulePreview } | null>(null);
  const key = `${normalized}|${timezone}`;
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      previewSchedule(normalized, timezone)
        .then((result) => {
          if (!cancelled) setPreview({ key, result });
        })
        .catch(() => {
          // 預覽失敗不擋儲存；儲存時伺服器會再驗證一次
          if (!cancelled) setPreview(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
  const check = preview && preview.key === key ? preview.result : null;
  const presetList = presets();
  const preset = presetList.some((x) => x.value === normalized) ? normalized : CUSTOM;
  const changed = enabled !== p.schedule.enabled || normalized !== p.schedule.cron || timezone !== p.schedule.timezone;
  const canSave = changed && check?.ok !== false && !saving;

  const cronError = check && !check.ok && check.field === 'cron' ? problemText(check) : saveError?.field === 'cron' ? saveError.message : '';
  const tzError = check && !check.ok && check.field === 'timezone' ? problemText(check) : saveError?.field === 'timezone' ? saveError.message : '';

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    const failure = await p.onSave({ enabled, cron: normalized, timezone });
    if (failure) {
      setSaving(false);
      setSaveError(failure);
    }
  };

  return (
    <>
      <div class="overlay" />
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-title" ref={ref}>
        <h2 id="schedule-title">{t.scheduleTitle}</h2>
        <div class="stack">
          <p>{t.scheduleBody}</p>
          <div class="switch-row">
            <Switch checked={enabled} label={t.scheduleEnable} onChange={setEnabled} />
            <span aria-hidden="true">{t.scheduleEnable}</span>
          </div>

          <div class="field">
            <span class="field-label" aria-hidden="true">
              {t.scheduleFrequency}
            </span>
            <Select
              ariaLabel={t.scheduleFrequency}
              class="select-full"
              value={preset}
              options={[...presetList, { value: CUSTOM, label: t.presetCustom }]}
              onChange={(v) => {
                if (v !== CUSTOM) setCron(v);
                setSaveError(null);
              }}
            />
          </div>

          <div class="field">
            <label class="field-label" for="schedule-cron">
              {t.scheduleCron}
            </label>
            <input
              id="schedule-cron"
              class="input mono"
              value={cron}
              spellcheck={false}
              autocomplete="off"
              aria-invalid={cronError ? 'true' : undefined}
              aria-describedby="schedule-cron-help"
              onInput={(e: Event) => {
                setCron((e.target as HTMLInputElement).value);
                setSaveError(null);
              }}
            />
            <p id="schedule-cron-help" class={cronError ? 'small text-destructive' : 'small muted'} role={cronError ? 'alert' : undefined}>
              {cronError || t.scheduleCronHelp}
            </p>
          </div>

          <div class="field">
            <span class="field-label" aria-hidden="true">
              {t.scheduleTimezone}
            </span>
            <Select
              ariaLabel={t.scheduleTimezone}
              class="select-full"
              value={timezone}
              options={timezoneOptions(timezone).map((z) => ({ value: z, label: z }))}
              onChange={(v) => {
                setTimezone(v);
                setSaveError(null);
              }}
            />
            {tzError ? (
              <p class="small text-destructive" role="alert">
                {tzError}
              </p>
            ) : browserTz && browserTz !== timezone ? (
              <p class="small">
                <button type="button" class="btn btn-link" onClick={() => setTimezone(browserTz)}>
                  {t.useBrowserTimezone(browserTz)}
                </button>
              </p>
            ) : null}
          </div>

          {check?.ok ? (
            <section aria-live="polite">
              <h3 class="section-title">{enabled ? t.scheduleNextRuns : t.scheduleNextRunsOff}</h3>
              <ul class="plain-list">
                {check.next.map((iso) => (
                  <li class={enabled ? '' : 'muted'}>{fmtInZone(iso, timezone)}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <div class="callout">
            <div class="callout-title">
              <Icon node={Info} />
              {t.scheduleNoteTitle}
            </div>
            <p class="small">{t.scheduleNote}</p>
          </div>

          {saveError && !saveError.field ? (
            <p class="small text-destructive" role="alert">
              {saveError.message}
            </p>
          ) : null}
        </div>
        <div class="dialog-footer">
          <Button label={t.cancel} onClick={p.onCancel} />
          <Button variant="default" label={saving ? t.saving : t.save} disabled={!canSave} onClick={() => void save()} />
        </div>
      </div>
    </>
  );
}
