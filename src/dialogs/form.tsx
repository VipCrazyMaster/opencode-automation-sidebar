/** @jsxImportSource @opentui/solid */
import { For, Show, createSignal, onCleanup } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"
import type { TextareaRenderable } from "@opentui/core"
import type { AutomationApi } from "../api"
import {
  FORM_ACTION_TYPES,
  FORM_TRIGGER_TYPES,
  initialFormState,
  submitAutomationForm,
  type FormActionType,
  type FormField,
  type FormState,
  type FormTriggerType,
  type SubmitFormMode,
} from "../form"
import {
  buildFormKeymapLayer,
  firstErrorFocus,
  formFocusFields,
  registerModalKeymapLayer,
  type FocusField,
} from "./focus"
import { t, type Locale, type StringKey } from "../i18n"
import { themeColor } from "../theme"
import { leftClick } from "../components/click"

export interface FormViewProps {
  ctx: Plugin.Context
  locale: Locale
  mode: SubmitFormMode
  busy: boolean
  onBusyChange: (busy: boolean) => void
  isClosed: () => boolean
  /** Owned by the dialog root: false once this form view is no longer active. */
  isFormActive: () => boolean
  api: Pick<AutomationApi, "create" | "update">
  refreshList: () => Promise<void>
  onSuccessClose: () => void
  onCancel: () => void
}

function errorFieldFor(key: keyof FormState): FormField | null {
  switch (key) {
    case "name":
    case "at":
    case "every":
    case "cron":
    case "tz":
    case "prompt":
    case "command":
      return key
    case "expiresText":
    case "expiresClear":
      return "expires"
    case "timeout":
      return "timeout"
    default:
      return null
  }
}

export function FormView(props: FormViewProps) {
  const ctx = props.ctx
  const theme = () => ctx.theme

  const [form, setForm] = createSignal<FormState>(
    initialFormState(props.mode.kind === "update" ? props.mode.existing : undefined),
  )
  const [errors, setErrors] = createSignal<Partial<Record<FormField, string>>>({})
  const [activeField, setActiveField] = createSignal<FocusField>("name")
  // Per-form-instance lifetime: a cancelled form's layer stays disabled forever,
  // even if a later form view becomes active while the host keeps old layers.
  const [formAlive, setFormAlive] = createSignal(true)
  let promptArea: TextareaRenderable | undefined

  const isEdit = () => props.mode.kind === "update"
  const hasExistingExpires = () => props.mode.kind === "update" && props.mode.existing.expires != null

  function clearErrors(fields: FormField[]) {
    setErrors((previous) => {
      let changed = false
      const next = { ...previous }
      for (const field of fields) {
        if (field in next) {
          delete next[field]
          changed = true
        }
      }
      return changed ? next : previous
    })
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((previous) => ({ ...previous, [key]: value }))
    if (key === "triggerType") clearErrors(["at", "every", "cron"])
    else if (key === "actionType") clearErrors(["prompt", "command"])
    else {
      const field = errorFieldFor(key)
      if (field) clearErrors([field])
    }
  }

  function submit(): void {
    // Defensive: a stale handler (or late keymap dispatch) must never submit a cancelled form.
    if (!formAlive() || props.isClosed() || !props.isFormActive()) return
    void submitAutomationForm(props.mode, form(), {
      api: props.api,
      refreshList: props.refreshList,
      isClosed: props.isClosed,
      setBusy: (busy) => {
        if (!props.isClosed()) props.onBusyChange(busy)
      },
      onFieldErrors: (fieldErrors) => {
        if (props.isClosed()) return
        setErrors(fieldErrors)
        const focus = firstErrorFocus(fieldErrors)
        if (focus) setActiveField(focus)
      },
      onServerError: (message) => {
        if (props.isClosed()) return
        ctx.ui.toast.show({ title: t(props.locale, "saveFailed"), message, variant: "error" })
      },
      onSuccessClose: () => {
        props.onSuccessClose()
      },
    })
  }

  // Modal keymap layer for Tab/Shift+Tab/Enter-on-button/Ctrl+Enter. The
  // reactive enabled gate follows both dialog-closed and form-active state;
  // the returned disposer (if any) is invoked on cleanup when this view unmounts.
  const disposeFormLayer = registerModalKeymapLayer(
    ctx,
    buildFormKeymapLayer({
      isClosed: () => props.isClosed(),
      isActive: () => formAlive() && !props.isClosed() && props.isFormActive(),
      busy: () => props.busy,
      getActiveField: activeField,
      setActiveField: (field) => setActiveField(field),
      fields: () => formFocusFields(form().expiresClear),
      submit,
      cancel: () => {
        if (!props.busy && formAlive() && !props.isClosed() && props.isFormActive()) props.onCancel()
      },
    }),
  )
  onCleanup(() => {
    setFormAlive(false)
    disposeFormLayer()
  })

  const triggerValue = () => {
    const s = form()
    return s.triggerType === "at" ? s.at : s.triggerType === "every" ? s.every : s.cron
  }
  const setTriggerValue = (value: string) => {
    const type = form().triggerType
    if (type === "at") update("at", value)
    else if (type === "every") update("every", value)
    else update("cron", value)
  }
  const triggerLabel = () => {
    const type = form().triggerType
    return type === "at"
      ? t(props.locale, "labelAt")
      : type === "every"
        ? t(props.locale, "labelEvery")
        : t(props.locale, "labelCron")
  }
  const triggerPlaceholder = () => {
    const type = form().triggerType
    return type === "at"
      ? t(props.locale, "placeholderAt")
      : type === "every"
        ? t(props.locale, "placeholderEvery")
        : t(props.locale, "placeholderCron")
  }
  const triggerError = () => errors().at ?? errors().every ?? errors().cron
  const actionError = () => errors().prompt ?? errors().command

  const focusOnClick = (field: FocusField) => (event: Parameters<typeof leftClick>[0]) =>
    leftClick(event, () => setActiveField(field))

  return (
    <box flexDirection="column" flexShrink={0} gap={0} padding={1}>
      <text fg={themeColor(theme(), "base")} selectable={false}>
        <b>{t(props.locale, isEdit() ? "editTitle" : "createTitle")}</b>
      </text>

      {/* name */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "fieldName")}
        </text>
        <box onMouseUp={focusOnClick("name")}>
          <input
            id="automation-form.name"
            value={form().name}
            placeholder={t(props.locale, "fieldName")}
            focused={activeField() === "name"}
            onInput={(value) => update("name", value)}
            onSubmit={() => {
              if (!props.busy) submit()
            }}
          />
        </box>
        <Show when={errors().name}>
          {(key) => (
            <text wrapMode="word" fg={themeColor(theme(), "error")}>
              {t(props.locale, key() as StringKey)}
            </text>
          )}
        </Show>
      </box>

      {/* trigger type chips (mouse only; Tab focuses the value input) */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelTriggerType")}
        </text>
        <box flexDirection="row" flexShrink={0} gap={2}>
          <For each={FORM_TRIGGER_TYPES}>
            {(type: FormTriggerType) => (
              <text
                id={`automation-form.trigger-${type}`}
                selectable={false}
                onMouseUp={(event) =>
                  leftClick(event, () => {
                    update("triggerType", type)
                    setActiveField("triggerValue")
                  })
                }
                fg={themeColor(theme(), form().triggerType === type ? "success" : "muted")}
              >
                {`${form().triggerType === type ? "(●)" : "( )"} ${type}`}
              </text>
            )}
          </For>
        </box>
        <text wrapMode="word" fg={themeColor(theme(), "muted")}>
          {t(props.locale, "eventTriggerNote")}
        </text>
      </box>

      {/* trigger value */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {triggerLabel()}
        </text>
        <box onMouseUp={focusOnClick("triggerValue")}>
          <input
            id="automation-form.trigger-value"
            value={triggerValue()}
            placeholder={triggerPlaceholder()}
            focused={activeField() === "triggerValue"}
            onInput={setTriggerValue}
            onSubmit={() => {
              if (!props.busy) submit()
            }}
          />
        </box>
        <Show when={triggerError()}>
          {(key) => (
            <text wrapMode="word" fg={themeColor(theme(), "error")}>
              {t(props.locale, key() as StringKey)}
            </text>
          )}
        </Show>
      </box>

      {/* tz */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelTzOptional")}
        </text>
        <box onMouseUp={focusOnClick("tz")}>
          <input
            id="automation-form.tz"
            value={form().tz}
            placeholder={t(props.locale, "tzPlaceholder")}
            focused={activeField() === "tz"}
            onInput={(value) => update("tz", value)}
            onSubmit={() => {
              if (!props.busy) submit()
            }}
          />
        </box>
        <Show when={errors().tz}>
          {(key) => (
            <text wrapMode="word" fg={themeColor(theme(), "error")}>
              {t(props.locale, key() as StringKey)}
            </text>
          )}
        </Show>
      </box>

      {/* action type chips (mouse only; Tab focuses the body input) */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelActionType")}
        </text>
        <box flexDirection="row" flexShrink={0} gap={2}>
          <For each={FORM_ACTION_TYPES}>
            {(type: FormActionType) => (
              <text
                id={`automation-form.action-${type}`}
                selectable={false}
                onMouseUp={(event) =>
                  leftClick(event, () => {
                    update("actionType", type)
                    setActiveField("actionBody")
                  })
                }
                fg={themeColor(theme(), form().actionType === type ? "success" : "muted")}
              >
                {`${form().actionType === type ? "(●)" : "( )"} ${type}`}
              </text>
            )}
          </For>
        </box>
      </box>

      {/* action body */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelActionBody")}
        </text>
        <Show
          when={form().actionType === "prompt"}
          fallback={
            <box onMouseUp={focusOnClick("actionBody")}>
              <input
                id="automation-form.command"
                value={form().command}
                placeholder={t(props.locale, "placeholderCommand")}
                focused={activeField() === "actionBody"}
                onInput={(value) => update("command", value)}
                onSubmit={() => {
                  if (!props.busy) submit()
                }}
              />
            </box>
          }
        >
          <box onMouseUp={focusOnClick("actionBody")}>
            <textarea
              ref={(value: TextareaRenderable) => {
                promptArea = value
              }}
              id="automation-form.prompt"
              initialValue={form().prompt}
              placeholder={t(props.locale, "placeholderPrompt")}
              height={4}
              focused={activeField() === "actionBody"}
              onContentChange={() => update("prompt", promptArea?.plainText ?? "")}
            />
          </box>
        </Show>
        <Show when={actionError()}>
          {(key) => (
            <text wrapMode="word" fg={themeColor(theme(), "error")}>
              {t(props.locale, key() as StringKey)}
            </text>
          )}
        </Show>
      </box>

      {/* expires */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelExpiresOptional")}
        </text>
        <Show when={hasExistingExpires()}>
          <box flexDirection="row" flexShrink={0} gap={1}>
            <text
              id="automation-form.clear-expires"
              selectable={false}
              onMouseUp={(event) =>
                leftClick(event, () => {
                  const next = !form().expiresClear
                  update("expiresClear", next)
                  if (next && activeField() === "expires") setActiveField("timeout")
                })
              }
              fg={themeColor(theme(), form().expiresClear ? "warning" : "muted")}
            >
              {`${form().expiresClear ? "[x]" : "[ ]"} ${t(props.locale, "clearExpires")}`}
            </text>
          </box>
        </Show>
        <box
          onMouseUp={(event) =>
            leftClick(event, () => {
              if (!form().expiresClear) setActiveField("expires")
            })
          }
        >
          <input
            id="automation-form.expires"
            value={form().expiresText}
            placeholder={t(props.locale, "expiresPlaceholder")}
            focused={activeField() === "expires" && !form().expiresClear}
            textColor={themeColor(theme(), form().expiresClear ? "faint" : "base")}
            onInput={(value) => update("expiresText", value)}
            onSubmit={() => {
              if (!props.busy) submit()
            }}
          />
        </box>
        <Show when={hasExistingExpires()}>
          <text wrapMode="word" fg={themeColor(theme(), "muted")}>
            {t(props.locale, "expiresHint")}
          </text>
        </Show>
        <Show when={errors().expires}>
          {(key) => (
            <text wrapMode="word" fg={themeColor(theme(), "error")}>
              {t(props.locale, key() as StringKey)}
            </text>
          )}
        </Show>
      </box>

      {/* timeout */}
      <box flexDirection="column" flexShrink={0}>
        <text fg={themeColor(theme(), "muted")} selectable={false}>
          {t(props.locale, "labelTimeoutOptional")}
        </text>
        <box onMouseUp={focusOnClick("timeout")}>
          <input
            id="automation-form.timeout"
            value={form().timeout}
            placeholder={t(props.locale, "timeoutPlaceholder")}
            focused={activeField() === "timeout"}
            onInput={(value) => update("timeout", value)}
            onSubmit={() => {
              if (!props.busy) submit()
            }}
          />
        </box>
      </box>

      {/* buttons (Enter activates the focused button via the keymap layer) */}
      <box flexDirection="row" flexShrink={0} gap={2} paddingTop={1}>
        <text
          id="automation-form.cancel"
          selectable={false}
          onMouseUp={(event) =>
            leftClick(event, () => {
              if (props.busy) return
              props.onCancel()
            })
          }
          fg={themeColor(theme(), activeField() === "cancelBtn" ? "base" : "muted")}
        >
          {`${activeField() === "cancelBtn" ? "▶ " : ""}${t(props.locale, "cancel")}`}
        </text>
        <text
          id="automation-form.save"
          selectable={false}
          onMouseUp={(event) =>
            leftClick(event, () => {
              if (props.busy) return
              submit()
            })
          }
          fg={themeColor(theme(), props.busy ? "muted" : activeField() === "saveBtn" ? "success" : "base")}
        >
          {`${activeField() === "saveBtn" ? "▶ " : ""}${props.busy ? t(props.locale, "saving") : t(props.locale, "save")}`}
        </text>
      </box>
    </box>
  )
}
