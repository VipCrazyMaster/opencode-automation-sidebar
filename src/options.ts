export interface SidebarOptions {
  autoHide: boolean
  collapsible: boolean
  showDone: boolean
  maxVisibleRows: number
  locale: "zh" | "en"
  confirmDelete: boolean
}

export const DEFAULT_OPTIONS: SidebarOptions = {
  autoHide: true,
  collapsible: true,
  showDone: false,
  maxVisibleRows: 8,
  locale: "zh",
  confirmDelete: true,
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Validates each option independently and falls back to its default. */
export function parseOptions(raw: unknown): SidebarOptions {
  if (!isPlainObject(raw)) return { ...DEFAULT_OPTIONS }

  const autoHide = typeof raw.autoHide === "boolean" ? raw.autoHide : DEFAULT_OPTIONS.autoHide
  const collapsible = typeof raw.collapsible === "boolean" ? raw.collapsible : DEFAULT_OPTIONS.collapsible
  const showDone = typeof raw.showDone === "boolean" ? raw.showDone : DEFAULT_OPTIONS.showDone
  const rows = raw.maxVisibleRows
  const maxVisibleRows =
    typeof rows === "number" && Number.isInteger(rows) && rows >= 1 && rows <= 50 ? rows : DEFAULT_OPTIONS.maxVisibleRows
  const locale = raw.locale === "en" || raw.locale === "zh" ? raw.locale : DEFAULT_OPTIONS.locale
  const confirmDelete = typeof raw.confirmDelete === "boolean" ? raw.confirmDelete : DEFAULT_OPTIONS.confirmDelete

  return { autoHide, collapsible, showDone, maxVisibleRows, locale, confirmDelete }
}
