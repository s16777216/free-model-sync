import { useRef, useState } from 'hono/jsx/dom';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide';
import { filterModels, paginate, type ModelOverview, type ModelQuery, type ProviderOverview, type StatusFilter } from './derive.js';
import { fmtAgo, fmtContext, t } from './i18n.js';
import { ErrorPopover } from './providers.js';
import { Button, CopyButton, Icon, StatusBadge, Tag } from './ui.js';

export const PAGE_SIZES = [25, 50, 100];
const STATUSES: StatusFilter[] = ['active', 'discovered', 'unhealthy', 'removed'];

export function ModelsTab(p: {
  models: ModelOverview[];
  providers: ProviderOverview[];
  query: ModelQuery;
  page: number;
  pageSize: number;
  now: number;
  onQuery: (q: Partial<ModelQuery>) => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const filtered = filterModels(p.models, p.query);
  const view = paginate(filtered, p.page, p.pageSize);
  const filtering = !!(p.query.search || p.query.provider || p.query.status);
  const anchors = useRef<Record<string, HTMLElement | null>>({});
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const openModel = errorKey ? p.models.find((m) => key(m) === errorKey) : undefined;
  const sortIcon = p.query.sortContext === 'asc' ? ArrowUp : p.query.sortContext === 'desc' ? ArrowDown : ArrowUpDown;
  const nextSort = p.query.sortContext === null ? 'desc' : p.query.sortContext === 'desc' ? 'asc' : null;

  return (
    <div role="tabpanel" id="panel-models" aria-labelledby="tab-models">
      <div class="panel">
        <div class="panel-toolbar">
          <label class="search">
            <span class="sr-only">{t.searchModels}</span>
            <Icon node={Search} />
            <input
              class="input"
              type="search"
              placeholder={t.searchModels}
              value={p.query.search}
              onInput={(e: Event) => p.onQuery({ search: (e.target as HTMLInputElement).value })}
            />
          </label>
          <select
            class="select"
            aria-label={t.provider}
            value={p.query.provider}
            onChange={(e: Event) => p.onQuery({ provider: (e.target as HTMLSelectElement).value })}
          >
            <option value="">{t.allProviders}</option>
            {p.providers.map((pr) => (
              <option value={pr.name} selected={pr.name === p.query.provider}>
                {pr.name}
              </option>
            ))}
          </select>
          <select
            class="select"
            aria-label={t.status}
            value={p.query.status}
            onChange={(e: Event) => p.onQuery({ status: (e.target as HTMLSelectElement).value as StatusFilter })}
          >
            <option value="">{t.allStatuses}</option>
            {STATUSES.map((s) => (
              <option value={s} selected={s === p.query.status}>
                {s}
              </option>
            ))}
          </select>
          {filtering ? (
            <Button variant="ghost" icon={X} label={t.reset} onClick={() => p.onQuery({ search: '', provider: '', status: '' })} />
          ) : null}
          <span class="toolbar-end" aria-live="polite">
            {t.modelCount(filtered.length, p.models.length)}
          </span>
        </div>
        {filtered.length === 0 ? (
          <div class="empty">
            <div class="empty-icon">
              <Icon node={Search} size="lg" />
            </div>
            <div class="empty-title">{t.noMatches}</div>
            <div class="empty-body">{t.noMatchesHint}</div>
            <div class="empty-actions">
              <Button icon={X} label={t.resetFilters} onClick={() => p.onQuery({ search: '', provider: '', status: '' })} />
            </div>
          </div>
        ) : (
          <div class="table-scroll" tabindex={0} role="region" aria-label={t.tabModels}>
            <table>
              <thead>
                <tr>
                  <th>{t.model}</th>
                  <th>{t.provider}</th>
                  <th>{t.status}</th>
                  <th>{t.modality}</th>
                  <th class="num" aria-sort={p.query.sortContext === 'asc' ? 'ascending' : p.query.sortContext === 'desc' ? 'descending' : 'none'}>
                    <button type="button" class="th-sort" aria-label={t.sortBy(t.context)} onClick={() => p.onQuery({ sortContext: nextSort })}>
                      <Icon node={sortIcon} size="sm" />
                      {t.context}
                    </button>
                  </th>
                  <th>{t.lastError}</th>
                </tr>
              </thead>
              <tbody>
                {view.items.map((m) => {
                  const k = key(m);
                  const showId = m.modelId !== m.name;
                  return (
                    <tr>
                      <td>
                        <span class="cell-inline">
                          <span class="cell-two">
                            <span>{m.name}</span>
                            {showId ? <span class="cell-sub mono">{m.modelId}</span> : null}
                          </span>
                          <CopyButton text={m.modelId} />
                        </span>
                      </td>
                      <td>{m.provider}</td>
                      <td>
                        <span class="cell-inline">
                          <StatusBadge status={m.status} />
                          {m.failCount > 1 ? (
                            <span class="small muted" title={t.consecutiveFailures(m.failCount)}>
                              ×{m.failCount}
                              <span class="sr-only">{t.consecutiveFailures(m.failCount)}</span>
                            </span>
                          ) : null}
                          {m.blocked ? <Tag>{t.tagBlocked}</Tag> : null}
                          {m.pinned ? <Tag>{t.tagPinned}</Tag> : null}
                          {!m.listed && m.status !== 'removed' ? <Tag>{t.tagNotListed}</Tag> : null}
                        </span>
                      </td>
                      <td>
                        <span class="mono small">{m.modality || '—'}</span>
                      </td>
                      <td class="num">{fmtContext(m.contextLength)}</td>
                      <td>
                        {m.lastError ? (
                          <button
                            type="button"
                            class="btn btn-ghost btn-xs"
                            aria-expanded={String(errorKey === k)}
                            ref={(el: HTMLElement | null) => {
                              anchors.current[k] = el;
                            }}
                            onClick={() => setErrorKey(errorKey === k ? null : k)}
                          >
                            <span class="truncate muted" style={{ maxWidth: '220px' }}>
                              {m.lastError}
                            </span>
                            <Icon node={ChevronDown} size="sm" />
                          </button>
                        ) : (
                          <span class="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div class="panel-footer">
          <label class="cell-inline muted">
            {t.rowsPerPage}
            <select
              class="select"
              value={String(p.pageSize)}
              onChange={(e: Event) => p.onPageSize(Number((e.target as HTMLSelectElement).value))}
            >
              {PAGE_SIZES.map((n) => (
                <option value={String(n)} selected={n === p.pageSize}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div class="pager">
            <span class="muted">{t.range(view.from, view.to, filtered.length)}</span>
            <Button size="sm" icon={ChevronLeft} label={t.previous} disabled={view.page <= 1} onClick={() => p.onPage(view.page - 1)} />
            <Button size="sm" label={t.next} disabled={view.page >= view.pages} onClick={() => p.onPage(view.page + 1)}>
              <Icon node={ChevronRight} />
            </Button>
          </div>
        </div>
      </div>
      {openModel ? (
        <ErrorPopover
          anchor={() => anchors.current[key(openModel)] ?? null}
          title={`${openModel.name} · ${openModel.lastChecked ? t.lastErrorAt(fmtAgo(openModel.lastChecked, p.now)) : t.lastError}`}
          text={openModel.lastError}
          onClose={() => setErrorKey(null)}
        />
      ) : null}
    </div>
  );
}

const key = (m: ModelOverview) => `${m.provider}/${m.modelId}`;
