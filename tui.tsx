/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { AutomationSidebar } from "./src/components/sidebar"
import { closeActiveAutomationDialog, openSettingsDialog } from "./src/dialogs/automation-dialog"
import { parseOptions } from "./src/options"
import { registerSettingsCommand } from "./src/settings-command"
import { createSettingsController } from "./src/settings-controller"

export default Plugin.define({
  id: "local.sidebar.automation",
  setup(context) {
    const baseOptions = parseOptions(context.options)
    const settings = createSettingsController({ storage: context.storage, baseOptions })
    const unregisterSettingsCommand = registerSettingsCommand(context, () => {
      openSettingsDialog({ context, settings })
    })
    const remove: (() => void) | void = context.ui.slot({
      append: "sidebar.content",
      render: (props) => (
        <AutomationSidebar context={context} settings={settings} sessionID={props.sessionID} />
      ),
    })
    let cleanedUp = false
    return () => {
      if (cleanedUp) return
      cleanedUp = true
      unregisterSettingsCommand()
      closeActiveAutomationDialog()
      settings.dispose()
      if (typeof remove === "function") remove()
    }
  },
})
