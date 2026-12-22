import type { JobKind, SyncReport } from '../domain/model.js';

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function emptyReport(
  runId: string,
  kind: JobKind,
  dryRun: boolean,
  startedAt: string,
): SyncReport {
  return {
    runId,
    kind,
    dryRun,
    status: 'success',
    startedAt,
    finishedAt: startedAt,
    providers: {},
    newlyListed: [],
    delisted: [],
    added: [],
    removed: [],
    rejected: [],
    errors: [],
  };
}

export function recordProviderError(report: SyncReport, provider: string, message: string) {
  report.providers[provider] = { ...report.providers[provider], error: message };
  report.errors.push(`[${provider}] ${message}`);
}
