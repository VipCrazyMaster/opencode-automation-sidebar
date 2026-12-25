/** @jsxImportSource @opentui/solid */
import { For, createSignal, onCleanup } from "solid-js"
import type { KeyEvent } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import type { SettingsController } from "../settings-controller"
import type { BooleanSettingKey } from "../settings"
import { MAX_VISIBLE_ROWS_MAX, MAX_VISIBLE_ROWS_MIN } from "../settings"
import { nextFocusIndex, registerModalKeymapLayer } from "./focus"
import { t, type StringKey } from "../i18n"
import { themeColor } from "../theme"
import { leftClick } from "../components/click"

export type SettingsFocusField =
  | "autoHide"
  | "collapsible"
  | "showDone"
  | "locale"
  | "maxVisibleRows"
  | "reset"
  | "close"

export const SETTINGS_FOCUS_SEQUENCE: readonly SettingsFocusField[] = [
  "autoHide",
  "collapsible",
  "showDone",
  "locale",
  "maxVisibleRows",
  "reset",
  "close",
]

const TOGGLE_FIELDS: ReadonlyArray<{ field: BooleanSettingKey; labelKey: StringKey }> = [
  { field: "autoHide", labelKey: "settingAutoHide" },
  { field: "collapsible", labelKey: "settingCollapsible" },
  { field: "showDone", labelKey: "settingShowDone" },
]

export interface SettingsDialogContentProps {
  ctx: Plugin.Context
  settings: SettingsController
  isClosed: () => boolean
  onClose: () => void
}

export function SettingsDialogContent(props: SettingsDialogContentProps) {
  const theme = () => props.ctx.theme
  const [alive, setAlive] = createSignal(true)
  const [focus, setFocus] = createSignal<SettingsFocusField>("autoHide")

  const effective = () => props.settings.getEffective()
  const locale = () => effective().locale
  const isActive = () => alive() && !props.isClosed()

  const moveFocus = (delta: 1 | -1) => {
    const sequence = SETTINGS_FOCUS_SEQUENCE
    const index = sequence.indexOf(focus())
    const next = nextFocusIndex(index < 0 ? 0 : index, delta, sequence.length)
    setFocus(sequence[next])
  }

  const decRows = () => {
    if (effective().maxVisibleRows <= MAX_VISIBLE_ROWS_MIN) return
    props.settings.stepMaxVisibleRows(-1)
  }
  const incRows = () => {
    if (effective().maxVisibleRows >= MAX_VISIBLE_ROWS_MAX) return
    props.settings.stepMaxVisibleRows(1)
  }

  const activate = (field: SettingsFocusField) => {
    if (!isActive()) return
    if (field === "autoHide" || field === "collapsible" || field === "showDone") {
      props.settings.toggleBoolean(field)
    } else if (field === "locale") {
      props.settings.setLocale(locale() === "zh" ? "en" : "zh")
    } else if (field === "maxVisibleRows") {
      // Enter/Space on the stepper itself does not change the value; arrows do.
    } else if (field === "reset") {
      props.settings.resetOverrides()
    } else if (field === "close") {
      props.onClose()
    }
  }

  const disposeLayer = registerModalKeymapLayer(props.ctx, () => ({
    mode: "modal",
    priority: 11,
    enabled: () => isActive(),
    commands: [
      {
        bind: "tab",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          moveFocus(1)
        },
      },
      {
        bind: "shift+tab",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          moveFocus(-1)
        },
      },
      {
        bind: "return,space",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          activate(focus())
        },
      },
      {
        bind: "left",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive() || focus() !== "maxVisibleRows") return false
          event?.preventDefault()
          decRows()
        },
      },
      {
        bind: "right",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive() || focus() !== "maxVisibleRows") return false
          event?.preventDefault()
          incRows()
        },
      },
      {
        bind: "escape",
        run: (_input?: string, event?: KeyEvent) => {
          if (!isActive()) return false
          event?.preventDefault()
          props.onClose()
        },
      },
    ],
  }))
  onCleanup(() => {
    setAlive(false)
    disposeLayer()
  })

  const clickFocus = (field: SettingsFocusField) => (event: Parameters<typeof leftClick>[0]) =>
    leftClick(event, () => setFocus(field))

  const prefix = (field: SettingsFocusField) => (focus() === field ? "▶ " : "  ")

  return (
    <box flexDirection="column" flexShrink={0} gap={0} padding={1}>
      <text fg={themeColor(theme(), "base")} selectable={false}>
        <b>{t(locale(), "settingsTitle")}</b>
      </text>
      <text wrapMode="word" fg={themeColor(theme(), "muted")} selectable={false}>
        {t(locale(), "settingImmediateHint")}
      </text>

      <For each={TOGGLE_FIELDS}>
        {(entry) => {
          const value = () => Boolean(effective()[entry.field])
          return (
            <text
              id={`automation-settings.${entry.field}`}
              selectable={false}
              onMouseUp={(event) =>
                leftClick(event, () => {
                  setFocus(entry.field)
                  props.settings.toggleBoolean(entry.field)
                })
              }
              fg={themeColor(theme(), "base")}
            >
              {`${prefix(entry.field)}[${value() ? "x" : " "}] ${t(locale(), entry.labelKey)}: ${t(
                locale(),
                value() ? "settingOn" : "settingOff",
              )}`}
            </text>
          )
        }}
      </For>

      <box flexDirection="column" flexShrink={0} gap={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false} onMouseUp={clickFocus("locale")}>
          {`${prefix("locale")}${t(locale(), "settingLocale")}:`}
        </text>
        <box flexDirection="row" flexShrink={0} gap={2}>
          <text
            id="automation-settings.locale-zh"
            selectable={false}
            onMouseUp={(event) =>
              leftClick(event, () => {
                setFocus("locale")
                props.settings.setLocale("zh")
              })
            }
            fg={themeColor(theme(), locale() === "zh" ? "success" : "muted")}
          >
            {`${locale() === "zh" ? "(●)" : "( )"} ${t(locale(), "settingLocaleZh")}`}
          </text>
          <text
            id="automation-settings.locale-en"
            selectable={false}
            onMouseUp={(event) =>
              leftClick(event, () => {
                setFocus("locale")
                props.settings.setLocale("en")
              })
            }
            fg={themeColor(theme(), locale() === "en" ? "success" : "muted")}
          >
            {`${locale() === "en" ? "(●)" : "( )"} ${t(locale(), "settingLocaleEn")}`}
          </text>
        </box>
      </box>

      <box flexDirection="column" flexShrink={0} gap={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false} onMouseUp={clickFocus("maxVisibleRows")}>
          {`${prefix("maxVisibleRows")}${t(locale(), "settingMaxVisibleRows")}:`}
        </text>
        <box flexDirection="row" flexShrink={0} gap={1}>
          <text
            id="automation-settings.max-rows-dec"
            selectable={false}
            onMouseUp={(event) => leftClick(event, () => { setFocus("maxVisibleRows"); decRows() })}
            fg={themeColor(theme(), effective().maxVisibleRows <= MAX_VISIBLE_ROWS_MIN ? "faint" : "base")}
          >
            [ − ]
          </text>
          <text id="automation-settings.max-rows-value" selectable={false} fg={themeColor(theme(), "base")}>
            {String(effective().maxVisibleRows)}
          </text>
          <text
            id="automation-settings.max-rows-inc"
            selectable={false}
            onMouseUp={(event) => leftClick(event, () => { setFocus("maxVisibleRows"); incRows() })}
            fg={themeColor(theme(), effective().maxVisibleRows >= MAX_VISIBLE_ROWS_MAX ? "faint" : "base")}
          >
            [ + ]
          </text>
        </box>
      </box>

      <box flexDirection="row" flexShrink={0} gap={2} paddingTop={1}>
        <text
          id="automation-settings.reset"
          selectable={false}
          onMouseUp={(event) =>
            leftClick(event, () => {
              setFocus("reset")
              props.settings.resetOverrides()
            })
          }
          fg={themeColor(theme(), "base")}
        >
          {`${prefix("reset")}${t(locale(), "settingReset")}`}
        </text>
        <text
          id="automation-settings.close"
          selectable={false}
          onMouseUp={(event) => leftClick(event, () => props.onClose())}
          fg={themeColor(theme(), "base")}
        >
          {`${prefix("close")}${t(locale(), "settingClose")}`}
        </text>
      </box>
    </box>
  )
}
