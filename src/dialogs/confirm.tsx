/** @jsxImportSource @opentui/solid */
import type { Plugin } from "@opencode/plugin/tui"
import { t, type Locale } from "../i18n"
import { themeColor } from "../theme"
import { leftClick } from "../components/click"

export interface ConfirmDeleteViewProps {
  ctx: Plugin.Context
  locale: Locale
  model: { title: string; message: string; confirmLabel: string; cancelLabel: string }
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDeleteView(props: ConfirmDeleteViewProps) {
  const theme = () => props.ctx.theme
  return (
    <box flexDirection="column" flexShrink={0} gap={1} padding={1}>
      <text fg={themeColor(theme(), "base")} selectable={false}>
        <b>{props.model.title}</b>
      </text>
      <text wrapMode="word" fg={themeColor(theme(), "base")}>
        {props.model.message}
      </text>
      <box flexDirection="row" flexShrink={0} gap={2}>
        <text
          id="automation-confirm.confirm"
          selectable={false}
          onMouseUp={(event) =>
            leftClick(event, () => {
              if (props.busy) return
              props.onConfirm()
            })
          }
          fg={themeColor(theme(), props.busy ? "muted" : "error")}
        >
          {props.busy ? `⟳ ${t(props.locale, "runningAction")}` : props.model.confirmLabel}
        </text>
        <text
          id="automation-confirm.cancel"
          selectable={false}
          onMouseUp={(event) =>
            leftClick(event, () => {
              if (props.busy) return
              props.onCancel()
            })
          }
          fg={themeColor(theme(), props.busy ? "muted" : "base")}
        >
          {props.model.cancelLabel}
        </text>
      </box>
    </box>
  )
}
