import { ArrowRight, CircleAlert, CircleCheck, History, LoaderCircle, RefreshCw, RotateCw, Server, TriangleAlert } from 'lucide';
import type { IconNode } from 'lucide';
import type { Child } from 'hono/jsx';
import { durationMs, type JobGroup, type Stats, type SyncRunRecord } from './derive.js';
import { fmtAgo, fmtClock, fmtDuration, fmtElapsed, fmtFull, t } from './i18n.js';
import { jobName, stepLabel } from './labels.js';
import { Button, Icon } from './ui.js';

export type Tab = 'providers' | 'models' | 'jobs';

function StatCard(p: { label: string; icon: IconNode; value: string; sub: Child; title?: string; onClick: () => void }) {
  return (
    <button type="button" class="stat" onClick={p.onClick} title={p.title}>
      <span class="stat-top">
        {p.label}
        <Icon node={p.icon} />
      </span>
      <span class="stat-value">{p.value}</span>
      <span class="stat-sub">
        <span>{p.sub}</span>
        <Icon node={ArrowRight} size="sm" />
      </span>
    </button>
  );
}

export function StatsRow(p: {
  stats: Stats;
  last: JobGroup | null;
  now: number;
  onActive: () => void;
  onProviders: () => void;
  onUnhealthy: () => void;
  onLastSync: () => void;
}) {
  const { stats, last } = p;
  const lastApply = last?.records.find((r) => r.kind === 'apply');
  const lastSub = last
    ? [
        last.request === 'run' ? t.fullSync : t.jobApply,
        t.statusLabel[last.status] ?? last.status,
        fmtDuration(durationMs(last.startedAt, last.finishedAt)),
      ].join(' · ')
    : t.noSyncYet;
  return (
    <div class="stats">
      <StatCard
        label={t.activeModels}
        icon={CircleCheck}
        value={String(stats.active)}
        sub={t.acrossProviders(stats.activeProviders)}
        onClick={p.onActive}
      />
      <StatCard
        label={t.providers}
        icon={Server}
        value={`${stats.enabledProviders} / ${stats.totalProviders}`}
        sub={
          <>
            {t.enabledTotal}
            {stats.fetchFailed.length ? (
              <>
                {' · '}
                <span class="text-destructive">{t.fetchErrors(stats.fetchFailed.length)}</span>
              </>
            ) : null}
          </>
        }
        onClick={p.onProviders}
      />
      <StatCard
        label={t.unhealthy}
        icon={TriangleAlert}
        value={String(stats.unhealthy)}
        sub={t.discoveredNotProbed(stats.discovered)}
        onClick={p.onUnhealthy}
      />
      <StatCard
        label={t.lastSync}
        icon={History}
        value={last ? fmtAgo(last.finishedAt ?? last.startedAt, p.now) : t.never}
        title={last ? fmtFull(last.finishedAt ?? last.startedAt) : undefined}
        sub={lastSub}
        onClick={() => (lastApply ? p.onLastSync() : p.onProviders())}
      />
    </div>
  );
}

function Banner(p: { tone?: 'destructive'; icon: IconNode; title: string; rest?: string; action?: Child; spin?: boolean }) {
  return (
    <div class={`banner${p.tone ? ` banner-${p.tone}` : ''}`} role={p.tone ? 'alert' : 'status'}>
      <Icon node={p.icon} spin={p.spin} size={p.spin ? 'lg' : 'md'} />
      <div class="banner-text">
        <span class="banner-title">{p.title}</span> {p.rest}
      </div>
      {p.action}
    </div>
  );
}

export function RunningBanner(p: { record: SyncRunRecord | null; now: number; onView: () => void }) {
  const step = p.record ? stepLabel(p.record) : '';
  const name = p.record ? jobName(p.record) : t.syncing;
  const elapsed = p.record ? fmtElapsed(p.now - new Date(p.record.startedAt).getTime()) : '';
  return (
    <div class="banner" role="status">
      <Icon node={LoaderCircle} spin size="lg" />
      <div class="banner-text">
        <div class="banner-title">{t.runningTitle(name, step)}</div>
        {elapsed ? <div class="small muted">{t.runningElapsed(elapsed)}</div> : null}
      </div>
      {p.record ? <Button variant="ghost" label={t.viewJob} onClick={p.onView} /> : null}
    </div>
  );
}

export function FetchFailedBanner(p: { names: string[]; onView: () => void }) {
  return (
    <Banner
      tone="destructive"
      icon={CircleAlert}
      title={t.providerFetchFailed(p.names)}
      rest={t.providerFetchFailedRest(p.names.length)}
      action={<Button size="sm" label={t.viewError} onClick={p.onView} />}
    />
  );
}

export function CredentialMissingBanner(p: { names: string[]; onFix: () => void }) {
  return (
    <Banner
      tone="destructive"
      icon={CircleAlert}
      title={t.credentialMissingBanner(p.names)}
      rest={t.credentialMissingBannerRest(p.names.length)}
      action={<Button size="sm" label={p.names.length === 1 ? t.chooseCredential : t.viewProviders} onClick={p.onFix} />}
    />
  );
}

export function LastJobBanner(p: { status: string; onView: () => void }) {
  return (
    <Banner
      tone="destructive"
      icon={CircleAlert}
      title={t.lastJobProblem(p.status)}
      action={<Button size="sm" label={t.viewJob} onClick={p.onView} />}
    />
  );
}

export function RefreshFailedBanner(p: { detail: string; dataTime: string; onRetry: () => void }) {
  return (
    <Banner
      tone="destructive"
      icon={CircleAlert}
      title={t.refreshFailed(p.detail)}
      rest={t.showingDataFrom(fmtClock(p.dataTime))}
      action={<Button size="sm" icon={RotateCw} label={t.retry} onClick={p.onRetry} />}
    />
  );
}

export function TabsBar(p: {
  tab: Tab;
  counts: Record<Tab, number>;
  generatedAt: string;
  fast: boolean;
  onTab: (tab: Tab) => void;
  onRefresh: () => void;
}) {
  const items: [Tab, string][] = [
    ['providers', t.tabProviders],
    ['models', t.tabModels],
    ['jobs', t.tabJobs],
  ];
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = items.findIndex(([id]) => id === p.tab);
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length][0];
    p.onTab(next);
    queueMicrotask(() => document.getElementById(`tab-${next}`)?.focus());
  };
  return (
    <div class="tabs-bar">
      <div class="tabs" role="tablist" onKeyDown={onKey}>
        {items.map(([id, label]) => (
          <button
            type="button"
            role="tab"
            class="tab"
            id={`tab-${id}`}
            aria-selected={String(p.tab === id)}
            aria-controls={`panel-${id}`}
            tabindex={p.tab === id ? 0 : -1}
            onClick={() => p.onTab(id)}
          >
            {label}
            <span class="tab-count">{p.counts[id]}</span>
          </button>
        ))}
      </div>
      <div class="tabs-meta">
        <span>{t.updatedAt(fmtClock(p.generatedAt), p.fast ? 3 : 30)}</span>
        <Button variant="ghost" size="sm" iconOnly icon={RefreshCw} label={t.refresh} onClick={p.onRefresh} />
      </div>
    </div>
  );
}
