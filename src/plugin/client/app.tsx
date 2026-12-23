import { useEffect, useRef, useState } from 'hono/jsx/dom';
import { onClaim } from './claim.js';
import { ApiError, authenticate, clearToken, describeError, getOverview, setCredential, setProviderEnabled, setSchedule, startJob, type JobAction } from './api.js';
import {
  computeStats,
  groupRuns,
  lastSync,
  providerFailureTimes,
  runningRecord,
  type ModelQuery,
  type Overview,
} from './derive.js';
import { ConfirmApply, ConfirmDisable, ConfirmRun, CredentialDialog } from './dialogs.js';
import { problemText, ScheduleDialog, type ScheduleSaveError } from './schedule.js';
import type { ScheduleProblem, ScheduleSettings } from '../../domain/schedule.js';
import { AuthScreen, FirstLoadFailed, FirstRun, Skeleton, Toasts, type AuthState, type ToastItem } from './feedback.js';
import { Header } from './header.js';
import { fmtAgo, fmtInZone, getLang, saveLang, setLang, t, type Lang } from './i18n.js';
import { JobSheet, JobsTab } from './jobs.js';
import { finishedToast } from './labels.js';
import { ModelsTab } from './models.js';
import {
  CredentialMissingBanner,
  FetchFailedBanner,
  LastJobBanner,
  RefreshFailedBanner,
  RunningBanner,
  StatsRow,
  TabsBar,
  type Tab,
} from './overview.js';
import { ProvidersTab } from './providers.js';

const FAST_MS = 3_000;
const SLOW_MS = 30_000;
const CONNECT_TIMEOUT_MS = 8_000;
const SUCCESS_TOAST_MS = 6_000;
const EMPTY_QUERY: ModelQuery = { search: '', provider: '', status: '', sortContext: null };

export function App() {
  const [lang, setLangState] = useState<Lang>(getLang());
  const [auth, setAuth] = useState<AuthState>(window.parent === window ? { kind: 'standalone' } : { kind: 'waiting' });
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('providers');
  const [query, setQuery] = useState<ModelQuery>(EMPTY_QUERY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sheetRun, setSheetRun] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'run' | 'apply' | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [credentialFor, setCredentialFor] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [disableFor, setDisableFor] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [now, setNow] = useState(Date.now());
  const [announce, setAnnounce] = useState('');

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 等待結束的工作：知道 groupId 就用它，否則用開始時間找 */
  const watch = useRef<{ groupId: string; since: string } | null>(null);
  const toastSeq = useRef(0);
  const authed = auth.kind === 'ready';

  const pushToast = (item: Omit<ToastItem, 'id'>) => {
    const id = ++toastSeq.current;
    setToasts((list) => [...list, { ...item, id }].slice(-3));
    if (item.tone === 'success' || item.tone === 'info') {
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), SUCCESS_TOAST_MS);
    }
  };

  // ── 登入 ──
  useEffect(() => {
    // 逾時後仍繼續等，晚到的登入資訊照樣接受
    if (auth.kind !== 'waiting' && auth.kind !== 'timeout') return;
    let busy = false;
    const stop = onClaim((claim) => {
      if (busy) return;
      busy = true;
      authenticate(claim)
        .then(() => setAuth({ kind: 'ready' }))
        .catch((err) => {
          if (err instanceof ApiError && err.code === 'role_forbidden') {
            const body = err.body as { role?: string; allowed?: string[] };
            setAuth({ kind: 'forbidden', role: body.role ?? '', allowed: body.allowed ?? [] });
          } else {
            setAuth({ kind: 'authFailed' });
          }
        })
        .finally(() => {
          busy = false;
        });
    });
    const timeout = setTimeout(() => setAuth((s) => (s.kind === 'waiting' ? { kind: 'timeout' } : s)), CONNECT_TIMEOUT_MS);
    return () => {
      stop();
      clearTimeout(timeout);
    };
  }, [auth.kind]);

  // ── 資料 ──
  const checkFinished = (d: Overview) => {
    const current = runningRecord(d.runs);
    if (current && current.groupId) {
      watch.current = { groupId: current.groupId, since: current.startedAt };
      return;
    }
    if (d.running || !watch.current) return;
    const w = watch.current;
    const groups = groupRuns(d.runs);
    const group = w.groupId
      ? groups.find((g) => g.records[0].groupId === w.groupId)
      : groups.find((g) => g.startedAt >= w.since);
    watch.current = null;
    if (!group || group.status === 'running') return;
    const toast = finishedToast(group);
    pushToast({ title: toast.title, description: toast.description, tone: toast.tone, runId: toast.record.runId });
    setAnnounce(toast.title);
  };

  const load = async () => {
    clearTimeout(timer.current);
    let running = false;
    try {
      const d = await getOverview();
      running = !!d.running;
      setData(d);
      setLoadError(null);
      setNow(Date.now());
      checkFinished(d);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setAuth({ kind: 'expired' });
        return;
      }
      setLoadError(describeError(err));
      running = !!data?.running;
    }
    timer.current = setTimeout(() => void load(), running ? FAST_MS : SLOW_MS);
  };

  useEffect(() => {
    if (!authed) return;
    void load();
    return () => clearTimeout(timer.current);
  }, [authed]);

  // 執行中每秒更新經過時間；平常每 30 秒更新「幾分鐘前」
  const isRunning = !!data?.running;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), isRunning ? 1000 : SLOW_MS);
    return () => clearInterval(id);
  }, [isRunning]);

  const start = async (action: JobAction) => {
    setConfirm(null);
    const since = data?.generatedAt ?? new Date().toISOString();
    try {
      await startJob(action);
      watch.current = { groupId: '', since: new Date(new Date(since).getTime() - 5000).toISOString() };
      if (data) setData({ ...data, running: action.request });
      setAnnounce(t.announceStarted(action.request === 'discover' ? t.jobDiscover : action.request === 'run' ? t.fullSync : t.jobApply));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'job_running') {
        pushToast({ title: t.jobAlreadyRunning, description: '', tone: 'info' });
      } else if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setAuth({ kind: 'expired' });
        return;
      } else {
        pushToast({ title: t.startFailed(describeError(err)), description: '', tone: 'destructive' });
      }
    }
    void load();
  };

  /** 成功回傳 null；失敗回傳錯誤說明，顯示在對話框裡 */
  const saveCredential = async (provider: string, credentialName: string): Promise<string | null> => {
    try {
      await setCredential(provider, credentialName);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setAuth({ kind: 'expired' });
        return null;
      }
      return err instanceof ApiError && err.status !== 0 ? err.message : describeError(err);
    }
    setCredentialFor(null);
    pushToast({ title: t.credentialSaved(provider, credentialName), description: t.credentialSavedHint, tone: 'success' });
    void load();
    return null;
  };

  /** 成功回傳 null；失敗回傳原因，顯示在對話框裡 */
  const saveSchedule = async (settings: ScheduleSettings): Promise<ScheduleSaveError | null> => {
    let saved;
    try {
      saved = (await setSchedule(settings)).schedule;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setAuth({ kind: 'expired' });
        return null;
      }
      if (err instanceof ApiError && err.code === 'schedule_invalid') {
        const problem = err.body as unknown as ScheduleProblem;
        return { field: problem.field, message: problemText(problem) };
      }
      return { message: t.scheduleSaveFailed(err instanceof ApiError && err.status !== 0 ? err.message : describeError(err)) };
    }
    setScheduleOpen(false);
    pushToast({
      title: t.scheduleSaved,
      description: saved.enabled && saved.nextRunAt ? t.scheduleSavedOn(fmtInZone(saved.nextRunAt, saved.timezone)) : t.scheduleSavedOff,
      tone: 'success',
    });
    void load();
    return null;
  };

  const toggleProvider = async (provider: string, enabled: boolean) => {
    setDisableFor(null);
    setToggling(provider);
    try {
      await setProviderEnabled(provider, enabled);
      pushToast(
        enabled
          ? { title: t.providerEnabled(provider), description: t.providerEnabledHint, tone: 'success' }
          : { title: t.providerDisabled(provider), description: t.providerDisabledHint, tone: 'success' },
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setAuth({ kind: 'expired' });
        return;
      }
      pushToast({ title: t.toggleFailed(describeError(err)), description: '', tone: 'destructive' });
    } finally {
      setToggling(null);
    }
    void load();
  };

  const changeLang = (next: Lang) => {
    setLang(next);
    saveLang(next);
    setLangState(next);
  };

  const goModels = (q: Partial<ModelQuery>) => {
    setQuery({ ...EMPTY_QUERY, sortContext: query.sortContext, ...q });
    setPage(1);
    setSheetRun(null);
    setTab('models');
  };

  if (auth.kind !== 'ready') return <AuthScreen state={auth} />;
  if (!data) {
    return loadError ? (
      <FirstLoadFailed detail={loadError} onRetry={() => void load()} />
    ) : (
      <Skeleton />
    );
  }

  const stats = computeStats(data);
  const groups = groupRuns(data.runs);
  const last = lastSync(groups);
  const latest = groups.find((g) => g.status !== 'running') ?? null;
  const current = runningRecord(data.runs);
  const failedAt = providerFailureTimes(data.runs);
  const sheetRecord = sheetRun ? data.runs.find((r) => r.runId === sheetRun) ?? null : null;
  const listAge = fmtAgo(stats.lastFetchedAt, now);
  const firstRun = !stats.hasList && data.models.length === 0;
  const credentialMissing = data.providers.filter((p) => p.enabled && p.credentialFound === false);
  const disableProvider = disableFor ? data.providers.find((p) => p.name === disableFor) ?? null : null;
  const credentialProvider = credentialFor ? data.providers.find((p) => p.name === credentialFor) ?? null : null;
  const latestProblem = latest && !data.running && (latest.status === 'failed' || latest.status === 'partial') ? latest : null;

  return (
    <div class="page" data-lang={lang}>
      <Header
        running={!!data.running}
        hasList={stats.hasList}
        listAge={listAge}
        onPreview={() => void start({ request: 'apply', dryRun: true })}
        onSync={() => setConfirm('run')}
        onFetch={() => void start({ request: 'discover' })}
        onApply={() => setConfirm('apply')}
        onLang={changeLang}
        schedule={data.schedule}
        now={now}
        onSchedule={() => setScheduleOpen(true)}
      />

      {data.running ? (
        <RunningBanner record={current} now={now} onView={() => current && setSheetRun(current.runId)} />
      ) : null}
      {loadError ? (
        <RefreshFailedBanner detail={loadError} dataTime={data.generatedAt} onRetry={() => void load()} />
      ) : null}
      {stats.fetchFailed.length ? (
        <FetchFailedBanner
          names={stats.fetchFailed.map((p) => p.name)}
          onView={() => {
            setTab('providers');
            setErrorFor(stats.fetchFailed[0].name);
          }}
        />
      ) : null}
      {credentialMissing.length ? (
        <CredentialMissingBanner
          names={credentialMissing.map((p) => p.name)}
          onFix={() => {
            setTab('providers');
            if (credentialMissing.length === 1) setCredentialFor(credentialMissing[0].name);
          }}
        />
      ) : null}
      {latestProblem ? (
        <LastJobBanner
          status={latestProblem.status}
          onView={() => setSheetRun(latestProblem.records[latestProblem.records.length - 1].runId)}
        />
      ) : null}

      <StatsRow
        stats={stats}
        last={last}
        now={now}
        onActive={() => goModels({ status: 'active' })}
        onProviders={() => setTab('providers')}
        onUnhealthy={() => goModels({ status: 'unhealthy' })}
        onLastSync={() => {
          const rec = last?.records.find((r) => r.kind === 'apply');
          if (rec) setSheetRun(rec.runId);
        }}
      />

      {firstRun ? (
        <FirstRun
          running={!!data.running}
          onFetch={() => void start({ request: 'discover' })}
          onSync={() => setConfirm('run')}
        />
      ) : (
        <div>
          <TabsBar
            tab={tab}
            counts={{ providers: data.providers.length, models: data.models.length, jobs: data.runs.length }}
            generatedAt={data.generatedAt}
            fast={!!data.running}
            onTab={setTab}
            onRefresh={() => void load()}
          />
          <div style={{ marginTop: '16px' }}>
            {tab === 'providers' ? (
              <ProvidersTab
                providers={data.providers}
                stats={stats}
                now={now}
                failedAt={failedAt}
                errorFor={errorFor}
                setErrorFor={setErrorFor}
                onOpen={(provider) => goModels({ provider })}
                onCredential={setCredentialFor}
                busy={toggling}
                onToggle={(provider, enabled) => (enabled ? void toggleProvider(provider, true) : setDisableFor(provider))}
              />
            ) : tab === 'models' ? (
              <ModelsTab
                models={data.models}
                providers={data.providers}
                query={query}
                page={page}
                pageSize={pageSize}
                now={now}
                onQuery={(q) => {
                  setQuery({ ...query, ...q });
                  setPage(1);
                }}
                onPage={setPage}
                onPageSize={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            ) : (
              <JobsTab runs={data.runs} onOpen={setSheetRun} />
            )}
          </div>
        </div>
      )}

      {sheetRecord ? (
        <JobSheet record={sheetRecord} onClose={() => setSheetRun(null)} onModel={(name) => goModels({ search: name })} />
      ) : null}
      {disableProvider ? (
        <ConfirmDisable
          provider={disableProvider}
          onConfirm={() => void toggleProvider(disableProvider.name, false)}
          onCancel={() => setDisableFor(null)}
        />
      ) : null}
      {scheduleOpen && data.schedule ? (
        <ScheduleDialog schedule={data.schedule} onSave={saveSchedule} onCancel={() => setScheduleOpen(false)} />
      ) : null}
      {credentialProvider ? (
        <CredentialDialog
          provider={credentialProvider}
          credentials={data.credentials}
          onSave={(name) => saveCredential(credentialProvider.name, name)}
          onCancel={() => setCredentialFor(null)}
        />
      ) : null}
      {confirm === 'run' ? (
        <ConfirmRun stats={stats} now={now} onConfirm={() => void start({ request: 'run' })} onCancel={() => setConfirm(null)} />
      ) : null}
      {confirm === 'apply' ? (
        <ConfirmApply
          providers={data.providers}
          failedAt={failedAt}
          now={now}
          onConfirm={() => void start({ request: 'apply', dryRun: false })}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      <Toasts items={toasts} onView={setSheetRun} onDismiss={(id) => setToasts((list) => list.filter((x) => x.id !== id))} />
      <div class="sr-only" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
