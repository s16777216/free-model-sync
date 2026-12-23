import { useRef } from 'hono/jsx/dom';
import { TriangleAlert } from 'lucide';
import type { Child } from 'hono/jsx';
import type { ProviderOverview, Stats } from './derive.js';
import { fmtAgo, fmtDateTime, t } from './i18n.js';
import { Button, Icon, useModal } from './ui.js';

function AlertDialog(p: {
  id: string;
  title: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: Child;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, p.onCancel);
  return (
    <>
      <div class="overlay" />
      <div
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${p.id}-title`}
        aria-describedby={`${p.id}-body`}
        ref={ref}
      >
        <h2 id={`${p.id}-title`}>{p.title}</h2>
        <div id={`${p.id}-body`} class="stack">
          {p.children}
        </div>
        <div class="dialog-footer">
          {/* 預設焦點在取消，避免誤按 Enter 就改動 LiteLLM */}
          <Button label={t.cancel} onClick={p.onCancel} autofocus />
          <Button variant="default" label={p.confirm} onClick={p.onConfirm} />
        </div>
      </div>
    </>
  );
}

export function ConfirmRun(p: { stats: Stats; now: number; onConfirm: () => void; onCancel: () => void }) {
  return (
    <AlertDialog id="confirm-run" title={t.confirmRunTitle} confirm={t.runSync} onConfirm={p.onConfirm} onCancel={p.onCancel}>
      <p>{t.confirmRunBody(p.stats.enabledProviders)}</p>
      <div class="callout">
        <div class="callout-title">{t.beforeSync}</div>
        <div>{t.beforeSyncBody(p.stats.active, fmtAgo(p.stats.lastFetchedAt, p.now))}</div>
      </div>
    </AlertDialog>
  );
}

export function ConfirmApply(p: {
  providers: ProviderOverview[];
  failedAt: Record<string, string>;
  now: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const enabled = p.providers.filter((x) => x.enabled);
  const stale = enabled.filter((x) => x.lastDiscoveryError || !x.lastDiscoveredAt);
  const fresh = enabled.filter((x) => !stale.includes(x));
  const freshAt = fresh.map((x) => x.lastDiscoveredAt ?? '').sort().pop() ?? null;
  return (
    <AlertDialog
      id="confirm-apply"
      title={t.confirmApplyTitle}
      confirm={t.applyLists}
      onConfirm={p.onConfirm}
      onCancel={p.onCancel}
    >
      <p>{t.confirmApplyBody}</p>
      {stale.length ? (
        <div class="callout callout-warning">
          <div class="callout-title">
            <Icon node={TriangleAlert} />
            {t.staleTitle(stale.length)}
          </div>
          <ul>
            {stale.map((x) => (
              <li>
                {x.lastDiscoveredAt
                  ? t.staleLine(x.name, p.failedAt[x.name] ? fmtAgo(p.failedAt[x.name], p.now) : '—', fmtDateTime(x.lastDiscoveredAt))
                  : t.staleNever(x.name)}
              </li>
            ))}
          </ul>
          {fresh.length ? <div class="small" style={{ marginTop: '6px' }}>{t.othersFresh(fresh.length, fmtAgo(freshAt, p.now))}</div> : null}
        </div>
      ) : null}
    </AlertDialog>
  );
}
