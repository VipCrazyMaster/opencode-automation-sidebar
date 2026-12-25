/** @jsxImportSource @opentui/solid */
import { createEffect, createSignal, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import type { MouseEvent, RGBA } from "@opentui/core"

/** 10-frame braille spinner, 100ms per frame (only timer permitted in src, CON-008). */
export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const
export const SPINNER_INTERVAL_MS = 100
export const IDLE_GLYPH = "↻"

export interface RefreshSpinnerProps {
  active: Accessor<boolean>
  id?: string
  fg?: RGBA | string
  onMouseUp?: (event: MouseEvent) => void
}

/**
 * Idle: static `↻` with no timer. Active: advances braille frames every
 * 100ms; the interval is cleared when `active` becomes false or on unmount.
 */
export function RefreshSpinner(props: RefreshSpinnerProps) {
  const [frame, setFrame] = createSignal(0)

  createEffect(() => {
    if (!props.active()) {
      setFrame(0)
      return
    }
    setFrame(0)
    const timer = setInterval(() => {
      setFrame((index) => (index + 1) % SPINNER_FRAMES.length)
    }, SPINNER_INTERVAL_MS)
    onCleanup(() => clearInterval(timer))
  })

  return (
    <text id={props.id} selectable={false} onMouseUp={props.onMouseUp} fg={props.fg} flexShrink={0}>
      {props.active() ? SPINNER_FRAMES[frame()] : IDLE_GLYPH}
    </text>
  )
}
