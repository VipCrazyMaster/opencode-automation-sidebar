import type { KeyEvent } from "@opentui/core"
import type { KeymapLayer } from "@opencode/plugin/tui/context"
import type { FormField } from "../form"

export function nextFocusIndex(current: number, delta: 1 | -1, total: number): number {
  if (total <= 0) return 0
  return (((current + delta) % total) + total) % total
}

/** Cancel target: confirm → detail; edit form → detail; create form → close; detail → close. */
export function cancelTargetView(
  currentView: "detail" | "confirmDelete" | "form",
  formMode?: "create" | "edit",
): "detail" | "close" {
  if (currentView === "confirmDelete") return "detail"
  if (currentView === "form") return formMode === "edit" ? "detail" : "close"
  return "close"
}

export type FocusField =
  | "name"
  | "triggerValue"
  | "tz"
  | "actionBody"
  | "expires"
  | "timeout"
  | "cancelBtn"
  | "saveBtn"

export const FORM_FOCUS_SEQUENCE: readonly FocusField[] = [
  "name",
  "triggerValue",
  "tz",
  "actionBody",
  "expires",
  "timeout",
  "cancelBtn",
  "saveBtn",
]

/** `expires` is skipped from the Tab sequence while `expiresClear` is checked. */
export function formFocusFields(expiresClear: boolean): FocusField[] {
  return FORM_FOCUS_SEQUENCE.filter((field) => !(expiresClear && field === "expires"))
}

/** Focus priority for the first validation error: name → trigger → tz → action → expires → timeout. */
export function firstErrorFocus(errors: Partial<Record<FormField, string>>): FocusField | undefined {
  if (errors.name) return "name"
  if (errors.at || errors.every || errors.cron) return "triggerValue"
  if (errors.tz) return "tz"
  if (errors.prompt || errors.command) return "actionBody"
  if (errors.expires) return "expires"
  if (errors.timeout) return "timeout"
  return undefined
}

export interface FormKeymapHandlers {
  isClosed: () => boolean
  /** True only while the dialog is actually showing this form view. */
  isActive: () => boolean
  busy: () => boolean
  getActiveField: () => FocusField
  setActiveField: (field: FocusField) => void
  fields: () => readonly FocusField[]
  submit: () => void
  cancel: () => void
}

/**
 * Modal keymap layer for the form view: Tab/Shift+Tab move focus, Enter
 * activates a focused button (otherwise the event continues to the input),
 * Ctrl+Enter submits. Created only while the form view is mounted; the
 * `enabled` gate follows both dialog-closed and form-active state, and every
 * handler re-checks it so a stale layer from a cancelled edit can never move
 * focus or submit.
 */
export function buildFormKeymapLayer(handlers: FormKeymapHandlers): () => KeymapLayer {
  const isActive = () => !handlers.isClosed() && handlers.isActive()
  const move = (delta: 1 | -1) => {
    const sequence = handlers.fields()
    if (sequence.length === 0) return
    const index = sequence.indexOf(handlers.getActiveField())
    const next = nextFocusIndex(index < 0 ? 0 : index, delta, sequence.length)
    handlers.setActiveField(sequence[next])
  }
  const isButtonFocused = () => {
    const field = handlers.getActiveField()
    return field === "cancelBtn" || field === "saveBtn"
  }

  return () => ({
    mode: "modal",
    priority: 11,
    enabled: () => isActive(),
    commands: [
      {
        bind: "tab",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          move(1)
        },
      },
      {
        bind: "shift+tab",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          move(-1)
        },
      },
      {
        bind: "return",
        enabled: () => isActive() && isButtonFocused(),
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          if (handlers.busy()) return
          const field = handlers.getActiveField()
          if (field === "saveBtn") handlers.submit()
          else if (field === "cancelBtn") handlers.cancel()
        },
      },
      {
        bind: "ctrl+return",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          if (!handlers.busy()) handlers.submit()
        },
      },
    ],
  })
}

export interface EscapeKeymapHandlers {
  isClosed: () => boolean
  isBusy: () => boolean
  close: () => void
}

/** Modal Escape layer: ignored while closed/busy, otherwise closes the dialog. */
export function buildEscapeKeymapLayer(handlers: EscapeKeymapHandlers): () => KeymapLayer {
  return () => ({
    mode: "modal",
    priority: 10,
    enabled: () => !handlers.isClosed(),
    commands: [
      {
        bind: "escape",
        run: (_input?: string, event?: KeyEvent) => {
          if (handlers.isClosed()) return false
          event?.preventDefault()
          if (handlers.isBusy()) return
          handlers.close()
        },
      },
    ],
  })
}

export interface KeymapLayerHost {
  readonly keymap: {
    readonly layer: (factory: () => KeymapLayer) => unknown
  }
}

/**
 * Registers a modal keymap layer and returns an idempotent disposer. Hosts
 * may auto-dispose the layer via Solid ownership (documented API) and/or
 * return a cleanup function from `layer()`; capturing the return value keeps
 * cleanup correct even when the host does not auto-dispose.
 */
export function registerModalKeymapLayer(host: KeymapLayerHost, factory: () => KeymapLayer): () => void {
  let returned: unknown
  try {
    returned = host.keymap.layer(factory)
  } catch {
    return () => {}
  }
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    if (typeof returned === "function") {
      try {
        ;(returned as () => void)()
      } catch {
        // Disposal failures must not break dialog cleanup.
      }
    }
  }
}
