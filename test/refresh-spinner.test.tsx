/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { Show, createSignal } from "solid-js"
import { testRender } from "@opentui/solid"
import {
  IDLE_GLYPH,
  RefreshSpinner,
  SPINNER_FRAMES,
  SPINNER_INTERVAL_MS,
} from "../src/components/refresh-spinner"

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const isSpinnerGlyph = (glyph: string) => (SPINNER_FRAMES as readonly string[]).includes(glyph)

async function tick(view: Awaited<ReturnType<typeof testRender>>) {
  await Promise.resolve()
  await view.renderOnce()
  await view.flush()
}

function spyIntervals() {
  const originalSet = globalThis.setInterval
  const originalClear = globalThis.clearInterval
  let created = 0
  let cleared = 0
  globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
    created++
    return originalSet(...args)
  }) as typeof setInterval
  globalThis.clearInterval = ((id: Parameters<typeof clearInterval>[0]) => {
    cleared++
    return originalClear(id)
  }) as typeof clearInterval
  return {
    created: () => created,
    cleared: () => cleared,
    restore() {
      globalThis.setInterval = originalSet
      globalThis.clearInterval = originalClear
    },
  }
}

describe("RefreshSpinner", () => {
  test("idle renders static ↻ and creates no interval", async () => {
    const spy = spyIntervals()
    const view = await testRender(() => <RefreshSpinner active={() => false} id="spinner" />, {
      width: 10,
      height: 2,
    })
    try {
      await tick(view)
      expect(view.captureCharFrame()).toContain(IDLE_GLYPH)
      expect(spy.created()).toBe(0)
      await sleep(SPINNER_INTERVAL_MS + 40)
      expect(spy.created()).toBe(0)
      expect(view.captureCharFrame()).toContain(IDLE_GLYPH)
    } finally {
      view.renderer.destroy()
      spy.restore()
    }
  })

  test("active animates frames every 100ms, returns to ↻ on settle and stops the timer", async () => {
    const spy = spyIntervals()
    const [active, setActive] = createSignal(true)
    const view = await testRender(() => <RefreshSpinner active={active} id="spinner" />, {
      width: 10,
      height: 2,
    })
    try {
      await tick(view)
      expect(spy.created()).toBe(1)
      expect(view.captureCharFrame()).toContain(SPINNER_FRAMES[0])

      await sleep(SPINNER_INTERVAL_MS + 30)
      await tick(view)
      const animatedFrame = view.captureCharFrame().trim()
      expect(isSpinnerGlyph(animatedFrame)).toBe(true)
      expect(animatedFrame).not.toBe(SPINNER_FRAMES[0])

      setActive(false)
      await tick(view)
      expect(view.captureCharFrame()).toContain(IDLE_GLYPH)
      expect(spy.cleared()).toBeGreaterThanOrEqual(1)
      const clearedAfterSettle = spy.cleared()
      await sleep(SPINNER_INTERVAL_MS + 50)
      await tick(view)
      expect(spy.created()).toBe(1)
      expect(spy.cleared()).toBe(clearedAfterSettle)
      expect(view.captureCharFrame()).toContain(IDLE_GLYPH)

      // Reactivating starts a fresh interval; unmounting the component clears it.
      setActive(true)
      await tick(view)
      expect(spy.created()).toBe(2)
      const clearedBeforeUnmount = spy.cleared()
      setActive(false)
      await tick(view)
      expect(spy.cleared()).toBeGreaterThan(clearedBeforeUnmount)
    } finally {
      view.renderer.destroy()
      spy.restore()
    }
  })

  test("unmount clears the interval while active (no continued frame changes or leak)", async () => {
    const spy = spyIntervals()
    const [show, setShow] = createSignal(true)
    const view = await testRender(
      () => (
        <Show when={show()}>
          <RefreshSpinner active={() => true} id="spinner" />
        </Show>
      ),
      { width: 10, height: 2 },
    )
    try {
      await tick(view)
      expect(spy.created()).toBe(1)
      await sleep(SPINNER_INTERVAL_MS + 30)
      await tick(view)
      const beforeUnmount = view.captureCharFrame().trim()
      expect(isSpinnerGlyph(beforeUnmount)).toBe(true)

      const clearedBefore = spy.cleared()
      setShow(false)
      await tick(view)
      expect(spy.cleared()).toBeGreaterThan(clearedBefore)
      const clearedOnUnmount = spy.cleared()

      await sleep(SPINNER_INTERVAL_MS + 60)
      await tick(view)
      expect(spy.cleared()).toBe(clearedOnUnmount)
      expect(spy.created()).toBe(1)
      expect(view.captureCharFrame()).not.toContain(beforeUnmount)
    } finally {
      view.renderer.destroy()
      spy.restore()
    }
  })
})
