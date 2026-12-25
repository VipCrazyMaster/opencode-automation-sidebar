import type { KeymapCommand, KeymapLayer } from "@opencode/plugin/tui/context"

export const SETTINGS_COMMAND_ID = "local.sidebar.automation.settings"
export const SETTINGS_COMMAND_TITLE = "Automation sidebar settings / 定时任务设置"
export const SETTINGS_COMMAND_DESCRIPTION =
  "Open runtime settings for the Automations sidebar / 打开定时任务侧栏运行时设置"

export interface SettingsCommandHost {
  readonly keymap: {
    readonly layer: (factory: () => KeymapLayer) => unknown
  }
}

export function buildSettingsCommand(onTrigger: () => void): KeymapCommand {
  return {
    id: SETTINGS_COMMAND_ID,
    title: SETTINGS_COMMAND_TITLE,
    description: SETTINGS_COMMAND_DESCRIPTION,
    slash: { name: "automation-sidebar", aliases: ["auto-sidebar"] },
    palette: true,
    bind: false,
    run: () => {
      onTrigger()
    },
  }
}

/**
 * Registers the single global settings command layer. Returns an idempotent
 * disposer: sets the disposed flag first, then invokes any captured host
 * disposer; run handlers become no-ops after dispose.
 */
export function registerSettingsCommand(host: SettingsCommandHost, onOpenSettings: () => void): () => void {
  let disposed = false
  const command = buildSettingsCommand(() => {
    if (disposed) return
    onOpenSettings()
  })
  let returned: unknown
  try {
    returned = host.keymap.layer(() => ({
      mode: "global",
      commands: [command],
    }))
  } catch {
    returned = undefined
  }
  let released = false
  return () => {
    if (released) return
    released = true
    disposed = true
    if (typeof returned === "function") {
      try {
        ;(returned as () => void)()
      } catch {
        // Disposal failures must not break plugin cleanup.
      }
    }
  }
}
