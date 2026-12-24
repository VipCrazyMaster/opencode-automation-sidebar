// Pure data contracts aligned with @opencode/client@2.6.7 generated types.
// Type-only imports keep this module free of runtime dependencies.
import type {
  AutomationInfo as SdkAutomationInfo,
  AutomationOutcome,
  AutomationStatus,
  AutomationTrigger,
} from "@opencode/client"

export type { AutomationOutcome, AutomationStatus }

/** Trigger union: at | every | cron | event (identical to the SDK type). */
export type Trigger = AutomationTrigger

type PromptInfoAction = Extract<SdkAutomationInfo["action"], { type: "prompt" }>
type CodeInfoAction = Extract<SdkAutomationInfo["action"], { type: "code" }>

/**
 * Acceptance action shape. SDK info items carry a required `to` on prompt
 * actions, while create/update inputs make `to` optional, so it is optional
 * here and accepted both ways.
 */
export type ActionInput =
  | { type: "prompt"; prompt: string; to?: PromptInfoAction["to"] }
  | { type: "code"; code: string; args?: CodeInfoAction["args"] }
  | { type: "shell"; command: string }

/** Automation info as exposed by the generated client (2.6.7 verified). */
export interface AutomationInfo {
  id: string
  name: string
  projectID: string
  sessionID?: string
  directory: string
  trigger: Trigger
  tz: string
  action: ActionInput
  /** Epoch milliseconds (SDK verified; not an ISO string). */
  expires?: number
  status: AutomationStatus
  nextDueAt?: number | null
  runCount: number
  lastRunAt?: number | null
  lastOutcome?: AutomationOutcome | string | null
  lastOutput?: string | null
  timeout?: string | null
  running?: boolean
  state?: unknown
  time: { created: number; updated: number }
}

/** POST /api/experimental/automation body (SDK create input accepts string expires only). */
export interface AutomationCreateInput {
  readonly sessionID?: string
  readonly directory?: string
  readonly name: string
  readonly trigger: Trigger
  readonly action: ActionInput
  readonly expires?: string
  readonly timeout?: string
}

/** PATCH /api/experimental/automation/{id} body (false clears expires/timeout). */
export interface AutomationUpdateInput {
  readonly automationID: string
  readonly name?: string
  readonly trigger?: Trigger
  readonly action?: ActionInput
  readonly expires?: string | false
  readonly timeout?: string | false
}

export type LifecycleAction = "pause" | "resume" | "run" | "delete"
