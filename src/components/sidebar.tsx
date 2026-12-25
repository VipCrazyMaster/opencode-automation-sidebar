/** @jsxImportSource @opentui/solid */
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"
import { createAutomationApi } from "../api"
import { createActionRunner } from "../actions"
import { createRefreshController, type RefreshState } from "../refresh"
import {
  buildRowModel,
  computeSectionVisibility,
  filterVisibleAutomations,
  selectVisibleRows,
} from "../rows"
import { effectiveCollapsed, createUiStateStore } from "../storage"
import { t } from "../i18n"
import { themeColor } from "../theme"
import type { AutomationInfo } from "../types"
import { openAutomationDialog, type AutomationDialogDeps } from "../dialogs/automation-dialog"
import type { SettingsController } from "../settings-controller"
import { leftClick } from "./click"
import { RefreshSpinner } from "./refresh-spinner"

export interface AutomationSidebarProps {
  context: Plugin.Context
  settings: SettingsController
  sessionID?: string
}

// Overall line1 budget stays within ~30 cols (badge prefix + name + current-session mark).
const MAX_NAME_COLS = 24

export function AutomationSidebar(props: AutomationSidebarProps) {
  const ctx = props.context
  const opts = () => props.settings.getEffective()

  const sessionID = () => (typeof props.sessionID === "string" ? props.sessionID : "")

  const directory = createMemo(() => {
    const sid = sessionID()
    const session = sid ? ctx.data?.session?.get(sid) : undefined
    const sessionDirectory = session?.location?.directory
    const locationDirectory = ctx.location?.directory
    const defaultDirectory = ctx.data?.location?.default?.()?.directory
    return sessionDirectory ?? locationDirectory ?? defaultDirectory ?? ""
  })

  const api = createMemo(() => createAutomationApi(ctx.client))

  const controller = createRefreshController({
    fetchList: (input) => api().list(input),
    getDirectory: () => directory(),
  })
  const [state, setState] = createSignal<RefreshState<AutomationInfo>>(controller.getState())
  const unsubscribe = controller.subscribe((next) => setState(next))

  const uiStore = createUiStateStore(ctx.storage)

  const runner = createActionRunner({
    api: api(),
    refreshList: () => controller.refresh("mutation"),
  })

  const filtered = createMemo(() => filterVisibleAutomations(state().items, { showDone: opts().showDone }))
  const selection = createMemo(() => selectVisibleRows(filtered(), opts().maxVisibleRows))
  const collapsed = () => effectiveCollapsed(uiStore.getCollapsed(), opts().collapsible)
  const mode = createMemo(() =>
    computeSectionVisibility({
      status: state().status,
      autoHide: opts().autoHide,
      collapsed: collapsed(),
      filteredCount: filtered().length,
      hasDirectory: directory().length > 0,
    }),
  )

  const rowModels = createMemo(() => {
    const now = Date.now()
    const currentSessionID = sessionID() || undefined
    return selection().rows.map((item) => ({
      item,
      model: buildRowModel(item, {
        now,
        currentSessionID,
        maxNameCols: MAX_NAME_COLS,
        locale: opts().locale,
      }),
    }))
  })

  // Refresh on mount and whenever the resolved project directory changes.
  // A directory switch clears stale rows and invalidates in-flight responses.
  let lastDirectory: string | undefined
  createEffect(() => {
    const current = directory()
    if (current === lastDirectory) return
    const hadPrevious = lastDirectory !== undefined
    lastDirectory = current
    if (hadPrevious) controller.reset()
    if (current) void controller.refresh(hadPrevious ? "directory" : "mount")
  })

  onCleanup(() => {
    unsubscribe()
    controller.dispose()
  })

  const refreshManual = () => {
    void controller.refresh("manual")
  }
  const refreshHeader = () => {
    void controller.refresh("header")
  }
  const toggleCollapsed = () => {
    if (!opts().collapsible) return
    uiStore.setCollapsed(!uiStore.getCollapsed())
  }

  const dialogDeps = (): AutomationDialogDeps => ({
    ctx,
    getOptions: () => props.settings.getEffective(),
    directory: directory(),
    currentSessionID: sessionID() || undefined,
    api: api(),
    runner,
    refreshList: () => controller.refresh("mutation"),
  })

  const openDetail = (item: AutomationInfo) => {
    openAutomationDialog(dialogDeps(), { type: "detail", item })
  }
  const openCreate = () => {
    openAutomationDialog(dialogDeps(), { type: "create" })
  }

  return (
    <Show when={mode() !== "hidden"}>
      <box flexDirection="column" flexShrink={0} gap={0}>
        <box flexDirection="row" flexShrink={0} gap={1}>
          <Show when={opts().collapsible}>
            <text
              id="automation-sidebar.toggle"
              selectable={false}
              onMouseUp={(event) => leftClick(event, toggleCollapsed)}
              fg={themeColor(ctx.theme, "base")}
            >
              {collapsed() ? "▶" : "▼"}
            </text>
          </Show>
          <text
            id="automation-sidebar.title"
            selectable={false}
            onMouseUp={(event) => leftClick(event, refreshHeader)}
            fg={themeColor(ctx.theme, "base")}
          >
            {`${t(opts().locale, "sectionTitle")} (${filtered().length})`}
          </text>
          <box flexGrow={1} />
          <RefreshSpinner
            id="automation-sidebar.refresh"
            active={() => state().status === "loading"}
            fg={themeColor(ctx.theme, "muted")}
            onMouseUp={(event) => leftClick(event, refreshManual)}
          />
          <text
            id="automation-sidebar.create"
            selectable={false}
            onMouseUp={(event) => leftClick(event, openCreate)}
            fg={themeColor(ctx.theme, "success")}
          >
            ＋
          </text>
        </box>

        <Show when={mode() === "loading"}>
          <text fg={themeColor(ctx.theme, "muted")}>{t(opts().locale, "loading")}</text>
        </Show>

        <Show when={mode() === "disabled"}>
          <text wrapMode="word" fg={themeColor(ctx.theme, "warning")}>
            {t(opts().locale, "disabledHint")}
          </text>
        </Show>

        <Show when={mode() === "error"}>
          <text
            id="automation-sidebar.retry"
            selectable={false}
            wrapMode="word"
            onMouseUp={(event) => leftClick(event, refreshManual)}
            fg={themeColor(ctx.theme, "error")}
          >
            {t(opts().locale, "loadError")}
          </text>
          <Show when={state().errorMessage}>
            <text wrapMode="word" fg={themeColor(ctx.theme, "muted")}>
              {state().errorMessage}
            </text>
          </Show>
        </Show>

        <Show when={mode() === "full"}>
          <For each={rowModels()}>
            {(row) => (
              <box
                id={`automation-sidebar.row.${row.item.id}`}
                flexDirection="column"
                flexShrink={0}
                onMouseUp={(event) => leftClick(event, () => openDetail(row.item))}
              >
                <text wrapMode="none" selectable={false} fg={themeColor(ctx.theme, row.model.line1Tone)}>
                  {row.model.line1}
                </text>
                <text wrapMode="none" selectable={false} fg={themeColor(ctx.theme, row.model.line2Tone)}>
                  {row.model.line2}
                </text>
              </box>
            )}
          </For>
          <Show when={selection().hiddenCount > 0}>
            <text fg={themeColor(ctx.theme, "muted")}>
              {t(opts().locale, "moreItems", { count: selection().hiddenCount })}
            </text>
          </Show>
        </Show>
      </box>
    </Show>
  )
}
