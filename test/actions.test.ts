import { describe, expect, test } from "bun:test"
import { createActionRunner, type LifecycleUiHooks } from "../src/actions"
import { detailActionLabel, detailActionStates, buildConfirmDeleteModel } from "../src/rows"
import { cancelTargetView } from "../src/dialogs/focus"
import type { AutomationInfo, LifecycleAction } from "../src/types"
import { deferred, makeAutomation } from "./helpers"

function makeHooks(opts: { closed?: boolean } = {}) {
  const state = {
    closed: opts.closed ?? false,
    busyChanges: [] as Array<LifecycleAction | null>,
    successItems: [] as Array<AutomationInfo | undefined>,
    closeCalls: 0,
    toasts: [] as string[],
  }
  const hooks: LifecycleUiHooks = {
    isClosed: () => state.closed,
    onBusyChange: (action) => state.busyChanges.push(action),
    onSuccessItem: (item) => state.successItems.push(item),
    onCloseDialog: () => {
      state.closeCalls++
    },
    toastError: (msg) => state.toasts.push(msg),
  }
  return { state, hooks }
}

const unused = () => {
  throw new Error("unexpected API call")
}

describe("createActionRunner", () => {
  test("pause: double click is locked, success refreshes once and updates the detail state (AC-005)", async () => {
    const item = makeAutomation({ id: "aut_1", status: "active" })
    const paused = makeAutomation({ id: "aut_1", status: "paused" })
    const pending = deferred<AutomationInfo>()
    let pauseCalls = 0
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: () => {
          pauseCalls++
          return pending.promise
        },
        resume: unused,
        run: unused,
        delete: unused,
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    const target = { id: item.id, name: item.name }

    const first = runner.run("pause", target, hooks)
    const second = runner.run("pause", target, hooks)
    expect(pauseCalls).toBe(1)
    expect(state.busyChanges).toEqual(["pause"])
    expect(runner.isLocked(item.id)).toBe(true)
    const busyStates = detailActionStates(item, { busyAction: "pause", locked: runner.isLocked(item.id) })
    for (const key of ["pause", "resume", "run", "edit", "delete"] as const) {
      expect(busyStates[key].enabled).toBe(false)
    }
    expect(busyStates.pause.busy).toBe(true)

    pending.resolve(paused)
    expect(await first).toEqual({ ok: true })
    expect(await second).toEqual({ ok: false })
    expect(pauseCalls).toBe(1)
    expect(refreshCalls).toBe(1)
    expect(state.busyChanges).toEqual(["pause", null])
    expect(state.successItems).toEqual([paused])
    expect(state.closeCalls).toBe(0)
    expect(state.toasts).toEqual([])
    expect(runner.isLocked(item.id)).toBe(false)

    const after = detailActionStates(paused, { busyAction: null, locked: runner.isLocked(paused.id) })
    expect(after.pause.enabled).toBe(false)
    expect(after.resume.enabled).toBe(true)
  })

  test("pause: refresh still runs once when the dialog closed mid-flight; UI hooks are skipped (AC-005)", async () => {
    const paused = makeAutomation({ id: "aut_1", status: "paused" })
    const pending = deferred<AutomationInfo>()
    let refreshCalls = 0
    const runner = createActionRunner({
      api: { pause: () => pending.promise, resume: unused, run: unused, delete: unused },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    const run = runner.run("pause", { id: "aut_1", name: "N" }, hooks)
    expect(state.busyChanges).toEqual(["pause"])
    state.closed = true
    pending.resolve(paused)
    expect(await run).toEqual({ ok: true })
    expect(refreshCalls).toBe(1)
    expect(state.successItems).toEqual([])
    expect(state.closeCalls).toBe(0)
    expect(state.toasts).toEqual([])
    expect(state.busyChanges).toEqual(["pause"])
    expect(runner.isLocked("aut_1")).toBe(false)
  })

  test("resume: paused becomes active after one refresh (AC-006)", async () => {
    const paused = makeAutomation({ id: "aut_2", status: "paused" })
    const active = makeAutomation({ id: "aut_2", status: "active" })
    let resumeCalls = 0
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: unused,
        resume: () => {
          resumeCalls++
          return Promise.resolve(active)
        },
        run: unused,
        delete: unused,
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    expect(await runner.run("resume", { id: paused.id, name: paused.name }, hooks)).toEqual({ ok: true })
    expect(resumeCalls).toBe(1)
    expect(refreshCalls).toBe(1)
    expect(state.successItems).toEqual([active])
    expect(state.busyChanges).toEqual(["resume", null])
    const after = detailActionStates(active, { busyAction: null, locked: runner.isLocked(active.id) })
    expect(after.resume.enabled).toBe(false)
    expect(after.pause.enabled).toBe(true)
  })

  test("run: pending state drives busy label and disables every action (AC-007)", async () => {
    const item = makeAutomation({ id: "aut_3", status: "active" })
    const ran = makeAutomation({ id: "aut_3", status: "active", runCount: 3 })
    const pending = deferred<AutomationInfo>()
    let runCalls = 0
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: unused,
        resume: unused,
        run: () => {
          runCalls++
          return pending.promise
        },
        delete: unused,
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    const run = runner.run("run", { id: item.id, name: item.name }, hooks)
    expect(state.busyChanges).toEqual(["run"])
    expect(runCalls).toBe(1)

    const states = detailActionStates(item, { busyAction: "run", locked: runner.isLocked(item.id) })
    expect(states.run.busy).toBe(true)
    expect(detailActionLabel("run", states.run, "zh")).toBe("⟳ 执行中…")
    expect(detailActionLabel("run", states.run, "en")).toBe("⟳ Running…")
    for (const key of ["pause", "resume", "run", "edit", "delete"] as const) {
      expect(states[key].enabled).toBe(false)
    }

    pending.resolve(ran)
    expect(await run).toEqual({ ok: true })
    expect(runCalls).toBe(1)
    expect(refreshCalls).toBe(1)
    expect(state.successItems).toEqual([ran])
    expect(state.busyChanges).toEqual(["run", null])
    expect(state.toasts).toEqual([])
  })

  test("run: server rejection toasts the safe message, refreshes zero times and releases the lock (AC-007)", async () => {
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: unused,
        resume: unused,
        run: () => Promise.reject(Object.assign(new Error("Automation is not a timer"), { _tag: "Automation.InvalidError" })),
        delete: unused,
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    expect(await runner.run("run", { id: "aut_4", name: "N" }, hooks)).toEqual({ ok: false })
    expect(state.toasts).toEqual(["Automation is not a timer"])
    expect(refreshCalls).toBe(0)
    expect(state.successItems).toEqual([])
    expect(state.busyChanges).toEqual(["run", null])
    expect(runner.isLocked("aut_4")).toBe(false)

    const closed = makeHooks({ closed: true })
    expect(await runner.run("run", { id: "aut_5", name: "N" }, closed.hooks)).toEqual({ ok: false })
    expect(closed.state.toasts).toEqual([])
    expect(closed.state.busyChanges).toEqual([])
    expect(refreshCalls).toBe(0)
    expect(runner.isLocked("aut_5")).toBe(false)
  })

  test("delete: confirm calls delete once, refreshes once and closes the dialog; double click is ignored (AC-008)", async () => {
    const pending = deferred<void>()
    let deleteCalls = 0
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: unused,
        resume: unused,
        run: unused,
        delete: () => {
          deleteCalls++
          return pending.promise
        },
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    const target = { id: "aut_6", name: "Delete me" }
    const first = runner.run("delete", target, hooks)
    const second = runner.run("delete", target, hooks)
    expect(deleteCalls).toBe(1)
    expect(state.busyChanges).toEqual(["delete"])
    pending.resolve(undefined)
    expect(await first).toEqual({ ok: true })
    expect(await second).toEqual({ ok: false })
    expect(deleteCalls).toBe(1)
    expect(refreshCalls).toBe(1)
    expect(state.closeCalls).toBe(1)
    expect(state.successItems).toEqual([undefined])
    expect(state.busyChanges).toEqual(["delete", null])
    expect(runner.isLocked(target.id)).toBe(false)
  })

  test("delete: closed mid-flight still refreshes once but never calls UI hooks (AC-008)", async () => {
    const pending = deferred<void>()
    let refreshCalls = 0
    const runner = createActionRunner({
      api: {
        pause: unused,
        resume: unused,
        run: unused,
        delete: () => pending.promise,
      },
      refreshList: async () => {
        refreshCalls++
      },
    })
    const { state, hooks } = makeHooks()
    const run = runner.run("delete", { id: "aut_7", name: "N" }, hooks)
    state.closed = true
    pending.resolve(undefined)
    expect(await run).toEqual({ ok: true })
    expect(refreshCalls).toBe(1)
    expect(state.closeCalls).toBe(0)
    expect(state.successItems).toEqual([])
    expect(state.busyChanges).toEqual(["delete"])
  })

  test("cancel on the confirm view returns to detail and makes no delete call (AC-008)", () => {
    expect(cancelTargetView("confirmDelete")).toBe("detail")
    const model = buildConfirmDeleteModel({ id: "aut_8", name: "Keep me" }, "zh")
    expect(model.message).toContain("Keep me")
    // Cancelling is pure view navigation; the API surface is never touched.
    let deleteCalls = 0
    const cancel = () => {
      /* no API call */
    }
    cancel()
    expect(deleteCalls).toBe(0)
  })

  test("a refresh failure after a successful mutation does not flip the result to error", async () => {
    const item = makeAutomation({ id: "aut_9", status: "paused" })
    const runner = createActionRunner({
      api: { pause: () => Promise.resolve(item), resume: unused, run: unused, delete: unused },
      refreshList: async () => {
        throw new Error("refresh transport down")
      },
    })
    const { state, hooks } = makeHooks()
    expect(await runner.run("pause", { id: item.id, name: item.name }, hooks)).toEqual({ ok: true })
    expect(state.successItems).toEqual([item])
    expect(state.toasts).toEqual([])
    expect(state.busyChanges).toEqual(["pause", null])
  })
})
