import { describe, expect, test } from "bun:test"
import { createRefreshController, shouldCommitResponse, type RefreshState } from "../src/refresh"
import type { AutomationInfo } from "../src/types"
import { deferred, flushMicrotasks, makeAutomation } from "./helpers"

describe("shouldCommitResponse", () => {
  test("rejects superseded responses and anything after dispose", () => {
    expect(shouldCommitResponse({ responseSeq: 1, latestSeq: 2, disposed: false })).toBe(false)
    expect(shouldCommitResponse({ responseSeq: 2, latestSeq: 2, disposed: false })).toBe(true)
    expect(shouldCommitResponse({ responseSeq: 2, latestSeq: 2, disposed: true })).toBe(false)
    expect(shouldCommitResponse({ responseSeq: 1, latestSeq: 1, disposed: true })).toBe(false)
  })
})

describe("createRefreshController", () => {
  test("mount refresh lists the exact directory once and commits ready state before resolving", async () => {
    const item = makeAutomation()
    const inputs: unknown[] = []
    const states: RefreshState<AutomationInfo>[] = []
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: async (input) => {
        inputs.push(input)
        return [item]
      },
    })
    expect(controller.getState()).toEqual({ status: "idle", items: [] })
    const unsubscribe = controller.subscribe((s) => states.push(s))

    const pending = controller.refresh("mount")
    expect(controller.getState().status).toBe("loading")
    await pending
    expect(controller.getState()).toEqual({ status: "ready", items: [item] })
    expect(states.map((s) => s.status)).toEqual(["loading", "ready"])
    expect(inputs).toEqual([{ directory: "/proj" }])
    expect(Object.keys(inputs[0] as object)).toEqual(["directory"])
    unsubscribe()
    controller.dispose()
  })

  test("manual and header refreshes each issue one fresh list and update state (AC-016)", async () => {
    let revision = 0
    let calls = 0
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: async () => {
        calls++
        revision++
        return [makeAutomation({ id: `auto_${revision}` })]
      },
    })
    await controller.refresh("mount")
    expect(calls).toBe(1)
    await controller.refresh("manual")
    expect(calls).toBe(2)
    expect(controller.getState().items[0].id).toBe("auto_2")
    await controller.refresh("header")
    expect(calls).toBe(3)
    expect(controller.getState().items[0].id).toBe("auto_3")
    controller.dispose()
  })

  test("no timers are scheduled (AC-002)", async () => {
    const originalSetInterval = globalThis.setInterval
    const originalSetTimeout = globalThis.setTimeout
    let timerCalls = 0
    // Counting stubs; they never fire and are restored in finally.
    globalThis.setInterval = ((..._args: unknown[]) => {
      timerCalls++
      return 0
    }) as unknown as typeof setInterval
    globalThis.setTimeout = ((..._args: unknown[]) => {
      timerCalls++
      return 0
    }) as unknown as typeof setTimeout
    try {
      let calls = 0
      const controller = createRefreshController({
        getDirectory: () => "/proj",
        fetchList: async () => {
          calls++
          return [makeAutomation()]
        },
      })
      await controller.refresh("mount")
      await controller.refresh("manual")
      await controller.refresh("mutation")
      await flushMicrotasks()
      expect(timerCalls).toBe(0)
      expect(calls).toBe(3)
      controller.dispose()
    } finally {
      globalThis.setInterval = originalSetInterval
      globalThis.setTimeout = originalSetTimeout
    }
  })

  test("merges concurrent triggers into at most one trailing refresh (AC-012)", async () => {
    const first = deferred<AutomationInfo[]>()
    const second = deferred<AutomationInfo[]>()
    const results = [first, second]
    let calls = 0
    let active = 0
    let maxActive = 0
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: () => {
        const current = results[calls]
        calls++
        active++
        maxActive = Math.max(maxActive, active)
        return current.promise.finally(() => {
          active--
        })
      },
    })

    const p1 = controller.refresh("mount")
    const p2 = controller.refresh("manual")
    const p3 = controller.refresh("header")
    expect(calls).toBe(1)
    expect(maxActive).toBe(1)

    const itemA = makeAutomation({ id: "A" })
    first.resolve([itemA])
    await flushMicrotasks()
    expect(calls).toBe(2)
    expect(maxActive).toBe(1)

    const itemB = makeAutomation({ id: "B" })
    second.resolve([itemB])
    await Promise.all([p1, p2, p3])
    expect(calls).toBe(2)
    expect(maxActive).toBe(1)
    expect(controller.getState().status).toBe("ready")
    expect(controller.getState().items).toEqual([itemB])
    controller.dispose()
  })

  test("a trigger arriving during the trailing refresh schedules one more trailing round", async () => {
    const defs = [deferred<AutomationInfo[]>(), deferred<AutomationInfo[]>(), deferred<AutomationInfo[]>()]
    let calls = 0
    let active = 0
    let maxActive = 0
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: () => {
        const current = defs[calls]
        calls++
        active++
        maxActive = Math.max(maxActive, active)
        return current.promise.finally(() => {
          active--
        })
      },
    })
    const p1 = controller.refresh("mount")
    const p2 = controller.refresh("manual")
    defs[0].resolve([makeAutomation({ id: "A" })])
    await flushMicrotasks()
    expect(calls).toBe(2)
    const p3 = controller.refresh("header")
    defs[1].resolve([makeAutomation({ id: "B" })])
    await flushMicrotasks()
    expect(calls).toBe(3)
    const third = makeAutomation({ id: "C" })
    defs[2].resolve([third])
    await Promise.all([p1, p2, p3])
    expect(calls).toBe(3)
    expect(maxActive).toBe(1)
    expect(controller.getState().items).toEqual([third])
    controller.dispose()
  })

  test("rejected fetch never rejects refresh() and preserves previous items on error", async () => {
    let fail = false
    const item = makeAutomation()
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: async () => {
        if (fail) throw new Error("boom")
        return [item]
      },
    })
    await controller.refresh("mount")
    fail = true
    await controller.refresh("manual")
    expect(controller.getState().status).toBe("error")
    expect(controller.getState().errorKind).toBe("unknown")
    expect(controller.getState().errorMessage).toBe("boom")
    expect(controller.getState().items).toEqual([item])
    controller.dispose()
  })

  test("dispose prevents late responses, writes, notifications and trailing fetches (AC-012)", async () => {
    const pending = deferred<AutomationInfo[]>()
    let calls = 0
    const states: RefreshState<AutomationInfo>[] = []
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: () => {
        calls++
        return pending.promise
      },
    })
    controller.subscribe((s) => states.push(s))
    const inFlightPromise = controller.refresh("mount")
    const queued = controller.refresh("manual")
    expect(calls).toBe(1)
    const beforeDispose = states.length

    controller.dispose()
    // Pending callers resolve immediately instead of hanging on a stalled fetch.
    await Promise.all([inFlightPromise, queued])

    pending.resolve([makeAutomation()])
    await flushMicrotasks()
    expect(calls).toBe(1)
    expect(states.length).toBe(beforeDispose)
    expect(controller.getState().status).toBe("loading")
    expect(controller.getState().items).toEqual([])

    await controller.refresh("manual")
    expect(calls).toBe(1)
  })

  test("rejected late response after dispose is ignored", async () => {
    const pending = deferred<AutomationInfo[]>()
    let calls = 0
    const states: RefreshState<AutomationInfo>[] = []
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: () => {
        calls++
        return pending.promise
      },
    })
    controller.subscribe((s) => states.push(s))
    const p = controller.refresh("mount")
    controller.dispose()
    await p
    const before = states.length
    pending.reject(new Error("late failure"))
    await flushMicrotasks()
    expect(states.length).toBe(before)
    expect(controller.getState().status).toBe("loading")
    expect(calls).toBe(1)
  })

  test("unsubscribe stops notifications and a throwing listener does not break the controller", async () => {
    const controller = createRefreshController({
      getDirectory: () => "/proj",
      fetchList: async () => [makeAutomation()],
    })
    const seen: string[] = []
    controller.subscribe(() => {
      throw new Error("listener exploded")
    })
    const unsubscribe = controller.subscribe((s) => seen.push(s.status))
    await controller.refresh("mount")
    expect(controller.getState().status).toBe("ready")
    expect(seen).toEqual(["loading", "ready"])
    unsubscribe()
    await controller.refresh("manual")
    expect(seen).toEqual(["loading", "ready"])
    controller.dispose()
  })
  test("reads the directory dynamically on every refresh", async () => {
    let directory = "/proj-a"
    const inputs: unknown[] = []
    const controller = createRefreshController({
      getDirectory: () => directory,
      fetchList: async (input) => {
        inputs.push(input)
        return [makeAutomation({ id: `from_${input.directory}` })]
      },
    })
    await controller.refresh("mount")
    expect(inputs[0]).toEqual({ directory: "/proj-a" })
    expect(controller.getState().items[0].id).toBe("from_/proj-a")

    directory = "/proj-b"
    await controller.refresh("directory")
    expect(inputs[1]).toEqual({ directory: "/proj-b" })
    expect(controller.getState().items[0].id).toBe("from_/proj-b")
    controller.dispose()
  })

  test("refresh with an empty directory performs no fetch", async () => {
    let calls = 0
    let directory = ""
    const controller = createRefreshController({
      getDirectory: () => directory,
      fetchList: async () => {
        calls++
        return [makeAutomation()]
      },
    })
    await controller.refresh("mount")
    expect(calls).toBe(0)
    expect(controller.getState()).toEqual({ status: "idle", items: [] })
    await controller.refresh("manual")
    expect(calls).toBe(0)
    directory = "/proj"
    await controller.refresh("directory")
    expect(calls).toBe(1)
    controller.dispose()
  })

  test("reset clears stale items, discards the in-flight old-directory response and lets the new directory fetch immediately", async () => {
    let directory = "/proj-a"
    const first = deferred<AutomationInfo[]>()
    const second = deferred<AutomationInfo[]>()
    let calls = 0
    const inputs: unknown[] = []
    const controller = createRefreshController({
      getDirectory: () => directory,
      fetchList: (input) => {
        inputs.push(input)
        const current = calls === 0 ? first : second
        calls++
        return current.promise
      },
    })
    const oldStates: RefreshState<AutomationInfo>[] = []
    const unsubscribeOld = controller.subscribe((state) => oldStates.push(state))

    const oldRefresh = controller.refresh("mount")
    expect(inputs).toEqual([{ directory: "/proj-a" }])
    expect(controller.getState().status).toBe("loading")

    directory = "/proj-b"
    controller.reset()
    expect(controller.getState()).toEqual({ status: "idle", items: [] })
    await oldRefresh // reset resolves pending waiters instead of hanging on the stale fetch

    const newRefresh = controller.refresh("directory")
    expect(inputs).toEqual([{ directory: "/proj-a" }, { directory: "/proj-b" }])
    expect(calls).toBe(2)

    // Late old-directory response must not overwrite the new loading wave.
    first.resolve([makeAutomation({ id: "stale_a" })])
    await flushMicrotasks()
    expect(controller.getState().items).toEqual([])
    expect(controller.getState().status).toBe("loading")

    second.resolve([makeAutomation({ id: "fresh_b" })])
    await newRefresh
    expect(controller.getState().status).toBe("ready")
    expect(controller.getState().items.map((item) => item.id)).toEqual(["fresh_b"])
    expect(oldStates.some((state) => state.items.some((item) => item.id === "stale_a"))).toBe(false)
    unsubscribeOld()
    controller.dispose()
  })

  test("reset followed by an empty directory emits no trailing fetch when the old request settles", async () => {
    const pending = deferred<AutomationInfo[]>()
    let directory = "/proj-a"
    let calls = 0
    const controller = createRefreshController({
      getDirectory: () => directory,
      fetchList: () => {
        calls++
        return pending.promise
      },
    })
    const first = controller.refresh("mount")
    directory = ""
    controller.reset()
    await first
    expect(calls).toBe(1)
    pending.resolve([makeAutomation({ id: "stale_a" })])
    await flushMicrotasks()
    expect(calls).toBe(1)
    expect(controller.getState()).toEqual({ status: "idle", items: [] })
    controller.dispose()
  })

})
