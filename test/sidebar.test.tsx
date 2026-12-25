/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { createComponent, createSignal, getOwner, onCleanup } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { testRender } from "@opentui/solid"
import type { TestRendererSetup } from "@opentui/core/testing"
import type { Plugin } from "@opencode/plugin/tui"
import type { AutomationInfo } from "../src/types"
import { createAutomationApi } from "../src/api"
import { closeActiveAutomationDialog, openAutomationDialog } from "../src/dialogs/automation-dialog"
import { deferred, makeAutomation } from "./helpers"
import { parseOptions } from "../src/options"
import { AutomationSidebar } from "../src/components/sidebar"
import { createSettingsController, type SettingsController } from "../src/settings-controller"
import { SPINNER_FRAMES } from "../src/components/refresh-spinner"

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

interface LayerEntry {
  factory: () => unknown
  disposed: boolean
  dispose: () => void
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
  layers: LayerEntry[]
  storageCalls: Array<{ key: string; initial: unknown }>
  storageMutations: Array<Record<string, unknown>>
  persisted: Map<string, Record<string, unknown>>
}

function makeContext(
  opts: {
    storageInitial?: Record<string, unknown>
    directory?: string | undefined
    listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]>
    /** Per-session directory resolution (simulates reactive session/directory changes). */
    sessionDirectory?: (sessionID: string) => string | undefined
    fallbackDirectory?: string | undefined
    /** Host behaviour switches for keymap owner/disposer simulation. */
    autoDisposeLayers?: boolean
    returnLayerDisposer?: boolean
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
    persisted: new Map(),
  }
  const directory = opts.sessionDirectory
    ? "fallbackDirectory" in opts
      ? opts.fallbackDirectory
      : undefined
    : opts.directory === undefined
      ? "/proj"
      : opts.directory
  const resolveSessionDirectory = (sessionID: string): string | undefined => {
    if (!sessionID) return undefined
    if (opts.sessionDirectory) return opts.sessionDirectory(sessionID)
    return directory
  }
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
        get: (sessionID: string) => {
          if (!sessionID) return undefined
          const sessionDir = resolveSessionDirectory(sessionID)
          return { location: sessionDir === undefined ? undefined : { directory: sessionDir } }
        },
      },
      location: {
        default: () => ({ directory }),
      },
    },
    storage: {
      store(key: string, options: { readonly initial: Record<string, unknown> }) {
        env.storageCalls.push({ key, initial: options.initial })
        const seeded = env.persisted.get(key) ?? {
          ...options.initial,
          ...(opts.storageInitial ?? {}),
        }
        const [state, setState] = createStore<Record<string, unknown>>({ ...seeded })
        const mutate = (mutation: (draft: Record<string, unknown>) => void) => {
          setState(
            produce((draft) => {
              mutation(draft as Record<string, unknown>)
            }),
          )
          const snapshot = { ...state }
          env.persisted.set(key, snapshot)
          env.storageMutations.push(snapshot)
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
        const entry: LayerEntry = {
          factory,
          disposed: false,
          dispose() {
            entry.disposed = true
          },
        }
        env.layers.push(entry)
        // Owner-aware host: layers auto-dispose with the Solid owner that
        // registered them (unless a test opts into a non-disposing host).
        if (opts.autoDisposeLayers !== false && getOwner()) onCleanup(() => entry.dispose())
        return opts.returnLayerDisposer === false ? undefined : entry.dispose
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

interface TestCommand {
  id?: string
  title?: string
  bind?: string | false
  enabled?: boolean | (() => boolean)
  run: (input?: string, event?: unknown) => unknown
}

interface TestLayer {
  mode?: string
  priority?: number
  enabled?: boolean | (() => boolean)
  commands?: TestCommand[]
}

interface TestKeyEvent {
  defaultPrevented: boolean
  preventDefault: () => void
}

const readLayer = (entry: LayerEntry): TestLayer => entry.factory() as TestLayer
const layerEnabled = (layer: TestLayer): boolean =>
  typeof layer.enabled === "function" ? layer.enabled() : layer.enabled !== false
const commandEnabled = (command: TestCommand): boolean =>
  typeof command.enabled === "function" ? command.enabled() : command.enabled !== false

function makeKeyEvent(): TestKeyEvent {
  return {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
  }
}

function modalLayerEntries(env: FakeEnv): LayerEntry[] {
  return env.layers.filter((entry) => readLayer(entry).mode === "modal")
}

function findSettingsCommand(env: FakeEnv): { entry: LayerEntry; command: TestCommand } | undefined {
  for (const entry of env.layers) {
    const layer = readLayer(entry)
    if (layer.mode !== "global") continue
    const command = (layer.commands ?? []).find((item) => item.id === "local.sidebar.automation.settings")
    if (command) return { entry, command }
  }
  return undefined
}

/** Simulates the host invoking a registered command by id (respects layer/command enabled). */
function runCommand(env: FakeEnv, id: string): boolean {
  for (const entry of env.layers) {
    if (entry.disposed) continue
    const layer = readLayer(entry)
    if ((layer.mode ?? "base") !== "global" && layer.mode !== "modal" && layer.mode !== "base") continue
    if (!layerEnabled(layer)) continue
    for (const command of layer.commands ?? []) {
      if (command.id !== id || !commandEnabled(command)) continue
      command.run()
      return true
    }
  }
  return false
}

function layerBindings(env: FakeEnv): string[] {
  const binds: string[] = []
  for (const entry of env.layers) {
    const layer = readLayer(entry)
    if (layer.mode !== "modal") continue
    for (const command of layer.commands ?? []) {
      if (typeof command.bind === "string") binds.push(command.bind)
    }
  }
  return binds
}

/** Finds the form layer (identified by its tab/ctrl+return bindings). */
function findFormLayer(env: FakeEnv): LayerEntry | undefined {
  return env.layers.find((entry) => {
    const layer = readLayer(entry)
    return layer.mode === "modal" && (layer.commands ?? []).some((command) => command.bind === "ctrl+return")
  })
}

/** Simulates the host dispatching a bound key to every enabled modal command. */
function dispatchKey(env: FakeEnv, bind: string): TestKeyEvent {
  const event = makeKeyEvent()
  for (const entry of env.layers) {
    if (entry.disposed) continue
    const layer = readLayer(entry)
    if (layer.mode !== "modal" || !layerEnabled(layer)) continue
    for (const command of layer.commands ?? []) {
      if (!commandEnabled(command)) continue
      const binds = typeof command.bind === "string" ? command.bind.split(",") : []
      if (!binds.includes(bind)) continue
      command.run(undefined, event)
    }
  }
  return event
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
      expect(frame).toContain("Recovered")
      expect(frame).toContain("·this session")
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
      expect(
        made.env.storageCalls.find((call) => call.key === "local.sidebar.automation.ui.v1"),
      ).toEqual({ key: "local.sidebar.automation.ui.v1", initial: { collapsed: false } })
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
      getOptions: () => parseOptions({}),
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

describe("keymap layer gating and cleanup (P1-1)", () => {
  test("stale form layer cannot hijack keys or submit a cancelled edit even when the host keeps layers", async () => {
    const item = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })
    const made = makeContext({
      listImpl: async () => [item],
      autoDisposeLayers: false,
      returnLayerDisposer: false,
    })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    let updateCalls = 0
    let updatePayload: unknown
    made.env.apiImpl.update = (input) => {
      updateCalls++
      updatePayload = input
      return Promise.resolve({ ...item, name: "Daily triage renamed" })
    }
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    let reopened: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      dialog = await renderLatestDialog(made.env, 0)
      const oldEscape = modalLayerEntries(made.env)[0]
      expect(oldEscape).toBeTruthy()

      await click(dialog, "automation-detail.edit")
      const staleEntry = findFormLayer(made.env)
      expect(staleEntry).toBeTruthy()
      if (!staleEntry) throw new Error("form layer not registered")
      expect(staleEntry.disposed).toBe(false)
      expect(layerEnabled(readLayer(staleEntry))).toBe(true)

      // Dirty the edit form, then cancel back to detail.
      await click(dialog, "automation-form.name")
      await dialog.mockInput.typeText(" dirty")
      await tick(dialog, 2)
      await click(dialog, "automation-form.cancel")
      await tick(dialog, 3)
      expect(dialog.captureCharFrame()).toContain("任务详情")
      expect(made.env.dialogClears).toBe(0)
      // Host kept the layer registered, but its enabled gate must now be false.
      expect(staleEntry.disposed).toBe(false)
      expect(layerEnabled(readLayer(staleEntry))).toBe(false)

      const staleLayer = readLayer(staleEntry)
      const staleCtrl = (staleLayer.commands ?? []).find((command) => command.bind === "ctrl+return")
      const staleReturn = (staleLayer.commands ?? []).find((command) => command.bind === "return")
      const staleTab = (staleLayer.commands ?? []).find((command) => command.bind === "tab")
      expect(staleCtrl).toBeTruthy()
      expect(staleReturn).toBeTruthy()
      expect(staleTab).toBeTruthy()

      // Host-level dispatch respects enabled gates: nothing happens.
      const ctrlEvent = dispatchKey(made.env, "ctrl+return")
      await tick(dialog, 4)
      expect(ctrlEvent.defaultPrevented).toBe(false)
      expect(updateCalls).toBe(0)
      expect(made.env.listCalls).toHaveLength(1)
      expect(made.env.dialogClears).toBe(0)
      expect(dialog.captureCharFrame()).toContain("任务详情")

      // Even a direct invocation that bypasses host gating is guarded in the handlers.
      staleCtrl?.run(undefined, makeKeyEvent())
      staleReturn?.run(undefined, makeKeyEvent())
      staleTab?.run(undefined, makeKeyEvent())
      await tick(dialog, 4)
      expect(updateCalls).toBe(0)
      expect(made.env.listCalls).toHaveLength(1)
      expect(made.env.dialogClears).toBe(0)
      expect(dialog.captureCharFrame()).toContain("任务详情")

      // A fresh edit form is active again and submits through Ctrl+Enter.
      await click(dialog, "automation-detail.edit")
      await tick(dialog, 2)
      const freshForm = modalLayerEntries(made.env).filter((entry) => entry !== staleEntry && entry !== oldEscape).at(-1)
      expect(freshForm).toBeTruthy()
      if (!freshForm) throw new Error("fresh form layer not registered")
      expect(freshForm.disposed).toBe(false)
      expect(layerEnabled(readLayer(freshForm))).toBe(true)
      expect(layerEnabled(readLayer(staleEntry))).toBe(false)

      await click(dialog, "automation-form.name")
      await dialog.mockInput.typeText(" renamed")
      await tick(dialog, 2)
      const freshEvent = dispatchKey(made.env, "ctrl+return")
      await tick(dialog, 6)
      expect(freshEvent.defaultPrevented).toBe(true)
      expect(updateCalls).toBe(1)
      expect(updatePayload).toEqual({ automationID: "aut_1", name: "Daily triage renamed" })
      expect(made.env.listCalls).toHaveLength(2)
      expect(made.env.dialogClears).toBe(1)

      // The closed dialog's escape layer is disabled and cannot affect a new dialog.
      expect(layerEnabled(readLayer(oldEscape))).toBe(false)
      await click(sidebar, "automation-sidebar.row.aut_1")
      reopened = await renderLatestDialog(made.env, 1)
      expect(reopened.captureCharFrame()).toContain("任务详情")
      const oldEscapeCommand = (readLayer(oldEscape).commands ?? []).find((command) => command.bind === "escape")
      oldEscapeCommand?.run(undefined, makeKeyEvent())
      await tick(reopened, 3)
      expect(made.env.dialogClears).toBe(1)
      expect(reopened.captureCharFrame()).toContain("任务详情")
    } finally {
      cleanup()
      reopened?.renderer.destroy()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("owner-aware host: layers dispose on view switch and dialog close, reopen registers fresh layers", async () => {
    const item = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })
    const made = makeContext({ listImpl: async () => [item] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let dialog: TestRendererSetup | undefined
    let reopened: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      dialog = await renderLatestDialog(made.env, 0)
      expect(modalLayerEntries(made.env)).toHaveLength(1)
      const escapeEntry = modalLayerEntries(made.env)[0]
      expect(escapeEntry.disposed).toBe(false)
      expect(layerEnabled(readLayer(escapeEntry))).toBe(true)

      await click(dialog, "automation-detail.edit")
      const formEntry = findFormLayer(made.env)
      expect(formEntry).toBeTruthy()
      if (!formEntry) throw new Error("form layer not registered")
      expect(modalLayerEntries(made.env)).toHaveLength(2)
      expect(formEntry.disposed).toBe(false)
      expect(layerEnabled(readLayer(formEntry))).toBe(true)

      await click(dialog, "automation-form.cancel")
      await tick(dialog, 3)
      expect(dialog.captureCharFrame()).toContain("任务详情")
      expect(formEntry.disposed).toBe(true)
      expect(layerEnabled(readLayer(formEntry))).toBe(false)

      await click(dialog, "automation-detail.close")
      await tick(dialog, 4)
      expect(made.env.dialogClears).toBe(1)
      expect(escapeEntry.disposed).toBe(true)
      expect(layerEnabled(readLayer(escapeEntry))).toBe(false)
      expect(modalLayerEntries(made.env).every((entry) => entry.disposed)).toBe(true)

      await click(sidebar, "automation-sidebar.row.aut_1")
      reopened = await renderLatestDialog(made.env, 1)
      expect(modalLayerEntries(made.env)).toHaveLength(3)
      const newEscape = modalLayerEntries(made.env)[2]
      expect(newEscape.disposed).toBe(false)
      expect(layerEnabled(readLayer(newEscape))).toBe(true)
      // Stale layers stay disposed/disabled after reopen.
      expect(layerEnabled(readLayer(escapeEntry))).toBe(false)
      expect(layerEnabled(readLayer(formEntry))).toBe(false)

      dispatchKey(made.env, "escape")
      await tick(reopened, 4)
      expect(made.env.dialogClears).toBe(2)
      expect(newEscape.disposed).toBe(true)
      expect(layerEnabled(readLayer(newEscape))).toBe(false)
    } finally {
      cleanup()
      reopened?.renderer.destroy()
      dialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })
})

describe("directory tracking (P1-2)", () => {
  test("directory switch A→B fetches B, clears/discards stale A rows and ignores the late A response", async () => {
    const itemA = makeAutomation({ id: "aut_a", name: "Alpha task", sessionID: "ses_a" })
    const itemB = makeAutomation({ id: "aut_b", name: "Beta task", sessionID: "ses_b" })
    const pendingA = deferred<AutomationInfo[]>()
    const pendingB = deferred<AutomationInfo[]>()
    const byDirectory: Record<string, ReturnType<typeof deferred<AutomationInfo[]>>> = {
      "/proj-a": pendingA,
      "/proj-b": pendingB,
    }
    const made = makeContext({
      sessionDirectory: (sid) => (sid === "ses_a" ? "/proj-a" : sid === "ses_b" ? "/proj-b" : undefined),
      listImpl: (input) => byDirectory[input.directory].promise,
    })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "en", autoHide: true } })
    const [session, setSession] = createSignal("ses_a")
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const view = await testRender(
      () =>
        createComponent(render, {
          get sessionID() {
            return session()
          },
        }),
      { width: 60, height: 16 },
    )
    try {
      await tick(view, 3)
      expect(made.env.listCalls).toEqual([{ directory: "/proj-a" }])

      setSession("ses_b")
      await tick(view, 3)
      expect(made.env.listCalls).toEqual([{ directory: "/proj-a" }, { directory: "/proj-b" }])

      // Late response from project A must be discarded, never rendered or committed.
      pendingA.resolve([itemA])
      await tick(view, 4)
      expect(view.captureCharFrame()).not.toContain("Alpha task")
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_a")).toBeFalsy()

      pendingB.resolve([itemB])
      await tick(view, 5)
      expect(view.captureCharFrame()).toContain("Beta task")
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_b")).toBeTruthy()
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_a")).toBeFalsy()
      expect(made.env.listCalls).toHaveLength(2)

      // Unchanged directory does not trigger extra fetches.
      await tick(view, 6)
      expect(made.env.listCalls).toHaveLength(2)
    } finally {
      cleanup()
      view.renderer.destroy()
    }
  })

  test("directory resolving late from empty fetches exactly once; unchanged directory stays quiet", async () => {
    const made = makeContext({
      sessionDirectory: (sid) => (sid === "ses_empty" ? "" : sid === "ses_1" ? "/proj" : undefined),
      listImpl: async () => [makeAutomation({ id: "aut_1", name: "Late task", sessionID: "ses_1" })],
    })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    const [session, setSession] = createSignal("ses_empty")
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const view = await testRender(
      () =>
        createComponent(render, {
          get sessionID() {
            return session()
          },
        }),
      { width: 42, height: 14 },
    )
    try {
      await tick(view, 4)
      expect(made.env.listCalls).toHaveLength(0)
      expect(view.captureCharFrame().trim()).toBe("")

      setSession("ses_1")
      await tick(view, 4)
      expect(made.env.listCalls).toEqual([{ directory: "/proj" }])
      expect(view.captureCharFrame()).toContain("Late task")
      expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()

      await tick(view, 6)
      expect(made.env.listCalls).toHaveLength(1)
    } finally {
      cleanup()
      view.renderer.destroy()
    }
  })
})

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const isSpinnerGlyph = (frame: string) => (SPINNER_FRAMES as readonly string[]).some((glyph) => frame.includes(glyph))

async function withSettingsSidebar(
  opts: {
    rawOptions?: Record<string, unknown>
    listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]>
  },
  check: (view: TestRendererSetup, env: FakeEnv, controller: SettingsController) => Promise<void>,
) {
  const made = makeContext({ listImpl: opts.listImpl })
  Object.assign(made.ctx as unknown as Record<string, unknown>, { options: opts.rawOptions ?? {} })
  const controller = createSettingsController({
    storage: made.ctx.storage,
    baseOptions: parseOptions(opts.rawOptions ?? {}),
  })
  const view = await testRender(
    () => <AutomationSidebar context={made.ctx} settings={controller} sessionID="ses_1" />,
    { width: 42, height: 20 },
  )
  try {
    await tick(view, 4)
    await check(view, made.env, controller)
  } finally {
    controller.dispose()
    view.renderer.destroy()
  }
}

describe("runtime settings propagation (REQ-015)", () => {
  test("autoHide and showDone update the sidebar immediately with zero extra list calls", async () => {
    const items = [
      makeAutomation({ id: "done_1", name: "Done one", sessionID: "ses_other", status: "done", nextDueAt: undefined }),
      makeAutomation({ id: "done_2", name: "Done two", sessionID: "ses_other", status: "done", nextDueAt: undefined }),
    ]
    await withSettingsSidebar(
      { rawOptions: { autoHide: true, showDone: false, collapsible: true }, listImpl: async () => items },
      async (view, env, controller) => {
        expect(env.listCalls).toHaveLength(1)
        expect(view.captureCharFrame().trim()).toBe("")
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeFalsy()

        controller.toggleBoolean("autoHide")
        await tick(view, 3)
        expect(view.captureCharFrame()).toContain("定时任务 (0)")
        expect(view.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)

        controller.toggleBoolean("showDone")
        await tick(view, 3)
        const withDone = view.captureCharFrame()
        expect(withDone).toContain("定时任务 (2)")
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.done_1")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.done_2")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)

        controller.toggleBoolean("showDone")
        await tick(view, 3)
        expect(view.captureCharFrame()).toContain("定时任务 (0)")
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.done_1")).toBeFalsy()
        expect(env.listCalls).toHaveLength(1)

        controller.toggleBoolean("autoHide")
        await tick(view, 3)
        expect(view.captureCharFrame().trim()).toBe("")
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("maxVisibleRows and locale update rows, remaining count and labels with zero extra list calls", async () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      makeAutomation({ id: `aut_${index + 1}`, name: `Task ${index + 1}`, sessionID: "ses_other" }),
    )
    await withSettingsSidebar(
      { rawOptions: { autoHide: true, maxVisibleRows: 8, locale: "zh" }, listImpl: async () => items },
      async (view, env, controller) => {
        expect(env.listCalls).toHaveLength(1)
        expect(view.captureCharFrame()).toContain("定时任务 (5)")
        for (let i = 1; i <= 5; i++) {
          expect(view.renderer.root.findDescendantById(`automation-sidebar.row.aut_${i}`)).toBeTruthy()
        }
        expect(view.captureCharFrame()).not.toContain("还有")

        controller.setMaxVisibleRows(2)
        await tick(view, 3)
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_2")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_3")).toBeFalsy()
        expect(view.captureCharFrame()).toContain("还有 3 项未显示")
        expect(env.listCalls).toHaveLength(1)

        controller.stepMaxVisibleRows(1)
        await tick(view, 3)
        expect(view.captureCharFrame()).toContain("还有 2 项未显示")
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_3")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)

        controller.setLocale("en")
        await tick(view, 3)
        expect(view.captureCharFrame()).toContain("Automations (5)")
        expect(view.captureCharFrame()).toContain("2 more hidden")
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("locale switch updates the header and an already-open detail/form dialog (AC-021)", async () => {
    const item = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_other" })
    const made = makeContext({ listImpl: async () => [item] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { locale: "zh", autoHide: true } })
    const controller = createSettingsController({
      storage: made.ctx.storage,
      baseOptions: parseOptions({ locale: "zh", autoHide: true }),
    })
    const sidebar = await testRender(
      () => <AutomationSidebar context={made.ctx} settings={controller} sessionID="ses_1" />,
      { width: 42, height: 16 },
    )
    let detail: TestRendererSetup | undefined
    let form: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      expect(sidebar.captureCharFrame()).toContain("定时任务 (1)")
      await click(sidebar, "automation-sidebar.row.aut_1")
      detail = await renderLatestDialog(made.env, 0)
      expect(detail.captureCharFrame()).toContain("任务详情")
      expect(detail.captureCharFrame()).toContain("暂停")

      controller.setLocale("en")
      await tick(sidebar, 3)
      await tick(detail, 4)
      expect(sidebar.captureCharFrame()).toContain("Automations (1)")
      const enDetail = detail.captureCharFrame()
      expect(enDetail).toContain("Automation")
      expect(enDetail).toContain("Pause")
      expect(enDetail).toContain("Resume")
      expect(enDetail).not.toContain("任务详情")
      expect(made.env.listCalls).toHaveLength(1)

      // Open create form; its labels follow locale changes live too.
      await click(sidebar, "automation-sidebar.create")
      form = await renderLatestDialog(made.env, 1)
      expect(form.captureCharFrame()).toContain("New automation")
      controller.setLocale("zh")
      await tick(form, 4)
      expect(form.captureCharFrame()).toContain("新建定时任务")
      expect(form.captureCharFrame()).not.toContain("New automation")
      controller.setLocale("en")
      await tick(form, 4)
      expect(form.captureCharFrame()).toContain("New automation")
      expect(form.captureCharFrame()).toContain("Save")
      expect(made.env.listCalls).toHaveLength(1)
    } finally {
      controller.dispose()
      form?.renderer.destroy()
      detail?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("collapsible false→true restores the persisted collapsed value without extra list calls", async () => {
    const item = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_other" })
    await withSettingsSidebar(
      { rawOptions: { autoHide: true, collapsible: true }, listImpl: async () => [item] },
      async (view, env, controller) => {
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
        await click(view, "automation-sidebar.toggle")
        expect(env.listCalls).toHaveLength(1)
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeFalsy()
        expect(env.persisted.get("local.sidebar.automation.ui.v1")).toEqual({ collapsed: true })

        // Disabling collapsible forces the expanded view and hides the chevron.
        controller.toggleBoolean("collapsible")
        await tick(view, 3)
        expect(view.renderer.root.findDescendantById("automation-sidebar.toggle")).toBeFalsy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)
        expect(env.persisted.get("local.sidebar.automation.ui.v1")).toEqual({ collapsed: true })

        // Re-enabling restores the persisted collapsed:true state.
        controller.toggleBoolean("collapsible")
        await tick(view, 3)
        expect(view.renderer.root.findDescendantById("automation-sidebar.toggle")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeFalsy()
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("settings overrides persist across sidebar/controller remount", async () => {
    const made = makeContext({ listImpl: async () => [] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { autoHide: true } })
    const baseOptions = parseOptions({ autoHide: true })
    const first = createSettingsController({ storage: made.ctx.storage, baseOptions })
    const view1 = await testRender(
      () => <AutomationSidebar context={made.ctx} settings={first} sessionID="ses_1" />,
      { width: 42, height: 12 },
    )
    try {
      await tick(view1, 4)
      expect(view1.captureCharFrame().trim()).toBe("")
      first.toggleBoolean("autoHide")
      await tick(view1, 3)
      expect(view1.captureCharFrame()).toContain("定时任务 (0)")
    } finally {
      first.dispose()
      view1.renderer.destroy()
    }
    expect(made.env.storageMutations.at(-1)).toEqual({ autoHide: false })

    const second = createSettingsController({ storage: made.ctx.storage, baseOptions })
    const view2 = await testRender(
      () => <AutomationSidebar context={made.ctx} settings={second} sessionID="ses_1" />,
      { width: 42, height: 12 },
    )
    try {
      await tick(view2, 4)
      expect(second.getOverrides()).toEqual({ autoHide: false })
      expect(view2.captureCharFrame()).toContain("定时任务 (0)")
      expect(view2.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
    } finally {
      second.dispose()
      view2.renderer.destroy()
    }
  })

  test("settings command opens Settings from the hidden state and toggling autoHide reveals the sidebar with zero extra list calls", async () => {
    const made = makeContext({ listImpl: async () => [] })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { autoHide: true, locale: "zh" } })
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot()
    const sidebar = await testRender(
      () => createComponent(render as (input: { sessionID: string }) => never, { sessionID: "ses_1" }),
      { width: 42, height: 12 },
    )
    let settingsDialog: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      expect(made.env.listCalls).toHaveLength(1)
      expect(sidebar.captureCharFrame().trim()).toBe("")
      expect(findSettingsCommand(made.env)).toBeTruthy()
      expect(runCommand(made.env, "local.sidebar.automation.settings")).toBe(true)
      expect(made.env.dialogShows).toHaveLength(1)
      expect(made.env.listCalls).toHaveLength(1)
      settingsDialog = await renderLatestDialog(made.env, 0)
      expect(settingsDialog.captureCharFrame()).toContain("定时任务设置")

      await click(settingsDialog, "automation-settings.autoHide")
      await tick(sidebar, 3)
      expect(sidebar.captureCharFrame()).toContain("定时任务 (0)")
      expect(sidebar.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
      expect(made.env.listCalls).toHaveLength(1)
      await click(settingsDialog, "automation-settings.close")
      expect(made.env.dialogClears).toBe(1)
      expect(sidebar.captureCharFrame()).toContain("定时任务 (0)")
      expect(made.env.listCalls).toHaveLength(1)
    } finally {
      cleanup()
      settingsDialog?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })
})

describe("refresh spinner integration (AC-023)", () => {
  test("spinner animates during loading and returns to idle ↻ after resolve and after reject", async () => {
    const pendingResolve = deferred<AutomationInfo[]>()
    const made = makeContext({ listImpl: () => pendingResolve.promise })
    Object.assign(made.ctx as unknown as Record<string, unknown>, { options: { autoHide: false, locale: "zh" } })
    const cleanup = plugin.setup!(made.ctx) as () => void
    const render = made.getSlot()
    const view = await testRender(
      () => createComponent(render as (input: { sessionID: string }) => never, { sessionID: "ses_1" }),
      { width: 42, height: 12 },
    )
    try {
      await tick(view, 2)
      expect(made.env.listCalls).toHaveLength(1)
      const firstFrame = view.captureCharFrame()
      expect(isSpinnerGlyph(firstFrame)).toBe(true)
      expect(firstFrame).not.toContain("↻")

      await sleep(130)
      await tick(view, 2)
      const laterFrame = view.captureCharFrame()
      expect(isSpinnerGlyph(laterFrame)).toBe(true)
      const glyphAfter = (SPINNER_FRAMES as readonly string[]).find((glyph) => laterFrame.includes(glyph))
      const glyphBefore = (SPINNER_FRAMES as readonly string[]).find((glyph) => firstFrame.includes(glyph))
      expect(glyphAfter).not.toBe(glyphBefore)

      pendingResolve.resolve([makeAutomation({ id: "aut_1", name: "Loaded task", sessionID: "ses_other" })])
      await tick(view, 6)
      expect(view.captureCharFrame()).toContain("↻")
      expect(view.captureCharFrame()).toContain("Loaded task")
      expect(isSpinnerGlyph(view.captureCharFrame())).toBe(false)
      await sleep(140)
      await tick(view, 2)
      expect(view.captureCharFrame()).toContain("↻")
      expect(isSpinnerGlyph(view.captureCharFrame())).toBe(false)
      expect(made.env.listCalls).toHaveLength(1)

      // Error path: manual refresh rejects; spinner animates then returns to idle ↻.
      const pendingReject = deferred<AutomationInfo[]>()
      made.env.listImpl = () => pendingReject.promise
      await click(view, "automation-sidebar.refresh")
      expect(made.env.listCalls).toHaveLength(2)
      await sleep(130)
      await tick(view, 2)
      expect(isSpinnerGlyph(view.captureCharFrame())).toBe(true)
      pendingReject.reject(new Error("boom"))
      await tick(view, 6)
      const errorFrame = view.captureCharFrame()
      expect(errorFrame).toContain("加载失败")
      expect(errorFrame).toContain("↻")
      expect(isSpinnerGlyph(errorFrame)).toBe(false)
      await sleep(140)
      await tick(view, 2)
      expect(view.captureCharFrame()).toContain("↻")
      expect(isSpinnerGlyph(view.captureCharFrame())).toBe(false)
      expect(made.env.listCalls).toHaveLength(2)
    } finally {
      cleanup()
      view.renderer.destroy()
    }
  })
})

describe("auto-hidden initial loading (flash regression)", () => {
  test("autoHide true: pending empty list renders nothing before and after resolving []", async () => {
    const pending = deferred<AutomationInfo[]>()
    await withSidebar(
      { rawOptions: { autoHide: true, locale: "zh" }, listImpl: () => pending.promise },
      async (view, env) => {
        expect(env.listCalls).toHaveLength(1)
        expect(view.captureCharFrame().trim()).toBe("")
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeFalsy()
        expect(view.captureCharFrame()).not.toContain("加载中")
        expect(view.captureCharFrame()).not.toContain("↻")

        pending.resolve([])
        await tick(view, 5)
        expect(view.captureCharFrame().trim()).toBe("")
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeFalsy()
        expect(view.captureCharFrame()).not.toContain("加载中")
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("autoHide true: pending stays invisible and appears with the row once one active automation resolves", async () => {
    const pending = deferred<AutomationInfo[]>()
    await withSidebar(
      { rawOptions: { autoHide: true, locale: "zh" }, listImpl: () => pending.promise },
      async (view, env) => {
        expect(env.listCalls).toHaveLength(1)
        expect(view.captureCharFrame().trim()).toBe("")
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeFalsy()
        expect(view.captureCharFrame()).not.toContain("加载中")

        pending.resolve([makeAutomation({ id: "aut_1", name: "First task", sessionID: "ses_other" })])
        await tick(view, 5)
        const frame = view.captureCharFrame()
        expect(frame).toContain("定时任务 (1)")
        expect(frame).toContain("First task")
        expect(frame).not.toContain("加载中")
        expect(view.renderer.root.findDescendantById("automation-sidebar.row.aut_1")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("autoHide false: header, loading text and spinner are shown while pending, then header-only when empty", async () => {
    const pending = deferred<AutomationInfo[]>()
    await withSidebar(
      { rawOptions: { autoHide: false, locale: "zh" }, listImpl: () => pending.promise },
      async (view, env) => {
        expect(env.listCalls).toHaveLength(1)
        const loadingFrame = view.captureCharFrame()
        expect(loadingFrame).toContain("定时任务 (0)")
        expect(loadingFrame).toContain("加载中…")
        expect(isSpinnerGlyph(loadingFrame)).toBe(true)
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
        expect(view.renderer.root.findDescendantById("automation-sidebar.refresh")).toBeTruthy()

        pending.resolve([])
        await tick(view, 5)
        const readyFrame = view.captureCharFrame()
        expect(readyFrame).toContain("定时任务 (0)")
        expect(readyFrame).not.toContain("加载中…")
        expect(readyFrame).toContain("↻")
        expect(isSpinnerGlyph(readyFrame)).toBe(false)
        expect(view.renderer.root.findDescendantById("automation-sidebar.create")).toBeTruthy()
        expect(env.listCalls).toHaveLength(1)
      },
    )
  })

  test("disabled and error hints stay visible with autoHide true when the list fails with no items", async () => {
    await withSidebar(
      {
        rawOptions: { autoHide: true, locale: "zh" },
        listImpl: async () => {
          throw Object.assign(new Error("Automations are disabled"), { _tag: "Automation.DisabledError" })
        },
      },
      async (view, env) => {
        expect(env.listCalls).toHaveLength(1)
        const frame = view.captureCharFrame()
        expect(frame).toContain("定时任务 (0)")
        expect(frame).toContain("automations: true")
        expect(view.renderer.root.findDescendantById("automation-sidebar.title")).toBeTruthy()
        await tick(view, 4)
        expect(env.listCalls).toHaveLength(1)
      },
    )

    await withSidebar(
      {
        rawOptions: { autoHide: true, locale: "zh" },
        listImpl: async () => {
          throw new Error("boom")
        },
      },
      async (view, env) => {
        expect(env.listCalls).toHaveLength(1)
        const frame = view.captureCharFrame()
        expect(frame).toContain("定时任务 (0)")
        expect(frame).toContain("加载失败，点击刷新重试")
        expect(frame).toContain("boom")
        expect(view.renderer.root.findDescendantById("automation-sidebar.retry")).toBeTruthy()
      },
    )
  })
})

