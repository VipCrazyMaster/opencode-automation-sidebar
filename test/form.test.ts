import { describe, expect, test } from "bun:test"
import {
  FORM_ACTION_TYPES,
  FORM_TRIGGER_TYPES,
  buildCreateInput,
  buildUpdatePayload,
  initialFormState,
  isNoopUpdatePayload,
  submitAutomationForm,
  validateCron,
  validateForm,
  validateTimeZone,
  type FormState,
  type SubmitFormDeps,
  type SubmitFormMode,
} from "../src/form"
import { cancelTargetView, nextFocusIndex, formFocusFields, firstErrorFocus } from "../src/dialogs/focus"
import { STRINGS } from "../src/i18n"
import type { AutomationCreateInput, AutomationInfo, AutomationUpdateInput } from "../src/types"
import { deferred, makeAutomation } from "./helpers"

const NOW_ISO = new Date(1_800_000_000_000).toISOString()

const validForm = (overrides: Partial<FormState> = {}): FormState => ({
  name: "Hourly check",
  triggerType: "every",
  at: "",
  every: "1 hour",
  cron: "",
  tz: "",
  actionType: "prompt",
  prompt: "Run the checks",
  command: "",
  expiresText: "",
  expiresClear: false,
  timeout: "",
  ...overrides,
})

describe("initialFormState", () => {
  test("create defaults", () => {
    expect(initialFormState()).toEqual({
      name: "",
      triggerType: "every",
      at: "",
      every: "",
      cron: "",
      tz: "",
      actionType: "prompt",
      prompt: "",
      command: "",
      expiresText: "",
      expiresClear: false,
      timeout: "",
    })
  })

  test("edit fills trigger/action/tz/expires/timeout branches", () => {
    const atItem = makeAutomation({
      name: "One shot",
      trigger: { type: "at", at: "2026-12-26T09:00:00.000Z", tz: "Asia/Shanghai" },
      tz: "UTC",
      action: { type: "prompt", prompt: "Hello", to: { session: "ses_1" } },
      expires: 1_800_000_000_000,
      timeout: "30s",
    })
    const atState = initialFormState(atItem)
    expect(atState).toMatchObject({
      name: "One shot",
      triggerType: "at",
      at: "2026-12-26T09:00:00.000Z",
      every: "",
      cron: "",
      tz: "Asia/Shanghai",
      actionType: "prompt",
      prompt: "Hello",
      command: "",
      expiresText: NOW_ISO,
      expiresClear: false,
      timeout: "30s",
    })

    const cronItem = makeAutomation({
      trigger: { type: "cron", cron: "0 9 * * *" },
      tz: "Europe/Berlin",
      action: { type: "shell", command: "echo ok" },
      expires: undefined,
      timeout: undefined,
    })
    const cronState = initialFormState(cronItem)
    expect(cronState).toMatchObject({
      triggerType: "cron",
      cron: "0 9 * * *",
      at: "",
      every: "",
      tz: "Europe/Berlin",
      actionType: "shell",
      command: "echo ok",
      prompt: "",
      expiresText: "",
      expiresClear: false,
      timeout: "",
    })
  })

  test("edit guards non-finite/out-of-range expires and non-string timeout", () => {
    const badExpiries = [Number.NaN, Number.POSITIVE_INFINITY, 8.64e15 + 1, -8.64e15 - 1]
    for (const expires of badExpiries) {
      const state = initialFormState(makeAutomation({ expires, timeout: null }))
      expect(state.expiresText).toBe("")
      expect(state.timeout).toBe("")
    }
    expect(initialFormState(makeAutomation({ expires: 0 })).expiresText).toBe(new Date(0).toISOString())
  })

  test("edit on an event/code item never throws (defensive fallback)", () => {
    const eventItem = makeAutomation({
      trigger: { type: "event", server: "s", event: "e" },
      action: { type: "code", code: "return 1" },
    })
    const state = initialFormState(eventItem)
    expect(state.triggerType).toBe("every")
    expect(state.actionType).toBe("prompt")
  })
})

describe("validateCron / validateTimeZone", () => {
  test("accepts valid 5-field expressions", () => {
    for (const expr of ["0 9 * * *", "*/5 * * * *", "0 9 * * 1-5", "0 0 1,15 * *", "5/10 * * * *", "0 9 * * 0-7", "  0  9 * * * "]) {
      expect(validateCron(expr)).toBe(true)
    }
  })

  test("rejects malformed expressions", () => {
    for (const expr of [
      "",
      "0 9 * *",
      "0 9 * * * *",
      "99 * * * *",
      "0 25 * * *",
      "a b c d e",
      "0 9 * * 8",
      "60 * * * *",
      "0 0 0 * *",
      "0 0 * 13 *",
      "0 0 * * 1-",
      "*/0 * * * *",
      "0,,1 * * * *",
      "1-0 * * * *",
      "-1 * * * *",
    ]) {
      expect(validateCron(expr)).toBe(false)
    }
  })

  test("validateTimeZone accepts empty and real zones and rejects unknown", () => {
    expect(validateTimeZone("")).toBe(true)
    expect(validateTimeZone("   ")).toBe(true)
    expect(validateTimeZone("UTC")).toBe(true)
    expect(validateTimeZone("Asia/Shanghai")).toBe(true)
    expect(validateTimeZone("Mars/Base")).toBe(false)
  })
})

describe("validateForm", () => {
  test("a valid form returns no errors", () => {
    expect(validateForm(validForm())).toEqual({})
  })

  test("required and format errors per field", () => {
    expect(validateForm(validForm({ name: "   " }))).toEqual({ name: "errorNameRequired" })
    expect(validateForm(validForm({ triggerType: "at", at: "" }))).toEqual({ at: "errorAtInvalid" })
    expect(validateForm(validForm({ triggerType: "at", at: "not-a-date" }))).toEqual({ at: "errorAtInvalid" })
    expect(validateForm(validForm({ triggerType: "at", at: "2026-12-26T09:00:00Z" }))).toEqual({})
    expect(validateForm(validForm({ triggerType: "every", every: "  " }))).toEqual({ every: "errorEveryRequired" })
    expect(validateForm(validForm({ triggerType: "every", every: "x".repeat(65) }))).toEqual({
      every: "errorEveryTooLong",
    })
    expect(validateForm(validForm({ triggerType: "every", every: "x".repeat(64) }))).toEqual({})
    for (const bad of ["0 9 * *", "99 * * * *", "0 25 * * *", "a b c d e"]) {
      expect(validateForm(validForm({ triggerType: "cron", cron: bad }))).toEqual({ cron: "errorCronInvalid" })
    }
    expect(validateForm(validForm({ actionType: "prompt", prompt: " " }))).toEqual({ prompt: "errorPromptRequired" })
    expect(validateForm(validForm({ actionType: "shell", command: "" }))).toEqual({ command: "errorCommandRequired" })
    expect(validateForm(validForm({ tz: "Mars/Base" }))).toEqual({ tz: "errorTzInvalid" })
    expect(validateForm(validForm({ tz: "Asia/Shanghai" }))).toEqual({})
    expect(validateForm(validForm({ expiresText: "not-a-date", expiresClear: false }))).toEqual({
      expires: "errorInvalidExpires",
    })
    expect(validateForm(validForm({ expiresText: "not-a-date", expiresClear: true }))).toEqual({})
    expect(validateForm(validForm({ expiresText: "2027-01-01T00:00:00.000Z" }))).toEqual({})
    expect(
      validateForm(
        validForm({
          name: "",
          triggerType: "cron",
          cron: "99 * * * *",
          tz: "Mars/Base",
          actionType: "shell",
          command: " ",
          expiresText: "bad",
        }),
      ),
    ).toEqual({
      name: "errorNameRequired",
      cron: "errorCronInvalid",
      tz: "errorTzInvalid",
      command: "errorCommandRequired",
      expires: "errorInvalidExpires",
    })
  })
})

describe("buildCreateInput", () => {
  test("all six trigger x action combinations produce exact payloads", () => {
    const scope = { directory: "/proj", sessionID: "ses_1" }
    const triggers = [
      { triggerType: "at" as const, at: "2026-12-26T09:00:00.000Z", expected: { type: "at", at: "2026-12-26T09:00:00.000Z" } },
      { triggerType: "every" as const, every: " 1 hour ", expected: { type: "every", every: "1 hour" } },
      { triggerType: "cron" as const, cron: " 0 9 * * * ", expected: { type: "cron", cron: "0 9 * * *" } },
    ]
    const actions = [
      {
        actionType: "prompt" as const,
        prompt: "  Run checks ",
        expected: { type: "prompt", prompt: "Run checks" },
      },
      { actionType: "shell" as const, command: " echo ok ", expected: { type: "shell", command: "echo ok" } },
    ]
    for (const trigger of triggers) {
      for (const action of actions) {
        const payload = buildCreateInput(
          validForm({
            name: "  My task  ",
            triggerType: trigger.triggerType,
            at: trigger.at ?? "",
            every: trigger.every ?? "",
            cron: trigger.cron ?? "",
            tz: " Asia/Shanghai ",
            actionType: action.actionType,
            prompt: action.prompt ?? "",
            command: action.command ?? "",
            expiresText: " 2027-01-01T00:00:00.000Z ",
            timeout: " 30s ",
          }),
          scope,
        )
        expect(payload).toEqual({
          directory: "/proj",
          sessionID: "ses_1",
          name: "My task",
          trigger: { ...trigger.expected, tz: "Asia/Shanghai" },
          action: action.expected,
          expires: "2027-01-01T00:00:00.000Z",
          timeout: "30s",
        } as AutomationCreateInput)
        expect("to" in payload.action).toBe(false)
      }
    }
  })

  test("omits optional fields when empty", () => {
    const payload = buildCreateInput(validForm({ tz: "  ", expiresText: "", timeout: "" }), {
      directory: "/proj",
      sessionID: "",
    })
    expect(payload).toEqual({
      directory: "/proj",
      name: "Hourly check",
      trigger: { type: "every", every: "1 hour" },
      action: { type: "prompt", prompt: "Run the checks" },
    })
    expect(Object.keys(payload)).toEqual(["directory", "name", "trigger", "action"])
    expect(Object.keys(payload.trigger)).toEqual(["type", "every"])
    const noSession = buildCreateInput(validForm(), { directory: "/proj" })
    expect("sessionID" in noSession).toBe(false)
  })
})

describe("buildUpdatePayload", () => {
  const existingPrompt = makeAutomation({
    id: "aut_1",
    name: "Original",
    trigger: { type: "every", every: "1 hour", tz: "UTC" },
    tz: "UTC",
    action: { type: "prompt", prompt: "Original prompt", to: { session: "ses_9" } },
    expires: 1_800_000_000_000,
    timeout: "30s",
  })
  const initial = initialFormState(existingPrompt)

  test("unchanged form is a no-op", () => {
    const payload = buildUpdatePayload(initial, { automationID: "aut_1", initial, existing: existingPrompt })
    expect(payload).toEqual({ automationID: "aut_1" })
    expect(isNoopUpdatePayload(payload)).toBe(true)
    expect(isNoopUpdatePayload({ ...payload, name: "x" })).toBe(false)
    expect(isNoopUpdatePayload({ automationID: "aut_1", expires: false })).toBe(false)
  })

  test("name-only change never touches trigger, action, expires or timeout", () => {
    const payload = buildUpdatePayload({ ...initial, name: "  Renamed " }, { automationID: "aut_1", initial, existing: existingPrompt })
    expect(payload).toEqual({ automationID: "aut_1", name: "Renamed" })
  })

  test("trigger changes include trigger and preserve untouched fields", () => {
    const asCron = buildUpdatePayload(
      { ...initial, triggerType: "cron", cron: "0 9 * * *" },
      { automationID: "aut_1", initial, existing: existingPrompt },
    )
    expect(asCron).toEqual({
      automationID: "aut_1",
      trigger: { type: "cron", cron: "0 9 * * *", tz: "UTC" },
    })
    const tzChanged = buildUpdatePayload(
      { ...initial, tz: "Asia/Shanghai" },
      { automationID: "aut_1", initial, existing: existingPrompt },
    )
    expect(tzChanged).toEqual({
      automationID: "aut_1",
      trigger: { type: "every", every: "1 hour", tz: "Asia/Shanghai" },
    })
    const valueChanged = buildUpdatePayload(
      { ...initial, every: "2 hours" },
      { automationID: "aut_1", initial, existing: existingPrompt },
    )
    expect(valueChanged.trigger).toEqual({ type: "every", every: "2 hours", tz: "UTC" })
  })

  test("expires rules: unchanged omitted, changed sent, cleared sent as false, emptied text omitted", () => {
    const baseArgs = { automationID: "aut_1", initial, existing: existingPrompt }
    expect(buildUpdatePayload({ ...initial }, baseArgs).expires).toBeUndefined()
    expect(
      buildUpdatePayload({ ...initial, expiresText: "2027-02-01T00:00:00.000Z" }, baseArgs).expires,
    ).toBe("2027-02-01T00:00:00.000Z")
    expect(buildUpdatePayload({ ...initial, expiresClear: true }, baseArgs).expires).toBe(false)
    expect(buildUpdatePayload({ ...initial, expiresText: "" }, baseArgs).expires).toBeUndefined()
    expect(buildUpdatePayload({ ...initial, expiresText: "  " }, baseArgs).expires).toBeUndefined()
  })

  test("timeout rules: unchanged omitted, changed sent, cleared sent as false, empty initial omitted", () => {
    const baseArgs = { automationID: "aut_1", initial, existing: existingPrompt }
    expect(buildUpdatePayload({ ...initial }, baseArgs).timeout).toBeUndefined()
    expect(buildUpdatePayload({ ...initial, timeout: "45s" }, baseArgs).timeout).toBe("45s")
    expect(buildUpdatePayload({ ...initial, timeout: "  " }, baseArgs).timeout).toBe(false)

    const noTimeout = makeAutomation({ timeout: undefined })
    const noTimeoutInitial = initialFormState(noTimeout)
    expect(
      buildUpdatePayload({ ...noTimeoutInitial, timeout: "" }, { automationID: "aut_2", initial: noTimeoutInitial, existing: noTimeout }).timeout,
    ).toBeUndefined()
  })

  test("prompt action keeps existing.to even when the prompt text changed", () => {
    const payload = buildUpdatePayload({ ...initial, prompt: "New prompt" }, { automationID: "aut_1", initial, existing: existingPrompt })
    expect(payload).toEqual({
      automationID: "aut_1",
      action: { type: "prompt", prompt: "New prompt", to: { session: "ses_9" } },
    })
    expect("trigger" in payload).toBe(false)
  })

  test("prompt action without existing to does not invent one", () => {
    const noTo = makeAutomation({ action: { type: "prompt", prompt: "Old" } })
    const init = initialFormState(noTo)
    const payload = buildUpdatePayload({ ...init, prompt: "New" }, { automationID: "aut_2", initial: init, existing: noTo })
    expect(payload.action).toEqual({ type: "prompt", prompt: "New" })
    expect("to" in (payload.action as object)).toBe(false)
  })

  test("switching prompt to shell drops to; switching shell to prompt has no to", () => {
    const toShell = buildUpdatePayload(
      { ...initial, actionType: "shell", command: "echo hi" },
      { automationID: "aut_1", initial, existing: existingPrompt },
    )
    expect(toShell.action).toEqual({ type: "shell", command: "echo hi" })
    expect("to" in (toShell.action as object)).toBe(false)

    const shellExisting = makeAutomation({ action: { type: "shell", command: "old" } })
    const shellInitial = initialFormState(shellExisting)
    const toPrompt = buildUpdatePayload(
      { ...shellInitial, actionType: "prompt", prompt: "new prompt" },
      { automationID: "aut_3", initial: shellInitial, existing: shellExisting },
    )
    expect(toPrompt.action).toEqual({ type: "prompt", prompt: "new prompt" })
    expect("to" in (toPrompt.action as object)).toBe(false)
  })

  test("done automation: unrelated edits omit trigger/expires to avoid reactivation", () => {
    const done = makeAutomation({
      status: "done",
      trigger: { type: "at", at: "2026-12-20T00:00:00.000Z" },
      expires: 1_800_000_000_000,
    })
    const init = initialFormState(done)
    const payload = buildUpdatePayload({ ...init, name: "Renamed done" }, { automationID: "aut_4", initial: init, existing: done })
    expect(payload).toEqual({ automationID: "aut_4", name: "Renamed done" })
  })
})

interface DepsRecorder {
  calls: string[]
  payloads: unknown[]
  errors: Array<Partial<Record<string, string>>>
  serverErrors: string[]
  busy: boolean[]
  successClose: number
  refresh: () => Promise<void>
}

function recorder(opts: {
  create?: (input: AutomationCreateInput) => Promise<AutomationInfo>
  update?: (input: AutomationUpdateInput) => Promise<AutomationInfo>
  closed?: () => boolean
  refreshFails?: boolean
} = {}): { deps: SubmitFormDeps; rec: DepsRecorder } {
  const rec: DepsRecorder = {
    calls: [],
    payloads: [],
    errors: [],
    serverErrors: [],
    busy: [],
    successClose: 0,
    refresh: async () => {
      rec.calls.push("refresh")
      if (opts.refreshFails) throw new Error("refresh down")
    },
  }
  const deps: SubmitFormDeps = {
    api: {
      create: (input) => {
        rec.calls.push("create")
        rec.payloads.push(input)
        return opts.create ? opts.create(input) : Promise.resolve(makeAutomation())
      },
      update: (input) => {
        rec.calls.push("update")
        rec.payloads.push(input)
        return opts.update ? opts.update(input) : Promise.resolve(makeAutomation())
      },
    },
    refreshList: () => rec.refresh(),
    isClosed: opts.closed ?? (() => false),
    setBusy: (b) => {
      rec.busy.push(b)
    },
    onFieldErrors: (errs) => {
      rec.errors.push(errs)
    },
    onServerError: (msg) => {
      rec.serverErrors.push(msg)
    },
    onSuccessClose: () => {
      rec.successClose++
    },
  }
  return { deps, rec }
}

describe("submitAutomationForm", () => {
  const createMode: SubmitFormMode = { kind: "create", scope: { directory: "/proj", sessionID: "ses_1" } }

  test("validation failure makes zero API/refresh calls and reports field errors (AC-009)", async () => {
    const { deps, rec } = recorder()
    const result = await submitAutomationForm(createMode, validForm({ name: " ", triggerType: "cron", cron: "99 * * * *" }), deps)
    expect(result).toBe("invalid")
    expect(rec.calls).toEqual([])
    expect(rec.errors).toEqual([{ name: "errorNameRequired", cron: "errorCronInvalid" }])
    expect(rec.successClose).toBe(0)
    expect(rec.busy).toEqual([])
    expect(rec.serverErrors).toEqual([])
  })

  test("validation failure on a closed dialog reports no field errors", async () => {
    const { deps, rec } = recorder({ closed: () => true })
    expect(await submitAutomationForm(createMode, validForm({ name: "" }), deps)).toBe("invalid")
    expect(rec.errors).toEqual([])
  })

  test("successful create calls create once, refreshes once and closes (AC-010)", async () => {
    const { deps, rec } = recorder()
    expect(await submitAutomationForm(createMode, validForm(), deps)).toBe("success")
    expect(rec.calls).toEqual(["create", "refresh"])
    expect(rec.payloads).toEqual([
      {
        directory: "/proj",
        sessionID: "ses_1",
        name: "Hourly check",
        trigger: { type: "every", every: "1 hour" },
        action: { type: "prompt", prompt: "Run the checks" },
      },
    ])
    expect(rec.successClose).toBe(1)
    expect(rec.busy).toEqual([true, false])
    expect(rec.serverErrors).toEqual([])
  })

  test("successful update sends only dirty fields (AC-010)", async () => {
    const existing = makeAutomation({
      name: "Original",
      action: { type: "prompt", prompt: "Old prompt", to: { session: "ses_1" } },
    })
    const initial = initialFormState(existing)
    const { deps, rec } = recorder()
    const mode: SubmitFormMode = { kind: "update", automationID: existing.id, initial, existing }
    expect(await submitAutomationForm(mode, { ...initial, name: "Renamed" }, deps)).toBe("success")
    expect(rec.calls).toEqual(["update", "refresh"])
    expect(rec.payloads).toEqual([{ automationID: existing.id, name: "Renamed" }])
    expect(rec.successClose).toBe(1)
    expect(rec.busy).toEqual([true, false])
  })

  test("no-op update closes the dialog with zero update/refresh calls", async () => {
    const existing = makeAutomation({ name: "Same" })
    const initial = initialFormState(existing)
    const { deps, rec } = recorder()
    const mode: SubmitFormMode = { kind: "update", automationID: existing.id, initial, existing }
    expect(await submitAutomationForm(mode, { ...initial }, deps)).toBe("noop")
    expect(rec.calls).toEqual([])
    expect(rec.successClose).toBe(1)
    expect(rec.busy).toEqual([])
  })

  test("closed mid-flight: success still refreshes once, but later UI hooks are skipped (AC-010)", async () => {
    const pending = deferred<AutomationInfo>()
    let closed = false
    const { deps, rec } = recorder({ create: () => pending.promise, closed: () => closed })
    const run = submitAutomationForm(createMode, validForm(), deps)
    expect(rec.busy).toEqual([true])
    closed = true
    pending.resolve(makeAutomation())
    expect(await run).toBe("success")
    expect(rec.calls).toEqual(["create", "refresh"])
    expect(rec.successClose).toBe(0)
    expect(rec.busy).toEqual([true])
    expect(rec.serverErrors).toEqual([])
  })

  test("server failure keeps the dialog open: toast message only, zero refreshes, busy released", async () => {
    const { deps, rec } = recorder({
      create: () =>
        Promise.reject(Object.assign(new Error("cron is invalid"), { _tag: "Automation.InvalidError" })),
    })
    expect(await submitAutomationForm(createMode, validForm(), deps)).toBe("error")
    expect(rec.calls).toEqual(["create"])
    expect(rec.refresh).toBeDefined()
    expect(rec.serverErrors).toEqual(["cron is invalid"])
    expect(rec.successClose).toBe(0)
    expect(rec.busy).toEqual([true, false])
  })

  test("closed mid-flight failure suppresses the toast but still returns error", async () => {
    const pending = deferred<AutomationInfo>()
    let closed = false
    const { deps, rec } = recorder({ create: () => pending.promise, closed: () => closed })
    const run = submitAutomationForm(createMode, validForm(), deps)
    closed = true
    pending.reject(new Error("server down"))
    expect(await run).toBe("error")
    expect(rec.calls).toEqual(["create"])
    expect(rec.serverErrors).toEqual([])
    expect(rec.busy).toEqual([true])
    expect(rec.successClose).toBe(0)
  })

  test("module lock returns busy for a concurrent submit without touching API or hooks", async () => {
    const pending = deferred<AutomationInfo>()
    const { deps, rec } = recorder({ create: () => pending.promise })
    const first = submitAutomationForm(createMode, validForm(), deps)
    const second = await submitAutomationForm(createMode, validForm(), deps)
    expect(second).toBe("busy")
    expect(rec.calls).toEqual(["create"])
    expect(rec.busy).toEqual([true])
    pending.resolve(makeAutomation())
    expect(await first).toBe("success")
    expect(rec.calls).toEqual(["create", "refresh"])
    expect(rec.busy).toEqual([true, false])
  })

  test("refresh failure does not turn a successful create into an error", async () => {
    const { deps, rec } = recorder({ refreshFails: true })
    expect(await submitAutomationForm(createMode, validForm(), deps)).toBe("success")
    expect(rec.calls).toEqual(["create", "refresh"])
    expect(rec.successClose).toBe(1)
    expect(rec.serverErrors).toEqual([])
    expect(rec.busy).toEqual([true, false])
  })
})

describe("form helpers and constants", () => {
  test("trigger/action options are exact (AC-013)", () => {
    expect([...FORM_TRIGGER_TYPES]).toEqual(["at", "every", "cron"])
    expect([...FORM_ACTION_TYPES]).toEqual(["prompt", "shell"])
    expect(STRINGS.zh.eventTriggerNote.length).toBeGreaterThan(0)
    expect(STRINGS.en.eventTriggerNote.length).toBeGreaterThan(0)
    expect(STRINGS.zh.codeActionNote.length).toBeGreaterThan(0)
    expect(STRINGS.en.codeActionNote.length).toBeGreaterThan(0)
  })

  test("cancelTargetView semantics (AC-008)", () => {
    expect(cancelTargetView("confirmDelete")).toBe("detail")
    expect(cancelTargetView("form", "create")).toBe("close")
    expect(cancelTargetView("form", "edit")).toBe("detail")
    expect(cancelTargetView("form")).toBe("close")
    expect(cancelTargetView("detail")).toBe("close")
  })

  test("focus helpers wrap, skip disabled expires and order validation errors", () => {
    expect(nextFocusIndex(0, 1, 3)).toBe(1)
    expect(nextFocusIndex(2, 1, 3)).toBe(0)
    expect(nextFocusIndex(0, -1, 3)).toBe(2)
    expect(nextFocusIndex(0, 1, 0)).toBe(0)
    expect(formFocusFields(false)).toContain("expires")
    expect(formFocusFields(true)).not.toContain("expires")
    expect(formFocusFields(false)).toEqual(["name", "triggerValue", "tz", "actionBody", "expires", "timeout", "cancelBtn", "saveBtn"])
    expect(firstErrorFocus({ timeout: "x", expires: "y", name: "z" })).toBe("name")
    expect(firstErrorFocus({ prompt: "x", tz: "y" })).toBe("tz")
    expect(firstErrorFocus({ at: "x" })).toBe("triggerValue")
    expect(firstErrorFocus({ expires: "x" })).toBe("expires")
    expect(firstErrorFocus({})).toBeUndefined()
  })
})
