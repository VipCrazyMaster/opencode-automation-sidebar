import { describe, expect, test } from "bun:test"
import type { KeymapLayer } from "@opencode/plugin/tui/context"
import {
  SETTINGS_COMMAND_DESCRIPTION,
  SETTINGS_COMMAND_ID,
  SETTINGS_COMMAND_TITLE,
  buildSettingsCommand,
  registerSettingsCommand,
  type SettingsCommandHost,
} from "../src/settings-command"

function fakeHost(opts: { withDisposer?: boolean; throwOnLayer?: boolean } = {}) {
  let factory: (() => KeymapLayer) | undefined
  let disposeCalls = 0
  let layerCalls = 0
  const host: SettingsCommandHost = {
    keymap: {
      layer(next) {
        layerCalls++
        if (opts.throwOnLayer) throw new Error("layer unavailable")
        factory = next
        if (opts.withDisposer === false) return undefined
        return () => {
          disposeCalls++
        }
      },
    },
  }
  return {
    host,
    factory: () => {
      if (!factory) throw new Error("layer was not registered")
      return factory
    },
    disposeCalls: () => disposeCalls,
    layerCalls: () => layerCalls,
  }
}

describe("buildSettingsCommand", () => {
  test("descriptor matches REQ-015 (slash/palette, no keybinding, bilingual title)", () => {
    let triggered = 0
    const command = buildSettingsCommand(() => {
      triggered++
    })
    expect(command.id).toBe(SETTINGS_COMMAND_ID)
    expect(command.id).toBe("local.sidebar.automation.settings")
    expect(command.title).toBe(SETTINGS_COMMAND_TITLE)
    expect(command.title).toBe("Automation sidebar settings / 定时任务设置")
    expect(command.description).toBe(SETTINGS_COMMAND_DESCRIPTION)
    expect(command.slash).toEqual({ name: "automation-sidebar", aliases: ["auto-sidebar"] })
    expect(command.palette).toBe(true)
    expect(command.bind).toBe(false)
    expect("keys" in command).toBe(false)
    expect(command.run).toBeTypeOf("function")
    command.run?.()
    expect(triggered).toBe(1)
    command.run?.()
    expect(triggered).toBe(2)
  })
})

describe("registerSettingsCommand", () => {
  test("registers exactly one global layer/command and opens on run", () => {
    const fake = fakeHost()
    let opened = 0
    const dispose = registerSettingsCommand(fake.host, () => {
      opened++
    })
    expect(fake.layerCalls()).toBe(1)
    const layer = fake.factory()()
    expect(layer.mode).toBe("global")
    expect(layer.commands).toHaveLength(1)
    const command = layer.commands?.[0]
    expect(command?.id).toBe(SETTINGS_COMMAND_ID)
    expect(command?.slash).toEqual({ name: "automation-sidebar", aliases: ["auto-sidebar"] })
    expect(command?.palette).toBe(true)
    expect(command?.bind).toBe(false)
    expect("keys" in (command ?? {})).toBe(false)
    command?.run?.()
    expect(opened).toBe(1)

    dispose()
    expect(fake.disposeCalls()).toBe(1)
    // Handler becomes a no-op after dispose; disposer is idempotent.
    command?.run?.()
    expect(opened).toBe(1)
    dispose()
    expect(fake.disposeCalls()).toBe(1)
  })

  test("works when host layer returns void or throws", () => {
    const voidHost = fakeHost({ withDisposer: false })
    let opened = 0
    const disposeVoid = registerSettingsCommand(voidHost.host, () => {
      opened++
    })
    voidHost.factory()().commands?.[0]?.run?.()
    expect(opened).toBe(1)
    disposeVoid()
    voidHost.factory()().commands?.[0]?.run?.()
    expect(opened).toBe(1)
    disposeVoid()

    const throwing = fakeHost({ throwOnLayer: true })
    let openedAfterThrow = 0
    const disposeThrow = registerSettingsCommand(throwing.host, () => {
      openedAfterThrow++
    })
    expect(() => disposeThrow()).not.toThrow()
    expect(() => disposeThrow()).not.toThrow()
    expect(openedAfterThrow).toBe(0)
  })

  test("captured host disposer exception does not break cleanup and handler is still dead", () => {
    let opened = 0
    const commandRef: Array<{ run?: () => unknown }> = []
    const host: SettingsCommandHost = {
      keymap: {
        layer(factory) {
          const layer = factory()
          commandRef.push(layer.commands?.[0] ?? {})
          return () => {
            throw new Error("dispose failed")
          }
        },
      },
    }
    const dispose = registerSettingsCommand(host, () => {
      opened++
    })
    expect(() => dispose()).not.toThrow()
    commandRef[0]?.run?.()
    expect(opened).toBe(0)
  })
})
