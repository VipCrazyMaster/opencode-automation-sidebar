/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { AutomationSidebar } from "./src/components/sidebar"
import { closeActiveAutomationDialog } from "./src/dialogs/automation-dialog"
import { parseOptions } from "./src/options"

export default Plugin.define({
  id: "local.sidebar.automation",
  setup(context) {
    const options = parseOptions(context.options)
    const remove: (() => void) | void = context.ui.slot({
      append: "sidebar.content",
      render: (props) => (
        <AutomationSidebar context={context} options={options} sessionID={props.sessionID} />
      ),
    })
    return () => {
      closeActiveAutomationDialog()
      if (typeof remove === "function") remove()
    }
  },
})
