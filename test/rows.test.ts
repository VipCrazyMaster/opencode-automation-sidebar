import { describe, expect, test } from "bun:test"
import {
  buildConfirmDeleteModel,
  buildDetailModel,
  buildRowModel,
  canEditAutomation,
  computeSectionVisibility,
  detailActionLabel,
  detailActionStates,
  filterVisibleAutomations,
  isCurrentSessionAutomation,
  selectVisibleRows,
  type VisibilityInput,
} from "../src/rows"
import { displayWidth, formatDateTimeLocal, firstLines } from "../src/format"
import { STRINGS, t } from "../src/i18n"
import { makeAutomation } from "./helpers"

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0)

const visibility = (overrides: Partial<VisibilityInput> = {}): VisibilityInput => ({
  status: "ready",
  autoHide: true,
  collapsed: false,
  filteredCount: 0,
  hasDirectory: true,
  ...overrides,
})

describe("filterVisibleAutomations / selectVisibleRows", () => {
  test("filters done unless showDone and preserves server order", () => {
    const items = [
      makeAutomation({ id: "a", status: "active" }),
      makeAutomation({ id: "b", status: "done" }),
      makeAutomation({ id: "c", status: "paused" }),
    ]
    expect(filterVisibleAutomations(items, { showDone: false }).map((i) => i.id)).toEqual(["a", "c"])
    expect(filterVisibleAutomations(items, { showDone: true }).map((i) => i.id)).toEqual(["a", "b", "c"])
  })

  test("selectVisibleRows slices and reports hiddenCount", () => {
    const items = Array.from({ length: 5 }, (_, index) => makeAutomation({ id: `id_${index}` }))
    const limited = selectVisibleRows(items, 2)
    expect(limited.rows.map((i) => i.id)).toEqual(["id_0", "id_1"])
    expect(limited.hiddenCount).toBe(3)
    const all = selectVisibleRows(items.slice(0, 3), 8)
    expect(all.hiddenCount).toBe(0)
    expect(selectVisibleRows(items, 0).rows).toHaveLength(1)
    expect(selectVisibleRows(items, -3).rows).toHaveLength(1)
    expect(selectVisibleRows(items, 1.5).rows).toHaveLength(1)
  })
})

describe("computeSectionVisibility", () => {
  test("no directory always hides", () => {
    expect(computeSectionVisibility(visibility({ hasDirectory: false }))).toBe("hidden")
    expect(computeSectionVisibility(visibility({ hasDirectory: false, status: "disabled" }))).toBe("hidden")
  })

  test("ready empty list with autoHide toggles hidden/header-only", () => {
    expect(computeSectionVisibility(visibility({ autoHide: true, filteredCount: 0 }))).toBe("hidden")
    expect(computeSectionVisibility(visibility({ autoHide: false, filteredCount: 0 }))).toBe("header-only")
  })

  test("disabled and error take priority over autoHide", () => {
    expect(computeSectionVisibility(visibility({ status: "disabled", filteredCount: 0 }))).toBe("disabled")
    expect(computeSectionVisibility(visibility({ status: "error", filteredCount: 0 }))).toBe("error")
    expect(computeSectionVisibility(visibility({ status: "disabled", autoHide: true, collapsed: true }))).toBe("disabled")
  })

  test("loading with no items is hidden when autoHide is true and loading only when autoHide is false", () => {
    expect(computeSectionVisibility(visibility({ status: "loading", filteredCount: 0, autoHide: true }))).toBe(
      "hidden",
    )
    expect(
      computeSectionVisibility(visibility({ status: "loading", filteredCount: 0, autoHide: true, collapsed: true })),
    ).toBe("hidden")
    expect(computeSectionVisibility(visibility({ status: "loading", filteredCount: 0, autoHide: false }))).toBe(
      "loading",
    )
    expect(
      computeSectionVisibility(visibility({ status: "loading", filteredCount: 0, autoHide: false, collapsed: true })),
    ).toBe("loading")
  })

  test("loading with existing items keeps the normal collapsed/full path", () => {
    expect(computeSectionVisibility(visibility({ status: "loading", filteredCount: 2, autoHide: true }))).toBe("full")
    expect(
      computeSectionVisibility(visibility({ status: "loading", filteredCount: 2, autoHide: true, collapsed: true })),
    ).toBe("header-only")
    expect(computeSectionVisibility(visibility({ status: "loading", filteredCount: 2, autoHide: false }))).toBe("full")
    expect(
      computeSectionVisibility(visibility({ status: "loading", filteredCount: 2, autoHide: false, collapsed: true })),
    ).toBe("header-only")
  })

  test("idle behaves like ready for empty lists", () => {
    expect(computeSectionVisibility(visibility({ status: "idle", filteredCount: 0, autoHide: true }))).toBe("hidden")
    expect(computeSectionVisibility(visibility({ status: "idle", filteredCount: 0, autoHide: false }))).toBe(
      "header-only",
    )
  })

  test("collapsed switches full lists to header-only", () => {
    expect(computeSectionVisibility(visibility({ filteredCount: 2 }))).toBe("full")
    expect(computeSectionVisibility(visibility({ filteredCount: 2, collapsed: true }))).toBe("header-only")
    expect(computeSectionVisibility(visibility({ filteredCount: 0, collapsed: true, autoHide: true }))).toBe("hidden")
    expect(computeSectionVisibility(visibility({ filteredCount: 0, collapsed: true, autoHide: false }))).toBe(
      "header-only",
    )
  })
})

describe("current-session marking", () => {
  test("isCurrentSessionAutomation requires two equal non-empty ids", () => {
    expect(isCurrentSessionAutomation({ sessionID: "ses_1" }, "ses_1")).toBe(true)
    expect(isCurrentSessionAutomation({ sessionID: "ses_1" }, "ses_2")).toBe(false)
    expect(isCurrentSessionAutomation({}, "ses_1")).toBe(false)
    expect(isCurrentSessionAutomation({ sessionID: "ses_1" }, undefined)).toBe(false)
    expect(isCurrentSessionAutomation({ sessionID: "ses_1" }, "")).toBe(false)
    expect(isCurrentSessionAutomation({ sessionID: "" }, "")).toBe(false)
    expect(isCurrentSessionAutomation({ sessionID: "" }, "ses_1")).toBe(false)
  })

  test("buildRowModel reflects the current-session mark", () => {
    const item = makeAutomation({ name: "Triage", sessionID: "ses_1" })
    const same = buildRowModel(item, { now: NOW, currentSessionID: "ses_1", maxNameCols: 20, locale: "zh" })
    expect(same.isCurrentSession).toBe(true)
    expect(same.line1).toContain("·本会话")
    const other = buildRowModel(item, { now: NOW, currentSessionID: "ses_other", maxNameCols: 20, locale: "en" })
    expect(other.isCurrentSession).toBe(false)
    expect(other.line1).not.toContain("this session")
    const sameEn = buildRowModel(item, { now: NOW, currentSessionID: "ses_1", maxNameCols: 20, locale: "en" })
    expect(sameEn.line1).toContain("·this session")
  })
})

describe("buildRowModel", () => {
  test("truncates long ASCII and CJK names within maxNameCols without interpreting markup", () => {
    const longAscii = makeAutomation({ name: "a very long automation name that will certainly be truncated" })
    const ascii = buildRowModel(longAscii, { now: NOW, currentSessionID: undefined, maxNameCols: 12, locale: "en" })
    expect(ascii.nameTruncated).toBe(true)
    expect(ascii.line1).toContain("…")
    const asciiNamePart = ascii.line1.replace(/^\S+\s/, "")
    expect(displayWidth(asciiNamePart)).toBeLessThanOrEqual(12)

    const cjk = makeAutomation({ name: "每日自动整理所有项目中的待办事项清单并汇总" })
    const zh = buildRowModel(cjk, { now: NOW, currentSessionID: undefined, maxNameCols: 12, locale: "zh" })
    expect(zh.nameTruncated).toBe(true)
    const cjkNamePart = zh.line1.replace(/^\S+\s/, "")
    expect(displayWidth(cjkNamePart)).toBeLessThanOrEqual(12)

    const markup = makeAutomation({ name: "<script>{alert(1)}</script>" })
    const raw = buildRowModel(markup, { now: NOW, currentSessionID: undefined, maxNameCols: 60, locale: "en" })
    expect(raw.line1).toContain("<script>{alert(1)}</script>")
    expect(raw.nameTruncated).toBe(false)
  })


  test("current-session mark is counted inside the line1 name budget (P2-1, en locale)", () => {
    const name = "Extremely long automation name that would overflow a narrow sidebar"
    const item = makeAutomation({ name, sessionID: "ses_1" })
    const model = buildRowModel(item, { now: NOW, currentSessionID: "ses_1", maxNameCols: 24, locale: "en" })
    // Badge prefix ("● " = 2 cols) + name budget (24 cols) keeps line1 within ~30 cols.
    expect(displayWidth(model.line1)).toBeLessThanOrEqual(2 + 24)
    expect(model.line1).toContain("this session")
    expect(model.line1).toContain("…")
    expect(model.nameTruncated).toBe(true)
    // Detail keeps the complete untruncated name.
    expect(buildDetailModel(item, "en", NOW).name).toBe(name)
  })

  test("mark moves to line2 when the name budget is too small for both", () => {
    const item = makeAutomation({ name: "Long name", sessionID: "ses_1" })
    const model = buildRowModel(item, { now: NOW, currentSessionID: "ses_1", maxNameCols: 8, locale: "en" })
    expect(displayWidth(model.line1)).toBeLessThanOrEqual(2 + 8)
    expect(model.line1).not.toContain("this session")
    expect(model.line2).toContain("this session")
  })

  test("line2 stays within the compact metadata budget", () => {
    const item = makeAutomation({
      nextDueAt: undefined,
      trigger: { type: "event", server: "mcp", event: "notify" },
      lastOutcome: "a very long custom outcome label from a future server",
    })
    const model = buildRowModel(item, { now: NOW, currentSessionID: undefined, maxNameCols: 24, locale: "en" })
    expect(displayWidth(model.line2)).toBeLessThanOrEqual(30)
  })

  test("line2 shows next-due relative time and outcome hint", () => {
    const item = makeAutomation({ nextDueAt: NOW + 5 * 60_000, lastOutcome: "failed" })
    const model = buildRowModel(item, { now: NOW, currentSessionID: undefined, maxNameCols: 20, locale: "zh" })
    expect(model.line2).toContain("5 分钟后")
    expect(model.line2).toContain("失败")
    expect(model.line1).toContain("!")
    expect(model.line1Tone).toBe("warning")
    expect(model.line2Tone).toBe("muted")
  })

  test("line2 handles missing nextDueAt and done items", () => {
    const event = makeAutomation({ trigger: { type: "event", server: "m", event: "e" }, nextDueAt: undefined, lastOutcome: null })
    const eventModel = buildRowModel(event, { now: NOW, currentSessionID: undefined, maxNameCols: 20, locale: "en" })
    expect(eventModel.line2).toBe("—")

    const done = makeAutomation({ status: "done", nextDueAt: undefined, lastRunAt: NOW - 86_400_000, lastOutcome: "fired" })
    const doneModel = buildRowModel(done, { now: NOW, currentSessionID: undefined, maxNameCols: 20, locale: "zh" })
    const expectedTime = formatDateTimeLocal(NOW - 86_400_000, "zh").slice(5)
    expect(doneModel.line2).toContain(expectedTime)
    expect(doneModel.line2).toContain("已触发")

    const doneNoRun = makeAutomation({ status: "done", nextDueAt: undefined, lastRunAt: undefined, lastOutcome: null })
    const doneNoRunModel = buildRowModel(doneNoRun, { now: NOW, currentSessionID: undefined, maxNameCols: 20, locale: "zh" })
    expect(doneNoRunModel.line2).toBe("—")
  })
})

describe("canEditAutomation", () => {
  test("rejects event triggers and code actions only", () => {
    expect(canEditAutomation(makeAutomation({ trigger: { type: "event", server: "s", event: "e" } }))).toEqual({
      ok: false,
      reason: "event-trigger",
    })
    expect(canEditAutomation(makeAutomation({ action: { type: "code", code: "x" } }))).toEqual({
      ok: false,
      reason: "code-action",
    })
    expect(
      canEditAutomation(
        makeAutomation({ trigger: { type: "event", server: "s", event: "e" }, action: { type: "code", code: "x" } }),
      ),
    ).toEqual({ ok: false, reason: "event-trigger" })
    for (const trigger of [
      { type: "at", at: "2026-12-26T09:00:00Z" },
      { type: "every", every: "5m" },
      { type: "cron", cron: "0 9 * * *" },
    ] as const) {
      for (const action of [
        { type: "prompt", prompt: "p" },
        { type: "shell", command: "echo hi" },
      ] as const) {
        expect(canEditAutomation(makeAutomation({ trigger, action }))).toEqual({ ok: true })
      }
    }
  })
})

describe("buildDetailModel", () => {
  test("includes all detail fields with full untruncated name", () => {
    const name = '超长名称 <b>literal</b>\n第二行 ' + "x".repeat(120)
    const item = makeAutomation({
      name,
      id: "aut_detail",
      directory: "/work/repo",
      trigger: { type: "cron", cron: "0 9 * * 1-5", tz: "Asia/Shanghai" },
      tz: "UTC",
      action: { type: "prompt", prompt: "Do the thing", to: { session: "ses_1" } },
      expires: NOW + 3_600_000,
      timeout: "45s",
      runCount: 7,
      lastRunAt: NOW - 10 * 86_400_000,
      lastOutcome: "late",
      running: true,
      status: "active",
      lastOutput: "y".repeat(200) + "\nsecond\nthird",
    })
    const model = buildDetailModel(item, "zh", NOW)
    expect(model.name).toBe(name)
    expect(model.id).toBe("aut_detail")
    expect(model.directory).toBe("/work/repo")
    expect(model.triggerText).toBe("cron: 0 9 * * 1-5 (Asia/Shanghai)")
    expect(model.tz).toBe("Asia/Shanghai")
    expect(model.actionText).toBe("prompt: Do the thing")
    expect(model.expiresText).toBe(formatDateTimeLocal(NOW + 3_600_000, "zh"))
    expect(model.timeout).toBe("45s")
    expect(model.runCount).toBe(7)
    expect(model.lastRunAt).toBe(formatDateTimeLocal(NOW - 10 * 86_400_000, "zh"))
    expect(model.lastOutcome).toBe("延迟触发")
    expect(model.running).toBe(true)
    expect(model.status).toBe("active")
    expect(model.lastOutputPreview).toBe(firstLines(item.lastOutput, 2, 120))
    expect([...model.lastOutputPreview].length).toBeLessThanOrEqual(120)
    expect(model.lastOutputPreview.split("\n").length).toBeLessThanOrEqual(2)
    expect(model.editAllowed).toBe(true)
    expect(model.editDisabledReasonKey).toBeUndefined()
  })

  test("falls back to item.tz when trigger has no tz and handles empty fields", () => {
    const item = makeAutomation({
      trigger: { type: "every", every: "1h" },
      tz: "Europe/Berlin",
      expires: undefined,
      timeout: undefined,
      lastOutput: undefined,
      lastRunAt: undefined,
      lastOutcome: undefined,
    })
    const model = buildDetailModel(item, "en", NOW)
    expect(model.tz).toBe("Europe/Berlin")
    expect(model.expiresText).toBe("—")
    expect(model.timeout).toBe("—")
    expect(model.lastRunAt).toBe("—")
    expect(model.lastOutcome).toBe("—")
    expect(model.lastOutputPreview).toBe("")
  })

  test("event and code automations still build summaries with edit disabled", () => {
    const eventItem = makeAutomation({ trigger: { type: "event", server: "mcp", event: "notify" } })
    const eventModel = buildDetailModel(eventItem, "en", NOW)
    expect(eventModel.triggerText).toBe("event: mcp/notify")
    expect(eventModel.tz).toBe("UTC")
    expect(eventModel.editAllowed).toBe(false)
    expect(eventModel.editDisabledReasonKey).toBe("eventTriggerNote")
    expect(t("en", eventModel.editDisabledReasonKey!)).toBe(STRINGS.en.eventTriggerNote)

    const codeItem = makeAutomation({ action: { type: "code", code: "return 1", args: { x: 1 } } })
    const codeModel = buildDetailModel(codeItem, "zh", NOW)
    expect(codeModel.actionText.startsWith("code: ")).toBe(true)
    expect(codeModel.editAllowed).toBe(false)
    expect(codeModel.editDisabledReasonKey).toBe("codeActionNote")
    expect(t("zh", codeModel.editDisabledReasonKey!)).toBe(STRINGS.zh.codeActionNote)
  })

  test("detail button labels exist in i18n", () => {
    for (const locale of ["zh", "en"] as const) {
      for (const key of ["pause", "resume", "runNow", "edit", "delete", "close"] as const) {
        expect(t(locale, key).length).toBeGreaterThan(0)
      }
    }
  })
})

describe("detailActionStates / detailActionLabel", () => {
  const base = { status: "active", running: false, trigger: { type: "every", every: "1h" }, action: { type: "prompt", prompt: "p" } } as const

  test("active item: pause/run/edit/delete enabled, resume disabled", () => {
    const states = detailActionStates({ ...base }, { busyAction: null, locked: false })
    expect(states.pause).toEqual({ enabled: true, busy: false, labelKey: "pause" })
    expect(states.resume).toEqual({ enabled: false, busy: false, labelKey: "resume" })
    expect(states.run).toEqual({ enabled: true, busy: false, labelKey: "runNow" })
    expect(states.delete).toEqual({ enabled: true, busy: false, labelKey: "delete" })
    expect(states.edit.enabled).toBe(true)
    expect(states.edit.disabledReason).toBeUndefined()
  })

  test("paused item: resume enabled, pause disabled", () => {
    const states = detailActionStates({ ...base, status: "paused" }, { busyAction: null, locked: false })
    expect(states.pause.enabled).toBe(false)
    expect(states.resume.enabled).toBe(true)
    expect(states.run.enabled).toBe(true)
    expect(states.delete.enabled).toBe(true)
    expect(states.edit.enabled).toBe(true)
  })

  test("done item: lifecycle per rule, run stays clickable for server rejection", () => {
    const states = detailActionStates({ ...base, status: "done" }, { busyAction: null, locked: false })
    expect(states.pause.enabled).toBe(false)
    expect(states.resume.enabled).toBe(false)
    expect(states.run.enabled).toBe(true)
    expect(states.delete.enabled).toBe(true)
    expect(states.edit.enabled).toBe(true)
  })

  test("running item disables pause/resume/run but not delete/edit unless busy", () => {
    const states = detailActionStates({ ...base, running: true }, { busyAction: null, locked: false })
    expect(states.pause.enabled).toBe(false)
    expect(states.resume.enabled).toBe(false)
    expect(states.run.enabled).toBe(false)
    expect(states.delete.enabled).toBe(true)
    expect(states.edit.enabled).toBe(true)
  })

  test("any busy action or lock disables every action", () => {
    for (const busyAction of ["pause", "resume", "run", "delete"] as const) {
      const states = detailActionStates(base, { busyAction, locked: false })
      for (const key of ["pause", "resume", "run", "edit", "delete"] as const) {
        expect(states[key].enabled).toBe(false)
      }
      expect(states[busyAction].busy).toBe(true)
    }
    const locked = detailActionStates(base, { busyAction: null, locked: true })
    for (const key of ["pause", "resume", "run", "edit", "delete"] as const) {
      expect(locked[key].enabled).toBe(false)
      expect(locked[key].busy).toBe(false)
    }
  })

  test("run busy label matches spec strings in zh/en", () => {
    const states = detailActionStates(base, { busyAction: "run", locked: false })
    expect(detailActionLabel("run", states.run, "zh")).toBe("⟳ 执行中…")
    expect(detailActionLabel("run", states.run, "en")).toBe("⟳ Running…")
    expect(detailActionLabel("pause", states.pause, "zh")).toBe("暂停")
    expect(detailActionLabel("edit", states.edit, "en")).toBe("Edit")
  })

  test("event/code disable edit with reason while lifecycle buttons stay available", () => {
    const eventStates = detailActionStates(
      { ...base, trigger: { type: "event", server: "s", event: "e" } },
      { busyAction: null, locked: false },
    )
    expect(eventStates.edit.enabled).toBe(false)
    expect(eventStates.edit.disabledReason).toBe("event-trigger")
    expect(eventStates.pause.enabled).toBe(true)
    expect(eventStates.run.enabled).toBe(true)
    expect(eventStates.delete.enabled).toBe(true)

    const codeStates = detailActionStates(
      { ...base, status: "paused", action: { type: "code", code: "x" } },
      { busyAction: null, locked: false },
    )
    expect(codeStates.edit.enabled).toBe(false)
    expect(codeStates.edit.disabledReason).toBe("code-action")
    expect(codeStates.resume.enabled).toBe(true)
    expect(codeStates.pause.enabled).toBe(false)
    expect(codeStates.delete.enabled).toBe(true)
  })
})

describe("buildConfirmDeleteModel", () => {
  test("message keeps the complete untruncated name including markup/newlines", () => {
    const name = ' 超长名称 <b>literal</b>\n第二行 ' + "z".repeat(150)
    const zh = buildConfirmDeleteModel({ id: "aut_1", name }, "zh")
    expect(zh.message).toBe(`确定要删除定时任务“${name}”吗？此操作不可撤销。`)
    expect(zh.message).toContain(name)
    expect(zh.title).toBe("确认删除")
    expect(zh.confirmLabel).toBe("删除")
    expect(zh.cancelLabel).toBe("取消")

    const en = buildConfirmDeleteModel({ id: "aut_1", name: "Line A\nLine B" }, "en")
    expect(en.message).toBe('Delete automation "Line A\nLine B"? This cannot be undone.')
    expect(en.cancelLabel).toBe("Cancel")
  })
})
