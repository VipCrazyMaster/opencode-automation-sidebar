import type {
  ActionInput,
  AutomationCreateInput,
  AutomationInfo,
  AutomationUpdateInput,
  Trigger,
} from "./types"
import type { AutomationApi } from "./api"
import { normalizeApiError } from "./errors"

export const FORM_TRIGGER_TYPES = ["at", "every", "cron"] as const
export const FORM_ACTION_TYPES = ["prompt", "shell"] as const

export type FormTriggerType = (typeof FORM_TRIGGER_TYPES)[number]
export type FormActionType = (typeof FORM_ACTION_TYPES)[number]

export interface FormState {
  name: string
  triggerType: FormTriggerType
  at: string
  every: string
  cron: string
  tz: string
  actionType: FormActionType
  prompt: string
  command: string
  expiresText: string
  expiresClear: boolean
  timeout: string
}

export type FormField = "name" | "at" | "every" | "cron" | "tz" | "prompt" | "command" | "expires" | "timeout"

const EMPTY_FORM: FormState = {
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
}

/** Epoch ms → ISO instant only when it is a finite, in-range date. */
function expiresToIso(expires: unknown): string {
  if (typeof expires !== "number" || !Number.isFinite(expires)) return ""
  const date = new Date(expires)
  if (!Number.isFinite(date.getTime())) return ""
  try {
    return date.toISOString()
  } catch {
    return ""
  }
}

export function initialFormState(existing?: AutomationInfo): FormState {
  if (!existing) return { ...EMPTY_FORM }

  const trigger = existing.trigger
  const state: FormState = {
    ...EMPTY_FORM,
    name: typeof existing.name === "string" ? existing.name : "",
    timeout: typeof existing.timeout === "string" ? existing.timeout : "",
    expiresText: expiresToIso(existing.expires),
    expiresClear: false,
  }

  if (trigger.type === "at") {
    state.triggerType = "at"
    state.at = trigger.at
    state.tz = trigger.tz ?? existing.tz ?? ""
  } else if (trigger.type === "cron") {
    state.triggerType = "cron"
    state.cron = trigger.cron
    state.tz = trigger.tz ?? existing.tz ?? ""
  } else if (trigger.type === "every") {
    state.triggerType = "every"
    state.every = trigger.every
    state.tz = trigger.tz ?? existing.tz ?? ""
  } else {
    // event triggers are not editable; keep a safe default so the form never crashes.
    state.triggerType = "every"
    state.tz = existing.tz ?? ""
  }

  if (existing.action.type === "shell") {
    state.actionType = "shell"
    state.command = existing.action.command
  } else {
    state.actionType = "prompt"
    state.prompt = existing.action.type === "prompt" ? existing.action.prompt : ""
  }

  return state
}

const CRON_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
]

function validCronField(field: string, min: number, max: number): boolean {
  if (field.length === 0) return false
  for (const part of field.split(",")) {
    if (part.length === 0) return false
    const match = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part)
    if (!match) return false
    const [, star, startRaw, endRaw, stepRaw] = match
    if (stepRaw !== undefined) {
      const step = Number(stepRaw)
      if (!Number.isInteger(step) || step < 1) return false
    }
    if (star !== undefined) continue
    const start = Number(startRaw)
    if (!Number.isInteger(start) || start < min || start > max) return false
    if (endRaw !== undefined) {
      const end = Number(endRaw)
      if (!Number.isInteger(end) || end < min || end > max || end < start) return false
    }
  }
  return true
}

/** True when `expr` has exactly five valid cron fields. */
export function validateCron(expr: string): boolean {
  const fields = expr.trim().split(/\s+/)
  if (fields.length !== 5) return false
  return fields.every((field, index) => {
    const range = CRON_RANGES[index]
    return validCronField(field, range[0], range[1])
  })
}

/** Empty timezone is valid; otherwise Intl must accept it. */
export function validateTimeZone(tz: string): boolean {
  const trimmed = tz.trim()
  if (trimmed.length === 0) return true
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

/** Returns field → i18n error key; an empty object means the form is valid. */
export function validateForm(s: FormState): Partial<Record<FormField, string>> {
  const errors: Partial<Record<FormField, string>> = {}

  if (s.name.trim().length === 0) errors.name = "errorNameRequired"

  if (s.triggerType === "at") {
    const value = s.at.trim()
    if (value.length === 0 || !Number.isFinite(Date.parse(value))) errors.at = "errorAtInvalid"
  } else if (s.triggerType === "every") {
    const value = s.every.trim()
    if (value.length === 0) errors.every = "errorEveryRequired"
    else if (value.length > 64) errors.every = "errorEveryTooLong"
  } else if (!validateCron(s.cron)) {
    errors.cron = "errorCronInvalid"
  }

  if (s.tz.trim().length > 0 && !validateTimeZone(s.tz)) errors.tz = "errorTzInvalid"

  if (s.actionType === "prompt") {
    if (s.prompt.trim().length === 0) errors.prompt = "errorPromptRequired"
  } else if (s.command.trim().length === 0) {
    errors.command = "errorCommandRequired"
  }

  if (!s.expiresClear) {
    const value = s.expiresText.trim()
    if (value.length > 0 && !Number.isFinite(Date.parse(value))) errors.expires = "errorInvalidExpires"
  }

  return errors
}

function buildTrigger(s: FormState): Trigger {
  const tz = s.tz.trim()
  if (s.triggerType === "at") {
    const at = s.at.trim()
    return tz.length > 0 ? { type: "at", at, tz } : { type: "at", at }
  }
  if (s.triggerType === "every") {
    const every = s.every.trim()
    return tz.length > 0 ? { type: "every", every, tz } : { type: "every", every }
  }
  const cron = s.cron.trim()
  return tz.length > 0 ? { type: "cron", cron, tz } : { type: "cron", cron }
}

function buildAction(s: FormState): ActionInput {
  if (s.actionType === "prompt") return { type: "prompt", prompt: s.prompt.trim() }
  return { type: "shell", command: s.command.trim() }
}

export function buildCreateInput(
  s: FormState,
  scope: { directory: string; sessionID?: string },
): AutomationCreateInput {
  const input: {
    sessionID?: string
    directory: string
    name: string
    trigger: Trigger
    action: ActionInput
    expires?: string
    timeout?: string
  } = {
    directory: scope.directory,
    name: s.name.trim(),
    trigger: buildTrigger(s),
    action: buildAction(s),
  }
  if (scope.sessionID && scope.sessionID.length > 0) input.sessionID = scope.sessionID
  const expires = s.expiresText.trim()
  if (expires.length > 0 && !s.expiresClear) input.expires = expires
  const timeout = s.timeout.trim()
  if (timeout.length > 0) input.timeout = timeout
  return input
}

function normalizedTrigger(s: FormState): { type: FormTriggerType; value: string; tz: string } {
  const value = s.triggerType === "at" ? s.at.trim() : s.triggerType === "every" ? s.every.trim() : s.cron.trim()
  return { type: s.triggerType, value, tz: s.tz.trim() }
}

export function buildUpdatePayload(
  s: FormState,
  args: { automationID: string; initial: FormState; existing: AutomationInfo },
): AutomationUpdateInput {
  const payload: {
    automationID: string
    name?: string
    trigger?: Trigger
    action?: ActionInput
    expires?: string | false
    timeout?: string | false
  } = { automationID: args.automationID }

  if (s.name.trim() !== args.initial.name.trim()) payload.name = s.name.trim()

  const currentTrigger = normalizedTrigger(s)
  const initialTrigger = normalizedTrigger(args.initial)
  if (
    currentTrigger.type !== initialTrigger.type ||
    currentTrigger.value !== initialTrigger.value ||
    currentTrigger.tz !== initialTrigger.tz
  ) {
    payload.trigger = buildTrigger(s)
  }

  const currentActionText = s.actionType === "prompt" ? s.prompt.trim() : s.command.trim()
  const initialActionText = args.initial.actionType === "prompt" ? args.initial.prompt.trim() : args.initial.command.trim()
  if (s.actionType !== args.initial.actionType || currentActionText !== initialActionText) {
    if (s.actionType === "prompt") {
      const prompt = s.prompt.trim()
      if (args.existing.action.type === "prompt" && args.existing.action.to !== undefined) {
        payload.action = { type: "prompt", prompt, to: args.existing.action.to }
      } else {
        payload.action = { type: "prompt", prompt }
      }
    } else {
      payload.action = { type: "shell", command: s.command.trim() }
    }
  }

  if (s.expiresClear) {
    payload.expires = false
  } else {
    const expires = s.expiresText.trim()
    if (expires.length > 0 && expires !== args.initial.expiresText.trim()) payload.expires = expires
  }

  const timeout = s.timeout.trim()
  if (timeout !== args.initial.timeout.trim()) {
    payload.timeout = timeout.length > 0 ? timeout : false
  }

  return payload
}

export function isNoopUpdatePayload(payload: AutomationUpdateInput): boolean {
  return Object.keys(payload).length === 1 && typeof payload.automationID === "string"
}

export type SubmitFormMode =
  | { kind: "create"; scope: { directory: string; sessionID?: string } }
  | { kind: "update"; automationID: string; initial: FormState; existing: AutomationInfo }

export interface SubmitFormDeps {
  api: Pick<AutomationApi, "create" | "update">
  refreshList: () => Promise<void>
  isClosed: () => boolean
  setBusy: (busy: boolean) => void
  onFieldErrors: (errors: Partial<Record<FormField, string>>) => void
  onServerError: (safeMessage: string) => void
  onSuccessClose: () => void
}

let inFlight = false

/**
 * Validates, builds the payload and submits the create/update form. A
 * module-level lock prevents duplicate submits. Success ALWAYS refreshes the
 * list exactly once, even if the dialog closed meanwhile; `isClosed` only
 * guards UI hooks.
 */
export async function submitAutomationForm(
  mode: SubmitFormMode,
  s: FormState,
  deps: SubmitFormDeps,
): Promise<"invalid" | "noop" | "success" | "error" | "busy"> {
  if (inFlight) return "busy"

  const errors = validateForm(s)
  if (Object.keys(errors).length > 0) {
    if (!deps.isClosed()) deps.onFieldErrors(errors)
    return "invalid"
  }

  let updatePayload: AutomationUpdateInput | undefined
  if (mode.kind === "update") {
    updatePayload = buildUpdatePayload(s, {
      automationID: mode.automationID,
      initial: mode.initial,
      existing: mode.existing,
    })
    if (isNoopUpdatePayload(updatePayload)) {
      if (!deps.isClosed()) deps.onSuccessClose()
      return "noop"
    }
  }

  inFlight = true
  if (!deps.isClosed()) deps.setBusy(true)
  try {
    if (mode.kind === "create") {
      await deps.api.create(buildCreateInput(s, mode.scope))
    } else if (updatePayload) {
      await deps.api.update(updatePayload)
    }
    try {
      await deps.refreshList()
    } catch {
      // A refresh transport failure does not turn a successful mutation into an error.
    }
    if (!deps.isClosed()) deps.onSuccessClose()
    return "success"
  } catch (error) {
    if (!deps.isClosed()) deps.onServerError(normalizeApiError(error).safeMessage)
    return "error"
  } finally {
    inFlight = false
    if (!deps.isClosed()) deps.setBusy(false)
  }
}
