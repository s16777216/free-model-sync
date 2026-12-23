// 把工作紀錄轉成畫面上的文字（依目前語言）。
import { totalSteps, type JobGroup, type SyncRunRecord } from './derive.js';
import { t } from './i18n.js';

export const jobName = (r: Pick<SyncRunRecord, 'kind'>) => (r.kind === 'discover' ? t.jobDiscover : t.jobApply);

/** 「Full sync · step 2 of 2」；沒有分組資訊或單一工作時是空字串 */
export function stepLabel(r: SyncRunRecord): string {
  const total = totalSteps(r);
  if (total < 2) return '';
  return `${t.fullSync} · ${t.stepOf(r.step, total)}`;
}

export type Tone = 'default' | 'muted' | 'destructive';
export interface Part {
  text: string;
  tone: Tone;
}

/** 一筆紀錄的變更摘要 */
export function changeParts(r: SyncRunRecord): Part[] {
  if (r.status === 'running') return [{ text: t.inProgress, tone: 'muted' }];
  const parts: Part[] = [];
  if (r.kind === 'discover') {
    parts.push({ text: t.sumNew(r.newlyListed.length), tone: 'default' });
    parts.push({ text: t.sumDelisted(r.delisted.length), tone: 'default' });
  } else if (r.dryRun) {
    if (r.added.length) parts.push({ text: t.sumWouldAdd(r.added.length), tone: 'muted' });
    if (r.removed.length) parts.push({ text: t.sumWouldRemove(r.removed.length), tone: 'muted' });
  } else {
    if (r.added.length) parts.push({ text: t.sumAdded(r.added.length), tone: 'default' });
    if (r.removed.length) parts.push({ text: t.sumRemoved(r.removed.length), tone: 'default' });
    if (r.rejected.length) parts.push({ text: t.sumRolledBack(r.rejected.length), tone: 'muted' });
  }
  if (r.errors.length) parts.push({ text: t.sumErrors(r.errors.length), tone: 'destructive' });
  if (!parts.length) parts.push({ text: t.sumNoChanges, tone: 'muted' });
  return parts;
}

export const partsText = (parts: Part[]) => parts.map((p) => p.text).join(' · ');

/** 一次觸發結束後的通知 */
export function finishedToast(group: JobGroup): {
  title: string;
  description: string;
  tone: 'success' | 'warning' | 'destructive';
  record: SyncRunRecord;
} {
  const record = group.records[group.records.length - 1];
  const tone = group.status === 'success' ? 'success' : group.status === 'partial' ? 'warning' : 'destructive';
  const failedError = group.records.flatMap((r) => r.errors)[0] ?? '';
  let title: string;
  if (group.request === 'discover' || (!group.request && record.kind === 'discover')) {
    title = group.status === 'failed' ? t.toastSyncFailed : t.toastFetchDone;
  } else if (group.dryRun) {
    title = group.status === 'failed' ? t.toastSyncFailed : t.toastPreviewDone;
  } else {
    title = group.status === 'success' ? t.toastSyncDone : group.status === 'partial' ? t.toastSyncPartial : t.toastSyncFailed;
  }
  const description = group.status === 'failed' && failedError ? failedError : partsText(changeParts(record));
  return { title, description, tone, record };
}
