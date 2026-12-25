import type { AutomationInfo, LifecycleAction } from "./types"
import {
  displayWidth,
  formatAction,
  formatDateTimeLocal,
  formatRelativeTime,
  formatTrigger,
  firstLines,
  outcomeLabel,
  statusBadge,
  truncateDisplay,
  type Tone,
} from "./format"
import { t, type Locale, type StringKey } from "./i18n"

export type { Tone }

export interface RowModel {
  id: string
  line1: string
  line2: string
  line1Tone: Tone
  line2Tone: Tone
  nameTruncated: boolean
  isCurrentSession: boolean
}

export interface VisibilityInput {
  status: "idle" | "loading" | "ready" | "error" | "disabled"
  autoHide: boolean
  collapsed: boolean
  filteredCount: number
  hasDirectory: boolean
}

export type SectionRenderMode = "hidden" | "loading" | "disabled" | "error" | "header-only" | "full"

export interface DetailActionState {
  enabled: boolean
  busy: boolean
  labelKey: StringKey
}

export interface DetailActionStates {
  pause: DetailActionState
  resume: DetailActionState
  run: DetailActionState
  edit: DetailActionState & { disabledReason?: "event-trigger" | "code-action" }
  delete: DetailActionState
}

export interface DetailModel {
  id: string
  name: string
  directory: string
  triggerText: string
  tz: string
  actionText: string
  expiresText: string
  timeout: string
  runCount: number
  lastRunAt: string
  lastOutcome: string
  running: boolean
  status: AutomationInfo["status"]
  lastOutputPreview: string
  editAllowed: boolean
  editDisabledReasonKey?: StringKey
  editDisabledReason?: "event-trigger" | "code-action"
}

export function filterVisibleAutomations(
  items: readonly AutomationInfo[],
  opts: { showDone: boolean },
): AutomationInfo[] {
  if (opts.showDone) return [...items]
  return items.filter((item) => item.status !== "done")
}

export function selectVisibleRows(
  items: readonly AutomationInfo[],
  maxVisibleRows: number,
): { rows: AutomationInfo[]; hiddenCount: number } {
  const limit = Number.isInteger(maxVisibleRows) && maxVisibleRows >= 1 ? maxVisibleRows : 1
  const rows = items.slice(0, limit)
  return { rows, hiddenCount: Math.max(0, items.length - rows.length) }
}

export function computeSectionVisibility(input: VisibilityInput): SectionRenderMode {
  if (!input.hasDirectory) return "hidden"
  if (input.status === "disabled") return "disabled"
  if (input.status === "error") return "error"
  if (input.status === "loading" && input.filteredCount === 0) {
    return input.autoHide ? "hidden" : "loading"
  }
  if (input.filteredCount === 0) {
    return input.autoHide ? "hidden" : "header-only"
  }
  return input.collapsed ? "header-only" : "full"
}

export function isCurrentSessionAutomation(
  item: Pick<AutomationInfo, "sessionID">,
  currentSessionID?: string,
): boolean {
  return Boolean(item.sessionID && currentSessionID && item.sessionID === currentSessionID)
}

const LINE1_NAME_BUDGET_MIN = 1
const LINE1_MARK_WITH_NAME_MIN = 4
const LINE2_MAX_COLS = 30

/**
 * `maxNameCols` is the name+mark budget for line 1 (badge prefix excluded).
 * The current-session mark is subtracted from the name budget so a narrow
 * sidebar (~30 cols) never silently clips line 1; if the budget is too small
 * for both, the mark moves to line 2.
 */
export function buildRowModel(
  item: AutomationInfo,
  args: { now: number; currentSessionID?: string; maxNameCols: number; locale: Locale },
): RowModel {
  const badge = statusBadge(item)
  const cleanName = item.name.replace(/\s+/g, " ").trim()
  const isCurrent = isCurrentSessionAutomation(item, args.currentSessionID)
  const maxCols = Math.max(LINE1_NAME_BUDGET_MIN, Math.floor(args.maxNameCols) || LINE1_NAME_BUDGET_MIN)

  let markOnLine1 = ""
  let markOnLine2 = ""
  let nameBudget = maxCols
  if (isCurrent) {
    const markText = `·${t(args.locale, "thisSessionMark")}`
    const inlineMark = ` ${markText}`
    const candidate = maxCols - displayWidth(inlineMark)
    if (candidate >= LINE1_MARK_WITH_NAME_MIN) {
      markOnLine1 = inlineMark
      nameBudget = candidate
    } else {
      markOnLine2 = markText
    }
  }

  const shownName = truncateDisplay(item.name, nameBudget)
  const line1 = `${badge.symbol} ${shownName}${markOnLine1}`

  const parts: string[] = markOnLine2 ? [markOnLine2] : []
  if (item.nextDueAt !== null && item.nextDueAt !== undefined) {
    parts.push(formatRelativeTime(item.nextDueAt, args.now, args.locale))
  } else if (item.status === "done") {
    const dt = formatDateTimeLocal(item.lastRunAt, args.locale)
    parts.push(dt === "—" ? "—" : dt.slice(5))
  } else {
    parts.push("—")
  }
  const outcome = outcomeLabel(item.lastOutcome, args.locale)
  if (outcome) parts.push(truncateDisplay(outcome, 16))

  return {
    id: item.id,
    line1,
    line2: truncateDisplay(parts.join(" · "), LINE2_MAX_COLS),
    line1Tone: badge.tone,
    line2Tone: "muted",
    nameTruncated: shownName !== cleanName,
    isCurrentSession: isCurrent,
  }
}

export function canEditAutomation(
  item: Pick<AutomationInfo, "trigger" | "action">,
): { ok: true } | { ok: false; reason: "event-trigger" | "code-action" } {
  if (item.trigger.type === "event") return { ok: false, reason: "event-trigger" }
  if (item.action.type === "code") return { ok: false, reason: "code-action" }
  return { ok: true }
}

export function buildDetailModel(item: AutomationInfo, locale: Locale, now: number): DetailModel {
  void now
  const edit = canEditAutomation(item)
  const model: DetailModel = {
    id: item.id,
    name: item.name,
    directory: item.directory,
    triggerText: formatTrigger(item.trigger, item.tz, locale),
    tz: (item.trigger.type === "event" ? item.tz : (item.trigger.tz ?? item.tz)) || "—",
    actionText: formatAction(item.action, 160),
    expiresText: item.expires !== null && item.expires !== undefined ? formatDateTimeLocal(item.expires, locale) : "—",
    timeout: item.timeout !== null && item.timeout !== undefined && item.timeout !== "" ? item.timeout : "—",
    runCount: typeof item.runCount === "number" && Number.isFinite(item.runCount) ? item.runCount : 0,
    lastRunAt: formatDateTimeLocal(item.lastRunAt, locale),
    lastOutcome: outcomeLabel(item.lastOutcome, locale) ?? "—",
    running: Boolean(item.running),
    status: item.status,
    lastOutputPreview: firstLines(item.lastOutput, 2, 120),
    editAllowed: edit.ok,
  }
  if (!edit.ok) {
    model.editDisabledReason = edit.reason
    model.editDisabledReasonKey = edit.reason === "event-trigger" ? "eventTriggerNote" : "codeActionNote"
  }
  return model
}

export function detailActionStates(
  item: Pick<AutomationInfo, "status" | "running" | "trigger" | "action">,
  opts: { busyAction: LifecycleAction | null; locked: boolean },
): DetailActionStates {
  const anyBusy = opts.busyAction !== null || opts.locked
  const running = Boolean(item.running)
  const edit = canEditAutomation(item)
  const editState: DetailActionStates["edit"] = {
    enabled: !anyBusy && edit.ok,
    busy: false,
    labelKey: "edit",
  }
  if (!edit.ok) editState.disabledReason = edit.reason

  return {
    pause: {
      enabled: !anyBusy && item.status === "active" && !running,
      busy: opts.busyAction === "pause",
      labelKey: "pause",
    },
    resume: {
      enabled: !anyBusy && item.status === "paused" && !running,
      busy: opts.busyAction === "resume",
      labelKey: "resume",
    },
    run: {
      enabled: !anyBusy && !running,
      busy: opts.busyAction === "run",
      labelKey: "runNow",
    },
    edit: editState,
    delete: {
      enabled: !anyBusy,
      busy: opts.busyAction === "delete",
      labelKey: "delete",
    },
  }
}

export function detailActionLabel(action: keyof DetailActionStates, st: DetailActionState, locale: Locale): string {
  void action
  if (st.busy) return `⟳ ${t(locale, "runningAction")}`
  return t(locale, st.labelKey)
}

export function buildConfirmDeleteModel(
  item: { id: string; name: string },
  locale: Locale,
): { title: string; message: string; confirmLabel: string; cancelLabel: string } {
  return {
    title: t(locale, "confirmDeleteTitle"),
    message: t(locale, "confirmDeleteBody", { name: item.name }),
    confirmLabel: t(locale, "confirmDelete"),
    cancelLabel: t(locale, "cancel"),
  }
}
