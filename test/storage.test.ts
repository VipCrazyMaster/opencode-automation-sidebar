import { describe, expect, test } from "bun:test"
import {
  DEFAULT_UI_STATE,
  STORAGE_KEY,
  createUiStateStore,
  effectiveCollapsed,
  sanitizeUiState,
  type UiPersistedState,
} from "../src/storage"

describe("storage constants and sanitization", () => {
  test("fixed key and default state", () => {
    expect(STORAGE_KEY).toBe("local.sidebar.automation.ui.v1")
    expect(DEFAULT_UI_STATE).toEqual({ collapsed: false })
  })

  test("sanitizeUiState keeps only boolean collapsed", () => {
    expect(sanitizeUiState(null)).toEqual({ collapsed: false })
    expect(sanitizeUiState(undefined)).toEqual({ collapsed: false })
    expect(sanitizeUiState([])).toEqual({ collapsed: false })
    expect(sanitizeUiState("collapsed")).toEqual({ collapsed: false })
    expect(sanitizeUiState(5)).toEqual({ collapsed: false })
    expect(sanitizeUiState({})).toEqual({ collapsed: false })
    expect(sanitizeUiState({ collapsed: "yes" })).toEqual({ collapsed: false })
    expect(sanitizeUiState({ collapsed: true })).toEqual({ collapsed: true })
    expect(sanitizeUiState({ collapsed: false })).toEqual({ collapsed: false })

    const dirty = sanitizeUiState({
      collapsed: true,
      name: "secret task",
      prompt: "secret prompt",
      lastOutput: "secret output",
    })
    expect(dirty).toEqual({ collapsed: true })
    expect(Object.keys(dirty)).toEqual(["collapsed"])
  })

  test("effectiveCollapsed ignores persisted collapsed when collapsible is false", () => {
    expect(effectiveCollapsed(true, true)).toBe(true)
    expect(effectiveCollapsed(false, true)).toBe(false)
    expect(effectiveCollapsed(true, false)).toBe(false)
    expect(effectiveCollapsed(false, false)).toBe(false)
  })
})

describe("createUiStateStore", () => {
  function fakeStorage(initial: Record<string, unknown> = { collapsed: false }) {
    const calls: Array<{ key: string; options: { initial: UiPersistedState } }> = []
    const mutations: Array<Record<string, unknown>> = []
    const handle: Record<string, unknown> = { ...initial }
    const storage = {
      store(key: string, options: { readonly initial: UiPersistedState }) {
        calls.push({ key, options })
        const mutate = (mutation: (draft: UiPersistedState) => void) => {
          const draft = { ...handle } as unknown as UiPersistedState
          mutation(draft)
          for (const existingKey of Object.keys(handle)) delete handle[existingKey]
          Object.assign(handle, draft)
          mutations.push({ ...(draft as unknown as Record<string, unknown>) })
          return Promise.resolve()
        }
        return [handle, mutate] as const
      },
    }
    return { storage, calls, mutations, handle }
  }

  test("uses the fixed key with initial { collapsed: false } and reads/writes only collapsed", () => {
    const fake = fakeStorage()
    const store = createUiStateStore(fake.storage)
    expect(fake.calls).toHaveLength(1)
    expect(fake.calls[0]).toEqual({ key: STORAGE_KEY, options: { initial: { collapsed: false } } })
    expect(store.getCollapsed()).toBe(false)

    store.setCollapsed(true)
    expect(fake.mutations).toHaveLength(1)
    expect(Object.keys(fake.mutations[0])).toEqual(["collapsed"])
    expect(typeof fake.mutations[0].collapsed).toBe("boolean")
    expect(fake.mutations[0]).toEqual({ collapsed: true })
    expect(store.getCollapsed()).toBe(true)

    store.setCollapsed(false)
    expect(store.getCollapsed()).toBe(false)
    expect(fake.mutations[1]).toEqual({ collapsed: false })
    expect(Object.keys(fake.mutations[1])).toEqual(["collapsed"])
  })

  test("strips legacy/extra keys on write and sanitizes malformed reads", () => {
    const fake = fakeStorage({
      collapsed: false,
      name: "secret task",
      prompt: "secret prompt",
      lastOutput: "secret output",
    })
    const store = createUiStateStore(fake.storage)
    store.setCollapsed(true)
    expect(Object.keys(fake.mutations[0])).toEqual(["collapsed"])
    expect(JSON.stringify(fake.mutations[0])).not.toContain("secret")

    fake.handle.collapsed = "yes"
    expect(store.getCollapsed()).toBe(false)
    fake.handle.collapsed = true
    expect(store.getCollapsed()).toBe(true)
  })

  test("works with sync and async mutate implementations", () => {
    let state: UiPersistedState = { collapsed: false }
    const syncStore = createUiStateStore({
      store: () => [
        {
          get collapsed() {
            return state.collapsed
          },
        },
        (mutation) => {
          mutation(state)
        },
      ],
    })
    syncStore.setCollapsed(true)
    expect(syncStore.getCollapsed()).toBe(true)
    expect(Object.keys(state)).toEqual(["collapsed"])
  })
})
