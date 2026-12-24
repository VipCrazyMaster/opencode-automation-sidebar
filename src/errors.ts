export type AutomationErrorKind = "disabled" | "invalid" | "not-found" | "transport" | "unknown"

/**
 * Error surfaced by src/api.ts. `safeMessage` contains only the server message
 * text (sanitized and truncated) so headers/tokens/DB paths never reach the UI.
 */
export class AutomationApiError extends Error {
  readonly kind: AutomationErrorKind
  readonly tag?: string
  readonly safeMessage: string

  constructor(kind: AutomationErrorKind, safeMessage: string, tag?: string) {
    super(safeMessage)
    this.name = "AutomationApiError"
    this.kind = kind
    this.safeMessage = safeMessage
    if (tag !== undefined) this.tag = tag
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const read = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

const readString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)

function readStatus(error: unknown): number | undefined {
  const direct = read(error, "status")
  if (typeof direct === "number" && Number.isFinite(direct)) return direct
  const cause = read(error, "cause")
  const causeStatus = read(cause, "status")
  if (typeof causeStatus === "number" && Number.isFinite(causeStatus)) return causeStatus
  const data = read(error, "data")
  const dataStatus = read(data, "status")
  if (typeof dataStatus === "number" && Number.isFinite(dataStatus)) return dataStatus
  const message = readString(read(error, "message")) ?? ""
  const match = /UnexpectedStatus:\s*(\d{3})/.exec(message)
  if (match) return Number(match[1])
  return undefined
}

function readTag(error: unknown): string | undefined {
  const tag = readString(read(error, "_tag")) ?? readString(read(error, "tag"))
  if (tag) return tag
  if (error instanceof Error) {
    if (error.name && error.name !== "Error") return error.name
    return undefined
  }
  return readString(read(error, "name"))
}

function readRawMessage(error: unknown): string {
  if (error instanceof Error) {
    if (typeof error.message === "string" && error.message.length > 0) return error.message
  }
  const direct = readString(read(error, "message"))
  if (direct !== undefined && direct.length > 0) return direct
  const data = readString(read(read(error, "data"), "message"))
  if (data !== undefined && data.length > 0) return data
  if (typeof error === "string") return error
  return ""
}

/** Collapses control characters/whitespace and caps disclosure at 300 characters. */
export function sanitizeServerMessage(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (cleaned.length === 0) return "Request failed"
  return cleaned.length > 300 ? `${cleaned.slice(0, 299)}…` : cleaned
}

const DISABLED_MESSAGE = /automations?\s+(are\s+)?disabled|automations:\s*true/i

export function normalizeApiError(error: unknown): AutomationApiError {
  if (error instanceof AutomationApiError) return error
  const tag = readTag(error)
  const tagLower = (tag ?? "").toLowerCase()
  const rawMessage = readRawMessage(error)
  const status = readStatus(error)
  const reason = readString(read(error, "reason"))
  const safeMessage = sanitizeServerMessage(rawMessage)

  let kind: AutomationErrorKind = "unknown"
  if (
    tagLower.includes("disabled") ||
    status === 403 ||
    tagLower.includes("forbidden") ||
    DISABLED_MESSAGE.test(rawMessage)
  ) {
    kind = "disabled"
  } else if (tagLower.includes("notfound") || tagLower.includes("not-found") || status === 404) {
    kind = "not-found"
  } else if (tagLower.includes("invalid") || status === 400 || status === 422) {
    kind = "invalid"
  } else if (reason === "Transport") {
    kind = "transport"
  }

  return new AutomationApiError(kind, safeMessage, tag)
}
