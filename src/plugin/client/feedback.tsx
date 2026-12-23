import { Boxes, CircleAlert, CircleCheck, CloudDownload, LoaderCircle, Plug, RefreshCw, RotateCw, ShieldAlert, TriangleAlert, X } from 'lucide';
import type { IconNode } from 'lucide';
import type { Child } from 'hono/jsx';
import { t } from './i18n.js';
import { Button, Icon } from './ui.js';

export interface ToastItem {
  id: number;
  title: string;
  description: string;
  tone: 'success' | 'warning' | 'destructive' | 'info';
  /** 有值時顯示「查看明細」 */
  runId?: string;
}

const TOAST_ICON: Record<ToastItem['tone'], IconNode> = {
  success: CircleCheck,
  warning: TriangleAlert,
  destructive: CircleAlert,
  info: CircleAlert,
};

export function Toasts(p: { items: ToastItem[]; onView: (runId: string) => void; onDismiss: (id: number) => void }) {
  return (
    <div class="toasts" aria-live="polite">
      {p.items.map((item) => (
        <div class="toast" role={item.tone === 'destructive' ? 'alert' : 'status'}>
          <Icon node={TOAST_ICON[item.tone]} class={`icon-${item.tone}`} />
          <div class="toast-body">
            <div class="toast-title">{item.title}</div>
            {item.description ? <div class="toast-desc">{item.description}</div> : null}
          </div>
          <div class="toast-actions">
            {item.runId ? (
              <Button
                size="xs"
                label={t.viewDetails}
                onClick={() => {
                  p.onView(item.runId as string);
                  p.onDismiss(item.id);
                }}
              />
            ) : null}
            <Button variant="ghost" size="xs" iconOnly icon={X} label={t.dismiss} onClick={() => p.onDismiss(item.id)} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState(p: { icon: IconNode; title: string; body?: string; full?: boolean; spin?: boolean; actions?: Child }) {
  return (
    <div class={`empty${p.full ? ' empty-full' : ''}`} role={p.full ? 'status' : undefined}>
      <div class="empty-icon">
        <Icon node={p.icon} size="lg" spin={p.spin} />
      </div>
      <div class="empty-title">{p.title}</div>
      {p.body ? <div class="empty-body">{p.body}</div> : null}
      {p.actions ? <div class="empty-actions">{p.actions}</div> : null}
    </div>
  );
}

const reload = () => window.location.reload();

export type AuthState =
  | { kind: 'waiting' }
  | { kind: 'timeout' }
  | { kind: 'standalone' }
  | { kind: 'forbidden'; role: string; allowed: string[] }
  | { kind: 'authFailed' }
  | { kind: 'expired' }
  | { kind: 'ready' };

export function AuthScreen({ state }: { state: AuthState }) {
  switch (state.kind) {
    case 'waiting':
      return <EmptyState full icon={LoaderCircle} spin title={t.connecting} />;
    case 'timeout':
      return (
        <EmptyState
          full
          icon={Plug}
          title={t.connectTimeoutTitle}
          body={t.connectTimeoutBody}
          actions={<Button icon={RotateCw} label={t.retry} onClick={reload} />}
        />
      );
    case 'standalone':
      return <EmptyState full icon={Plug} title={t.standaloneTitle} body={t.standaloneBody} />;
    case 'forbidden':
      return (
        <EmptyState
          full
          icon={ShieldAlert}
          title={t.notAllowedTitle(state.allowed.join(' / ') || 'proxy_admin')}
          body={t.notAllowedBody(state.role)}
        />
      );
    case 'authFailed':
      return (
        <EmptyState
          full
          icon={ShieldAlert}
          title={t.authFailedTitle}
          body={t.authFailedBody}
          actions={<Button icon={RotateCw} label={t.retry} onClick={reload} />}
        />
      );
    case 'expired':
      return (
        <EmptyState
          full
          icon={RotateCw}
          title={t.sessionExpiredTitle}
          body={t.sessionExpiredBody}
          actions={<Button variant="default" icon={RotateCw} label={t.reload} onClick={reload} />}
        />
      );
    default:
      return null;
  }
}

export function FirstLoadFailed(p: { detail: string; onRetry: () => void }) {
  return (
    <EmptyState
      full
      icon={CircleAlert}
      title={t.firstLoadFailedTitle}
      body={p.detail}
      actions={<Button icon={RotateCw} label={t.retry} onClick={p.onRetry} />}
    />
  );
}

export function FirstRun(p: { running: boolean; onFetch: () => void; onSync: () => void }) {
  return (
    <div class="panel">
      <EmptyState
        icon={Boxes}
        title={t.firstRunTitle}
        body={t.firstRunBody}
        actions={
          <>
            <Button icon={CloudDownload} label={t.fetchLists} disabled={p.running} onClick={p.onFetch} />
            <Button variant="default" icon={RefreshCw} label={t.syncNow} disabled={p.running} onClick={p.onSync} />
          </>
        }
      />
    </div>
  );
}

/** 載入中：和正式頁面同樣的版面，避免載入後跳動 */
export function Skeleton() {
  return (
    <div class="page" aria-busy="true" aria-label={t.connecting}>
      <div>
        <div class="skeleton sk-title" />
        <div class="skeleton sk-line" />
      </div>
      <div class="stats">
        {[0, 1, 2, 3].map(() => (
          <div class="skeleton sk-card" />
        ))}
      </div>
      <div class="skeleton" style={{ height: '36px', width: '280px' }} />
      <div class="panel">
        {[0, 1, 2, 3, 4, 5].map(() => (
          <div class="skeleton sk-row" />
        ))}
      </div>
    </div>
  );
}
