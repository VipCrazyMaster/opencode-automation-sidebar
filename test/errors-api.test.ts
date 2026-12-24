import { describe, expect, test } from "bun:test"
import { createAutomationApi } from "../src/api"
import type { AutomationClientLike } from "../src/api"
import { AutomationApiError, normalizeApiError, sanitizeServerMessage } from "../src/errors"
import { createRefreshController } from "../src/refresh"
import { computeSectionVisibility } from "../src/rows"
import { STRINGS } from "../src/i18n"
import type { AutomationCreateInput, AutomationInfo, AutomationUpdateInput } from "../src/types"
import { makeAutomation } from "./helpers"

describe("normalizeApiError", () => {
  test("classifies disabled errors by tag, message or 403", () => {
    const tagged = Object.assign(new Error("Automations are disabled in this workspace"), {
      _tag: "Automation.DisabledError",
    })
    const a = normalizeApiError(tagged)
    expect(a).toBeInstanceOf(AutomationApiError)
    expect(a.kind).toBe("disabled")
    expect(a.tag).toBe("Automation.DisabledError")
    expect(a.safeMessage).toBe("Automations are disabled in this workspace")

    const byMessage = normalizeApiError(new Error("automations disabled by config"))
    expect(byMessage.kind).toBe("disabled")

    const by403 = normalizeApiError({ status: 403, message: "forbidden" })
    expect(by403.kind).toBe("disabled")

    const client403 = {
      name: "ClientError",
      reason: "UnexpectedStatus",
      message: "UnexpectedStatus: 403",
      cause: { status: 403 },
    }
    expect(normalizeApiError(client403).kind).toBe("disabled")

    const forbiddenTag = Object.assign(new Error("nope"), { name: "ForbiddenError" })
    expect(normalizeApiError(forbiddenTag).kind).toBe("disabled")
  })

  test("classifies not-found, invalid, transport and unknown", () => {
    expect(
      normalizeApiError(Object.assign(new Error("missing"), { _tag: "Automation.NotFoundError" })).kind,
    ).toBe("not-found")
    expect(normalizeApiError({ status: 404, message: "nope" }).kind).toBe("not-found")
    expect(
      normalizeApiError(Object.assign(new Error("bad cron"), { _tag: "Automation.InvalidError" })).kind,
    ).toBe("invalid")
    expect(normalizeApiError({ status: 400, message: "bad" }).kind).toBe("invalid")
    expect(normalizeApiError({ reason: "Transport", message: "Transport: connection refused" }).kind).toBe(
      "transport",
    )
    expect(normalizeApiError(new Error("plain failure")).kind).toBe("unknown")
    expect(normalizeApiError("oops").kind).toBe("unknown")
  })

  test("safeMessage only exposes a sanitized, truncated server message", () => {
    const long = normalizeApiError({ message: "x".repeat(500), headers: { authorization: "Bearer secret" } })
    expect(long.safeMessage.length).toBeLessThanOrEqual(300)
    expect(long.safeMessage.endsWith("…")).toBe(true)
    expect(long.safeMessage).not.toContain("authorization")
    expect(long.safeMessage).not.toContain("secret")

    const noisy = normalizeApiError({ message: "  line1\nline2\tline3\u0007  ", token: "tok_123" })
    expect(noisy.safeMessage).toBe("line1 line2 line3")
    expect(noisy.safeMessage).not.toContain("tok_123")

    expect(normalizeApiError({ status: 500 }).safeMessage).toBe("Request failed")
    expect(sanitizeServerMessage("")).toBe("Request failed")

    const err = new AutomationApiError("invalid", "msg", "Automation.InvalidError")
    expect(normalizeApiError(err)).toBe(err)
  })
})

describe("createAutomationApi contract", () => {
  const item = makeAutomation()
  const calls: Array<{ method: string; input: unknown }> = []
  const makeClient = (overrides: Partial<Record<string, (input: never) => unknown>> = {}) => {
    const record = (method: string, result: unknown) => (input: unknown) => {
      calls.push({ method, input })
      return Promise.resolve(result)
    }
    const auto = {
      list: makeClientOverride("list", record, overrides),
      get: makeClientOverride("get", record, overrides),
      create: makeClientOverride("create", record, overrides),
      update: makeClientOverride("update", record, overrides),
      pause: makeClientOverride("pause", record, overrides),
      resume: makeClientOverride("resume", record, overrides),
      run: makeClientOverride("run", record, overrides),
      delete: makeClientOverride("delete", record, overrides),
    }
    return { client: { experimental: { automation: auto } } as unknown as AutomationClientLike, auto }
  }

  function makeClientOverride(method: string, record: (m: string, r: unknown) => (i: unknown) => Promise<unknown>, overrides: Partial<Record<string, (input: never) => unknown>>) {
    const custom = overrides[method]
    if (custom) {
      return (input: unknown) => {
        calls.push({ method, input })
        return custom(input as never)
      }
    }
    const result = method === "list" ? [item] : method === "delete" ? undefined : item
    return record(method, result)
  }

  test("all eight methods hit the exact client method with exact args", async () => {
    calls.length = 0
    const { client, auto } = makeClient()
    const api = createAutomationApi(client)

    expect(await api.list({ directory: "/proj" })).toEqual([item])
    expect(await api.get({ automationID: "aut_1" })).toEqual(item)
    const createInput: AutomationCreateInput = {
      directory: "/proj",
      sessionID: "ses_1",
      name: "N",
      trigger: { type: "every", every: "5m" },
      action: { type: "prompt", prompt: "P" },
      expires: "2026-12-26T09:00:00.000Z",
      timeout: "30s",
    }
    expect(await api.create(createInput)).toEqual(item)
    const updateInput: AutomationUpdateInput = {
      automationID: "aut_1",
      name: "N2",
      expires: false,
      timeout: false,
    }
    expect(await api.update(updateInput)).toEqual(item)
    expect(await api.pause({ automationID: "aut_1" })).toEqual(item)
    expect(await api.resume({ automationID: "aut_1" })).toEqual(item)
    expect(await api.run({ automationID: "aut_1" })).toEqual(item)
    expect(await api.delete({ automationID: "aut_1" })).toBeUndefined()

    expect(calls).toEqual([
      { method: "list", input: { directory: "/proj" } },
      { method: "get", input: { automationID: "aut_1" } },
      { method: "create", input: createInput },
      { method: "update", input: updateInput },
      { method: "pause", input: { automationID: "aut_1" } },
      { method: "resume", input: { automationID: "aut_1" } },
      { method: "run", input: { automationID: "aut_1" } },
      { method: "delete", input: { automationID: "aut_1" } },
    ])
    // list must send exactly { directory } and never leak sessionID.
    expect(Object.keys(calls[0].input as object)).toEqual(["directory"])
    expect(Object.keys(auto)).toHaveLength(8)
    void auto
  })

  test("tolerates { data, error } envelopes resolved by a client", async () => {
    const { client } = makeClient({
      list: (() => Promise.resolve({ data: [item], error: null })) as never,
      create: (() =>
        Promise.resolve({ data: null, error: { _tag: "Automation.InvalidError", message: "bad payload" } })) as never,
      delete: (() => Promise.resolve({ data: null, error: null })) as never,
    })
    const api = createAutomationApi(client)
    expect(await api.list({ directory: "/proj" })).toEqual([item])
    await expect(api.delete({ automationID: "aut_1" })).resolves.toBeUndefined()
    try {
      await api.create({
        directory: "/proj",
        name: "N",
        trigger: { type: "every", every: "5m" },
        action: { type: "shell", command: "echo hi" },
      })
      throw new Error("expected rejection")
    } catch (error) {
      expect(error).toBeInstanceOf(AutomationApiError)
      const apiError = error as AutomationApiError
      expect(apiError.kind).toBe("invalid")
      expect(apiError.safeMessage).toBe("bad payload")
    }
  })

  test("normalizes rejected and synchronously thrown errors", async () => {
    const { client } = makeClient({
      run: (() => {
        const error = Object.assign(new Error("not a timer"), { _tag: "Automation.InvalidError" })
        return Promise.reject(error)
      }) as never,
      pause: (() => {
        throw Object.assign(new Error("Automations are disabled"), { _tag: "Automation.DisabledError" })
      }) as never,
    })
    const api = createAutomationApi(client)
    await expect(api.run({ automationID: "a" })).rejects.toMatchObject({
      name: "AutomationApiError",
      kind: "invalid",
      safeMessage: "not a timer",
    })
    await expect(api.pause({ automationID: "a" })).rejects.toMatchObject({
      kind: "disabled",
      safeMessage: "Automations are disabled",
    })
  })
})

describe("disabled handling end to end (AC-011)", () => {
  test("disabled error maps to disabled state, no auto retry, manual refresh recovers", async () => {
    let mode: "disabled" | "ready" = "disabled"
    let calls = 0
    const item = makeAutomation()
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: async () => {
        calls++
        if (mode === "disabled") {
          throw Object.assign(new Error("Automations are disabled"), { _tag: "Automation.DisabledError" })
        }
        return [item]
      },
    })
    await controller.refresh("mount")
    expect(controller.getState().status).toBe("disabled")
    expect(controller.getState().errorKind).toBe("disabled")
    expect(calls).toBe(1)

    // no automatic retry
    await Promise.resolve()
    await Promise.resolve()
    expect(calls).toBe(1)

    // disabled is not hidden by autoHide
    expect(
      computeSectionVisibility({
        status: "disabled",
        autoHide: true,
        collapsed: false,
        filteredCount: 0,
        hasDirectory: true,
      }),
    ).toBe("disabled")
    expect(STRINGS.zh.disabledHint).toContain("automations: true")
    expect(STRINGS.en.disabledHint).toContain("automations: true")

    mode = "ready"
    await controller.refresh("manual")
    expect(calls).toBe(2)
    expect(controller.getState().status).toBe("ready")
    expect(controller.getState().items).toEqual([item])
  })
})
