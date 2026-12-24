import type { MouseEvent } from "@opentui/core"

/**
 * Left-click helper: accepts MouseButton.LEFT (0) and a missing button field,
 * prevents default and stops propagation before running the action.
 */
export function leftClick(event: MouseEvent | undefined, action: () => void): void {
  if (event) {
    const button = (event as { readonly button?: number }).button
    if (button !== undefined && button !== 0) return
    event.preventDefault()
    event.stopPropagation()
  }
  action()
}
