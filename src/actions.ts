import type { AutomationApi } from "./api"
import type { AutomationInfo, LifecycleAction } from "./types"
import { normalizeApiError } from "./errors"

export interface LifecycleUiHooks {
  isClosed: () => boolean
  onBusyChange: (busyAction: LifecycleAction | null) => void
  onSuccessItem: (item: AutomationInfo | undefined) => void
  onCloseDialog: () => void
  toastError: (safeMessage: string) => void
}

export interface ActionRunner {
  run(action: LifecycleAction, target: { id: string; name: string }, hooks: LifecycleUiHooks): Promise<{ ok: boolean }>
  isLocked(id: string): boolean
}

/**
 * Serializes lifecycle mutations per automation id. A successful mutation
 * ALWAYS refreshes the list exactly once, even when the dialog was closed
 * meanwhile; `isClosed` only guards UI hooks.
 */
export function createActionRunner(deps: {
  api: Pick<AutomationApi, "pause" | "resume" | "run" | "delete">
  refreshList: () => Promise<void>
}): ActionRunner {
  const lockedIds = new Set<string>()

  return {
    async run(action, target, hooks) {
      if (lockedIds.has(target.id)) return { ok: false }
      lockedIds.add(target.id)
      if (!hooks.isClosed()) hooks.onBusyChange(action)
      try {
        let item: AutomationInfo | undefined
        if (action === "pause") item = await deps.api.pause({ automationID: target.id })
        else if (action === "resume") item = await deps.api.resume({ automationID: target.id })
        else if (action === "run") item = await deps.api.run({ automationID: target.id })
        else await deps.api.delete({ automationID: target.id })

        try {
          await deps.refreshList()
        } catch {
          // A refresh transport failure does not turn a successful mutation into an error.
        }

        if (!hooks.isClosed()) {
          hooks.onSuccessItem(action === "delete" ? undefined : item)
          if (action === "delete") hooks.onCloseDialog()
        }
        return { ok: true }
      } catch (error) {
        if (!hooks.isClosed()) hooks.toastError(normalizeApiError(error).safeMessage)
        return { ok: false }
      } finally {
        lockedIds.delete(target.id)
        if (!hooks.isClosed()) hooks.onBusyChange(null)
      }
    },
    isLocked(id) {
      return lockedIds.has(id)
    },
  }
}
