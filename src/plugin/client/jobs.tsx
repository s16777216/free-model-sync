import { useRef, useState } from 'hono/jsx/dom';
import { ChevronRight, X } from 'lucide';
import { durationMs, splitDeploymentKey, splitListedKey, type SyncRunRecord } from './derive.js';
import { fmtDateTime, fmtDuration, fmtFull, t } from './i18n.js';
import { changeParts, jobName, stepLabel } from './labels.js';
import { Button, CopyButton, Icon, StatusBadge, Tag, useModal } from './ui.js';

export function JobsTab(p: { runs: SyncRunRecord[]; onOpen: (runId: string) => void }) {
  if (!p.runs.length) {
    return (
      <div role="tabpanel" id="panel-jobs" aria-labelledby="tab-jobs">
        <div class="panel empty">
          <div class="empty-body">{t.noJobs}</div>
        </div>
      </div>
    );
  }
  return (
    <div role="tabpanel" id="panel-jobs" aria-labelledby="tab-jobs">
      <div class="panel">
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.started}</th>
                <th>{t.job}</th>
                <th>{t.result}</th>
                <th class="num">{t.duration}</th>
                <th>{t.changes}</th>
                <th>
                  <span class="sr-only">{t.viewDetails}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {p.runs.map((r) => {
                const step = stepLabel(r);
                return (
                  <tr class="row-link" onClick={() => p.onOpen(r.runId)}>
                    <td class="muted" title={fmtFull(r.startedAt)}>
                      {fmtDateTime(r.startedAt)}
                    </td>
                    <td>
                      <span class="cell-two">
                        <span class="cell-inline">
                          <button
                            type="button"
                            class="row-button"
                            aria-haspopup="dialog"
                            onClick={(e: MouseEvent) => {
                              e.stopPropagation();
                              p.onOpen(r.runId);
                            }}
                          >
                            {jobName(r)}
                          </button>
                          {r.dryRun ? <Tag>{t.dryRun}</Tag> : null}
                          {r.trigger === 'cron' ? <Tag>{t.scheduledTag}</Tag> : null}
                        </span>
                        {step ? <span class="cell-sub">{step}</span> : null}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={r.status} label={t.statusLabel[r.status]} />
                    </td>
                    <td class="num">{fmtDuration(durationMs(r.startedAt, r.finishedAt))}</td>
                    <td>
                      {changeParts(r).map((part, i) => (
                        <>
                          {i ? <span class="muted"> · </span> : null}
                          <span class={part.tone === 'muted' ? 'muted' : part.tone === 'destructive' ? 'text-destructive' : ''}>
                            {part.text}
                          </span>
                        </>
                      ))}
                    </td>
                    <td class="num muted">
                      <Icon node={ChevronRight} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p class="footnote">{t.lastJobs(p.runs.length)}</p>
    </div>
  );
}

interface Entry {
  name: string;
  detail: string;
}

function EntryList(p: { title: string; entries: Entry[]; note?: string; onModel?: (name: string) => void; limit?: number }) {
  const [expanded, setExpanded] = useState(false);
  if (!p.entries.length) return null;
  const limit = p.limit ?? 4;
  const shown = expanded ? p.entries : p.entries.slice(0, limit);
  return (
    <section>
      <h3 class="section-title">
        {p.title} ({p.entries.length})
      </h3>
      {p.note ? <p class="small muted" style={{ margin: '-4px 0 8px' }}>{p.note}</p> : null}
      <ul class="entries">
        {shown.map((e) => (
          <li class="entry">
            <div class="entry-main">
              <span>{e.name}</span>
              {e.detail ? <span class="entry-detail mono">{e.detail}</span> : null}
              {p.onModel ? (
                <button type="button" class="btn btn-link" onClick={() => p.onModel?.(e.name)}>
                  {t.viewCurrentStatus}
                </button>
              ) : null}
            </div>
            <CopyButton text={e.detail || e.name} />
          </li>
        ))}
      </ul>
      {p.entries.length > limit ? (
        <div style={{ marginTop: '8px' }}>
          <Button size="sm" label={expanded ? t.showLess : t.showMore(p.entries.length - limit)} onClick={() => setExpanded(!expanded)} />
        </div>
      ) : null}
    </section>
  );
}

export function JobSheet(p: { record: SyncRunRecord; onClose: () => void; onModel: (name: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, p.onClose);
  const r = p.record;
  const step = stepLabel(r);
  const deployments = (keys: string[]) => keys.map(splitDeploymentKey);
  const listed = (keys: string[]) => keys.map(splitListedKey);
  const errors = r.errors.map((e) => ({ name: e, detail: '' }));
  const providers = Object.entries(r.providers);
  const summary: [string, number][] =
    r.kind === 'discover'
      ? [
          [t.secNew, r.newlyListed.length],
          [t.secDelisted, r.delisted.length],
          [t.secErrors, r.errors.length],
        ]
      : [
          [r.dryRun ? t.secWouldAdd : t.secAdded, r.added.length],
          [r.dryRun ? t.secWouldRemove : t.secRemoved, r.removed.length],
          ...(r.dryRun ? [] : ([[t.secRolledBack, r.rejected.length]] as [string, number][])),
          [t.secErrors, r.errors.length],
        ];
  const title = `${jobName(r)} · ${fmtDateTime(r.startedAt)}`;
  return (
    <>
      <div class="overlay" onClick={p.onClose} />
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" ref={ref} tabindex={-1}>
        <div class="sheet-header">
          <div style={{ flex: '1' }}>
            <h2 id="sheet-title">{title}</h2>
            <div class="sheet-meta">
              <StatusBadge status={r.status} label={t.statusLabel[r.status]} />
              {r.dryRun ? <Tag>{t.dryRun}</Tag> : null}
              {r.trigger === 'cron' ? <Tag>{t.scheduledTag}</Tag> : null}
              <span>{t.sheetMeta(fmtDuration(durationMs(r.startedAt, r.finishedAt)), step)}</span>
            </div>
          </div>
          <Button variant="ghost" size="sm" iconOnly icon={X} label={t.close} onClick={p.onClose} />
        </div>
        <div class="sheet-body">
          <div class="summary">
            {summary.map(([label, n]) => (
              <div>
                <span>{label}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          {/* 有錯誤時放最前面 */}
          <EntryList title={t.secErrors} entries={errors} limit={5} />
          {r.kind === 'discover' ? (
            <>
              <EntryList title={t.secNew} entries={listed(r.newlyListed)} />
              <EntryList title={t.secDelisted} entries={listed(r.delisted)} />
            </>
          ) : (
            <>
              <EntryList title={r.dryRun ? t.secWouldAdd : t.secAdded} entries={deployments(r.added)} />
              <EntryList title={r.dryRun ? t.secWouldRemove : t.secRemoved} entries={deployments(r.removed)} />
              <EntryList
                title={t.secRolledBack}
                entries={deployments(r.rejected)}
                note={t.rollbackNoReasons}
                onModel={p.onModel}
                limit={3}
              />
            </>
          )}
          {providers.length ? (
            <details>
              <summary>
                <span class="chev">
                  <Icon node={ChevronRight} />
                </span>
                {t.providerSummary(providers.length)}
              </summary>
              <div style={{ marginTop: '8px' }}>
                {providers.map(([name, s]) => (
                  <div class="kv">
                    <span class="mono">{name}</span>
                    <span class={s.error ? 'text-destructive' : 'muted'}>
                      {s.error
                        ? s.error
                        : s.active !== undefined
                          ? t.activeCount(s.active)
                          : s.listed !== undefined
                            ? t.listedCount(s.listed)
                            : ''}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </>
  );
}
