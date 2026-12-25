import { describe, expect, test } from "bun:test"
import { createComputed, createRoot } from "solid-js"
import { parseOptions, type SidebarOptions } from "../src/options"
import {
  SETTINGS_STORAGE_KEY,
  clampMaxVisibleRows,
  mergeSettingsOverrides,
  sanitizeSettingsOverrides,
  stepMaxVisibleRows,
  type RuntimeSettingsOverrides,
} from "../src/settings"
import { createSettingsController } from "../src/settings-controller"

const BASE: SidebarOptions = parseOptions({
  autoHide: true,
  collapsible: true,
  showDone: false,
  maxVisibleRows: 8,
  locale: "zh",
  confirmDelete: false,
})

function fakeStorage(initial: Record<string, unknown> = {}) {
  const calls: Array<{ key: string; initial: unknown }> = []
  const writes: Array<Record<string, unknown>> = []
  const handle: Record<string, unknown> = { ...initial }
  let failNext = false
  const storage = {
    store(key: string, options: { readonly initial: RuntimeSettingsOverrides }) {
      calls.push({ key, initial: options.initial })
      const mutate = (mutation: (draft: RuntimeSettingsOverrides) => void) => {
        const draft = { ...handle } as unknown as RuntimeSettingsOverrides
        mutation(draft)
        for (const existing of Object.keys(handle)) delete handle[existing]
        Object.assign(handle, draft)
        writes.push({ ...(draft as unknown as Record<string, unknown>) })
        if (failNext) {
          failNext = false
          return Promise.reject(new Error("persist failed"))
        }
        return Promise.resolve()
      }
      return [handle, mutate] as const
    },
  }
  return {
    storage,
    calls,
    writes,
    handle,
    failNextWrite() {
      failNext = true
    },
  }
}

describe("settings pure model", () => {
  test("fixed storage key", () => {
    expect(SETTINGS_STORAGE_KEY).toBe("local.sidebar.automation.settings.v1")
  })

  test("sanitizeSettingsOverrides keeps only valid whitelisted primitive fields", () => {
    expect(sanitizeSettingsOverrides(null)).toEqual({})
    expect(sanitizeSettingsOverrides(undefined)).toEqual({})
    expect(sanitizeSettingsOverrides("autoHide")).toEqual({})
    expect(sanitizeSettingsOverrides([])).toEqual({})
    expect(sanitizeSettingsOverrides(5)).toEqual({})
    expect(sanitizeSettingsOverrides({})).toEqual({})

    const valid = sanitizeSettingsOverrides({
      autoHide: false,
      collapsible: false,
      showDone: true,
      locale: "en",
      maxVisibleRows: 12,
    })
    expect(valid).toEqual({ autoHide: false, collapsible: false, showDone: true, locale: "en", maxVisibleRows: 12 })

    const mixed = sanitizeSettingsOverrides({
      autoHide: "yes",
      collapsible: 0,
      showDone: true,
      locale: "fr",
      maxVisibleRows: 0,
    })
    expect(mixed).toEqual({ showDone: true })
  })

  test("rejects out-of-range/non-integer maxVisibleRows and wrong locales individually", () => {
    for (const bad of [0, 51, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "8", true, null]) {
      expect(sanitizeSettingsOverrides({ maxVisibleRows: bad, showDone: true })).toEqual({ showDone: true })
    }
    expect(sanitizeSettingsOverrides({ maxVisibleRows: 1 })).toEqual({ maxVisibleRows: 1 })
    expect(sanitizeSettingsOverrides({ maxVisibleRows: 50 })).toEqual({ maxVisibleRows: 50 })
    for (const bad of ["fr", "EN", "zh-CN", 1, null, true]) {
      expect(sanitizeSettingsOverrides({ locale: bad, autoHide: false })).toEqual({ autoHide: false })
    }
  })

  test("drops non-whitelisted keys including confirmDelete, content and __proto__", () => {
    const raw = JSON.parse(
      JSON.stringify({
        autoHide: false,
        confirmDelete: false,
        name: "secret task",
        prompt: "secret prompt",
        command: "rm -rf",
        lastOutput: "secret output",
        token: "secret",
        ["__proto__"]: { polluted: true },
      }),
    ) as Record<string, unknown>
    const clean = sanitizeSettingsOverrides(raw)
    expect(clean).toEqual({ autoHide: false })
    expect(Object.keys(clean)).toEqual(["autoHide"])
    expect(JSON.stringify(clean)).not.toContain("secret")
    expect("confirmDelete" in clean).toBe(false)
    expect(Object.hasOwn(clean, "__proto__")).toBe(false)
    expect(Object.getPrototypeOf(clean)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    // fresh object, never the untrusted input
    expect(clean).not.toBe(raw)
    ;(clean as Record<string, unknown>).name = "mutated"
    expect(raw.name).toBe("secret task")
  })

  test("mergeSettingsOverrides applies sanitized overrides per field and keeps base otherwise", () => {
    const merged = mergeSettingsOverrides(BASE, {
      showDone: true,
      autoHide: "nope",
      maxVisibleRows: 51,
      locale: "fr",
      confirmDelete: true,
      name: "x",
    } as unknown as RuntimeSettingsOverrides)
    expect(merged).toEqual({
      autoHide: true,
      collapsible: true,
      showDone: true,
      maxVisibleRows: 8,
      locale: "zh",
      confirmDelete: false,
    })
    expect(mergeSettingsOverrides(BASE, { locale: "en", maxVisibleRows: 3, collapsible: false })).toEqual({
      autoHide: true,
      collapsible: false,
      showDone: false,
      maxVisibleRows: 3,
      locale: "en",
      confirmDelete: false,
    })
    expect(mergeSettingsOverrides(BASE, null as unknown as RuntimeSettingsOverrides)).toEqual(BASE)
  })

  test("clampMaxVisibleRows and stepMaxVisibleRows keep integer bounds 1..50", () => {
    expect(clampMaxVisibleRows(0)).toBe(1)
    expect(clampMaxVisibleRows(-5)).toBe(1)
    expect(clampMaxVisibleRows(1)).toBe(1)
    expect(clampMaxVisibleRows(8)).toBe(8)
    expect(clampMaxVisibleRows(50)).toBe(50)
    expect(clampMaxVisibleRows(51)).toBe(50)
    expect(clampMaxVisibleRows(1.9)).toBe(1)
    expect(clampMaxVisibleRows(Number.NaN)).toBe(1)
    expect(clampMaxVisibleRows(Number.POSITIVE_INFINITY)).toBe(50)
    expect(clampMaxVisibleRows(Number.NEGATIVE_INFINITY)).toBe(1)

    expect(stepMaxVisibleRows(1, -1)).toBe(1)
    expect(stepMaxVisibleRows(1, 1)).toBe(2)
    expect(stepMaxVisibleRows(50, 1)).toBe(50)
    expect(stepMaxVisibleRows(50, -1)).toBe(49)
    expect(stepMaxVisibleRows(8, 1)).toBe(9)
  })
})

describe("createSettingsController", () => {
  test("initializes from sanitized storage snapshot and derives effective settings over base", () => {
    const fake = fakeStorage({
      autoHide: "bad",
      showDone: true,
      locale: "en",
      maxVisibleRows: 51,
      confirmDelete: false,
      name: "secret task",
    })
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    expect(fake.calls).toEqual([{ key: SETTINGS_STORAGE_KEY, initial: {} }])
    expect(controller.getOverrides()).toEqual({ showDone: true, locale: "en" })
    expect(controller.getEffective()).toEqual({
      autoHide: true,
      collapsible: true,
      showDone: true,
      maxVisibleRows: 8,
      locale: "en",
      confirmDelete: false,
    })
    expect(fake.writes).toHaveLength(0)
    controller.dispose()
  })

  test("updates are reactive, persist a fresh whitelist object per change and skip same-value writes", () => {
    const fake = fakeStorage()
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    const seen: boolean[] = []
    const stop = createRoot((dispose) => {
      createComputed(() => {
        seen.push(controller.getEffective().showDone)
      })
      return () => {
        dispose()
      }
    })

    controller.toggleBoolean("showDone")
    expect(controller.getEffective().showDone).toBe(true)
    expect(controller.getOverrides()).toEqual({ showDone: true })
    expect(fake.writes).toHaveLength(1)
    expect(fake.writes[0]).toEqual({ showDone: true })
    expect(fake.writes[0] !== fake.handle).toBe(true)
    expect(seen).toContain(true)

    // Same-value changes are no-ops (no storage write).
    controller.setLocale("zh")
    controller.setMaxVisibleRows(8)
    controller.toggleBoolean("showDone")
    controller.toggleBoolean("showDone")
    expect(fake.writes).toHaveLength(3)
    expect(controller.getEffective().showDone).toBe(true)

    controller.setLocale("en")
    expect(controller.getOverrides()).toEqual({ showDone: true, locale: "en" })
    expect(fake.writes).toHaveLength(4)
    expect(controller.getEffective().locale).toBe("en")

    controller.stepMaxVisibleRows(1)
    expect(controller.getOverrides().maxVisibleRows).toBe(9)
    expect(fake.writes).toHaveLength(5)
    expect(controller.getEffective().maxVisibleRows).toBe(9)

    controller.setMaxVisibleRows(999)
    expect(controller.getOverrides().maxVisibleRows).toBe(50)
    controller.stepMaxVisibleRows(1)
    expect(fake.writes).toHaveLength(6)

    stop()
    controller.dispose()
  })

  test("writes only whitelisted keys and clears unknown draft keys", () => {
    const fake = fakeStorage({ autoHide: false, name: "secret task", confirmDelete: false, junk: 1 })
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    controller.toggleBoolean("collapsible")
    expect(fake.writes).toHaveLength(1)
    expect(fake.writes[0]).toEqual({ autoHide: false, collapsible: false })
    expect(Object.keys(fake.writes[0]).sort()).toEqual(["autoHide", "collapsible"])
    expect(JSON.stringify(fake.writes[0])).not.toContain("secret")
    expect("confirmDelete" in fake.writes[0]).toBe(false)
    expect("junk" in fake.writes[0]).toBe(false)
    controller.dispose()
  })

  test("setLocale ignores invalid values; step boundary is a no-op", () => {
    const fake = fakeStorage()
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    controller.setLocale("fr" as unknown as "zh" | "en")
    expect(fake.writes).toHaveLength(0)
    controller.setMaxVisibleRows(1)
    expect(fake.writes).toHaveLength(1)
    controller.stepMaxVisibleRows(-1)
    expect(fake.writes).toHaveLength(1)
    expect(controller.getEffective().maxVisibleRows).toBe(1)
    controller.dispose()
  })

  test("resetOverrides writes {} and never touches ui.v1; reset with empty overrides is a no-op", () => {
    const fake = fakeStorage({ showDone: true, locale: "en" })
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    expect(controller.getOverrides()).toEqual({ showDone: true, locale: "en" })
    controller.resetOverrides()
    expect(fake.writes).toHaveLength(1)
    expect(fake.writes[0]).toEqual({})
    expect(fake.handle).toEqual({})
    expect(controller.getOverrides()).toEqual({})
    expect(controller.getEffective()).toEqual(BASE)
    expect(fake.calls.every((call) => call.key !== "local.sidebar.automation.ui.v1")).toBe(true)

    controller.resetOverrides()
    expect(fake.writes).toHaveLength(1)
    controller.dispose()
  })

  test("rejected async mutate promises are caught; signal still updates", async () => {
    const fake = fakeStorage()
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    fake.failNextWrite()
    controller.toggleBoolean("autoHide")
    expect(controller.getEffective().autoHide).toBe(false)
    await Promise.resolve()
    await Promise.resolve()
    expect(fake.writes).toHaveLength(1)
    controller.dispose()
  })

  test("dispose makes mutators no-ops and is idempotent", () => {
    const fake = fakeStorage()
    const controller = createSettingsController({ storage: fake.storage, baseOptions: BASE })
    controller.toggleBoolean("showDone")
    expect(fake.writes).toHaveLength(1)
    controller.dispose()
    controller.dispose()
    controller.toggleBoolean("showDone")
    controller.setLocale("en")
    controller.setMaxVisibleRows(3)
    controller.stepMaxVisibleRows(1)
    controller.resetOverrides()
    expect(fake.writes).toHaveLength(1)
    expect(controller.getEffective().showDone).toBe(true)
  })
})
