/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { createComponent } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { testRender } from "@opentui/solid"
import type { TestRendererSetup } from "@opentui/core/testing"
import type { Plugin } from "@opencode/plugin/tui"
import type { AutomationInfo } from "../src/types"
import { createAutomationApi } from "../src/api"
import { closeActiveAutomationDialog, openAutomationDialog } from "../src/dialogs/automation-dialog"
import { deferred, makeAutomation } from "./helpers"

const { default: plugin } = await import("../tui")

interface ApiImpl {
  get: (input: { automationID: string }) => Promise<AutomationInfo>
  create: (input: unknown) => Promise<AutomationInfo>
  update: (input: unknown) => Promise<AutomationInfo>
  pause: (input: { automationID: string }) => Promise<AutomationInfo>
  resume: (input: { automationID: string }) => Promise<AutomationInfo>
  run: (input: { automationID: string }) => Promise<AutomationInfo>
  delete: (input: { automationID: string }) => Promise<void>
}

interface FakeEnv {
  listImpl: (input: { directory: string }) => Promise<AutomationInfo[]>
  listCalls: unknown[]
  apiImpl: ApiImpl
  apiCalls: Array<{ method: string; input: unknown }>
  dialogShows: Array<{ render: () => unknown; onClose?: () => void }>
  dialogSets: unknown[]
  dialogClears: number
  toasts: unknown[]
  layers: Array<() => unknown>
  storageCalls: Array<{ key: string; initial: unknown }>
  storageMutations: Array<Record<string, unknown>>
}

function makeContext(
  opts: {
    storageInitial?: Record<string, unknown>
    directory?: string | undefined
    listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]>
  } = {},
) {
  const unusedApi = <T,>(): Promise<T> => Promise.reject(new Error("unused api method"))
  const env: FakeEnv = {
    listImpl: opts.listImpl ?? (async () => []),
    listCalls: [],
    apiImpl: {
      get: unusedApi,
      create: unusedApi,
      update: unusedApi,
      pause: unusedApi,
      resume: unusedApi,
      run: unusedApi,
      delete: unusedApi,
    },
    apiCalls: [],
    dialogShows: [],
    dialogSets: [],
    dialogClears: 0,
    toasts: [],
    layers: [],
    storageCalls: [],
    storageMutations: [],
  }
  const directory = opts.directory === undefined ? "/proj" : opts.directory
  const theme = {
    text: {
      base: "#ffffff",
      muted: "#aaaaaa",
      faint: "#777777",
      feedback: {
        success: { base: "#00ff00" },
        warning: { base: "#ffaa00" },
        error: { base: "#ff0000" },
        info: { base: "#0000ff" },
      },
    },
  }
  const ctx = {
    options: {},
    location: directory === undefined ? undefined : { directory },
    theme,
    themeMode: "dark",
    renderer: { clearSelection: () => {}, requestRender: () => {} },
    data: {
      session: {
        get: (sessionID: string) =>
          sessionID ? { location: directory === undefined ? undefined : { directory } } : undefined,
      },
      location: {
        default: () => ({ directory }),
      },
    },
    storage: {
      store(key: string, options: { readonly initial: Record<string, unknown> }) {
        env.storageCalls.push({ key, initial: options.initial })
        const [state, setState] = createStore<Record<string, unknown>>({
          ...options.initial,
          ...(opts.storageInitial ?? {}),
        })
        const mutate = (mutation: (draft: Record<string, unknown>) => void) => {
          setState(
            produce((draft) => {
              mutation(draft as Record<string, unknown>)
            }),
          )
          env.storageMutations.push({ ...state })
          return Promise.resolve()
        }
        return [state, mutate] as const
      },
      memory() {
        throw new Error("unused")
      },
    },
    ui: {
      slot(claim: { render: (input: { sessionID: string }) => unknown }) {
        slotRender = claim.render
        return () => {}
      },
      dialog: {
        show(render: () => unknown, onClose?: () => void) {
          env.dialogShows.push({ render, onClose })
        },
        set(options: unknown) {
          env.dialogSets.push(options)
        },
        clear() {
          env.dialogClears++
        },
      },
      toast: {
        show(options: unknown) {
          env.toasts.push(options)
        },
      },
    },
    keymap: {
      layer(factory: () => unknown) {
        env.layers.push(factory)
      },
      commands: () => [],
      dispatch: () => {},
    },
    client: {
      experimental: {
        automation: {
          list: (input: { directory: string }) => {
            env.listCalls.push(input)
            return env.listImpl(input)
          },
          get: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "get", input })
            return env.apiImpl.get(input)
          },
          create: (input: unknown) => {
            env.apiCalls.push({ method: "create", input })
            return env.apiImpl.create(input)
          },
          update: (input: unknown) => {
            env.apiCalls.push({ method: "update", input })
            return env.apiImpl.update(input)
          },
          pause: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "pause", input })
            return env.apiImpl.pause(input)
          },
          resume: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "resume", input })
            return env.apiImpl.resume(input)
          },
          run: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "run", input })
            return env.apiImpl.run(input)
          },
          delete: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "delete", input })
            return env.apiImpl.delete(input)
          },
        },
      },
    },
  }
  let slotRender: ((input: { sessionID: string }) => unknown) | undefined
  return {
    ctx: ctx as unknown as Plugin.Context,
    env,
    getSlot: () => {
      if (!slotRender) throw new Error("slot was not claimed")
      return slotRender
    },
  }
}

async function tick(view: TestRendererSetup, times = 3) {
  for (let i = 0; i < times; i++) await Promise.resolve()
  await view.renderOnce()
  await view.flush()
}

function node(view: TestRendererSetup, id: string) {
  const found = view.renderer.root.findDescendantById(id)
  if (!found) throw new Error(`node not found: ${id}`)
  return found
}

async function click(view: TestRendererSetup, id: string) {
  const target = node(view, id)
  const x = target.x + Math.max(0, Math.floor(target.width / 2))
  const y = target.y + Math.max(0, Math.floor(target.height / 2))
  await view.mockMouse.click(x, y)
  await tick(view)
}

async function withSidebar(
  opts: {
    rawOptions?: Record<string, unknown>
    storageInitial?: Record<string, unknown>
    directory?: string | undefined
    sessionID?: string
    width?: number
    height?: number
    listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]>
  },
  check: (view: TestRendererSetup, env: FakeEnv, context: Plugin.Context) => Promise<void>,
) {
  const made = makeContext({
    storageInitial: opts.storageInitial,
    directory: opts.directory,
    listImpl: opts.listImpl,
  })
  Object.assign(made.ctx as unknown as Record<string, unknown>, { options: opts.rawOptions ?? {} })
  const cleanup = plugin.setup!(made.ctx) as () => void
  const render = made.getSlot()
  const view = await testRender(
    () => createComponent(render as (input: { sessionID: string }) => never, { sessionID: opts.sessionID ?? "ses_1" }),
    { width: opts.width ?? 42, height: opts.height ?? 20 },
  )
  try {
    await tick(view)
    await check(view, made.env, made.ctx)
  } finally {
    cleanup()
    view.renderer.destroy()
  }
}

async function renderLatestDialog(env: FakeEnv, index: number, width = 96, height = 44) {
  const entry = env.dialogShows[index]
  if (!entry) throw new Error(`dialog ${index} was not shown`)
  const view = await testRender(() => entry.render() as never, { width, height })
  await tick(view, 4)
  return view
}

function layerBindings(env: FakeEnv): string[] {
  const binds: string[] = []
  for (const factory of env.layers) {
    const layer = factory() as { mode?: string; commands?: Array<{ bind?: string | false }> }
    if (layer.mode !== "modal") continue
    for (const command of layer.commands ?? []) {
      if (typeof command.bind === "string") binds.push(command.bind)
    }
  }
  return binds
}

describe("AutomationSidebar component", () => {
  test("mount issues one list({ directory }) with no polling and renders rows (AC-001, AC-002)", async () => {
    const items = [
      makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" }),
      makeAutomation({
        id: "aut_2",
        name: "A very long automation name that needs truncation",
        sessionID: "ses_other",
        status: "paused",
        nextDueAt: undefined,
      }),
    ]
    await withSidebar({ rawOptions: { autoHide: true }, listImpl: async () => items }, async (view, env) => {
      expect(env.listCalls).toHaveLength(1)
      expect(env.listCalls[0]).toEqual({ directory: "/proj" })
      const frame = view.captureCharFrame()
      expect(frame).toContain("定时任务 (2)")
      expect(frame).toContain("Daily triage")
      expect(frame).toContain("A very long")
      expect(frame).toContain("…")
      expect(frame).toContain("本会话")
      expect(node(view, "automation-sidebar.row.aut_1")).toBeTruthy()
      expect(node(view, "automation-sidebar.row.aut_2")).toBeTruthy()
      // Extra frames with no interaction must not issue more list calls.
      await tick(view, 5)
      expect(env.listCalls).toHaveLength(1)
    })
  })

  test("autoHide true hides an empty list; autoHide false shows header count 0 and create (AC-003)", async () => {
    const hidden = makeContext()
    const cleanupHidden = plugin.setup!(hidden.ctx) as () => void
    const renderHidden = hidden.getSlot() as (input: { sessionID: string }) => never
    const viewHidden = await testRender(() => createComponent(renderHidden, { sessionID: "ses_1" }), {
      width: 40,
      height: 10,
    })
    try {
      hidden.env.listImpl = async () => []
      await tick(viewHidden, 4)
      expect(viewHidden.captureCharFrame().trim()).toBe("")
      expect(viewHidden.renderer.root.findDescendantById("automation-sidebar.title")).toBeFalsy()
      expect(hidden.env.listCalls).toHaveLength(1)
      expect(hidden.env.listCalls[0]).toEqual({ directory: "/proj" })
    } finally {
      cleanupHidden()
      viewHidden.renderer.destroy()
    }

    // autoHide false → header with count 0 and create.
    const shown = makeContext()
    Object.assign(shown.ctx as unknown as Record<string, unknown>, { options: { autoHide: false } })
    shown.env.listImpl = async () => []
    const cleanupShown = plugin.setup!(shown.ctx) as () => void
    const renderShown = shown.getSlot() as (input: { sessionID: string }) => never
    const viewShown = await testRender(() => createComponent(renderShown, { sessionID: "ses_1" }), {
      width: 40,
      height: 10,
    })
    try {
      await tick(viewShown, 4)
      const frame = viewShown.captureCharFrame()
      expect(frame).toContain("定时任务 (0)")
      expect(frame).toContain("＋")
      expect(viewShown.renderer.root.findDescendantById("automation-sidebar.title")).toBeTruthy()
      expect(viewShown.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
      expect(shown.env.listCalls).toHaveLength(1)
    } finally {
      cleanupShown()
      viewShown.renderer.destroy()
    }
  })

  test("rows render, clicking a row opens the detail dialog and clicking create opens the form (AC-001, AC-004)", async () => {
    const made = makeContext()
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { autoHide: true, locale: "zh" } })
    made.env.listImpl = async () => [
      makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" }),
      makeAutomation({ id: "aut_2", name: "其他会话任务", sessionID: "ses_other" }),
    ]
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const view = await testRender(() => createComponent(render, { sessionID: "ses_1" }), { width: 42, height: 20 })
    try {
      await tick(view, 4)
      expect(made.env.listCalls).toHaveLength(1)
      expect(made.env.listCalls[0]).toEqual({ directory: "/proj" })
      const frame = view.captureCharFrame()
      expect(frame).toContain("定时任务 (2)")
      expect(frame).toContain("Daily triage")
      expect(frame).toContain("本会话")
      expect(frame).toContain("其他会话任务")
      expect(node(view, "automation-sidebar.row.aut_1")).toBeTruthy()
      expect(node(view, "automation-sidebar.row.aut_2")).toBeTruthy()
      expect(made.env.listCalls).toHaveLength(1)

      await click(view, "automation-sidebar.row.aut_1")
      expect(made.env.dialogShows).toHaveLength(1)
      expect(typeof made.env.dialogShows[0].render).toBe("function")
      expect(made.env.dialogSets[0]).toEqual({ size: "xlarge" })

      await click(view, "automation-sidebar.create")
      expect(made.env.dialogShows).toHaveLength(2)
      expect(typeof made.env.dialogShows[1].render).toBe("function")
      expect(made.env.dialogSets[1]).toEqual({ size: "xlarge" })
      expect(made.env.dialogClears).toBe(0)
      expect(made.env.listCalls).toHaveLength(1)
    } finally {
      cleanup()
      view.renderer.destroy()
    }
  })

  test("locale en renders the Automations header and disabled state still allows manual refresh recovery (AC-011, AC-016)", async () => {
    const made = makeContext()
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "en", autoHide: true } })
    made.env.listImpl = async () => {
      throw Object.assign(new Error("Automations are disabled"), { _tag: "Automation.DisabledError" })
    }
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const view = await testRender(() => createComponent(render, { sessionID: "ses_1" }), { width: 60, height: 12 })
    try {
      await tick(view, 4)
      expect(made.env.listCalls).toHaveLength(1)
      const disabledFrame = view.captureCharFrame()
      expect(disabledFrame).toContain("Automations (0)")
      expect(disabledFrame).toContain("automations: true")

      // no automatic retry loop
      await tick(view, 4)
      expect(made.env.listCalls).toHaveLength(1)

      made.env.listImpl = async () => [makeAutomation({ id: "aut_9", name: "Recovered task", sessionID: "ses_1" })]
      await click(view, "automation-sidebar.refresh")
      expect(made.env.listCalls).toHaveLength(2)
      const frame = view.captureCharFrame()
      expect(frame).toContain("Automations (1)")
      expect(frame).toContain("Recovered task")
      expect(frame).not.toContain("automations: true")
    } finally {
      cleanup()
      view.renderer.destroy()
    }
  })

  test("chevron toggles collapse via persisted storage without refetching; collapsible false ignores persisted collapsed (AC-016, REQ-010)", async () => {
    const made = makeContext()
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { autoHide: true, collapsible: true } })
    made.env.listImpl = async () => [makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })]
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const view = await testRender(() => createComponent(render, { sessionID: "ses_1" }), { width: 42, height: 12 })
    try {
      await tick(view, 4)
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
      expect(made.env.storageCalls[0]).toEqual({ key: "local.sidebar.automation.ui.v1", initial: { collapsed: false } })
      await click(view, "automation-sidebar.toggle")
      expect(made.env.listCalls).toHaveLength(1)
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeFalsy()
      expect(made.env.storageMutations[0]).toEqual({ collapsed: true })
      expect(Object.keys(made.env.storageMutations[0])).toEqual(["collapsed"])
      await click(view, "automation-sidebar.toggle")
      expect(made.env.listCalls).toHaveLength(1)
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
      expect(made.env.storageMutations[1]).toEqual({ collapsed: false })
    } finally {
      cleanup()
      view.renderer.destroy()
    }

    // collapsible:false + persisted collapsed true → stays expanded, no chevron
    const made2 = makeContext({ storageInitial: { collapsed: true } })
    Object.assign(made2.ctx as unknown as Record<string, unknown>, {
      options: { autoHide: true, collapsible: false },
    })
    made2.env.listImpl = async () => [makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })]
    const cleanup2 = plugin.setup!(made2.ctx) as () => void
    const render2 = made2.getSlot() as (input: { sessionID: string }) => never
    const view2 = await testRender(() => createComponent(render2, { sessionID: "ses_1" }), { width: 42, height: 12 })
    try {
      await tick(view2, 4)
      expect(view2.renderer.root.findDescendantById("automation-sidebar.toggle")).toBeFalsy()
      expect(view2.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
    } finally {
      cleanup2()
      view2.renderer.destroy()
    }
  })
})

describe("Automation dialog views (headless render)", () => {
  test("detail dialog renders fields and drives busy/success/error/delete flows (AC-004..AC-008)", async () => {
    const activeItem = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })
    const pausedItem = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1", status: "paused" })
    const made = makeContext({ listImpl: async () => [activeItem] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })

    const pausePending = deferred<AutomationInfo>()
    const deletePending = deferred<void>()
    made.env.apiImpl.pause = () => pausePending.promise
    made.env.apiImpl.run = () =>
      Promise.reject(Object.assign(new Error("not a timer"), { _tag: "Automation.InvalidError" }))
    made.env.apiImpl.delete = () => deletePending.promise

    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      dialog = await renderLatestDialog(made.env, 0)

      const initialFrame = dialog.captureCharFrame()
      expect(initialFrame).toContain("任务详情")
      expect(initialFrame).toContain("Daily triage")
      expect(initialFrame).toContain("every: 1 hour")
      expect(initialFrame).toContain("prompt: Check things")
      expect(initialFrame).toContain("暂停")
      expect(initialFrame).toContain("恢复")
      expect(initialFrame).toContain("立即运行")
      expect(initialFrame).toContain("编辑")
      expect(initialFrame).toContain("删除")
      expect(initialFrame).toContain("查看完整输出")
      expect(initialFrame).toContain("本会话")
      expect(layerBindings(made.env)).toContain("escape")

      // lastOutput preview is truncated; explicit toggle reveals the full output.
      expect(initialFrame).not.toContain("line three")
      await click(dialog, "automation-detail.toggle-output")
      expect(dialog.captureCharFrame()).toContain("line three")
      expect(dialog.captureCharFrame()).toContain("收起输出")
      await click(dialog, "automation-detail.toggle-output")
      expect(dialog.captureCharFrame()).not.toContain("line three")

      await click(dialog, "automation-detail.pause")
      expect(made.env.apiCalls.filter((c) => c.method === "pause")).toHaveLength(1)
      expect(made.env.apiCalls.find((c) => c.method === "pause")?.input).toEqual({ automationID: "aut_1" })
      await tick(dialog, 2)
      expect(dialog.captureCharFrame()).toContain("⟳ 执行中…")

      pausePending.resolve(pausedItem)
      await tick(dialog, 6)
      expect(made.env.listCalls).toHaveLength(2)
      expect(made.env.dialogClears).toBe(0)
      const pausedFrame = dialog.captureCharFrame()
      expect(pausedFrame).toContain("已暂停")
      expect(pausedFrame).not.toContain("执行中…")

      // run on a paused item is clickable; server rejection becomes an error toast and keeps the dialog open.
      await click(dialog, "automation-detail.run")
      expect(made.env.apiCalls.filter((c) => c.method === "run")).toHaveLength(1)
      await tick(dialog, 2)
      expect(made.env.toasts).toEqual([{ title: "操作失败", message: "not a timer", variant: "error" }])
      expect(made.env.dialogClears).toBe(0)
      const afterError = dialog.captureCharFrame()
      expect(afterError).toContain("任务详情")
      expect(afterError).not.toContain("执行中…")

      // delete: cancel returns to detail with zero API call; confirm deletes once, refreshes and closes.
      await click(dialog, "automation-detail.delete")
      const confirmFrame = dialog.captureCharFrame()
      expect(confirmFrame).toContain("确认删除")
      expect(confirmFrame).toContain("Daily triage")
      await click(dialog, "automation-confirm.cancel")
      expect(dialog.captureCharFrame()).toContain("任务详情")
      expect(made.env.apiCalls.filter((c) => c.method === "delete")).toHaveLength(0)

      await click(dialog, "automation-detail.delete")
      await click(dialog, "automation-confirm.confirm")
      expect(made.env.apiCalls.filter((c) => c.method === "delete")).toHaveLength(1)
      expect(made.env.apiCalls.find((c) => c.method === "delete")?.input).toEqual({ automationID: "aut_1" })
      deletePending.resolve(undefined)
      await tick(dialog, 6)
      expect(made.env.dialogClears).toBe(1)
      expect(made.env.listCalls).toHaveLength(3)
    } finally {
      cleanup()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("create form lists allowed options, shows restriction note, blocks invalid submit and cancel closes (AC-009, AC-013)", async () => {
    const made = makeContext({ listImpl: async () => [makeAutomation({ id: "aut_1" })] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.create")
      dialog = await renderLatestDialog(made.env, 0)

      const frame = dialog.captureCharFrame()
      expect(frame).toContain("新建定时任务")
      expect(frame).toContain("every")
      expect(frame).toContain("cron")
      expect(frame).toContain("prompt")
      expect(frame).toContain("shell")
      expect(frame).toContain("event 事件触发不支持通过 HTTP/TUI")
      expect(dialog.renderer.root.findDescendantById("automation-form.trigger-event")).toBeFalsy()
      for (const id of [
        "automation-form.name",
        "automation-form.trigger-at",
        "automation-form.trigger-every",
        "automation-form.trigger-cron",
        "automation-form.trigger-value",
        "automation-form.tz",
        "automation-form.action-prompt",
        "automation-form.action-shell",
        "automation-form.prompt",
        "automation-form.expires",
        "automation-form.timeout",
        "automation-form.cancel",
        "automation-form.save",
      ]) {
        expect(dialog.renderer.root.findDescendantById(id)).toBeTruthy()
      }
      // create mode has no clear-expiry toggle even though existing is undefined
      expect(dialog.renderer.root.findDescendantById("automation-form.clear-expires")).toBeFalsy()

      const binds = layerBindings(made.env)
      expect(binds).toContain("escape")
      expect(binds).toContain("tab")
      expect(binds).toContain("shift+tab")
      expect(binds).toContain("return")
      expect(binds).toContain("ctrl+return")

      await click(dialog, "automation-form.save")
      await tick(dialog, 2)
      const invalidFrame = dialog.captureCharFrame()
      expect(invalidFrame).toContain("名称不能为空")
      expect(invalidFrame).toContain("every 间隔不能为空")
      expect(made.env.apiCalls.filter((c) => c.method === "create")).toHaveLength(0)
      expect(made.env.listCalls).toHaveLength(1)
      expect(made.env.dialogClears).toBe(0)

      await click(dialog, "automation-form.cancel")
      await tick(dialog, 2)
      expect(made.env.dialogClears).toBe(1)
      expect(made.env.apiCalls.filter((c) => c.method === "create")).toHaveLength(0)
    } finally {
      cleanup()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("edit cancel returns to detail, and unchanged save is a no-op close (AC-008, AC-010)", async () => {
    const item = makeAutomation({
      id: "aut_1",
      name: "Daily triage",
      sessionID: "ses_1",
      expires: 1_800_000_000_000,
    })
    const made = makeContext({ listImpl: async () => [item] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    made.env.apiImpl.update = () => Promise.resolve(item)
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      dialog = await renderLatestDialog(made.env, 0)

      await click(dialog, "automation-detail.edit")
      expect(dialog.captureCharFrame()).toContain("编辑定时任务")
      expect(dialog.renderer.root.findDescendantById("automation-form.clear-expires")).toBeTruthy()

      await click(dialog, "automation-form.cancel")
      await tick(dialog, 2)
      expect(dialog.captureCharFrame()).toContain("任务详情")
      expect(made.env.dialogClears).toBe(0)
      expect(made.env.apiCalls.filter((c) => c.method === "update")).toHaveLength(0)

      await click(dialog, "automation-detail.edit")
      expect(dialog.captureCharFrame()).toContain("编辑定时任务")
      await click(dialog, "automation-form.save")
      await tick(dialog, 4)
      expect(made.env.apiCalls.filter((c) => c.method === "update")).toHaveLength(0)
      expect(made.env.listCalls).toHaveLength(1)
      expect(made.env.dialogClears).toBe(1)
    } finally {
      cleanup()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })
})

describe("create form round trip (headless input)", () => {
  test("typing fields and saving calls create with expected payload, refreshes and closes (AC-010)", async () => {
    const created = makeAutomation({ id: "aut_new", name: "My task" })
    const made = makeContext({ listImpl: async () => [] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: false } })
    made.env.apiImpl.create = () => Promise.resolve(created)
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.create")
      dialog = await renderLatestDialog(made.env, 0)

      await click(dialog, "automation-form.name")
      await dialog.mockInput.typeText("My task")
      await tick(dialog, 2)
      expect(dialog.captureCharFrame()).toContain("My task")

      await click(dialog, "automation-form.trigger-value")
      await dialog.mockInput.typeText("1 hour")
      await tick(dialog, 2)
      expect(dialog.captureCharFrame()).toContain("1 hour")

      await click(dialog, "automation-form.prompt")
      await dialog.mockInput.typeText("Run checks")
      await tick(dialog, 2)
      expect(dialog.captureCharFrame()).toContain("Run checks")

      await click(dialog, "automation-form.save")
      await tick(dialog, 6)
      const createCalls = made.env.apiCalls.filter((c) => c.method === "create")
      expect(createCalls).toHaveLength(1)
      expect(createCalls[0].input).toEqual({
        directory: "/proj",
        sessionID: "ses_1",
        name: "My task",
        trigger: { type: "every", every: "1 hour" },
        action: { type: "prompt", prompt: "Run checks" },
      })
      expect(made.env.listCalls).toHaveLength(2)
      expect(made.env.dialogClears).toBe(1)
    } finally {
      cleanup()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })
})

describe("dialog handle ownership", () => {
  test("stale close never clears a newer dialog, close is idempotent, host onClose cleanup does not clear", () => {
    const made = makeContext()
    const api = createAutomationApi(made.ctx.client)
    const runner = { run: async () => ({ ok: false }), isLocked: () => false }
    const deps = {
      ctx: made.ctx,
      locale: "zh" as const,
      directory: "/proj",
      currentSessionID: "ses_1",
      api,
      runner,
      refreshList: async () => {},
    }
    const h1 = openAutomationDialog(deps, { type: "create" })
    expect(made.env.dialogShows).toHaveLength(1)
    expect(made.env.dialogSets).toEqual([{ size: "xlarge" }])
    expect(h1.isClosed()).toBe(false)

    const h2 = openAutomationDialog(deps, { type: "create" })
    expect(h1.isClosed()).toBe(true)
    expect(h2.isClosed()).toBe(false)
    expect(made.env.dialogShows).toHaveLength(2)
    expect(made.env.dialogSets).toEqual([{ size: "xlarge" }, { size: "xlarge" }])

    // A stale handle closing later must not clear the dialog opened after it.
    h1.close()
    expect(made.env.dialogClears).toBe(0)

    h2.close()
    expect(made.env.dialogClears).toBe(1)
    h2.close()
    expect(made.env.dialogClears).toBe(1)

    // Host-initiated close (Esc/backdrop) runs teardown without clear(); later close() is a no-op.
    const h3 = openAutomationDialog(deps, { type: "create" })
    made.env.dialogShows[2].onClose?.()
    expect(h3.isClosed()).toBe(true)
    expect(made.env.dialogClears).toBe(1)
    h3.close()
    expect(made.env.dialogClears).toBe(1)

    // Plugin unload closes the currently owned dialog through the plugin API.
    const h4 = openAutomationDialog(deps, { type: "create" })
    closeActiveAutomationDialog()
    expect(h4.isClosed()).toBe(true)
    expect(made.env.dialogClears).toBe(2)
    closeActiveAutomationDialog()
    expect(made.env.dialogClears).toBe(2)
  })
})

