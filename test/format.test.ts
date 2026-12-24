import { describe, expect, test } from "bun:test"
import {
  displayWidth,
  firstLines,
  formatAction,
  formatDateTimeLocal,
  formatRelativeTime,
  formatTrigger,
  statusBadge,
  truncateDisplay,
} from "../src/format"

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0)

describe("formatRelativeTime", () => {
  test("invalid or missing values render an em dash", () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatRelativeTime(value, NOW, "zh")).toBe("—")
      expect(formatRelativeTime(value, NOW, "en")).toBe("—")
    }
  })

  test("past and exactly-now timestamps are overdue regardless of status", () => {
    expect(formatRelativeTime(NOW, NOW, "zh")).toBe("已逾期")
    expect(formatRelativeTime(NOW, NOW, "en")).toBe("overdue")
    expect(formatRelativeTime(NOW - 5_000, NOW, "zh")).toBe("已逾期")
    expect(formatRelativeTime(NOW - 5_000, NOW, "en")).toBe("overdue")
  })

  test("relative buckets in zh and en", () => {
    expect(formatRelativeTime(NOW + 30_000, NOW, "zh")).toBe("不到1分钟")
    expect(formatRelativeTime(NOW + 30_000, NOW, "en")).toBe("in <1m")
    expect(formatRelativeTime(NOW + 5 * 60_000, NOW, "zh")).toBe("5 分钟后")
    expect(formatRelativeTime(NOW + 5 * 60_000, NOW, "en")).toBe("in 5m")
    expect(formatRelativeTime(NOW + 3 * 3_600_000, NOW, "zh")).toBe("3 小时后")
    expect(formatRelativeTime(NOW + 3 * 3_600_000, NOW, "en")).toBe("in 3h")
    expect(formatRelativeTime(NOW + 2 * 86_400_000, NOW, "zh")).toBe("2 天后")
    expect(formatRelativeTime(NOW + 2 * 86_400_000, NOW, "en")).toBe("in 2d")
  })

  test("beyond 7 days falls back to local MM-DD HH:mm", () => {
    const far = NOW + 30 * 86_400_000
    expect(formatRelativeTime(far, NOW, "zh")).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}$/)
    expect(formatRelativeTime(far, NOW, "en")).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}$/)
  })
})

describe("formatDateTimeLocal", () => {
  test("formats local time and guards invalid input", () => {
    expect(formatDateTimeLocal(NOW, "zh")).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    expect(formatDateTimeLocal(null, "zh")).toBe("—")
    expect(formatDateTimeLocal(undefined, "en")).toBe("—")
    expect(formatDateTimeLocal(Number.NaN, "zh")).toBe("—")
    expect(formatDateTimeLocal(8.64e15 + 1, "zh")).toBe("—")
  })
})

describe("displayWidth / truncateDisplay", () => {
  test("counts ASCII as 1 and CJK/wide as 2", () => {
    expect(displayWidth("abc")).toBe(3)
    expect(displayWidth("中文")).toBe(4)
    expect(displayWidth("a中b")).toBe(4)
  })

  test("collapses whitespace/newlines and truncates ASCII without exceeding width", () => {
    const out = truncateDisplay("hello\n\n   world   again", 10)
    expect(out).toBe("hello wor…")
    expect(displayWidth(out)).toBeLessThanOrEqual(10)
    expect(truncateDisplay("hello world", 20)).toBe("hello world")
  })

  test("truncates CJK within display width budget", () => {
    const name = "每日自动整理所有项目中的待办事项清单并汇总"
    const out = truncateDisplay(name, 12)
    expect(displayWidth(out)).toBeLessThanOrEqual(12)
    expect(out.endsWith("…")).toBe(true)
  })

  test("small maxCols degrade safely", () => {
    for (const max of [0, 1, 2, 3]) {
      const out = truncateDisplay("abcdef中文", max)
      expect(displayWidth(out)).toBeLessThanOrEqual(max)
      if (max === 0) expect(out).toBe("")
    }
    expect(truncateDisplay("ab", 2)).toBe("ab")
  })
})

describe("firstLines", () => {
  test("limits lines and characters", () => {
    expect(firstLines("a\nb\nc\nd", 2, 120)).toBe("a\nb")
    expect(firstLines(null, 2, 120)).toBe("")
    expect(firstLines(undefined, 2, 120)).toBe("")
    expect(firstLines("", 2, 120)).toBe("")
    const long = "x".repeat(300)
    const preview = firstLines(long, 2, 120)
    expect([...preview].length).toBeLessThanOrEqual(120)
    expect(preview.endsWith("…")).toBe(true)
  })
})

describe("statusBadge", () => {
  test("maps statuses, running and failed outcome", () => {
    expect(statusBadge({ status: "active", running: false, lastOutcome: null })).toEqual({ symbol: "●", tone: "success" })
    expect(statusBadge({ status: "paused", running: false, lastOutcome: "fired" })).toEqual({ symbol: "‖", tone: "muted" })
    expect(statusBadge({ status: "done", running: false, lastOutcome: null })).toEqual({ symbol: "✓", tone: "faint" })
    const running = statusBadge({ status: "active", running: true, lastOutcome: "fired" })
    expect(running.symbol).toContain("⟳")
    expect(running.tone).toBe("info")
    const failed = statusBadge({ status: "active", running: false, lastOutcome: "failed" })
    expect(failed.symbol).toContain("!")
    expect(failed.tone).toBe("warning")
    const both = statusBadge({ status: "active", running: true, lastOutcome: "failed" })
    expect(both.symbol).toContain("⟳")
    expect(both.symbol).toContain("!")
    expect(both.tone).toBe("warning")
  })
})

describe("formatTrigger / formatAction", () => {
  test("formats trigger variants", () => {
    expect(formatTrigger({ type: "at", at: "2026-12-26T09:00:00Z", tz: "Asia/Shanghai" })).toBe(
      "at: 2026-12-26T09:00:00Z (Asia/Shanghai)",
    )
    expect(formatTrigger({ type: "every", every: "1 hour" }, "UTC")).toBe("every: 1 hour (UTC)")
    expect(formatTrigger({ type: "cron", cron: "0 9 * * *", tz: "UTC" })).toBe("cron: 0 9 * * * (UTC)")
    expect(formatTrigger({ type: "event", server: "mcp", event: "push" })).toBe("event: mcp/push")
  })

  test("formats actions and collapses whitespace", () => {
    expect(formatAction({ type: "prompt", prompt: "  hello \n  world " })).toBe("prompt: hello world")
    expect(formatAction({ type: "shell", command: "echo\n ok" })).toBe("shell: echo ok")
    const code = formatAction({ type: "code", code: "const x = 1\nreturn x" }, 12)
    expect(code.startsWith("code: ")).toBe(true)
    expect(displayWidth(code.slice(6))).toBeLessThanOrEqual(12)
    expect(formatAction({ type: "prompt", prompt: "abcdefghijklmnopqrstuvwxyz", to: { session: "ses" } }, 10)).toBe(
      "prompt: abcdefghi…",
    )
  })
})
