import type { SidebarOptions } from "./options"

export const SETTINGS_STORAGE_KEY = "local.sidebar.automation.settings.v1"

export const MAX_VISIBLE_ROWS_MIN = 1
export const MAX_VISIBLE_ROWS_MAX = 50

/** Whitelisted runtime overrides stored under SETTINGS_STORAGE_KEY. */
export interface RuntimeSettingsOverrides {
  autoHide?: boolean
  collapsible?: boolean
  showDone?: boolean
  locale?: "zh" | "en"
  maxVisibleRows?: number
}

export type BooleanSettingKey = "autoHide" | "collapsible" | "showDone"

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isRowLimit = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= MAX_VISIBLE_ROWS_MIN && value <= MAX_VISIBLE_ROWS_MAX

/**
 * Builds a fresh whitelist object from untrusted input. Invalid fields are
 * dropped individually (never clamped); everything else is ignored.
 */
export function sanitizeSettingsOverrides(raw: unknown): RuntimeSettingsOverrides {
  const out: RuntimeSettingsOverrides = {}
  if (!isPlainObject(raw)) return out
  if (typeof raw.autoHide === "boolean") out.autoHide = raw.autoHide
  if (typeof raw.collapsible === "boolean") out.collapsible = raw.collapsible
  if (typeof raw.showDone === "boolean") out.showDone = raw.showDone
  if (raw.locale === "zh" || raw.locale === "en") out.locale = raw.locale
  if (isRowLimit(raw.maxVisibleRows)) out.maxVisibleRows = raw.maxVisibleRows
  return out
}

/** Sanitized overrides applied field-by-field over validated base options. */
export function mergeSettingsOverrides(
  base: SidebarOptions,
  overrides: RuntimeSettingsOverrides | unknown,
): SidebarOptions {
  const clean = sanitizeSettingsOverrides(overrides)
  return { ...base, ...clean }
}

/** UI stepper bounds: integer 1..50 (NaN falls back to the lower bound). */
export function clampMaxVisibleRows(value: number): number {
  if (Number.isNaN(value)) return MAX_VISIBLE_ROWS_MIN
  const truncated = Math.trunc(value)
  return Math.min(MAX_VISIBLE_ROWS_MAX, Math.max(MAX_VISIBLE_ROWS_MIN, truncated))
}

export function stepMaxVisibleRows(current: number, delta: number): number {
  return clampMaxVisibleRows(current + delta)
}
