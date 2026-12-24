export interface UiPersistedState {
  collapsed: boolean
}

export const STORAGE_KEY = "local.sidebar.automation.ui.v1"
export const DEFAULT_UI_STATE: UiPersistedState = { collapsed: false }

/** Keeps only a boolean `collapsed`; strips everything else. */
export function sanitizeUiState(raw: unknown): UiPersistedState {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const collapsed = (raw as { collapsed?: unknown }).collapsed
    if (typeof collapsed === "boolean") return { collapsed }
  }
  return { collapsed: false }
}

/** `collapsible: false` ignores the persisted collapsed flag. */
export function effectiveCollapsed(persistedCollapsed: boolean, collapsible: boolean): boolean {
  return collapsible ? persistedCollapsed : false
}

export interface UiStateStoreLike {
  store: (
    key: string,
    options: { readonly initial: UiPersistedState },
  ) => readonly [
    { readonly collapsed?: unknown },
    (mutation: (draft: UiPersistedState) => void) => Promise<void> | void,
  ]
}

/**
 * Thin adapter over `context.storage.store`. Reads are sanitized and writes
 * persist exactly `{ collapsed: boolean }` — never automation content.
 */
export function createUiStateStore(storageLike: UiStateStoreLike): {
  getCollapsed: () => boolean
  setCollapsed: (value: boolean) => void
} {
  const [handle, mutate] = storageLike.store(STORAGE_KEY, { initial: { collapsed: false } })

  return {
    getCollapsed() {
      return sanitizeUiState({ collapsed: handle.collapsed }).collapsed
    },
    setCollapsed(value) {
      const next = Boolean(value)
      const result = mutate((draft) => {
        const record = draft as unknown as Record<string, unknown>
        for (const key of Object.keys(record)) {
          if (key !== "collapsed") delete record[key]
        }
        draft.collapsed = next
      })
      if (result instanceof Promise) void result.catch(() => {})
    },
  }
}
