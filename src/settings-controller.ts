import { createRoot, createSignal } from "solid-js"
import { parseOptions, type SidebarOptions } from "./options"
import {
  SETTINGS_STORAGE_KEY,
  clampMaxVisibleRows,
  mergeSettingsOverrides,
  sanitizeSettingsOverrides,
  stepMaxVisibleRows,
  type BooleanSettingKey,
  type RuntimeSettingsOverrides,
} from "./settings"

export interface SettingsStorageLike {
  store: (
    key: string,
    options: { readonly initial: RuntimeSettingsOverrides },
  ) => readonly [
    { readonly autoHide?: unknown; readonly collapsible?: unknown; readonly showDone?: unknown; readonly locale?: unknown; readonly maxVisibleRows?: unknown },
    (mutation: (draft: RuntimeSettingsOverrides) => void) => Promise<void> | void,
  ]
}

export interface SettingsController {
  getEffective(): SidebarOptions
  getOverrides(): RuntimeSettingsOverrides
  toggleBoolean(key: BooleanSettingKey): void
  setLocale(locale: "zh" | "en"): void
  setMaxVisibleRows(value: number): void
  stepMaxVisibleRows(delta: number): void
  resetOverrides(): void
  dispose(): void
}

/**
 * Single reactive source for runtime settings overrides (SEC-005). Writes a
 * fresh whitelist object on every change; same-value changes are no-ops.
 */
export function createSettingsController(deps: {
  storage: SettingsStorageLike
  baseOptions: SidebarOptions
}): SettingsController {
  const baseOptions: SidebarOptions = parseOptions(deps.baseOptions)
  const [handle, mutate] = deps.storage.store(SETTINGS_STORAGE_KEY, { initial: {} })
  const initialOverrides = sanitizeSettingsOverrides(handle)

  let overridesSignal!: () => RuntimeSettingsOverrides
  let setOverrides!: (value: RuntimeSettingsOverrides) => void
  const disposeRoot = createRoot((dispose) => {
    const [read, write] = createSignal<RuntimeSettingsOverrides>(initialOverrides)
    overridesSignal = read
    setOverrides = write
    return dispose
  })

  let disposed = false

  const getOverrides = (): RuntimeSettingsOverrides => sanitizeSettingsOverrides(overridesSignal())
  const getEffective = (): SidebarOptions => mergeSettingsOverrides(baseOptions, overridesSignal())

  function writeOverrides(next: RuntimeSettingsOverrides): void {
    if (disposed) return
    const clean = sanitizeSettingsOverrides(next)
    setOverrides(clean)
    let result: Promise<void> | void
    try {
      result = mutate((draft) => {
        const record = draft as unknown as Record<string, unknown>
        for (const key of Object.keys(record)) delete record[key]
        const whitelisted = clean as unknown as Record<string, unknown>
        for (const key of Object.keys(whitelisted)) record[key] = whitelisted[key]
      })
    } catch {
      return
    }
    if (result instanceof Promise) void result.catch(() => {})
  }

  return {
    getEffective,
    getOverrides,
    toggleBoolean(key) {
      if (disposed) return
      const effective = getEffective()
      writeOverrides({ ...getOverrides(), [key]: !effective[key] })
    },
    setLocale(locale) {
      if (disposed || (locale !== "zh" && locale !== "en")) return
      if (getEffective().locale === locale) return
      writeOverrides({ ...getOverrides(), locale })
    },
    setMaxVisibleRows(value) {
      if (disposed) return
      const next = clampMaxVisibleRows(value)
      if (next === getEffective().maxVisibleRows) return
      writeOverrides({ ...getOverrides(), maxVisibleRows: next })
    },
    stepMaxVisibleRows(delta) {
      if (disposed) return
      const current = getEffective().maxVisibleRows
      const next = stepMaxVisibleRows(current, delta)
      if (next === current) return
      writeOverrides({ ...getOverrides(), maxVisibleRows: next })
    },
    resetOverrides() {
      if (disposed) return
      if (Object.keys(getOverrides()).length === 0) return
      writeOverrides({})
    },
    dispose() {
      if (disposed) return
      disposed = true
      disposeRoot()
    },
  }
}
