/** @jsxImportSource @opentui/solid */
import { Match, Show, Switch, createEffect, createSignal, onCleanup } from "solid-js"
import type { JSX } from "@opentui/solid"
import type { Plugin } from "@opencode/plugin/tui"
import type { AutomationApi } from "../api"
import type { ActionRunner, LifecycleUiHooks } from "../actions"
import type { AutomationInfo, LifecycleAction } from "../types"
import type { SidebarOptions } from "../options"
import type { SettingsController } from "../settings-controller"
import { t } from "../i18n"
import {
  buildConfirmDeleteModel,
  canEditAutomation,
  detailActionStates,
  type DetailActionStates,
} from "../rows"
import { initialFormState, type SubmitFormMode } from "../form"
import { buildEscapeKeymapLayer, cancelTargetView, registerModalKeymapLayer } from "./focus"
import { ConfirmDeleteView } from "./confirm"
import { DetailView } from "./detail"
import { FormView } from "./form"
import { SettingsDialogContent } from "./settings"

export interface AutomationDialogDeps {
  ctx: Plugin.Context
  /** Read dynamically so runtime locale changes update open dialog labels. */
  getOptions: () => SidebarOptions
  directory: string
  currentSessionID?: string
  api: AutomationApi
  runner: ActionRunner
  refreshList: () => Promise<void>
}

export type DialogTarget = { readonly type: "detail"; readonly item: AutomationInfo } | { readonly type: "create" }

export interface AutomationDialogHandle {
  readonly close: () => void
  readonly isClosed: () => boolean
  readonly onClosed: (listener: () => void) => () => void
  readonly teardown: () => void
}

interface InternalDialogHandle extends AutomationDialogHandle {
  readonly token: symbol
  closed: boolean
}

// Single plugin-owned dialog: at most one active token at a time. A stale
// handle can never close a dialog opened later by another handle.
let activeToken: symbol | null = null
let activeHandle: InternalDialogHandle | null = null

export function closeActiveAutomationDialog(): void {
  if (activeHandle && !activeHandle.closed) {
    activeHandle.close()
    return
  }
  activeToken = null
  activeHandle = null
}

type ManagedDialogSize = "medium" | "large" | "xlarge"

function openManagedDialog(
  ctx: Plugin.Context,
  size: ManagedDialogSize,
  renderContent: (handle: InternalDialogHandle) => JSX.Element,
): AutomationDialogHandle {
  if (activeHandle && !activeHandle.closed) activeHandle.teardown()

  const token = Symbol("local.sidebar.automation.dialog")
  activeToken = token
  const closedListeners = new Set<() => void>()

  let handle!: InternalDialogHandle

  const markClosed = (clearHost: boolean) => {
    if (handle.closed) return
    const owned = activeToken === token
    handle.closed = true
    if (owned) activeToken = null
    if (activeHandle === handle) activeHandle = null
    for (const listener of [...closedListeners]) {
      try {
        listener()
      } catch {
        // Listener failures must not prevent dialog cleanup.
      }
    }
    closedListeners.clear()
    if (clearHost && owned) ctx.ui.dialog.clear()
  }

  handle = {
    token,
    closed: false,
    isClosed: () => handle.closed,
    onClosed(listener) {
      if (handle.closed) {
        listener()
        return () => {}
      }
      closedListeners.add(listener)
      return () => {
        closedListeners.delete(listener)
      }
    },
    close() {
      if (handle.closed) return
      markClosed(true)
    },
    teardown() {
      if (handle.closed) return
      markClosed(false)
    },
  }
  activeHandle = handle

  ctx.ui.dialog.show(
    () => renderContent(handle),
    () => {
      // Host closed the dialog (its own Esc/backdrop): clean up without clear().
      handle.teardown()
    },
  )
  // dialog.show resets presentation options, so set the size synchronously right after.
  ctx.ui.dialog.set({ size })
  return handle
}

export function openAutomationDialog(deps: AutomationDialogDeps, target: DialogTarget): AutomationDialogHandle {
  return openManagedDialog(deps.ctx, "xlarge", (handle) => (
    <AutomationDialogRoot deps={deps} target={target} handle={handle} />
  ))
}

export interface SettingsDialogDeps {
  context: Plugin.Context
  settings: SettingsController
}

export function openSettingsDialog(deps: SettingsDialogDeps): AutomationDialogHandle {
  return openManagedDialog(deps.context, "medium", (handle) => (
    <SettingsDialogRoot context={deps.context} settings={deps.settings} handle={handle} />
  ))
}

function SettingsDialogRoot(props: {
  context: Plugin.Context
  settings: SettingsController
  handle: InternalDialogHandle
}) {
  const [closedSignal, setClosedSignal] = createSignal(false)
  const unsubscribeClosed = props.handle.onClosed(() => setClosedSignal(true))
  onCleanup(() => {
    unsubscribeClosed()
    props.handle.teardown()
  })
  return (
    <Show when={!closedSignal() && !props.handle.isClosed()}>
      <SettingsDialogContent
        ctx={props.context}
        settings={props.settings}
        isClosed={() => closedSignal() || props.handle.isClosed()}
        onClose={() => props.handle.close()}
      />
    </Show>
  )
}

function AutomationDialogRoot(props: {
  deps: AutomationDialogDeps
  target: DialogTarget
  handle: InternalDialogHandle
}) {
  const ctx = props.deps.ctx
  const locale = () => props.deps.getOptions().locale

  const [view, setView] = createSignal<"detail" | "confirmDelete" | "form">(
    props.target.type === "create" ? "form" : "detail",
  )
  const [currentItem, setCurrentItem] = createSignal<AutomationInfo | undefined>(
    props.target.type === "detail" ? props.target.item : undefined,
  )
  const [formMode, setFormMode] = createSignal<SubmitFormMode | null>(
    props.target.type === "create"
      ? { kind: "create", scope: { directory: props.deps.directory, sessionID: props.deps.currentSessionID } }
      : null,
  )
  const [busyAction, setBusyAction] = createSignal<LifecycleAction | null>(null)
  const [formBusy, setFormBusy] = createSignal(false)
  const [closedSignal, setClosedSignal] = createSignal(false)

  const isClosed = () => props.handle.isClosed()

  const unsubscribeClosed = props.handle.onClosed(() => setClosedSignal(true))

  const disposeEscapeLayer = registerModalKeymapLayer(
    ctx,
    buildEscapeKeymapLayer({
      isClosed: () => closedSignal() || props.handle.isClosed(),
      isBusy: () => formBusy() || busyAction() !== null,
      close: () => props.handle.close(),
    }),
  )
  // Dispose the modal layer as soon as the handle closes, even if the host
  // keeps the component mounted longer than the active dialog.
  createEffect(() => {
    if (closedSignal()) disposeEscapeLayer()
  })
  onCleanup(() => {
    disposeEscapeLayer()
    unsubscribeClosed()
    props.handle.teardown()
  })

  const hooks: LifecycleUiHooks = {
    isClosed,
    onBusyChange: (action) => {
      if (!isClosed()) setBusyAction(action)
    },
    onSuccessItem: (item) => {
      if (!isClosed() && item !== undefined) setCurrentItem(item)
    },
    onCloseDialog: () => {
      if (!isClosed()) props.handle.close()
    },
    toastError: (message) => {
      if (isClosed()) return
      ctx.ui.toast.show({ title: t(locale(), "actionFailed"), message, variant: "error" })
    },
  }

  const statesFor = (item: AutomationInfo): DetailActionStates =>
    detailActionStates(item, { busyAction: busyAction(), locked: props.deps.runner.isLocked(item.id) })

  const onDetailPress = (action: keyof DetailActionStates) => {
    const item = currentItem()
    if (!item || isClosed()) return
    if (!statesFor(item)[action].enabled) return
    if (action === "edit") {
      if (!canEditAutomation(item).ok) return
      setFormMode({
        kind: "update",
        automationID: item.id,
        initial: initialFormState(item),
        existing: item,
      })
      setFormBusy(false)
      setView("form")
      return
    }
    if (action === "delete") {
      setView("confirmDelete")
      return
    }
    if (action === "pause" || action === "resume" || action === "run") {
      void props.deps.runner.run(action, { id: item.id, name: item.name }, hooks)
    }
  }

  const onConfirmDelete = () => {
    const item = currentItem()
    if (!item || isClosed()) return
    if (busyAction() !== null || props.deps.runner.isLocked(item.id)) return
    void props.deps.runner.run("delete", { id: item.id, name: item.name }, hooks)
  }

  const onCancelConfirm = () => {
    if (isClosed() || busyAction() !== null) return
    if (cancelTargetView("confirmDelete") === "detail") setView("detail")
    else props.handle.close()
  }

  const onFormCancel = () => {
    if (isClosed() || formBusy() || view() !== "form") return
    const mode = formMode()
    const destination = cancelTargetView("form", mode && mode.kind === "update" ? "edit" : "create")
    if (destination === "detail" && currentItem()) setView("detail")
    else props.handle.close()
  }

  const onFormBusyChange = (busy: boolean) => {
    if (!isClosed()) setFormBusy(busy)
  }

  const onFormSuccessClose = () => {
    props.handle.close()
  }

  return (
    <Show when={!closedSignal() && !props.handle.isClosed()}>
      <Switch>
        <Match when={view() === "form" ? formMode() : undefined}>
          {(mode) => (
            <FormView
              ctx={ctx}
              locale={locale()}
              mode={mode()}
              busy={formBusy()}
              onBusyChange={onFormBusyChange}
              isClosed={isClosed}
              isFormActive={() => view() === "form"}
              api={props.deps.api}
              refreshList={props.deps.refreshList}
              onSuccessClose={onFormSuccessClose}
              onCancel={onFormCancel}
            />
          )}
        </Match>
        <Match when={view() === "confirmDelete" ? currentItem() : undefined}>
          {(item) => (
            <ConfirmDeleteView
              ctx={ctx}
              locale={locale()}
              model={buildConfirmDeleteModel(item(), locale())}
              busy={busyAction() === "delete" || props.deps.runner.isLocked(item().id)}
              onConfirm={onConfirmDelete}
              onCancel={onCancelConfirm}
            />
          )}
        </Match>
        <Match when={view() === "detail" ? currentItem() : undefined}>
          {(item) => (
            <DetailView
              ctx={ctx}
              locale={locale()}
              item={item()}
              states={statesFor(item())}
              currentSessionID={props.deps.currentSessionID}
              onPress={onDetailPress}
              onClose={() => props.handle.close()}
            />
          )}
        </Match>
      </Switch>
    </Show>
  )
}
