/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { createComponent, getOwner, onCleanup } from "solid-js"
import { testRender } from "@opentui/solid"
import type { TestRendererSetup } from "@opentui/core/testing"
import type { Plugin } from "@opencode/plugin/tui"
import type { AutomationInfo } from "../src/types"
import { parseOptions } from "../src/options"
import { createAutomationApi } from "../src/api"
import { openAutomationDialog, openSettingsDialog } from "../src/dialogs/automation-dialog"
import { createSettingsController } from "../src/settings-controller"
import { SETTINGS_STORAGE_KEY } from "../src/settings"
import { deferred, makeAutomation } from "./helpers"

const { default: plugin } = await import("../tui")

const SETTINGS_COMMAND_ID = "local.sidebar.automation.settings"

interface LayerEntry {
  factory: () => unknown
  disposed: boolean
  dispose: () => void
}
interface CommandLike {
  id?: string
  bind?: string | false
  enabled?: boolean | (() => boolean)
  run: (input?: string, event?: unknown) => unknown
}
interface LayerLike {
  mode?: string
  priority?: number
  enabled?: boolean | (() => boolean)
  commands?: CommandLike[]
}
interface ApiImpl {
  pause: (input: { automationID: string }) => Promise<AutomationInfo>
  create: (input: unknown) => Promise<AutomationInfo>
}
interface Env {
  listImpl: (input: { directory: string }) => Promise<AutomationInfo[]>
  listCalls: unknown[]
  apiCalls: Array<{ method: string; input: unknown }>
  apiImpl: ApiImpl
  dialogShows: Array<{ render: () => unknown; onClose?: () => void }>
  dialogSets: unknown[]
  dialogClears: number
  toasts: unknown[]
  layers: LayerEntry[]
  writes: Array<{ key: string; value: Record<string, unknown> }>
  storageCalls: Array<{ key: string; initial: unknown }>
}

function makeContext(opts: { listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]> } = {}) {
  const unusedApi = <T,>(): Promise<T> => Promise.reject(new Error("unused api method"))
  const env: Env = {
    listImpl: opts.listImpl ?? (async () => []),
    listCalls: [],
    apiCalls: [],
    apiImpl: { pause: unusedApi, create: unusedApi },
    dialogShows: [],
    dialogSets: [],
    dialogClears: 0,
    toasts: [],
    layers: [],
    writes: [],
    storageCalls: [],
  }
  const persisted = new Map<string, Record<string, unknown>>()
  const handles = new Map<string, Record<string, unknown>>()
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
    location: { directory: "/proj" },
    theme,
    themeMode: "dark",
    renderer: { clearSelection: () => {}, requestRender: () => {} },
    data: {
      session: {
        get: (sessionID: string) =>
          sessionID ? { location: { directory: "/proj" } } : undefined,
      },
      location: {
        default: () => ({ directory: "/proj" }),
      },
    },
    storage: {
      store(key: string, options: { readonly initial: Record<string, unknown> }) {
        env.storageCalls.push({ key, initial: options.initial })
        let handle = handles.get(key)
        if (!handle) {
          handle = { ...(persisted.get(key) ?? options.initial) }
          handles.set(key, handle)
        }
        const target = handle
        const mutate = (mutation: (draft: Record<string, unknown>) => void) => {
          const draft = { ...target }
          mutation(draft)
          for (const existing of Object.keys(target)) delete target[existing]
          Object.assign(target, draft)
          const snapshot = { ...target }
          persisted.set(key, snapshot)
          env.writes.push({ key, value: snapshot })
          return Promise.resolve()
        }
        return [target, mutate] as const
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
        if (getOwner()) onCleanup(() => entry.dispose())
        return entry.dispose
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
          get: () => Promise.reject(new Error("unused")),
          create: (input: unknown) => {
            env.apiCalls.push({ method: "create", input })
            return env.apiImpl.create(input)
          },
          update: () => Promise.reject(new Error("unused")),
          pause: (input: { automationID: string }) => {
            env.apiCalls.push({ method: "pause", input })
            return env.apiImpl.pause(input)
          },
          resume: () => Promise.reject(new Error("unused")),
          run: () => Promise.reject(new Error("unused")),
          delete: () => Promise.reject(new Error("unused")),
        },
      },
    },
  }
  let slotRender: ((input: { sessionID: string }) => unknown) | undefined
  return {
    ctx: ctx as unknown as Plugin.Context,
    env,
    getSlot: () => {
      if (!slotRender) throw new Error("slot not claimed")
      return slotRender
    },
  }
}

const readLayer = (entry: LayerEntry): LayerLike => entry.factory() as LayerLike
const layerEnabled = (layer: LayerLike): boolean =>
  typeof layer.enabled === "function" ? layer.enabled() : layer.enabled !== false
const commandEnabled = (command: CommandLike): boolean =>
  typeof command.enabled === "function" ? command.enabled() : command.enabled !== false

function modalEntries(env: Env): LayerEntry[] {
  return env.layers.filter((entry) => readLayer(entry).mode === "modal")
}

function settingsCommand(env: Env): { entry: LayerEntry; command: CommandLike } {
  for (const entry of env.layers) {
    const layer = readLayer(entry)
    if (layer.mode !== "global") continue
    const command = (layer.commands ?? []).find((item) => item.id === SETTINGS_COMMAND_ID)
    if (command) return { entry, command }
  }
  throw new Error("settings command not registered")
}

function runSettingsCommand(env: Env): boolean {
  for (const entry of env.layers) {
    if (entry.disposed) continue
    const layer = readLayer(entry)
    if (layer.mode !== "global" || !layerEnabled(layer)) continue
    for (const command of layer.commands ?? []) {
      if (command.id !== SETTINGS_COMMAND_ID || !commandEnabled(command)) continue
      command.run()
      return true
    }
  }
  return false
}

function dispatchModal(env: Env, bind: string): { defaultPrevented: boolean } {
  const event = {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
  }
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

async function renderDialog(env: Env, index: number, width = 96, height = 34) {
  const entry = env.dialogShows[index]
  if (!entry) throw new Error(`dialog ${index} not shown`)
  const view = await testRender(() => entry.render() as never, { width, height })
  await tick(view, 4)
  return view
}

function settingsWrites(env: Env) {
  return env.writes.filter((write) => write.key === SETTINGS_STORAGE_KEY)
}

function setup(opts: { listImpl?: (input: { directory: string }) => Promise<AutomationInfo[]> } = {}) {
  const made = makeContext(opts)
  const cleanup = plugin.setup!(made.ctx) as () => void
  return { ...made, cleanup }
}

async function withSettingsDialog(
  made: ReturnType<typeof setup>,
  check: (dialog: TestRendererSetup, frame: () => string) => Promise<void>,
) {
  if (!runSettingsCommand(made.env)) throw new Error("settings command did not run")
  const dialog = await renderDialog(made.env, made.env.dialogShows.length - 1)
  try {
    await check(dialog, () => dialog.captureCharFrame())
  } finally {
    dialog.renderer.destroy()
  }
}

describe("settings command + dialog", () => {
  test("command opens Settings even when sidebar is never mounted, and dispose makes it a no-op (AC-017, AC-022)", async () => {
    const made = setup({ listImpl: async () => [] })
    const { entry, command } = settingsCommand(made.env)
    expect(entry.disposed).toBe(false)
    expect(runSettingsCommand(made.env)).toBe(true)
    expect(made.env.dialogShows).toHaveLength(1)
    expect(made.env.dialogSets[0]).toEqual({ size: "medium" })
    expect(made.env.listCalls).toHaveLength(0)

    made.cleanup()
    expect(entry.disposed).toBe(true)
    expect(made.env.dialogClears).toBe(1)
    command.run()
    expect(made.env.dialogShows).toHaveLength(1)
    expect(runSettingsCommand(made.env)).toBe(false)
  })

  test("dialog controls, locale labels switch immediately, no confirmDelete, Close writes nothing (AC-018, AC-021)", async () => {
    const made = setup({ listImpl: async () => [] })
    try {
      await withSettingsDialog(made, async (dialog, frame) => {
        const zhFrame = frame()
        expect(zhFrame).toContain("定时任务设置")
        expect(zhFrame).toContain("自动隐藏空列表")
        expect(zhFrame).toContain("允许折叠区块")
        expect(zhFrame).toContain("显示已完成任务")
        expect(zhFrame).toContain("界面语言")
        expect(zhFrame).toContain("最多显示行数")
        expect(zhFrame).toContain("恢复默认")
        expect(zhFrame).toContain("关闭")
        expect(zhFrame).toContain("不会回滚")
        expect(zhFrame).not.toContain("确认删除")
        expect(zhFrame).not.toContain("confirmDelete")
        for (const id of [
          "automation-settings.autoHide",
          "automation-settings.collapsible",
          "automation-settings.showDone",
          "automation-settings.locale-zh",
          "automation-settings.locale-en",
          "automation-settings.max-rows-dec",
          "automation-settings.max-rows-value",
          "automation-settings.max-rows-inc",
          "automation-settings.reset",
          "automation-settings.close",
        ]) {
          expect(node(dialog, id)).toBeTruthy()
        }
        expect(node(dialog, "automation-settings.max-rows-value").width).toBeGreaterThan(0)
        expect(settingsWrites(made.env)).toHaveLength(0)

        await click(dialog, "automation-settings.locale-en")
        const enFrame = frame()
        expect(enFrame).toContain("Automation sidebar settings")
        expect(enFrame).toContain("Auto-hide when empty")
        expect(enFrame).toContain("Max visible rows")
        expect(enFrame).toContain("Reset")
        expect(enFrame).not.toContain("Confirm delete")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([{ locale: "en" }])

        await click(dialog, "automation-settings.locale-zh")
        expect(frame()).toContain("定时任务设置")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([{ locale: "en" }, { locale: "zh" }])

        await click(dialog, "automation-settings.close")
        expect(made.env.dialogClears).toBe(1)
        expect(settingsWrites(made.env)).toHaveLength(2)
      })
    } finally {
      made.cleanup()
    }
  })

  test("no edits + Esc writes 0; edits persist immediately and Esc does not roll them back (AC-020)", async () => {
    const made = setup({ listImpl: async () => [] })
    try {
      await withSettingsDialog(made, async (_dialog, frame) => {
        expect(frame()).toContain("[x] 自动隐藏空列表: 开")
        const event = dispatchModal(made.env, "escape")
        expect(event.defaultPrevented).toBe(true)
        expect(made.env.dialogClears).toBe(1)
        expect(settingsWrites(made.env)).toHaveLength(0)
      })

      // Reopen: toggle autoHide off, then Esc; the saved change survives.
      await withSettingsDialog(made, async (dialog, frame) => {
        await click(dialog, "automation-settings.autoHide")
        expect(frame()).toContain("[ ] 自动隐藏空列表: 关")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([{ autoHide: false }])
        dispatchModal(made.env, "escape")
        expect(made.env.dialogClears).toBe(2)
        expect(settingsWrites(made.env)).toHaveLength(1)
      })

      // Reopen again: persisted off state is shown; Reset writes {} and restores default on.
      await withSettingsDialog(made, async (dialog, frame) => {
        expect(frame()).toContain("[ ] 自动隐藏空列表: 关")
        await click(dialog, "automation-settings.reset")
        expect(frame()).toContain("[x] 自动隐藏空列表: 开")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([{ autoHide: false }, {}])
        expect(made.env.writes.some((w) => w.key === "local.sidebar.automation.ui.v1")).toBe(false)
        dispatchModal(made.env, "escape")
        expect(made.env.dialogClears).toBe(3)
      })
    } finally {
      made.cleanup()
    }
  })

  test("keyboard: Tab/Shift+Tab cycle focus, Enter/Space activate, arrows step rows (AC-018)", async () => {
    const made = setup({ listImpl: async () => [] })
    try {
      await withSettingsDialog(made, async (dialog, frame) => {
        // Focus starts on autoHide. Tab -> collapsible -> showDone; Enter toggles showDone.
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "return")
        await tick(dialog, 2)
        expect(frame()).toContain("[x] 显示已完成任务: 开")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([{ showDone: true }])

        // Tab -> locale; Space toggles locale to English and relabels the dialog.
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "space")
        await tick(dialog, 3)
        expect(frame()).toContain("Automation sidebar settings")
        expect(frame()).toContain("[x] Show completed tasks: On")
        expect(settingsWrites(made.env).map((w) => w.value)).toEqual([
          { showDone: true },
          { showDone: true, locale: "en" },
        ])

        // Tab -> maxVisibleRows; right/left step within bounds.
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "right")
        await tick(dialog, 2)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ showDone: true, locale: "en", maxVisibleRows: 9 })
        dispatchModal(made.env, "left")
        await tick(dialog, 2)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ showDone: true, locale: "en", maxVisibleRows: 8 })
        dispatchModal(made.env, "left")
        await tick(dialog, 2)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ showDone: true, locale: "en", maxVisibleRows: 7 })

        // Tab -> reset; Enter writes {} and restores Chinese defaults.
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "return")
        await tick(dialog, 3)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({})
        expect(frame()).toContain("定时任务设置")
        expect(frame()).toContain("[x] 自动隐藏空列表: 开")

        // Tab -> close; Enter closes.
        dispatchModal(made.env, "tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "return")
        await tick(dialog, 2)
        expect(made.env.dialogClears).toBe(1)
        expect(settingsWrites(made.env)).toHaveLength(6)
      })

      // Shift+Tab wraps from autoHide to close; Enter activates Close.
      await withSettingsDialog(made, async (dialog) => {
        dispatchModal(made.env, "shift+tab")
        await tick(dialog, 1)
        dispatchModal(made.env, "return")
        await tick(dialog, 2)
        expect(made.env.dialogClears).toBe(2)
        expect(settingsWrites(made.env)).toHaveLength(6)
      })
    } finally {
      made.cleanup()
    }
  })

  test("maxVisibleRows stepper clamps 1..50 with boundary no-ops (AC-019)", async () => {
    const made = setup({ listImpl: async () => [] })
    try {
      await withSettingsDialog(made, async (dialog, frame) => {
        for (let i = 0; i < 7; i++) await click(dialog, "automation-settings.max-rows-dec")
        expect(settingsWrites(made.env).map((w) => w.value.maxVisibleRows)).toEqual([7, 6, 5, 4, 3, 2, 1])
        await click(dialog, "automation-settings.max-rows-dec")
        expect(settingsWrites(made.env)).toHaveLength(7)
        expect(frame()).toContain("[ − ]")
        expect(frame()).toContain("[ + ]")

        await click(dialog, "automation-settings.max-rows-inc")
        expect(settingsWrites(made.env)).toHaveLength(8)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ maxVisibleRows: 2 })

        // Clicking the stepper focused maxVisibleRows; arrow keys step and clamp.
        for (let i = 0; i < 60; i++) dispatchModal(made.env, "right")
        await tick(dialog, 3)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ maxVisibleRows: 50 })
        const atUpper = settingsWrites(made.env).length
        dispatchModal(made.env, "right")
        await tick(dialog, 2)
        expect(settingsWrites(made.env)).toHaveLength(atUpper)
        dispatchModal(made.env, "left")
        await tick(dialog, 2)
        expect(settingsWrites(made.env).at(-1)?.value).toEqual({ maxVisibleRows: 49 })
        expect(settingsWrites(made.env).length).toBe(atUpper + 1)
        // No automation content ever persisted.
        for (const write of settingsWrites(made.env)) {
          expect(Object.keys(write.value)).toEqual(["maxVisibleRows"])
        }
      })
    } finally {
      made.cleanup()
    }
  })

  test("opening Settings replaces an open form without clearing or stacking; stale onClose is a no-op (AC-017, AC-022)", async () => {
    const item = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })
    const made = setup({ listImpl: async () => [item] })
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let detailView: TestRendererSetup | undefined
    let formView: TestRendererSetup | undefined
    let settingsView: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      expect(made.env.dialogShows).toHaveLength(1)
      detailView = await renderDialog(made.env, 0)
      expect(detailView.captureCharFrame()).toContain("任务详情")

      await click(sidebar, "automation-sidebar.create")
      expect(made.env.dialogShows).toHaveLength(2)
      expect(made.env.dialogClears).toBe(0)
      formView = await renderDialog(made.env, 1)
      expect(formView.captureCharFrame()).toContain("新建定时任务")
      await click(formView, "automation-form.name")
      await formView.mockInput.typeText("discard me")
      await tick(formView, 2)
      expect(formView.captureCharFrame()).toContain("discard me")

      expect(runSettingsCommand(made.env)).toBe(true)
      expect(made.env.dialogShows).toHaveLength(3)
      expect(made.env.dialogClears).toBe(0)
      expect(made.env.dialogSets.at(-1)).toEqual({ size: "medium" })
      // Host invoking the old form's onClose late must not clear the Settings dialog.
      made.env.dialogShows[1].onClose?.()
      expect(made.env.dialogClears).toBe(0)

      settingsView = await renderDialog(made.env, 2)
      expect(settingsView.captureCharFrame()).toContain("定时任务设置")
      expect(made.env.apiCalls.filter((call) => call.method === "create")).toHaveLength(0)
      expect(made.env.listCalls).toHaveLength(1)
    } finally {
      made.cleanup()
      settingsView?.renderer.destroy()
      formView?.renderer.destroy()
      detailView?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("stale detail handle cannot clear Settings; settings handle closes once with medium size", () => {
    const made = makeContext()
    const settings = createSettingsController({ storage: made.ctx.storage, baseOptions: parseOptions({}) })
    const api = createAutomationApi(made.ctx.client)
    const runner = { run: async () => ({ ok: false }), isLocked: () => false }
    const deps = {
      ctx: made.ctx,
      getOptions: () => settings.getEffective(),
      directory: "/proj",
      currentSessionID: "ses_1",
      api,
      runner,
      refreshList: async () => {},
    }
    const detailHandle = openAutomationDialog(deps, { type: "create" })
    expect(made.env.dialogShows).toHaveLength(1)
    expect(made.env.dialogSets).toEqual([{ size: "xlarge" }])
    const settingsHandle = openSettingsDialog({ context: made.ctx, settings })
    expect(detailHandle.isClosed()).toBe(true)
    expect(settingsHandle.isClosed()).toBe(false)
    expect(made.env.dialogShows).toHaveLength(2)
    expect(made.env.dialogSets).toEqual([{ size: "xlarge" }, { size: "medium" }])
    expect(made.env.dialogClears).toBe(0)

    detailHandle.close()
    expect(made.env.dialogClears).toBe(0)
    settingsHandle.close()
    expect(made.env.dialogClears).toBe(1)
    settingsHandle.close()
    expect(made.env.dialogClears).toBe(1)
    settings.dispose()
  })

  test("replacing open detail with Settings during an in-flight pause keeps exactly one refresh and leaves Settings open", async () => {
    const active = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1" })
    const paused = makeAutomation({ id: "aut_1", name: "Daily triage", sessionID: "ses_1", status: "paused" })
    const made = setup({ listImpl: async () => [active] })
    const pending = deferred<AutomationInfo>()
    made.env.apiImpl.pause = () => pending.promise
    const render = made.getSlot() as (input: { sessionID: string }) => never
    const sidebar = await testRender(() => createComponent(render, { sessionID: "ses_1" }), {
      width: 42,
      height: 16,
    })
    let detailView: TestRendererSetup | undefined
    let settingsView: TestRendererSetup | undefined
    try {
      await tick(sidebar, 4)
      await click(sidebar, "automation-sidebar.row.aut_1")
      detailView = await renderDialog(made.env, 0)
      await click(detailView, "automation-detail.pause")
      expect(made.env.apiCalls.filter((call) => call.method === "pause")).toHaveLength(1)

      expect(runSettingsCommand(made.env)).toBe(true)
      expect(made.env.dialogShows).toHaveLength(2)
      expect(made.env.dialogClears).toBe(0)
      settingsView = await renderDialog(made.env, 1)
      expect(settingsView.captureCharFrame()).toContain("定时任务设置")

      pending.resolve(paused)
      await tick(settingsView, 6)
      await tick(sidebar, 4)
      expect(made.env.listCalls).toHaveLength(2)
      expect(made.env.dialogClears).toBe(0)
      expect(settingsView.captureCharFrame()).toContain("定时任务设置")
      made.env.dialogShows[0].onClose?.()
      expect(made.env.dialogClears).toBe(0)
    } finally {
      made.cleanup()
      settingsView?.renderer.destroy()
      detailView?.renderer.destroy()
      sidebar.renderer.destroy()
    }
  })

  test("plugin cleanup closes Settings, disposes modal + command layers, and makes the command a no-op (AC-022)", async () => {
    const made = setup({ listImpl: async () => [] })
    const { entry: commandEntry, command } = settingsCommand(made.env)
    expect(runSettingsCommand(made.env)).toBe(true)
    const dialog = await renderDialog(made.env, 0)
    try {
      expect(dialog.captureCharFrame()).toContain("定时任务设置")
      const modal = modalEntries(made.env)
      expect(modal).toHaveLength(1)
      expect(layerEnabled(readLayer(modal[0]))).toBe(true)

      made.cleanup()
      await tick(dialog, 4)
      expect(made.env.dialogClears).toBe(1)
      expect(commandEntry.disposed).toBe(true)
      expect(modal[0].disposed).toBe(true)
      expect(layerEnabled(readLayer(modal[0]))).toBe(false)

      const shownBefore = made.env.dialogShows.length
      command.run()
      expect(made.env.dialogShows).toHaveLength(shownBefore)
      expect(runSettingsCommand(made.env)).toBe(false)
    } finally {
      made.cleanup()
      dialog.renderer.destroy()
    }
  })

  test("closing Settings disposes its modal layer so stale Escape cannot close a newer dialog", async () => {
    const made = setup({ listImpl: async () => [] })
    try {
      await withSettingsDialog(made, async (_dialog) => {
        expect(made.env.dialogClears).toBe(0)
        dispatchModal(made.env, "escape")
        expect(made.env.dialogClears).toBe(1)
      })
      const staleModal = modalEntries(made.env)[0]
      expect(staleModal?.disposed).toBe(true)
      expect(layerEnabled(readLayer(staleModal))).toBe(false)

      expect(runSettingsCommand(made.env)).toBe(true)
      const reopened = await renderDialog(made.env, 1)
      try {
        // Calling the stale layer's escape handler directly must not close the new dialog.
        const staleEscape = (readLayer(staleModal).commands ?? []).find((c) => c.bind === "escape")
        staleEscape?.run(undefined, { preventDefault: () => {} })
        await tick(reopened, 2)
        expect(made.env.dialogClears).toBe(1)
        expect(reopened.captureCharFrame()).toContain("定时任务设置")
      } finally {
        reopened.renderer.destroy()
      }
    } finally {
      made.cleanup()
    }
  })
})
