import { useRef } from 'hono/jsx/dom';
import { ChevronRight, CircleAlert, Copy, Pencil } from 'lucide';
import type { ProviderOverview, Stats } from './derive.js';
import { fmtAgo, fmtFull, t } from './i18n.js';
import { Button, Icon, Switch, copyText, useDismiss, usePosition, type AnchorRef } from './ui.js';

/** 錯誤全文：可選取、可複製；點外面或 Esc 關閉 */
export function ErrorPopover(p: { anchor: AnchorRef; title: string; text: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, p.anchor, p.onClose);
  usePosition(ref, p.anchor);
  return (
    <div class="popover" role="dialog" aria-label={p.title} ref={ref}>
      <div class="popover-title">{p.title}</div>
      <pre class="mono">{p.text}</pre>
      <Button size="xs" icon={Copy} label={t.copy} onClick={() => void copyText(p.text)} />
    </div>
  );
}

export function ProvidersTab(p: {
  providers: ProviderOverview[];
  stats: Stats;
  now: number;
  /** 各供應商最近一次取得失敗的時間（從工作紀錄推得） */
  failedAt: Record<string, string>;
  /** 由橫幅的「查看錯誤」開啟 */
  errorFor: string | null;
  setErrorFor: (name: string | null) => void;
  onOpen: (provider: string) => void;
  /** 開啟「選擇具名憑證」對話框 */
  onCredential: (provider: string) => void;
  /** 切換啟用狀態；停用會先確認 */
  onToggle: (provider: string, enabled: boolean) => void;
  /** 正在送出變更的供應商 */
  busy: string | null;
}) {
  const anchors = useRef<Record<string, HTMLElement | null>>({});
  const open = p.errorFor ? p.providers.find((x) => x.name === p.errorFor) : undefined;
  return (
    <div role="tabpanel" id="panel-providers" aria-labelledby="tab-providers">
      <div class="panel">
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.provider}</th>
                <th>{t.status}</th>
                <th>{t.credential}</th>
                <th class="num">{t.active}</th>
                <th class="num">{t.discovered}</th>
                <th class="num">{t.unhealthy}</th>
                <th class="num">{t.removed}</th>
                <th>{t.lastFetched}</th>
                <th>
                  <span class="sr-only">{t.tabModels}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {p.providers.map((pr) => {
                const failed = !!pr.lastDiscoveryError;
                return (
                  <tr class="row-link" onClick={() => p.onOpen(pr.name)}>
                    <td>
                      <span class="cell-inline">
                        <button
                          type="button"
                          class="row-button"
                          onClick={(e: MouseEvent) => {
                            e.stopPropagation();
                            p.onOpen(pr.name);
                          }}
                        >
                          {pr.name}
                        </button>
                        {failed ? (
                          <button
                            type="button"
                            class="btn btn-ghost btn-xs btn-icon text-destructive"
                            aria-label={`${t.fetchError}: ${pr.name}`}
                            title={t.fetchError}
                            aria-expanded={String(p.errorFor === pr.name)}
                            ref={(el: HTMLElement | null) => {
                              anchors.current[pr.name] = el;
                            }}
                            onClick={(e: MouseEvent) => {
                              e.stopPropagation();
                              p.setErrorFor(p.errorFor === pr.name ? null : pr.name);
                            }}
                          >
                            <Icon node={CircleAlert} />
                          </button>
                        ) : null}
                      </span>
                    </td>
                    <td>
                      <span class="cell-inline">
                        <Switch
                          checked={pr.enabled}
                          label={t.toggleProvider(pr.name)}
                          disabled={p.busy === pr.name}
                          onChange={(next) => p.onToggle(pr.name, next)}
                        />
                        <span class={pr.enabled ? 'small' : 'small muted'} aria-hidden="true">
                          {pr.enabled ? t.enabled : t.disabled}
                        </span>
                      </span>
                    </td>
                    <td>
                      <span class="cell-inline">
                        <span>{pr.credentialName || '—'}</span>
                        {pr.credentialFound === false ? (
                          <span class="cell-inline small text-destructive">
                            <Icon node={CircleAlert} size="sm" />
                            {t.credentialMissing}
                          </span>
                        ) : pr.credentialFound === null ? (
                          <span class="small muted">{t.credentialUnknown}</span>
                        ) : null}
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs btn-icon"
                          aria-label={t.changeCredential(pr.name)}
                          title={t.changeCredential(pr.name)}
                          aria-haspopup="dialog"
                          onClick={(e: MouseEvent) => {
                            e.stopPropagation();
                            p.onCredential(pr.name);
                          }}
                        >
                          <Icon node={Pencil} size="sm" />
                        </button>
                      </span>
                    </td>
                    <td class="num">{pr.counts.active}</td>
                    <td class="num">{pr.counts.discovered}</td>
                    <td class="num">{pr.counts.unhealthy}</td>
                    <td class="num muted">{pr.counts.removed}</td>
                    <td title={fmtFull(pr.lastDiscoveredAt)}>
                      {failed ? (
                        <span class="text-destructive">
                          {p.failedAt[pr.name] ? t.failedAgo(fmtAgo(p.failedAt[pr.name], p.now)) : t.fetchFailed}
                        </span>
                      ) : pr.lastDiscoveredAt ? (
                        <span class="muted">{fmtAgo(pr.lastDiscoveredAt, p.now)}</span>
                      ) : (
                        <span class="muted">{t.notFetched}</span>
                      )}
                    </td>
                    <td class="num">
                      <span class="muted">
                        <Icon node={ChevronRight} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p class="footnote">
        {t.totals(p.stats.active, p.stats.discovered, p.stats.unhealthy, p.stats.removed, p.stats.total)}
      </p>
      {open ? (
        <ErrorPopover
          anchor={() => anchors.current[open.name] ?? null}
          title={`${t.fetchError} · ${open.name}`}
          text={open.lastDiscoveryError}
          onClose={() => p.setErrorFor(null)}
        />
      ) : null}
    </div>
  );
}
