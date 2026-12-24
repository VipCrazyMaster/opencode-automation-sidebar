import type { ResolvedTheme } from "@opencode/theme/tui"
import type { Tone } from "./format"

/** Maps abstract tones onto `context.theme` tokens only (no raw colors). */
export function themeColor(theme: ResolvedTheme, tone: Tone) {
  switch (tone) {
    case "base":
      return theme.text.base
    case "muted":
      return theme.text.muted
    case "faint":
      return theme.text.faint
    case "success":
      return theme.text.feedback.success.base
    case "warning":
      return theme.text.feedback.warning.base
    case "error":
      return theme.text.feedback.error.base
    case "info":
      return theme.text.feedback.info.base
  }
}
