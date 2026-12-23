// 介面字串與格式化。預設英文，另有正體中文；新增語言時照 en 的形狀補一份字典即可。

export type Lang = 'en' | 'zh-TW';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'zh-TW', label: '正體中文' },
];

const en = {
  appDescription: 'Find free models across providers, health-check them, and sync them into LiteLLM.',
  // 頁首動作
  preview: 'Preview changes',
  previewHint: 'Uses the saved lists. No new fetch, no LiteLLM writes. Shows what would change.',
  needsList: 'Fetch model lists first',
  syncNow: 'Sync now',
  syncing: 'Syncing…',
  moreActions: 'More actions',
  fetchOnly: 'Fetch lists only',
  fetchOnlyHint: "Get free model lists. Doesn't touch LiteLLM.",
  applyCurrent: 'Apply current lists…',
  applyCurrentHint: (age: string) => `Update LiteLLM from the lists fetched ${age}.`,
  language: 'Language',
  // 統計卡
  activeModels: 'Active models',
  acrossProviders: (n: number) => `Across ${n} ${n === 1 ? 'provider' : 'providers'}`,
  providers: 'Providers',
  enabledTotal: 'Enabled',
  fetchErrors: (n: number) => `${n} fetch ${n === 1 ? 'error' : 'errors'}`,
  unhealthy: 'Unhealthy',
  discoveredNotProbed: (n: number) => `${n} discovered, not yet probed`,
  lastSync: 'Last sync',
  never: 'Never',
  noSyncYet: 'No sync yet',
  // 分頁
  tabProviders: 'Providers',
  tabModels: 'Models',
  tabJobs: 'Jobs',
  updatedAt: (time: string, seconds: number) => `Updated ${time} · auto every ${seconds}s`,
  refresh: 'Refresh now',
  // 橫幅
  providerFetchFailed: (names: string[]) =>
    names.length === 1
      ? `${names[0]} couldn't fetch its model list.`
      : `${names.length} providers couldn't fetch their model lists: ${names.join(', ')}.`,
  providerFetchFailedRest: (n: number): string =>
    n === 1 ? 'Showing models from its last successful fetch.' : 'Showing models from their last successful fetch.',
  viewError: 'View error',
  lastJobProblem: (status: string): string =>
    status === 'failed' ? 'The last sync failed.' : 'The last sync finished with errors.',
  viewJob: 'View job',
  refreshFailed: (detail: string) => `Couldn't refresh status (${detail}).`,
  showingDataFrom: (time: string) => `Showing data from ${time}.`,
  retry: 'Retry',
  runningTitle: (job: string, step: string) => (step ? `${job} · ${step}` : job),
  runningElapsed: (elapsed: string) => `Running for ${elapsed}. You can leave this page; the job keeps running.`,
  // 供應商表
  provider: 'Provider',
  status: 'Status',
  credential: 'Credential',
  active: 'Active',
  discovered: 'Discovered',
  removed: 'Removed',
  lastFetched: 'Last fetched',
  enabled: 'Enabled',
  disabled: 'Disabled',
  failedAgo: (age: string) => `Failed ${age}`,
  fetchFailed: 'Fetch failed',
  notFetched: 'Not fetched',
  totals: (a: number, d: number, u: number, r: number, total: number) =>
    `Totals: ${a} active · ${d} discovered · ${u} unhealthy · ${r} removed = ${total} models. Removed models are kept for history and are not in LiteLLM.`,
  fetchError: 'List fetch error',
  copy: 'Copy',
  copied: 'Copied',
  close: 'Close',
  // 模型表
  searchModels: 'Search name, model ID, or error',
  allProviders: 'All providers',
  allStatuses: 'All statuses',
  reset: 'Reset',
  modelCount: (shown: number, total: number) => `${shown} of ${total} models`,
  model: 'Model',
  modality: 'Modality',
  context: 'Context',
  lastError: 'Last error',
  lastErrorAt: (age: string) => `Last error · ${age}`,
  consecutiveFailures: (n: number) => `${n} consecutive failures`,
  tagBlocked: 'blocked',
  tagPinned: 'pinned',
  tagNotListed: 'not listed',
  rowsPerPage: 'Rows per page',
  range: (from: number, to: number, total: number) => `${from}–${to} of ${total}`,
  previous: 'Previous',
  next: 'Next',
  sortBy: (col: string) => `Sort by ${col}`,
  noMatches: 'No models match your filters',
  noMatchesHint: 'Try another provider or status.',
  resetFilters: 'Reset filters',
  // 工作紀錄
  started: 'Started',
  job: 'Job',
  result: 'Result',
  duration: 'Duration',
  changes: 'Changes',
  lastJobs: (n: number) => `Last ${n} jobs, newest first.`,
  noJobs: 'No jobs yet.',
  jobDiscover: 'Discover',
  jobApply: 'Apply',
  fullSync: 'Full sync',
  stepOf: (step: number, total: number) => `step ${step} of ${total}`,
  dryRun: 'dry run',
  statusLabel: { success: 'success', partial: 'partial', failed: 'failed', running: 'running' } as Record<string, string>,
  sumNew: (n: number) => `${n} new`,
  sumDelisted: (n: number) => `${n} delisted`,
  sumAdded: (n: number) => `+${n} added`,
  sumRemoved: (n: number) => `−${n} removed`,
  sumRolledBack: (n: number) => `${n} rolled back`,
  sumWouldAdd: (n: number) => `would add ${n}`,
  sumWouldRemove: (n: number) => `would remove ${n}`,
  sumErrors: (n: number) => `${n} ${n === 1 ? 'error' : 'errors'}`,
  sumNoChanges: 'no changes',
  inProgress: 'in progress',
  // 明細
  secNew: 'New on list',
  secDelisted: 'Delisted',
  secAdded: 'Added',
  secWouldAdd: 'Would add',
  secRemoved: 'Removed',
  secWouldRemove: 'Would remove',
  secRolledBack: 'Rolled back',
  secErrors: 'Errors',
  rollbackNoReasons: "Rollback reasons weren't recorded for this job.",
  viewCurrentStatus: 'View current model status →',
  showMore: (n: number) => `Show ${n} more`,
  showLess: 'Show less',
  providerSummary: (n: number) => `Provider summary (${n})`,
  listedCount: (n: number) => `${n} listed`,
  activeCount: (n: number) => `${n} active`,
  sheetMeta: (duration: string, step: string) => [duration, step].filter(Boolean).join(' · '),
  // 確認框
  cancel: 'Cancel',
  confirmRunTitle: 'Run a full sync?',
  confirmRunBody: (n: number) =>
    `Fetches fresh lists from ${n} enabled ${n === 1 ? 'provider' : 'providers'}, then changes LiteLLM: models may be added (health-checked, rolled back on failure) or removed. Usually takes a few minutes. You can't preview this exact run.`,
  beforeSync: 'Before sync',
  beforeSyncBody: (active: number, age: string) => `${active} active models in LiteLLM · lists last fetched ${age}`,
  runSync: 'Run sync',
  confirmApplyTitle: 'Apply the current lists to LiteLLM?',
  confirmApplyBody:
    "Doesn't fetch providers again. Uses the saved lists to add (health-checked, rolled back on failure) or remove models in LiteLLM.",
  staleTitle: (n: number) => (n === 1 ? '1 provider will use an older list' : `${n} providers will use older lists`),
  staleLine: (name: string, failedAge: string, lastOk: string) =>
    `${name}: last fetch failed ${failedAge}. Last successful list: ${lastOk}.`,
  staleNever: (name: string) => `${name}: no successful list yet; its models won't change.`,
  othersFresh: (n: number, age: string) => `Other ${n} ${n === 1 ? 'provider' : 'providers'}: fetched ${age}.`,
  applyLists: 'Apply lists',
  // 通知
  toastSyncDone: 'Sync finished',
  toastSyncPartial: 'Sync finished with errors',
  toastSyncFailed: 'Sync failed',
  toastPreviewDone: 'Preview finished',
  toastFetchDone: 'Lists fetched',
  viewDetails: 'View details',
  dismiss: 'Dismiss',
  jobAlreadyRunning: 'Another job is already running.',
  startFailed: (detail: string) => `Couldn't start the job: ${detail}`,
  announceStarted: (job: string) => `${job} started.`,
  // 其他狀態
  connecting: 'Connecting to LiteLLM…',
  connectTimeoutTitle: "Can't reach LiteLLM sign-in",
  connectTimeoutBody: 'Check LITELLM_SALT_KEY and the plugin name. See docs/litellm-plugin.md.',
  standaloneTitle: 'Open this page from LiteLLM',
  standaloneBody: "It signs you in through the LiteLLM Admin UI sidebar, so it can't be used on its own.",
  notAllowedTitle: (roles: string) => `Needs the ${roles} role`,
  notAllowedBody: (role: string) =>
    `You're signed in as ${role || 'an unknown role'}. Ask a LiteLLM admin, or change PLUGIN_ALLOWED_ROLES.`,
  authFailedTitle: "Couldn't verify your LiteLLM sign-in",
  authFailedBody: 'Check that PLUGIN_AUTH_KEY matches LITELLM_SALT_KEY and the plugin name.',
  sessionExpiredTitle: 'Your session expired',
  sessionExpiredBody: 'Reload to sign in again through LiteLLM.',
  reload: 'Reload',
  firstLoadFailedTitle: "Couldn't load status",
  firstRunTitle: 'No models yet',
  firstRunBody: 'Fetch free model lists to get started. Preview and Apply stay disabled until then.',
  fetchLists: 'Fetch lists',
  or: 'or',
  // 具名憑證
  credentialMissing: 'Not in LiteLLM',
  credentialUnknown: "Couldn't check",
  changeCredential: (provider: string) => `Change credential for ${provider}`,
  credentialDialogTitle: (provider: string) => `Credential for ${provider}`,
  credentialDialogBody:
    "Choose which LiteLLM credential this provider's models use. API keys stay in LiteLLM; manage them on its Credentials page.",
  credentialSelect: 'LiteLLM credential',
  credentialCurrentMissing: (name: string) =>
    `The current credential “${name}” isn't in LiteLLM, so this provider is skipped on sync.`,
  credentialNone: 'LiteLLM has no credentials yet. Create one on its Credentials page first.',
  credentialUnavailable: (error: string) => `Couldn't read credentials from LiteLLM: ${error}`,
  credentialApplyNote:
    'Takes effect on the next sync: models already in LiteLLM are re-added with the new credential and health-checked again.',
  save: 'Save',
  saving: 'Saving…',
  credentialSaved: (provider: string, name: string) => `${provider} now uses “${name}”`,
  credentialSavedHint: 'Run a sync to switch the models already in LiteLLM.',
  credentialSaveFailed: (detail: string) => `Couldn't change the credential: ${detail}`,
  credentialMissingBanner: (names: string[]) =>
    names.length === 1
      ? `${names[0]}'s credential isn't in LiteLLM.`
      : `${names.length} providers use credentials that aren't in LiteLLM: ${names.join(', ')}.`,
  credentialMissingBannerRest: (n: number): string =>
    n === 1
      ? "It's skipped on sync until you choose an existing credential."
      : "They're skipped on sync until you choose existing credentials.",
  chooseCredential: 'Choose credential',
  viewProviders: 'View providers',
  // 啟用／停用
  toggleProvider: (provider: string) => `Enable ${provider}`,
  confirmDisableTitle: (provider: string) => `Disable ${provider}?`,
  confirmDisableModels: (n: number): string =>
    n === 0
      ? 'It has no active models in LiteLLM right now.'
      : `The next sync removes its ${n} active ${n === 1 ? 'model' : 'models'} from LiteLLM.`,
  confirmDisableRest: "Its model list won't be fetched anymore. Model records and settings are kept, and you can enable it again anytime.",
  disable: 'Disable',
  providerDisabled: (provider: string) => `${provider} disabled`,
  providerDisabledHint: 'The next sync removes its models from LiteLLM.',
  providerEnabled: (provider: string) => `${provider} enabled`,
  providerEnabledHint: 'Run a full sync to fetch its list and add its models.',
  toggleFailed: (detail: string) => `Couldn't change the provider: ${detail}`,
  // 排程同步
  autoSyncNext: (when: string) => `Auto sync ${when}`,
  autoSyncOff: 'Auto sync off',
  autoSyncProblem: 'Auto sync: check settings',
  scheduleTitle: 'Auto sync',
  scheduleBody: 'Run a full sync (fetch lists, then update LiteLLM) on a schedule.',
  scheduleEnable: 'Run on a schedule',
  scheduleFrequency: 'Frequency',
  presetDaily: 'Every day at 04:00',
  presetEvery12h: 'Every 12 hours',
  presetEvery6h: 'Every 6 hours',
  presetWeekly: 'Every Monday at 04:00',
  presetCustom: 'Custom',
  scheduleCron: 'Cron expression',
  scheduleCronHelp: 'minute hour day month weekday, for example 0 4 * * * (every day at 04:00)',
  scheduleTimezone: 'Time zone',
  useBrowserTimezone: (tz: string) => `Use my time zone (${tz})`,
  scheduleNextRuns: 'Next runs',
  scheduleNextRunsOff: 'Would run at (turn it on to start)',
  scheduleNoteTitle: 'How scheduled syncs run',
  scheduleNote:
    "They run for real, like Sync now, and are skipped if another job is still running. Health checks use the providers' free quota. Runs missed while the service is down aren't made up.",
  scheduleBadFields: 'Use 5 fields: minute hour day month weekday',
  scheduleBadCron: "This isn't a valid cron expression",
  scheduleNever: 'This expression never runs',
  scheduleTooFrequent: (min: number) => `Scheduled syncs can run at most once every ${min} minutes`,
  scheduleBadTimezone: 'Unknown time zone',
  scheduleSaved: 'Auto sync saved',
  scheduleSavedOn: (when: string) => `Next run: ${when}`,
  scheduleSavedOff: 'Auto sync is off.',
  scheduleSaveFailed: (detail: string) => `Couldn't save: ${detail}`,
  scheduleError: (detail: string) => `Auto sync isn't running: ${detail}`,
  scheduledTag: 'Scheduled',
};

export type Messages = typeof en;

const zhTW: Messages = {
  appDescription: '找出各家供應商的免費模型，健康檢查後同步進 LiteLLM。',
  preview: '預覽變更',
  previewHint: '使用已儲存的清單，不重新取得、不寫入 LiteLLM，只顯示會有哪些變更。',
  needsList: '請先取得模型清單',
  syncNow: '立即同步',
  syncing: '同步中…',
  moreActions: '更多動作',
  fetchOnly: '只取得清單',
  fetchOnlyHint: '向供應商取得免費模型清單，不碰 LiteLLM。',
  applyCurrent: '套用目前清單…',
  applyCurrentHint: (age) => `依 ${age}取得的清單更新 LiteLLM。`,
  language: '語言',
  activeModels: '上線模型',
  acrossProviders: (n) => `分布在 ${n} 家供應商`,
  providers: '供應商',
  enabledTotal: '已啟用',
  fetchErrors: (n) => `${n} 家取得失敗`,
  unhealthy: '健康檢查未通過',
  discoveredNotProbed: (n) => `另有 ${n} 個尚未試探`,
  lastSync: '最近同步',
  never: '從未',
  noSyncYet: '還沒有同步過',
  tabProviders: '供應商',
  tabModels: '模型',
  tabJobs: '工作紀錄',
  updatedAt: (time, seconds) => `更新於 ${time} · 每 ${seconds} 秒自動更新`,
  refresh: '立即重新整理',
  providerFetchFailed: (names) =>
    names.length === 1 ? `${names[0]} 無法取得模型清單。` : `${names.length} 家供應商無法取得模型清單：${names.join('、')}。`,
  providerFetchFailedRest: () => '目前顯示的是上次成功取得的清單。',
  viewError: '查看錯誤',
  lastJobProblem: (status) => (status === 'failed' ? '上一次同步失敗。' : '上一次同步有錯誤。'),
  viewJob: '查看工作',
  refreshFailed: (detail) => `無法更新狀態（${detail}）。`,
  showingDataFrom: (time) => `目前顯示 ${time} 的資料。`,
  retry: '重試',
  runningTitle: (job, step) => (step ? `${job} · ${step}` : job),
  runningElapsed: (elapsed) => `已執行 ${elapsed}。可以離開這個頁面，工作會在背景繼續。`,
  provider: '供應商',
  status: '狀態',
  credential: '具名憑證',
  active: '上線',
  discovered: '待試探',
  removed: '已移除',
  lastFetched: '最近取得清單',
  enabled: '啟用',
  disabled: '停用',
  failedAgo: (age) => `${age}失敗`,
  fetchFailed: '取得失敗',
  notFetched: '尚未取得',
  totals: (a, d, u, r, total) =>
    `合計：上線 ${a} · 待試探 ${d} · 未通過 ${u} · 已移除 ${r}，共 ${total} 個模型。已移除的模型只保留紀錄，不在 LiteLLM 上。`,
  fetchError: '取得清單錯誤',
  copy: '複製',
  copied: '已複製',
  close: '關閉',
  searchModels: '搜尋名稱、模型 ID 或錯誤訊息',
  allProviders: '全部供應商',
  allStatuses: '全部狀態',
  reset: '清除',
  modelCount: (shown, total) => `${shown} / ${total} 個模型`,
  model: '模型',
  modality: '類型',
  context: 'Context',
  lastError: '最近錯誤',
  lastErrorAt: (age) => `最近錯誤 · ${age}`,
  consecutiveFailures: (n) => `連續失敗 ${n} 次`,
  tagBlocked: '已封鎖',
  tagPinned: '已釘選',
  tagNotListed: '不在清單',
  rowsPerPage: '每頁筆數',
  range: (from, to, total) => `第 ${from}–${to} 筆，共 ${total} 筆`,
  previous: '上一頁',
  next: '下一頁',
  sortBy: (col) => `依${col}排序`,
  noMatches: '沒有符合篩選條件的模型',
  noMatchesHint: '試試其他供應商或狀態。',
  resetFilters: '清除篩選',
  started: '開始時間',
  job: '工作',
  result: '結果',
  duration: '耗時',
  changes: '變更',
  lastJobs: (n) => `最近 ${n} 筆工作，新的在前。`,
  noJobs: '還沒有工作紀錄。',
  jobDiscover: '取得清單',
  jobApply: '更新 LiteLLM',
  fullSync: '完整同步',
  stepOf: (step, total) => `第 ${step}/${total} 步`,
  dryRun: '試跑',
  statusLabel: { success: '成功', partial: '部分成功', failed: '失敗', running: '執行中' },
  sumNew: (n) => `新出現 ${n}`,
  sumDelisted: (n) => `消失 ${n}`,
  sumAdded: (n) => `新增 ${n}`,
  sumRemoved: (n) => `移除 ${n}`,
  sumRolledBack: (n) => `撤回 ${n}`,
  sumWouldAdd: (n) => `將新增 ${n}`,
  sumWouldRemove: (n) => `將移除 ${n}`,
  sumErrors: (n) => `錯誤 ${n}`,
  sumNoChanges: '沒有變更',
  inProgress: '進行中',
  secNew: '新出現在清單上',
  secDelisted: '從清單消失',
  secAdded: '新增',
  secWouldAdd: '將新增',
  secRemoved: '移除',
  secWouldRemove: '將移除',
  secRolledBack: '試探後撤回',
  secErrors: '錯誤',
  rollbackNoReasons: '這筆工作沒有記錄撤回的原因。',
  viewCurrentStatus: '查看模型目前的狀態 →',
  showMore: (n) => `顯示其餘 ${n} 筆`,
  showLess: '收合',
  providerSummary: (n) => `供應商摘要（${n}）`,
  listedCount: (n) => `清單上 ${n} 個`,
  activeCount: (n) => `上線 ${n} 個`,
  sheetMeta: (duration, step) => [duration, step].filter(Boolean).join(' · '),
  cancel: '取消',
  confirmRunTitle: '要執行完整同步嗎？',
  confirmRunBody: (n) =>
    `會先向 ${n} 家已啟用的供應商重新取得清單，再改動 LiteLLM：模型可能被新增（會健康檢查，失敗就撤回）或移除。通常需要幾分鐘。這次執行無法事先預覽。`,
  beforeSync: '同步前',
  beforeSyncBody: (active, age) => `LiteLLM 上有 ${active} 個上線模型 · 清單最近在 ${age}取得`,
  runSync: '開始同步',
  confirmApplyTitle: '要把目前的清單套用到 LiteLLM 嗎？',
  confirmApplyBody: '不會重新向供應商取得清單。依已儲存的清單在 LiteLLM 新增（會健康檢查，失敗就撤回）或移除模型。',
  staleTitle: (n) => `${n} 家供應商會沿用較舊的清單`,
  staleLine: (name, failedAge, lastOk) => `${name}：${failedAge}取得失敗。最後成功的清單：${lastOk}。`,
  staleNever: (name) => `${name}：還沒有成功取得過清單，它的模型不會變動。`,
  othersFresh: (n, age) => `其他 ${n} 家：${age}取得。`,
  applyLists: '套用清單',
  toastSyncDone: '同步完成',
  toastSyncPartial: '同步完成，但有錯誤',
  toastSyncFailed: '同步失敗',
  toastPreviewDone: '預覽完成',
  toastFetchDone: '已取得清單',
  viewDetails: '查看明細',
  dismiss: '關閉',
  jobAlreadyRunning: '已有其他工作正在執行。',
  startFailed: (detail) => `無法開始工作：${detail}`,
  announceStarted: (job) => `${job}已開始。`,
  connecting: '正在連接 LiteLLM…',
  connectTimeoutTitle: '收不到 LiteLLM 的登入資訊',
  connectTimeoutBody: '請檢查 LITELLM_SALT_KEY 與 plugin 名稱，詳見 docs/litellm-plugin.md。',
  standaloneTitle: '請從 LiteLLM 開啟這個頁面',
  standaloneBody: '這個頁面透過 LiteLLM Admin UI 的側邊欄登入，無法單獨使用。',
  notAllowedTitle: (roles) => `需要 ${roles} 角色`,
  notAllowedBody: (role) => `目前登入的角色是 ${role || '未知'}。請洽 LiteLLM 管理員，或調整 PLUGIN_ALLOWED_ROLES。`,
  authFailedTitle: '無法驗證 LiteLLM 的登入身分',
  authFailedBody: '請確認 PLUGIN_AUTH_KEY 與 LITELLM_SALT_KEY、plugin 名稱相符。',
  sessionExpiredTitle: '工作階段已過期',
  sessionExpiredBody: '重新載入即可透過 LiteLLM 再次登入。',
  reload: '重新載入',
  firstLoadFailedTitle: '無法載入狀態',
  firstRunTitle: '還沒有模型',
  firstRunBody: '先取得免費模型清單。在那之前，預覽與套用都無法使用。',
  fetchLists: '取得清單',
  or: '或',
  credentialMissing: 'LiteLLM 沒有此憑證',
  credentialUnknown: '無法確認',
  changeCredential: (provider) => `更換 ${provider} 的具名憑證`,
  credentialDialogTitle: (provider) => `${provider} 的具名憑證`,
  credentialDialogBody: '選擇這家供應商的模型要用 LiteLLM 的哪個具名憑證。API 金鑰留在 LiteLLM，請在它的 Credentials 頁面管理。',
  credentialSelect: 'LiteLLM 具名憑證',
  credentialCurrentMissing: (name) => `目前的憑證「${name}」不在 LiteLLM 裡，同步時會跳過這家供應商。`,
  credentialNone: 'LiteLLM 還沒有任何具名憑證，請先到它的 Credentials 頁面建立。',
  credentialUnavailable: (error) => `無法從 LiteLLM 讀取憑證：${error}`,
  credentialApplyNote: '下次同步時生效：LiteLLM 上既有的模型會改用新憑證重新加入，並重新做健康檢查。',
  save: '儲存',
  saving: '儲存中…',
  credentialSaved: (provider, name) => `${provider} 已改用「${name}」`,
  credentialSavedHint: '執行同步後，LiteLLM 上既有的模型才會換成新憑證。',
  credentialSaveFailed: (detail) => `無法更換憑證：${detail}`,
  credentialMissingBanner: (names) =>
    names.length === 1
      ? `${names[0]} 的具名憑證不在 LiteLLM 裡。`
      : `${names.length} 家供應商的具名憑證不在 LiteLLM 裡：${names.join('、')}。`,
  credentialMissingBannerRest: (n) =>
    n === 1 ? '選擇一個存在的憑證之前，同步時會跳過它。' : '選擇存在的憑證之前，同步時會跳過它們。',
  chooseCredential: '選擇憑證',
  viewProviders: '查看供應商',
  toggleProvider: (provider) => `啟用 ${provider}`,
  confirmDisableTitle: (provider) => `要停用 ${provider} 嗎？`,
  confirmDisableModels: (n) => (n === 0 ? '它目前在 LiteLLM 上沒有上線的模型。' : `下次同步時會從 LiteLLM 移除它的 ${n} 個上線模型。`),
  confirmDisableRest: '之後不再取得它的模型清單。模型紀錄和設定都會保留，隨時可以重新啟用。',
  disable: '停用',
  providerDisabled: (provider) => `已停用 ${provider}`,
  providerDisabledHint: '下次同步時會從 LiteLLM 移除它的模型。',
  providerEnabled: (provider) => `已啟用 ${provider}`,
  providerEnabledHint: '執行完整同步，取得它的清單並加入模型。',
  toggleFailed: (detail) => `無法變更供應商：${detail}`,
  autoSyncNext: (when) => `自動同步：${when}`,
  autoSyncOff: '自動同步：關閉',
  autoSyncProblem: '自動同步：請檢查設定',
  scheduleTitle: '自動同步',
  scheduleBody: '依排程執行完整同步（取得清單後更新 LiteLLM）。',
  scheduleEnable: '依排程執行',
  scheduleFrequency: '頻率',
  presetDaily: '每天 04:00',
  presetEvery12h: '每 12 小時',
  presetEvery6h: '每 6 小時',
  presetWeekly: '每週一 04:00',
  presetCustom: '自訂',
  scheduleCron: 'Cron 運算式',
  scheduleCronHelp: '分 時 日 月 星期，例如 0 4 * * *（每天 04:00）',
  scheduleTimezone: '時區',
  useBrowserTimezone: (tz) => `使用我的時區（${tz}）`,
  scheduleNextRuns: '接下來的執行時間',
  scheduleNextRunsOff: '開啟後會在這些時間執行',
  scheduleNoteTitle: '排程同步怎麼執行',
  scheduleNote: '和「立即同步」一樣正式執行；如果還有工作在跑，這一次會略過。健康檢查會用到供應商的免費額度。服務停機期間錯過的排程不會補跑。',
  scheduleBadFields: '請填 5 個欄位：分 時 日 月 星期',
  scheduleBadCron: '這不是有效的 cron 運算式',
  scheduleNever: '這個運算式永遠不會執行',
  scheduleTooFrequent: (min) => `排程同步最多每 ${min} 分鐘執行一次`,
  scheduleBadTimezone: '未知的時區',
  scheduleSaved: '已儲存自動同步',
  scheduleSavedOn: (when) => `下次執行：${when}`,
  scheduleSavedOff: '自動同步已關閉。',
  scheduleSaveFailed: (detail) => `無法儲存：${detail}`,
  scheduleError: (detail) => `自動同步沒有在執行：${detail}`,
  scheduledTag: '排程',
};

const DICTS: Record<Lang, Messages> = { en, 'zh-TW': zhTW };
const STORAGE_KEY = 'free-model-sync.lang';

let current: Lang = 'en';
export let t: Messages = en;

export function setLang(lang: Lang) {
  current = lang;
  t = DICTS[lang];
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export function getLang(): Lang {
  return current;
}

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'zh-TW';
}

/** 先看使用者選過的語言，再看瀏覽器語言；任何 zh 都用正體中文 */
export function detectLang(stored: string | null, browser: readonly string[]): Lang {
  if (isLang(stored)) return stored;
  return browser.some((l) => l.toLowerCase().startsWith('zh')) ? 'zh-TW' : 'en';
}

export function loadLang(): Lang {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // iframe 可能禁止 storage
  }
  return detectLang(stored, typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);
}

export function saveLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // 忽略
  }
}

// ── 格式化 ──

const parse = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** 16:52 */
export function fmtClock(iso: string | null | undefined): string {
  const d = parse(iso);
  if (!d) return '—';
  return new Intl.DateTimeFormat(current, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

/** Dec 22, 16:49 */
export function fmtDateTime(iso: string | null | undefined): string {
  const d = parse(iso);
  if (!d) return '—';
  return new Intl.DateTimeFormat(current, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

/** 指定時區的時間：Wed, Dec 24, 04:00 (Asia/Taipei) */
export function fmtInZone(iso: string | null | undefined, timeZone: string): string {
  const d = parse(iso);
  if (!d) return '—';
  try {
    const text = new Intl.DateTimeFormat(current, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(d);
    return `${text} (${timeZone})`;
  } catch {
    return fmtDateTime(iso);
  }
}

/** 完整時間，給 title 用 */
export function fmtFull(iso: string | null | undefined): string {
  const d = parse(iso);
  if (!d) return '';
  return new Intl.DateTimeFormat(current, { dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(d);
}

/** 12 min ago；超過 7 天改顯示日期 */
export function fmtAgo(iso: string | null | undefined, now: number): string {
  const d = parse(iso);
  if (!d) return '—';
  const sec = Math.round((d.getTime() - now) / 1000);
  const abs = Math.abs(sec);
  if (abs > 7 * 86400) return fmtDateTime(iso);
  const rtf = new Intl.RelativeTimeFormat(current, { numeric: 'auto' });
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  return rtf.format(Math.round(sec / 86400), 'day');
}

/** 6.2 min、4 s、1 h 5 min */
export function fmtDuration(ms: number | null): string {
  if (ms === null || !(ms >= 0)) return '—';
  const zh = current === 'zh-TW';
  if (ms < 60_000) return zh ? `${Math.round(ms / 1000)} 秒` : `${Math.round(ms / 1000)} s`;
  if (ms < 3_600_000) {
    const min = Math.round(ms / 6000) / 10;
    return zh ? `${min} 分` : `${min} min`;
  }
  const h = Math.floor(ms / 3_600_000);
  const m = Math.round((ms % 3_600_000) / 60_000);
  return zh ? `${h} 小時 ${m} 分` : `${h} h ${m} min`;
}

/** 1 min 12 s（執行中的經過時間） */
export function fmtElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (current === 'zh-TW') return m ? `${m} 分 ${s} 秒` : `${s} 秒`;
  return m ? `${m} min ${s} s` : `${s} s`;
}

/** 十進位：128000 → 128K、131072 → 131K、1048576 → 1M */
export function fmtContext(n: number | null | undefined): string {
  if (!n || n <= 0) return '—';
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}
