import { describe, expect, test } from "bun:test"
import { DEFAULT_OPTIONS, parseOptions } from "../src/options"

describe("parseOptions", () => {
  test("non-object raw values fall back to defaults", () => {
    for (const raw of [undefined, null, 5, "autoHide", true, [], [1, 2]]) {
      expect(parseOptions(raw)).toEqual(DEFAULT_OPTIONS)
    }
  })

  test("defaults match the spec", () => {
    expect(DEFAULT_OPTIONS).toEqual({
      autoHide: true,
      collapsible: true,
      showDone: false,
      maxVisibleRows: 8,
      locale: "zh",
      confirmDelete: true,
    })
  })

  test("accepts all valid fields", () => {
    expect(
      parseOptions({
        autoHide: false,
        collapsible: false,
        showDone: true,
        maxVisibleRows: 12,
        locale: "en",
        confirmDelete: false,
      }),
    ).toEqual({
      autoHide: false,
      collapsible: false,
      showDone: true,
      maxVisibleRows: 12,
      locale: "en",
      confirmDelete: false,
    })
  })

  test("invalid fields fall back independently without polluting valid ones", () => {
    expect(parseOptions({ autoHide: "no", collapsible: 0, showDone: true, maxVisibleRows: 3, locale: "en" })).toEqual({
      autoHide: true,
      collapsible: true,
      showDone: true,
      maxVisibleRows: 3,
      locale: "en",
      confirmDelete: true,
    })
  })

  test("maxVisibleRows accepts integers 1..50 and rejects everything else", () => {
    expect(parseOptions({ maxVisibleRows: 1 }).maxVisibleRows).toBe(1)
    expect(parseOptions({ maxVisibleRows: 50 }).maxVisibleRows).toBe(50)
    for (const bad of [0, -1, 1.5, 51, Number.NaN, Number.POSITIVE_INFINITY, "8", true, null]) {
      expect(parseOptions({ maxVisibleRows: bad }).maxVisibleRows).toBe(8)
    }
  })

  test("locale only accepts zh or en", () => {
    expect(parseOptions({ locale: "en" }).locale).toBe("en")
    expect(parseOptions({ locale: "zh" }).locale).toBe("zh")
    for (const bad of ["fr", "EN", "zh-CN", 1, null, true]) {
      expect(parseOptions({ locale: bad }).locale).toBe("zh")
    }
  })

  test("boolean fields require real booleans", () => {
    expect(parseOptions({ autoHide: 0, collapsible: "", showDone: "true", confirmDelete: 1 })).toEqual(DEFAULT_OPTIONS)
  })

  test("returns a fresh object each call", () => {
    const first = parseOptions({})
    first.autoHide = false
    expect(parseOptions({}).autoHide).toBe(true)
    expect(DEFAULT_OPTIONS.autoHide).toBe(true)
  })
})
