import type { ActionInput, AutomationInfo, AutomationOutcome, AutomationStatus, Trigger } from "./types"
import { t, type Locale } from "./i18n"

export type Tone = "base" | "muted" | "faint" | "success" | "warning" | "error" | "info"

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

const pad2 = (value: number): string => String(value).padStart(2, "0")

function localParts(epochMs: number): { y: number; mo: number; d: number; h: number; mi: number } | undefined {
  const date = new Date(epochMs)
  if (!Number.isFinite(date.getTime())) return undefined
  return {
    y: date.getFullYear(),
    mo: date.getMonth() + 1,
    d: date.getDate(),
    h: date.getHours(),
    mi: date.getMinutes(),
  }
}

/** Relative due time with an absolute fallback beyond 7 days. Invalid input renders '—'. */
export function formatRelativeTime(epochMs: number | null | undefined, now: number, locale: Locale): string {
  if (!isFiniteNumber(epochMs)) return "—"
  const reference = isFiniteNumber(now) ? now : Date.now()
  const diff = epochMs - reference
  if (diff <= 0) return locale === "en" ? "overdue" : "已逾期"
  if (diff < 60_000) return locale === "en" ? "in <1m" : "不到1分钟"
  if (diff < 3_600_000) {
    const minutes = Math.floor(diff / 60_000)
    return locale === "en" ? `in ${minutes}m` : `${minutes} 分钟后`
  }
  if (diff < 48 * 3_600_000) {
    const hours = Math.floor(diff / 3_600_000)
    return locale === "en" ? `in ${hours}h` : `${hours} 小时后`
  }
  if (diff < 7 * 86_400_000) {
    const days = Math.floor(diff / 86_400_000)
    return locale === "en" ? `in ${days}d` : `${days} 天后`
  }
  const parts = localParts(epochMs)
  if (!parts) return "—"
  return `${pad2(parts.mo)}-${pad2(parts.d)} ${pad2(parts.h)}:${pad2(parts.mi)}`
}

/** Local `YYYY-MM-DD HH:mm` (or '—'). */
export function formatDateTimeLocal(epochMs: number | null | undefined, locale: Locale): string {
  void locale
  if (!isFiniteNumber(epochMs)) return "—"
  const parts = localParts(epochMs)
  if (!parts) return "—"
  return `${parts.y}-${pad2(parts.mo)}-${pad2(parts.d)} ${pad2(parts.h)}:${pad2(parts.mi)}`
}

const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x3fffd],
]

const ZERO_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0300, 0x036f],
  [0x200b, 0x200f],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
]

function codePointWidth(cp: number): number {
  if (cp === 0) return 0
  for (const [start, end] of ZERO_RANGES) if (cp >= start && cp <= end) return 0
  for (const [start, end] of WIDE_RANGES) if (cp >= start && cp <= end) return 2
  return 1
}

/** Terminal column width: code points, with CJK/fullwidth/emoji counted as 2. */
export function displayWidth(s: string): number {
  let width = 0
  for (const ch of s) width += codePointWidth(ch.codePointAt(0) ?? 0)
  return width
}

function takeWidth(s: string, maxCols: number): string {
  if (maxCols <= 0) return ""
  let out = ""
  let width = 0
  for (const ch of s) {
    const w = codePointWidth(ch.codePointAt(0) ?? 0)
    if (width + w > maxCols) break
    out += ch
    width += w
  }
  return out
}

/** Collapses whitespace/newlines to single spaces and truncates by display width with '…'. */
export function truncateDisplay(s: string, maxCols: number): string {
  if (maxCols <= 0) return ""
  const clean = String(s ?? "").replace(/\s+/g, " ").trim()
  if (displayWidth(clean) <= maxCols) return clean
  if (maxCols < 4) return takeWidth(clean, maxCols)
  return `${takeWidth(clean, maxCols - 1)}…`
}

/** First `maxLines` lines, capped to `maxChars` code points (lastOutput preview). */
export function firstLines(s: string | null | undefined, maxLines: number, maxChars: number): string {
  if (typeof s !== "string" || s.length === 0) return ""
  if (maxChars <= 0 || maxLines <= 0) return ""
  const normalized = s.replace(/\r\n?/g, "\n")
  const limited = normalized.split("\n").slice(0, maxLines).join("\n")
  const chars = [...limited]
  if (chars.length <= maxChars) return limited
  return `${chars.slice(0, Math.max(0, maxChars - 1)).join("")}…`
}

/** Status/outcome marker. failed → warning tone with '!'; running adds '⟳'. */
export function statusBadge(item: Pick<AutomationInfo, "status" | "running" | "lastOutcome">): {
  symbol: string
  tone: Tone
} {
  let symbol: string
  let tone: Tone
  if (item.status === "active") {
    symbol = "●"
    tone = "success"
  } else if (item.status === "paused") {
    symbol = "‖"
    tone = "muted"
  } else if (item.status === "done") {
    symbol = "✓"
    tone = "faint"
  } else {
    symbol = "○"
    tone = "muted"
  }
  if (item.running) {
    symbol += "⟳"
    tone = "info"
  }
  if (item.lastOutcome === "failed") {
    symbol += "!"
    tone = "warning"
  }
  return { symbol, tone }
}

export function outcomeLabel(outcome: AutomationOutcome | string | null | undefined, locale: Locale): string | undefined {
  if (outcome === null || outcome === undefined) return undefined
  switch (outcome) {
    case "fired":
      return t(locale, "outcomeFired")
    case "late":
      return t(locale, "outcomeLate")
    case "skipped":
      return t(locale, "outcomeSkipped")
    case "disabled":
      return t(locale, "outcomeDisabled")
    case "failed":
      return t(locale, "outcomeFailed")
    case "expired":
      return t(locale, "outcomeExpired")
    default: {
      const raw = String(outcome).replace(/\s+/g, " ").trim()
      return raw.length > 0 ? raw : undefined
    }
  }
}

export function statusLabel(status: AutomationStatus | string, locale: Locale): string {
  if (status === "active") return t(locale, "statusActive")
  if (status === "paused") return t(locale, "statusPaused")
  if (status === "done") return t(locale, "statusDone")
  return String(status)
}

function tzSuffix(tz: string | undefined): string {
  const trimmed = typeof tz === "string" ? tz.trim() : ""
  return trimmed.length > 0 ? ` (${trimmed})` : ""
}

export function formatTrigger(trigger: Trigger, tz?: string, locale?: Locale): string {
  void locale
  if (trigger.type === "event") return `event: ${trigger.server}/${trigger.event}`
  if (trigger.type === "at") return `at: ${trigger.at}${tzSuffix(trigger.tz ?? tz)}`
  if (trigger.type === "every") return `every: ${trigger.every}${tzSuffix(trigger.tz ?? tz)}`
  return `cron: ${trigger.cron}${tzSuffix(trigger.tz ?? tz)}`
}

export function formatAction(action: ActionInput, maxChars?: number): string {
  if (action.type === "prompt") {
    const clean = action.prompt.replace(/\s+/g, " ").trim()
    return `prompt: ${maxChars === undefined ? clean : truncateDisplay(clean, maxChars)}`
  }
  if (action.type === "shell") {
    const clean = action.command.replace(/\s+/g, " ").trim()
    return `shell: ${maxChars === undefined ? clean : truncateDisplay(clean, maxChars)}`
  }
  const limit = maxChars ?? 80
  return `code: ${truncateDisplay(action.code, limit)}`
}
