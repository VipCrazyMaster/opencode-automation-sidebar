import type { AutomationInfo } from "../src/types"

export function makeAutomation(overrides: Partial<AutomationInfo> = {}): AutomationInfo {
  return {
    id: "aut_1",
    name: "Daily triage",
    projectID: "prj_1",
    sessionID: "ses_1",
    directory: "/tmp/project",
    trigger: { type: "every", every: "1 hour" },
    tz: "UTC",
    action: { type: "prompt", prompt: "Check things", to: { session: "ses_1" } },
    status: "active",
    nextDueAt: 1_800_000_000_000,
    runCount: 2,
    lastRunAt: 1_790_000_000_000,
    lastOutcome: "fired",
    lastOutput: "line one\nline two\nline three",
    timeout: "30s",
    running: false,
    state: { internal: true },
    time: { created: 1, updated: 2 },
    ...overrides,
  }
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export const flushMicrotasks = async (ticks = 12): Promise<void> => {
  for (let i = 0; i < ticks; i++) await Promise.resolve()
}
