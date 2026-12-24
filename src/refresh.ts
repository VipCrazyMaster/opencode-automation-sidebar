import type { AutomationInfo } from "./types"
import type { AutomationErrorKind } from "./errors"
import { normalizeApiError } from "./errors"

export interface RefreshState<T> {
  status: "idle" | "loading" | "ready" | "error" | "disabled"
  items: T[]
  errorKind?: AutomationErrorKind
  errorMessage?: string
}

/** Pure commit guard: never commit a superseded response or anything after dispose. */
export function shouldCommitResponse(args: {
  responseSeq: number
  latestSeq: number
  disposed: boolean
}): boolean {
  return !args.disposed && args.responseSeq === args.latestSeq
}

export interface RefreshController {
  refresh(reason: "mount" | "manual" | "header" | "mutation"): Promise<void>
  getState(): RefreshState<AutomationInfo>
  subscribe(listener: (s: RefreshState<AutomationInfo>) => void): () => void
  dispose(): void
}

/**
 * On-demand refresh controller (zero timers). At most one fetch is in flight;
 * concurrent triggers merge into at most one trailing refresh; responses are
 * committed only when current and never after dispose.
 */
export function createRefreshController(deps: {
  fetchList: (input: { directory: string }) => Promise<AutomationInfo[]>
  directory: string
}): RefreshController {
  let state: RefreshState<AutomationInfo> = { status: "idle", items: [] }
  const listeners = new Set<(s: RefreshState<AutomationInfo>) => void>()
  let latestSeq = 0
  let inFlight = false
  let rerunRequested = false
  let disposed = false
  let waiters: Array<() => void> = []

  const resolveWaiters = () => {
    if (waiters.length === 0) return
    const pending = waiters
    waiters = []
    for (const resolve of pending) resolve()
  }

  const publish = (next: RefreshState<AutomationInfo>) => {
    if (disposed) return
    state = next
    for (const listener of [...listeners]) {
      try {
        listener(state)
      } catch {
        // A broken listener must not break the controller.
      }
    }
  }

  const runFetch = async (): Promise<void> => {
    inFlight = true
    const mySeq = ++latestSeq
    publish({ status: "loading", items: state.items })
    try {
      const items = await deps.fetchList({ directory: deps.directory })
      if (shouldCommitResponse({ responseSeq: mySeq, latestSeq, disposed })) {
        publish({ status: "ready", items: Array.isArray(items) ? [...items] : [] })
      }
    } catch (error) {
      if (shouldCommitResponse({ responseSeq: mySeq, latestSeq, disposed })) {
        const normalized = normalizeApiError(error)
        publish({
          status: normalized.kind === "disabled" ? "disabled" : "error",
          items: state.items,
          errorKind: normalized.kind,
          errorMessage: normalized.safeMessage,
        })
      }
    }
    inFlight = false
    if (disposed) {
      resolveWaiters()
      return
    }
    if (rerunRequested) {
      rerunRequested = false
      void runFetch()
      return
    }
    resolveWaiters()
  }

  return {
    refresh(reason) {
      void reason
      if (disposed) return Promise.resolve()
      const promise = new Promise<void>((resolve) => waiters.push(resolve))
      if (disposed) {
        resolveWaiters()
        return promise
      }
      if (inFlight) {
        rerunRequested = true
        return promise
      }
      void runFetch()
      return promise
    },
    getState() {
      return state
    },
    subscribe(listener) {
      if (disposed) return () => {}
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      rerunRequested = false
      listeners.clear()
      resolveWaiters()
    },
  }
}
