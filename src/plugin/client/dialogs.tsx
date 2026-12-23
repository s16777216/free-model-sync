import { useRef, useState } from 'hono/jsx/dom';
import { TriangleAlert } from 'lucide';
import type { Child } from 'hono/jsx';
import type { Overview, ProviderOverview, Stats } from './derive.js';
import { Select } from './select.js';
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

/** 停用會讓下一次同步移除它的所有模型，所以先確認 */
export function ConfirmDisable(p: { provider: ProviderOverview; onConfirm: () => void; onCancel: () => void }) {
  return (
    <AlertDialog
      id="confirm-disable"
      title={t.confirmDisableTitle(p.provider.name)}
      confirm={t.disable}
      onConfirm={p.onConfirm}
      onCancel={p.onCancel}
    >
      <p>{t.confirmDisableModels(p.provider.counts.active)}</p>
      <p>{t.confirmDisableRest}</p>
    </AlertDialog>
  );
}

/** 選擇供應商要用的 LiteLLM 具名憑證；只改名稱，金鑰在 LiteLLM 管理 */
export function CredentialDialog(p: {
  provider: ProviderOverview;
  credentials: Overview['credentials'];
  /** 成功回傳 null，失敗回傳錯誤說明 */
  onSave: (credentialName: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, p.onCancel);
  const names = p.credentials.names;
  const current = p.provider.credentialName;
  // 目前的憑證不存在時不預選，避免一按儲存就對到不相干的憑證
  const [value, setValue] = useState(names.includes(current) ? current : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canSave = p.credentials.available && value !== '' && value !== current && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError('');
    const failure = await p.onSave(value);
    // 成功時對話框會被關掉，不用再更新狀態
    if (failure) {
      setSaving(false);
      setError(t.credentialSaveFailed(failure));
    }
  };

  return (
    <>
      <div class="overlay" />
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="credential-title" ref={ref}>
        <h2 id="credential-title">{t.credentialDialogTitle(p.provider.name)}</h2>
        <div class="stack">
          <p>{t.credentialDialogBody}</p>
          {p.provider.credentialFound === false ? (
            <div class="callout callout-warning">
              <div class="callout-title">
                <Icon node={TriangleAlert} />
                {t.credentialCurrentMissing(current)}
              </div>
            </div>
          ) : null}
          {!p.credentials.available ? (
            <div class="callout callout-warning" role="alert">
              {t.credentialUnavailable(p.credentials.error)}
            </div>
          ) : names.length === 0 ? (
            <div class="callout">{t.credentialNone}</div>
          ) : (
            <div class="field">
              <span class="field-label" aria-hidden="true">
                {t.credentialSelect}
              </span>
              <Select ariaLabel={t.credentialSelect} class="select-full" placeholder={t.chooseCredential} value={value} options={names.map((n) => ({ value: n, label: n }))} onChange={setValue} />
              <p class="small">{t.credentialApplyNote}</p>
            </div>
          )}
          {error ? (
            <p class="small text-destructive" role="alert">
              {error}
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
