/** @jsxImportSource @opentui/solid */
import { For, Show, createMemo, createSignal } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"
import type { AutomationInfo } from "../types"
import type { DetailActionStates, Tone } from "../rows"
import {
  buildDetailModel,
  detailActionLabel,
  isCurrentSessionAutomation,
} from "../rows"
import { statusLabel } from "../format"
import { t, type Locale } from "../i18n"
import { themeColor } from "../theme"
import { leftClick } from "../components/click"

export interface DetailViewProps {
  ctx: Plugin.Context
  locale: Locale
  item: AutomationInfo
  states: DetailActionStates
  currentSessionID?: string
  onPress: (action: keyof DetailActionStates) => void
  onClose: () => void
}

const ACTION_KEYS: ReadonlyArray<keyof DetailActionStates> = ["pause", "resume", "run", "edit", "delete"]

interface FieldRow {
  label: string
  value: string
  tone?: Tone
}

export function DetailView(props: DetailViewProps) {
  const ctx = props.ctx
  const theme = () => ctx.theme
  const [expanded, setExpanded] = createSignal(false)

  const model = createMemo(() => buildDetailModel(props.item, props.locale, Date.now()))

  const fields = createMemo<FieldRow[]>(() => {
    const m = model()
    const locale = props.locale
    return [
      { label: t(locale, "fieldName"), value: m.name },
      { label: t(locale, "labelStatus"), value: `${statusLabel(m.status, locale)}${m.running ? " ⟳" : ""}` },
      { label: t(locale, "labelId"), value: m.id },
      { label: t(locale, "labelTrigger"), value: m.triggerText },
      { label: t(locale, "labelTz"), value: m.tz },
      { label: t(locale, "labelAction"), value: m.actionText },
      { label: t(locale, "labelDirectory"), value: m.directory },
      { label: t(locale, "labelExpires"), value: m.expiresText },
      { label: t(locale, "labelTimeout"), value: m.timeout },
      { label: t(locale, "labelRunCount"), value: String(m.runCount) },
      { label: t(locale, "labelLastRunAt"), value: m.lastRunAt },
      {
        label: t(locale, "labelLastOutcome"),
        value: m.lastOutcome,
        tone: props.item.lastOutcome === "failed" ? "warning" : undefined,
      },
      { label: t(locale, "labelRunning"), value: m.running ? t(locale, "yes") : t(locale, "no") },
    ]
  })

  const isCurrent = () => isCurrentSessionAutomation(props.item, props.currentSessionID)
  const hasOutput = () => typeof props.item.lastOutput === "string" && props.item.lastOutput.length > 0

  return (
    <box flexDirection="column" flexShrink={0} gap={0} padding={1}>
      <box flexDirection="row" flexShrink={0} gap={1}>
        <text fg={themeColor(theme(), "base")} selectable={false}>
          <b>{t(props.locale, "detailTitle")}</b>
        </text>
        <Show when={isCurrent()}>
          <text fg={themeColor(theme(), "info")} selectable={false}>
            {`· ${t(props.locale, "thisSessionMark")}`}
          </text>
        </Show>
        <text
          id="automation-detail.close"
          flexGrow={1}
          textAlign="right"
          selectable={false}
          onMouseUp={(event) => leftClick(event, () => props.onClose())}
          fg={themeColor(theme(), "muted")}
        >
          {t(props.locale, "close")}
        </text>
      </box>

      <For each={fields()}>
        {(field) => (
          <text wrapMode="word">
            <span style={{ fg: themeColor(theme(), "muted") }}>{`${field.label}: `}</span>
            <span style={{ fg: themeColor(theme(), field.tone ?? "base") }}>{field.value}</span>
          </text>
        )}
      </For>

      <Show when={props.item.trigger.type === "event" || model().editDisabledReason === "event-trigger"}>
        <text wrapMode="word" fg={themeColor(theme(), "warning")}>
          {t(props.locale, "eventTriggerNote")}
        </text>
      </Show>
      <Show when={props.item.action.type === "code" || model().editDisabledReason === "code-action"}>
        <text wrapMode="word" fg={themeColor(theme(), "warning")}>
          {t(props.locale, "codeActionNote")}
        </text>
      </Show>

      <box flexDirection="row" flexShrink={0} gap={2}>
        <For each={ACTION_KEYS}>
          {(key) => {
            const st = () => props.states[key]
            const tone = (): Tone => {
              const state = st()
              if (state.busy) return "info"
              return state.enabled ? "base" : "muted"
            }
            return (
              <text
                id={`automation-detail.${key}`}
                selectable={false}
                onMouseUp={(event) =>
                  leftClick(event, () => {
                    const state = st()
                    if (!state.enabled) return
                    props.onPress(key)
                  })
                }
                fg={themeColor(theme(), tone())}
              >
                {detailActionLabel(key, st(), props.locale)}
              </text>
            )
          }}
        </For>
      </box>

      <box flexDirection="column" flexShrink={0} gap={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelLastOutput")}
        </text>
        <Show
          when={hasOutput()}
          fallback={
            <text fg={themeColor(theme(), "faint")} selectable={false}>
              {t(props.locale, "outputEmpty")}
            </text>
          }
        >
          <Show
            when={expanded()}
            fallback={
              <text wrapMode="word" selectable={false} fg={themeColor(theme(), "base")}>
                {model().lastOutputPreview}
              </text>
            }
          >
            <scrollbox height={8} width="100%" scrollX={false}>
              <text wrapMode="word" selectable={false} fg={themeColor(theme(), "base")}>
                {String(props.item.lastOutput ?? "")}
              </text>
            </scrollbox>
          </Show>
          <text
            id="automation-detail.toggle-output"
            selectable={false}
            onMouseUp={(event) => leftClick(event, () => setExpanded(!expanded()))}
            fg={themeColor(theme(), "info")}
          >
            {expanded() ? t(props.locale, "hideFullOutput") : t(props.locale, "showFullOutput")}
          </text>
        </Show>
      </box>
    </box>
  )
}
