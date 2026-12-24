import type { AutomationCreateInput, AutomationInfo, AutomationUpdateInput } from "./types"
import { AutomationApiError, normalizeApiError } from "./errors"

/**
 * Narrow adapter interface (CON-001): every call into the experimental
 * automation client goes through this module, and tests inject a fake.
 */
export interface AutomationApi {
  list(input: { directory: string }): Promise<AutomationInfo[]>
  get(input: { automationID: string }): Promise<AutomationInfo>
  create(input: AutomationCreateInput): Promise<AutomationInfo>
  update(input: AutomationUpdateInput): Promise<AutomationInfo>
  pause(input: { automationID: string }): Promise<AutomationInfo>
  resume(input: { automationID: string }): Promise<AutomationInfo>
  run(input: { automationID: string }): Promise<AutomationInfo>
  delete(input: { automationID: string }): Promise<void>
}

/** Minimal structural view of `context.client.experimental.automation` (2.6.7). */
export interface AutomationClientLike {
  experimental: {
    automation: {
      list(input: { sessionID?: string; directory?: string }): Promise<AutomationInfo[]>
      get(input: { automationID: string }): Promise<AutomationInfo>
      create(input: AutomationCreateInput): Promise<AutomationInfo>
      update(input: AutomationUpdateInput): Promise<AutomationInfo>
      pause(input: { automationID: string }): Promise<AutomationInfo>
      resume(input: { automationID: string }): Promise<AutomationInfo>
      run(input: { automationID: string }): Promise<AutomationInfo>
      delete(input: { automationID: string }): Promise<void>
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * Verified 2.6.7 client unwraps responses and throws on non-2xx. This helper
 * additionally tolerates clients that resolve an `{ data, error }` envelope
 * or throw errors synchronously.
 */
function unwrapEnvelope<T>(value: unknown): T {
  if (isRecord(value)) {
    if ("error" in value) {
      const error = value.error
      if (error !== null && error !== undefined) throw normalizeApiError(error)
      return (value.data === null ? undefined : value.data) as T
    }
    const keys = Object.keys(value)
    if (keys.length === 1 && keys[0] === "data") return (value.data === null ? undefined : value.data) as T
  }
  return value as T
}

export function createAutomationApi(client: AutomationClientLike): AutomationApi {
  const auto = client.experimental.automation

  const call = <T>(invoke: () => Promise<unknown>): Promise<T> =>
    Promise.resolve()
      .then(invoke)
      .then((value) => unwrapEnvelope<T>(value))
      .catch((error: unknown) => {
        throw error instanceof AutomationApiError ? error : normalizeApiError(error)
      })

  return {
    list: (input) => call<AutomationInfo[]>(() => auto.list({ directory: input.directory })),
    get: (input) => call<AutomationInfo>(() => auto.get({ automationID: input.automationID })),
    create: (input) => call<AutomationInfo>(() => auto.create(input)),
    update: (input) => call<AutomationInfo>(() => auto.update(input)),
    pause: (input) => call<AutomationInfo>(() => auto.pause({ automationID: input.automationID })),
    resume: (input) => call<AutomationInfo>(() => auto.resume({ automationID: input.automationID })),
    run: (input) => call<AutomationInfo>(() => auto.run({ automationID: input.automationID })),
    delete: (input) => call<void>(() => auto.delete({ automationID: input.automationID })),
  }
}
