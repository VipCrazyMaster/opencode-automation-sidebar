export type Locale = "zh" | "en"

export const LOCALES = ["zh", "en"] as const

const zhStrings = {
  // Section
  sectionTitle: "定时任务",
  refresh: "刷新",
  create: "新建",
  loading: "加载中…",
  disabledHint: "定时任务未启用：请在 opencode.json 设置 automations: true",
  loadError: "加载失败，点击刷新重试",
  moreItems: "还有 {count} 项未显示",

  // Status / outcome
  statusActive: "活跃",
  statusPaused: "已暂停",
  statusDone: "已完成",
  outcomeFired: "已触发",
  outcomeLate: "延迟触发",
  outcomeSkipped: "已跳过",
  outcomeDisabled: "已禁用",
  outcomeFailed: "失败",
  outcomeExpired: "已过期",
  thisSessionMark: "本会话",
  yes: "是",
  no: "否",
  none: "—",

  // Detail
  detailTitle: "任务详情",
  fieldName: "名称",
  labelStatus: "状态",
  labelId: "ID",
  labelDirectory: "目录",
  labelTrigger: "触发器",
  labelTz: "时区",
  labelAction: "动作",
  labelExpires: "到期时间",
  labelTimeout: "超时",
  labelRunCount: "运行次数",
  labelLastRunAt: "上次运行",
  labelLastOutcome: "上次结果",
  labelRunning: "运行中",
  labelLastOutput: "最近输出",
  showFullOutput: "查看完整输出",
  hideFullOutput: "收起输出",
  outputEmpty: "（无输出）",
  pause: "暂停",
  resume: "恢复",
  runNow: "立即运行",
  edit: "编辑",
  delete: "删除",
  close: "关闭",
  runningAction: "执行中…",
  actionFailed: "操作失败",

  // Restrictions
  eventTriggerNote:
    "event 事件触发不支持通过 HTTP/TUI 新建或修改，请使用会话内 automation 工具；此处仅支持查看与暂停/恢复/删除",
  codeActionNote: "code 动作仅支持查看与生命周期操作，不支持在表单中编辑",

  // Form
  createTitle: "新建定时任务",
  editTitle: "编辑定时任务",
  labelTriggerType: "触发类型",
  labelActionType: "动作类型",
  labelAt: "at（时间）",
  labelEvery: "every（间隔）",
  labelCron: "cron 表达式",
  labelTzOptional: "时区（可选）",
  tzPlaceholder: "如 Asia/Shanghai，留空使用默认时区",
  labelExpiresOptional: "到期时间（可选，ISO 时间）",
  expiresPlaceholder: "2026-12-26T09:00:00.000Z",
  clearExpires: "清除到期",
  expiresHint: "要清除已有的到期时间，请切换“清除到期”；仅删空文本不会清除",
  labelTimeoutOptional: "超时（可选）",
  timeoutPlaceholder: "如 30s / 5m；清空即清除超时",
  placeholderAt: "如 2026-12-26T09:00:00 或 2026-12-26T09:00",
  placeholderEvery: "如 1 hour / 30m",
  placeholderCron: "分 时 日 月 周，如 0 9 * * *",
  placeholderPrompt: "要发送给会话的提示词",
  placeholderCommand: "要执行的 shell 命令（由服务端执行）",
  labelActionBody: "内容",
  save: "保存",
  saving: "保存中…",
  cancel: "取消",
  saveFailed: "保存失败",
  confirmDeleteTitle: "确认删除",
  confirmDeleteBody: "确定要删除定时任务“{name}”吗？此操作不可撤销。",
  confirmDelete: "删除",

  // Validation errors (keys returned by validateForm)
  errorNameRequired: "名称不能为空",
  errorAtInvalid: "at 时间不能为空且必须是可解析的时间",
  errorEveryRequired: "every 间隔不能为空",
  errorEveryTooLong: "every 间隔不能超过 64 个字符",
  errorCronInvalid: "cron 表达式无效（需要 5 段，字段范围合法）",
  errorTzInvalid: "时区无效（例如 Asia/Shanghai）",
  errorPromptRequired: "提示词不能为空",
  errorCommandRequired: "命令不能为空",
  errorInvalidExpires: "到期时间无效（请使用 ISO 时间，如 2026-12-26T09:00:00.000Z）",
} as const

export type StringKey = keyof typeof zhStrings

const enStrings: Record<StringKey, string> = {
  sectionTitle: "Automations",
  refresh: "Refresh",
  create: "New",
  loading: "Loading…",
  disabledHint: "Automations are disabled: set automations: true in opencode.json",
  loadError: "Load failed, click to retry",
  moreItems: "{count} more hidden",

  statusActive: "Active",
  statusPaused: "Paused",
  statusDone: "Done",
  outcomeFired: "fired",
  outcomeLate: "late",
  outcomeSkipped: "skipped",
  outcomeDisabled: "disabled",
  outcomeFailed: "failed",
  outcomeExpired: "expired",
  thisSessionMark: "this session",
  yes: "yes",
  no: "no",
  none: "—",

  detailTitle: "Automation",
  fieldName: "Name",
  labelStatus: "Status",
  labelId: "ID",
  labelDirectory: "Directory",
  labelTrigger: "Trigger",
  labelTz: "Timezone",
  labelAction: "Action",
  labelExpires: "Expires",
  labelTimeout: "Timeout",
  labelRunCount: "Run count",
  labelLastRunAt: "Last run",
  labelLastOutcome: "Last outcome",
  labelRunning: "Running",
  labelLastOutput: "Last output",
  showFullOutput: "Show full output",
  hideFullOutput: "Hide output",
  outputEmpty: "(no output)",
  pause: "Pause",
  resume: "Resume",
  runNow: "Run now",
  edit: "Edit",
  delete: "Delete",
  close: "Close",
  runningAction: "Running…",
  actionFailed: "Action failed",

  eventTriggerNote:
    "Event triggers cannot be created or edited over HTTP/TUI; use the in-session automation tool. Here you can only view, pause/resume, or delete.",
  codeActionNote: "Code actions can only be viewed and controlled; they cannot be edited in a form.",

  createTitle: "New automation",
  editTitle: "Edit automation",
  labelTriggerType: "Trigger type",
  labelActionType: "Action type",
  labelAt: "at (time)",
  labelEvery: "every (interval)",
  labelCron: "cron expression",
  labelTzOptional: "Timezone (optional)",
  tzPlaceholder: "e.g. Asia/Shanghai; empty uses the default",
  labelExpiresOptional: "Expires (optional, ISO time)",
  expiresPlaceholder: "2026-12-26T09:00:00.000Z",
  clearExpires: "Clear expiry",
  expiresHint: 'To clear an existing expiry, toggle "Clear expiry"; deleting the text alone does not clear it',
  labelTimeoutOptional: "Timeout (optional)",
  timeoutPlaceholder: "e.g. 30s / 5m; empty clears the timeout",
  placeholderAt: "e.g. 2026-12-26T09:00:00 or 2026-12-26T09:00",
  placeholderEvery: "e.g. 1 hour / 30m",
  placeholderCron: "min hour day month weekday, e.g. 0 9 * * *",
  placeholderPrompt: "Prompt text sent to the session",
  placeholderCommand: "Shell command (executed by the server)",
  labelActionBody: "Content",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  saveFailed: "Save failed",
  confirmDeleteTitle: "Confirm delete",
  confirmDeleteBody: 'Delete automation "{name}"? This cannot be undone.',
  confirmDelete: "Delete",

  errorNameRequired: "Name is required",
  errorAtInvalid: "at must be a non-empty, parseable date/time",
  errorEveryRequired: "every interval is required",
  errorEveryTooLong: "every interval must be at most 64 characters",
  errorCronInvalid: "Invalid cron expression (5 fields with valid ranges required)",
  errorTzInvalid: "Invalid timezone (e.g. Asia/Shanghai)",
  errorPromptRequired: "Prompt is required",
  errorCommandRequired: "Command is required",
  errorInvalidExpires: "Invalid expiry (use an ISO time such as 2026-12-26T09:00:00.000Z)",
}

export const STRINGS: Record<Locale, Record<StringKey, string>> = { zh: zhStrings, en: enStrings }

/** Replaces `{name}`-style placeholders; unknown locales fall back to zh. */
export function t(locale: Locale, key: StringKey, vars?: Record<string, string | number>): string {
  const table = STRINGS[locale] ?? STRINGS.zh
  const template = table[key] ?? STRINGS.zh[key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}
