import { useRef, useState } from 'hono/jsx/dom';
import { Boxes, CalendarClock, Check, CloudDownload, CloudUpload, Ellipsis, FlaskConical, RefreshCw } from 'lucide';
import { LANGS, fmtAgo, fmtInZone, getLang, t, type Lang } from './i18n.js';
import { scheduleButtonLabel, type ScheduleState } from './schedule.js';
import { Button, Icon, menuKeyNav, useDismiss, usePosition, type AnchorRef } from './ui.js';

export interface HeaderProps {
  running: boolean;
  hasList: boolean;
  listAge: string;
  onPreview: () => void;
  onSync: () => void;
  onFetch: () => void;
  onApply: () => void;
  onLang: (lang: Lang) => void;
  /** 排程同步；沒有時不顯示按鈕 */
  schedule: ScheduleState | null;
  now: number;
  onSchedule: () => void;
}

export function Header(p: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const previewDisabled = p.running || !p.hasList;
  return (
    <header class="page-header">
      <div>
        <h1 class="page-title">
          <Icon node={Boxes} />
          Free Model Sync
        </h1>
        <p class="page-desc">{t.appDescription}</p>
      </div>
      <div class="page-actions">
        {p.schedule ? (
          <Button
            icon={CalendarClock}
            label={scheduleButtonLabel(p.schedule, p.now, fmtAgo)}
            title={
              p.schedule.error
                ? t.scheduleError(p.schedule.error)
                : p.schedule.enabled && p.schedule.nextRunAt
                  ? `${fmtInZone(p.schedule.nextRunAt, p.schedule.timezone)} · ${p.schedule.cron}`
                  : undefined
            }
            hasPopup="dialog"
            onClick={p.onSchedule}
          />
        ) : null}
        <span class="tooltip-wrap">
          <Button
            icon={FlaskConical}
            label={t.preview}
            disabled={previewDisabled}
            describedBy="preview-hint"
            onClick={p.onPreview}
          />
          <span class="tooltip" role="tooltip" id="preview-hint">
            {p.hasList ? t.previewHint : t.needsList}
          </span>
        </span>
        <Button
          variant="default"
          icon={RefreshCw}
          label={p.running ? t.syncing : t.syncNow}
          disabled={p.running}
          hasPopup="dialog"
          onClick={p.onSync}
        />
        <Button
          ref={moreRef}
          iconOnly
          icon={Ellipsis}
          label={t.moreActions}
          hasPopup="menu"
          expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        />
        {menuOpen ? (
          <MoreMenu
            anchor={() => moreRef.current}
            running={p.running}
            hasList={p.hasList}
            listAge={p.listAge}
            onClose={() => setMenuOpen(false)}
            onFetch={p.onFetch}
            onApply={p.onApply}
            onLang={p.onLang}
          />
        ) : null}
      </div>
    </header>
  );
}

function MoreMenu(p: {
  anchor: AnchorRef;
  running: boolean;
  hasList: boolean;
  listAge: string;
  onClose: () => void;
  onFetch: () => void;
  onApply: () => void;
  onLang: (lang: Lang) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, p.anchor, p.onClose);
  usePosition(ref, p.anchor);
  const choose = (fn: () => void) => () => {
    p.onClose();
    fn();
  };
  const lang = getLang();
  return (
    <div
      class="menu"
      role="menu"
      aria-label={t.moreActions}
      ref={(el: HTMLDivElement | null) => {
        ref.current = el;
        // 開啟後焦點移到第一個可用的項目
        if (el && !el.contains(document.activeElement)) {
          queueMicrotask(() => el.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus());
        }
      }}
      onKeyDown={menuKeyNav}
    >
      <button type="button" role="menuitem" class="menu-item" disabled={p.running} onClick={choose(p.onFetch)}>
        <Icon node={CloudDownload} />
        <span>
          <span>{t.fetchOnly}</span>
          <br />
          <span class="small muted">{t.fetchOnlyHint}</span>
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="menu-item"
        disabled={p.running || !p.hasList}
        aria-haspopup="dialog"
        onClick={choose(p.onApply)}
      >
        <Icon node={CloudUpload} />
        <span>
          <span>{t.applyCurrent}</span>
          <br />
          <span class="small muted">{p.hasList ? t.applyCurrentHint(p.listAge) : t.needsList}</span>
        </span>
      </button>
      <div class="menu-sep" role="separator" />
      <div class="menu-label" id="lang-label">
        {t.language}
      </div>
      <div role="group" aria-labelledby="lang-label">
        {LANGS.map((l) => (
          <button
            type="button"
            role="menuitemradio"
            aria-checked={String(l.id === lang)}
            class="menu-item"
            lang={l.id}
            onClick={choose(() => p.onLang(l.id))}
          >
            <span class="menu-check">{l.id === lang ? <Icon node={Check} /> : null}</span>
            <span>{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
