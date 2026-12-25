// @bun
// tui.tsx
import { createComponent as _$createComponent6 } from "@opentui/solid";
import { Plugin } from "@opencode/plugin/tui";

// src/components/sidebar.tsx
import { createTextNode as _$createTextNode2 } from "@opentui/solid";
import { insertNode as _$insertNode5 } from "@opentui/solid";
import { createComponent as _$createComponent5 } from "@opentui/solid";
import { effect as _$effect6 } from "@opentui/solid";
import { insert as _$insert6 } from "@opentui/solid";
import { memo as _$memo5 } from "@opentui/solid";
import { setProp as _$setProp6 } from "@opentui/solid";
import { createElement as _$createElement6 } from "@opentui/solid";
import { For as For4, Show as Show4, createEffect as createEffect3, createMemo as createMemo2, createSignal as createSignal6, onCleanup as onCleanup5 } from "solid-js";

// src/errors.ts
class AutomationApiError extends Error {
  kind;
  tag;
  safeMessage;
  constructor(kind, safeMessage, tag) {
    super(safeMessage);
    this.name = "AutomationApiError";
    this.kind = kind;
    this.safeMessage = safeMessage;
    if (tag !== undefined)
      this.tag = tag;
  }
}
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var read = (value, key) => isRecord(value) ? value[key] : undefined;
var readString = (value) => typeof value === "string" ? value : undefined;
function readStatus(error) {
  const direct = read(error, "status");
  if (typeof direct === "number" && Number.isFinite(direct))
    return direct;
  const cause = read(error, "cause");
  const causeStatus = read(cause, "status");
  if (typeof causeStatus === "number" && Number.isFinite(causeStatus))
    return causeStatus;
  const data = read(error, "data");
  const dataStatus = read(data, "status");
  if (typeof dataStatus === "number" && Number.isFinite(dataStatus))
    return dataStatus;
  const message = readString(read(error, "message")) ?? "";
  const match = /UnexpectedStatus:\s*(\d{3})/.exec(message);
  if (match)
    return Number(match[1]);
  return;
}
function readTag(error) {
  const tag = readString(read(error, "_tag")) ?? readString(read(error, "tag"));
  if (tag)
    return tag;
  if (error instanceof Error) {
    if (error.name && error.name !== "Error")
      return error.name;
    return;
  }
  return readString(read(error, "name"));
}
function readRawMessage(error) {
  if (error instanceof Error) {
    if (typeof error.message === "string" && error.message.length > 0)
      return error.message;
  }
  const direct = readString(read(error, "message"));
  if (direct !== undefined && direct.length > 0)
    return direct;
  const data = readString(read(read(error, "data"), "message"));
  if (data !== undefined && data.length > 0)
    return data;
  if (typeof error === "string")
    return error;
  return "";
}
function sanitizeServerMessage(raw) {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length === 0)
    return "Request failed";
  return cleaned.length > 300 ? `${cleaned.slice(0, 299)}\u2026` : cleaned;
}
var DISABLED_MESSAGE = /automations?\s+(are\s+)?disabled|automations:\s*true/i;
function normalizeApiError(error) {
  if (error instanceof AutomationApiError)
    return error;
  const tag = readTag(error);
  const tagLower = (tag ?? "").toLowerCase();
  const rawMessage = readRawMessage(error);
  const status = readStatus(error);
  const reason = readString(read(error, "reason"));
  const safeMessage = sanitizeServerMessage(rawMessage);
  let kind = "unknown";
  if (tagLower.includes("disabled") || status === 403 || tagLower.includes("forbidden") || DISABLED_MESSAGE.test(rawMessage)) {
    kind = "disabled";
  } else if (tagLower.includes("notfound") || tagLower.includes("not-found") || status === 404) {
    kind = "not-found";
  } else if (tagLower.includes("invalid") || status === 400 || status === 422) {
    kind = "invalid";
  } else if (reason === "Transport") {
    kind = "transport";
  }
  return new AutomationApiError(kind, safeMessage, tag);
}

// src/api.ts
var isRecord2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function unwrapEnvelope(value) {
  if (isRecord2(value)) {
    if ("error" in value) {
      const error = value.error;
      if (error !== null && error !== undefined)
        throw normalizeApiError(error);
      return value.data === null ? undefined : value.data;
    }
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "data")
      return value.data === null ? undefined : value.data;
  }
  return value;
}
function createAutomationApi(client) {
  const auto = client.experimental.automation;
  const call = (invoke) => Promise.resolve().then(invoke).then((value) => unwrapEnvelope(value)).catch((error) => {
    throw error instanceof AutomationApiError ? error : normalizeApiError(error);
  });
  return {
    list: (input) => call(() => auto.list({ directory: input.directory })),
    get: (input) => call(() => auto.get({ automationID: input.automationID })),
    create: (input) => call(() => auto.create(input)),
    update: (input) => call(() => auto.update(input)),
    pause: (input) => call(() => auto.pause({ automationID: input.automationID })),
    resume: (input) => call(() => auto.resume({ automationID: input.automationID })),
    run: (input) => call(() => auto.run({ automationID: input.automationID })),
    delete: (input) => call(() => auto.delete({ automationID: input.automationID }))
  };
}

// src/actions.ts
function createActionRunner(deps) {
  const lockedIds = new Set;
  return {
    async run(action, target, hooks) {
      if (lockedIds.has(target.id))
        return { ok: false };
      lockedIds.add(target.id);
      if (!hooks.isClosed())
        hooks.onBusyChange(action);
      try {
        let item;
        if (action === "pause")
          item = await deps.api.pause({ automationID: target.id });
        else if (action === "resume")
          item = await deps.api.resume({ automationID: target.id });
        else if (action === "run")
          item = await deps.api.run({ automationID: target.id });
        else
          await deps.api.delete({ automationID: target.id });
        try {
          await deps.refreshList();
        } catch {}
        if (!hooks.isClosed()) {
          hooks.onSuccessItem(action === "delete" ? undefined : item);
          if (action === "delete")
            hooks.onCloseDialog();
        }
        return { ok: true };
      } catch (error) {
        if (!hooks.isClosed())
          hooks.toastError(normalizeApiError(error).safeMessage);
        return { ok: false };
      } finally {
        lockedIds.delete(target.id);
        if (!hooks.isClosed())
          hooks.onBusyChange(null);
      }
    },
    isLocked(id) {
      return lockedIds.has(id);
    }
  };
}

// src/refresh.ts
function shouldCommitResponse(args) {
  return !args.disposed && args.responseSeq === args.latestSeq;
}
function createRefreshController(deps) {
  let state = { status: "idle", items: [] };
  const listeners = new Set;
  let latestSeq = 0;
  let inFlight = false;
  let rerunRequested = false;
  let disposed = false;
  let waiters = [];
  const resolveWaiters = () => {
    if (waiters.length === 0)
      return;
    const pending = waiters;
    waiters = [];
    for (const resolve of pending)
      resolve();
  };
  const publish = (next) => {
    if (disposed)
      return;
    state = next;
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch {}
    }
  };
  const runFetch = async () => {
    const directory = deps.getDirectory();
    if (!directory) {
      inFlight = false;
      resolveWaiters();
      return;
    }
    inFlight = true;
    const mySeq = ++latestSeq;
    publish({ status: "loading", items: state.items });
    try {
      const items = await deps.fetchList({ directory });
      if (shouldCommitResponse({ responseSeq: mySeq, latestSeq, disposed })) {
        publish({ status: "ready", items: Array.isArray(items) ? [...items] : [] });
      }
    } catch (error) {
      if (shouldCommitResponse({ responseSeq: mySeq, latestSeq, disposed })) {
        const normalized = normalizeApiError(error);
        publish({
          status: normalized.kind === "disabled" ? "disabled" : "error",
          items: state.items,
          errorKind: normalized.kind,
          errorMessage: normalized.safeMessage
        });
      }
    }
    if (disposed) {
      inFlight = false;
      resolveWaiters();
      return;
    }
    if (mySeq !== latestSeq) {
      if (!inFlight)
        resolveWaiters();
      return;
    }
    inFlight = false;
    if (rerunRequested) {
      rerunRequested = false;
      runFetch();
      return;
    }
    resolveWaiters();
  };
  return {
    refresh(reason) {
      if (disposed)
        return Promise.resolve();
      if (!deps.getDirectory())
        return Promise.resolve();
      const promise = new Promise((resolve) => waiters.push(resolve));
      if (inFlight) {
        rerunRequested = true;
        return promise;
      }
      runFetch();
      return promise;
    },
    reset() {
      if (disposed)
        return;
      latestSeq++;
      rerunRequested = false;
      inFlight = false;
      publish({ status: "idle", items: [] });
      resolveWaiters();
    },
    getState() {
      return state;
    },
    subscribe(listener) {
      if (disposed)
        return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed)
        return;
      disposed = true;
      rerunRequested = false;
      listeners.clear();
      resolveWaiters();
    }
  };
}

// src/i18n.ts
var zhStrings = {
  sectionTitle: "\u5B9A\u65F6\u4EFB\u52A1",
  refresh: "\u5237\u65B0",
  create: "\u65B0\u5EFA",
  loading: "\u52A0\u8F7D\u4E2D\u2026",
  disabledHint: "\u5B9A\u65F6\u4EFB\u52A1\u672A\u542F\u7528\uFF1A\u8BF7\u5728 opencode.json \u8BBE\u7F6E automations: true",
  loadError: "\u52A0\u8F7D\u5931\u8D25\uFF0C\u70B9\u51FB\u5237\u65B0\u91CD\u8BD5",
  moreItems: "\u8FD8\u6709 {count} \u9879\u672A\u663E\u793A",
  statusActive: "\u6D3B\u8DC3",
  statusPaused: "\u5DF2\u6682\u505C",
  statusDone: "\u5DF2\u5B8C\u6210",
  outcomeFired: "\u5DF2\u89E6\u53D1",
  outcomeLate: "\u5EF6\u8FDF\u89E6\u53D1",
  outcomeSkipped: "\u5DF2\u8DF3\u8FC7",
  outcomeDisabled: "\u5DF2\u7981\u7528",
  outcomeFailed: "\u5931\u8D25",
  outcomeExpired: "\u5DF2\u8FC7\u671F",
  thisSessionMark: "\u672C\u4F1A\u8BDD",
  yes: "\u662F",
  no: "\u5426",
  none: "\u2014",
  detailTitle: "\u4EFB\u52A1\u8BE6\u60C5",
  fieldName: "\u540D\u79F0",
  labelStatus: "\u72B6\u6001",
  labelId: "ID",
  labelDirectory: "\u76EE\u5F55",
  labelTrigger: "\u89E6\u53D1\u5668",
  labelTz: "\u65F6\u533A",
  labelAction: "\u52A8\u4F5C",
  labelExpires: "\u5230\u671F\u65F6\u95F4",
  labelTimeout: "\u8D85\u65F6",
  labelRunCount: "\u8FD0\u884C\u6B21\u6570",
  labelLastRunAt: "\u4E0A\u6B21\u8FD0\u884C",
  labelLastOutcome: "\u4E0A\u6B21\u7ED3\u679C",
  labelRunning: "\u8FD0\u884C\u4E2D",
  labelLastOutput: "\u6700\u8FD1\u8F93\u51FA",
  showFullOutput: "\u67E5\u770B\u5B8C\u6574\u8F93\u51FA",
  hideFullOutput: "\u6536\u8D77\u8F93\u51FA",
  outputEmpty: "\uFF08\u65E0\u8F93\u51FA\uFF09",
  pause: "\u6682\u505C",
  resume: "\u6062\u590D",
  runNow: "\u7ACB\u5373\u8FD0\u884C",
  edit: "\u7F16\u8F91",
  delete: "\u5220\u9664",
  close: "\u5173\u95ED",
  runningAction: "\u6267\u884C\u4E2D\u2026",
  actionFailed: "\u64CD\u4F5C\u5931\u8D25",
  eventTriggerNote: "event \u4E8B\u4EF6\u89E6\u53D1\u4E0D\u652F\u6301\u901A\u8FC7 HTTP/TUI \u65B0\u5EFA\u6216\u4FEE\u6539\uFF0C\u8BF7\u4F7F\u7528\u4F1A\u8BDD\u5185 automation \u5DE5\u5177\uFF1B\u6B64\u5904\u4EC5\u652F\u6301\u67E5\u770B\u4E0E\u6682\u505C/\u6062\u590D/\u5220\u9664",
  codeActionNote: "code \u52A8\u4F5C\u4EC5\u652F\u6301\u67E5\u770B\u4E0E\u751F\u547D\u5468\u671F\u64CD\u4F5C\uFF0C\u4E0D\u652F\u6301\u5728\u8868\u5355\u4E2D\u7F16\u8F91",
  createTitle: "\u65B0\u5EFA\u5B9A\u65F6\u4EFB\u52A1",
  editTitle: "\u7F16\u8F91\u5B9A\u65F6\u4EFB\u52A1",
  labelTriggerType: "\u89E6\u53D1\u7C7B\u578B",
  labelActionType: "\u52A8\u4F5C\u7C7B\u578B",
  labelAt: "at\uFF08\u65F6\u95F4\uFF09",
  labelEvery: "every\uFF08\u95F4\u9694\uFF09",
  labelCron: "cron \u8868\u8FBE\u5F0F",
  labelTzOptional: "\u65F6\u533A\uFF08\u53EF\u9009\uFF09",
  tzPlaceholder: "\u5982 Asia/Shanghai\uFF0C\u7559\u7A7A\u4F7F\u7528\u9ED8\u8BA4\u65F6\u533A",
  labelExpiresOptional: "\u5230\u671F\u65F6\u95F4\uFF08\u53EF\u9009\uFF0CISO \u65F6\u95F4\uFF09",
  expiresPlaceholder: "2026-12-26T09:00:00.000Z",
  clearExpires: "\u6E05\u9664\u5230\u671F",
  expiresHint: "\u8981\u6E05\u9664\u5DF2\u6709\u7684\u5230\u671F\u65F6\u95F4\uFF0C\u8BF7\u5207\u6362\u201C\u6E05\u9664\u5230\u671F\u201D\uFF1B\u4EC5\u5220\u7A7A\u6587\u672C\u4E0D\u4F1A\u6E05\u9664",
  labelTimeoutOptional: "\u8D85\u65F6\uFF08\u53EF\u9009\uFF09",
  timeoutPlaceholder: "\u5982 30s / 5m\uFF1B\u6E05\u7A7A\u5373\u6E05\u9664\u8D85\u65F6",
  placeholderAt: "\u5982 2026-12-26T09:00:00 \u6216 2026-12-26T09:00",
  placeholderEvery: "\u5982 1 hour / 30m",
  placeholderCron: "\u5206 \u65F6 \u65E5 \u6708 \u5468\uFF0C\u5982 0 9 * * *",
  placeholderPrompt: "\u8981\u53D1\u9001\u7ED9\u4F1A\u8BDD\u7684\u63D0\u793A\u8BCD",
  placeholderCommand: "\u8981\u6267\u884C\u7684 shell \u547D\u4EE4\uFF08\u7531\u670D\u52A1\u7AEF\u6267\u884C\uFF09",
  labelActionBody: "\u5185\u5BB9",
  save: "\u4FDD\u5B58",
  saving: "\u4FDD\u5B58\u4E2D\u2026",
  cancel: "\u53D6\u6D88",
  saveFailed: "\u4FDD\u5B58\u5931\u8D25",
  confirmDeleteTitle: "\u786E\u8BA4\u5220\u9664",
  confirmDeleteBody: "\u786E\u5B9A\u8981\u5220\u9664\u5B9A\u65F6\u4EFB\u52A1\u201C{name}\u201D\u5417\uFF1F\u6B64\u64CD\u4F5C\u4E0D\u53EF\u64A4\u9500\u3002",
  confirmDelete: "\u5220\u9664",
  settingsTitle: "\u5B9A\u65F6\u4EFB\u52A1\u8BBE\u7F6E",
  settingAutoHide: "\u81EA\u52A8\u9690\u85CF\u7A7A\u5217\u8868",
  settingCollapsible: "\u5141\u8BB8\u6298\u53E0\u533A\u5757",
  settingShowDone: "\u663E\u793A\u5DF2\u5B8C\u6210\u4EFB\u52A1",
  settingLocale: "\u754C\u9762\u8BED\u8A00",
  settingLocaleZh: "\u4E2D\u6587",
  settingLocaleEn: "English",
  settingMaxVisibleRows: "\u6700\u591A\u663E\u793A\u884C\u6570",
  settingReset: "\u6062\u590D\u9ED8\u8BA4",
  settingClose: "\u5173\u95ED",
  settingOn: "\u5F00",
  settingOff: "\u5173",
  settingImmediateHint: "\u4FEE\u6539\u7ACB\u5373\u751F\u6548\u5E76\u4FDD\u5B58\uFF1B\u5173\u95ED\u6216\u6309 Esc \u4E0D\u4F1A\u56DE\u6EDA\u5DF2\u4FDD\u5B58\u7684\u4FEE\u6539",
  errorNameRequired: "\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A",
  errorAtInvalid: "at \u65F6\u95F4\u4E0D\u80FD\u4E3A\u7A7A\u4E14\u5FC5\u987B\u662F\u53EF\u89E3\u6790\u7684\u65F6\u95F4",
  errorEveryRequired: "every \u95F4\u9694\u4E0D\u80FD\u4E3A\u7A7A",
  errorEveryTooLong: "every \u95F4\u9694\u4E0D\u80FD\u8D85\u8FC7 64 \u4E2A\u5B57\u7B26",
  errorCronInvalid: "cron \u8868\u8FBE\u5F0F\u65E0\u6548\uFF08\u9700\u8981 5 \u6BB5\uFF0C\u5B57\u6BB5\u8303\u56F4\u5408\u6CD5\uFF09",
  errorTzInvalid: "\u65F6\u533A\u65E0\u6548\uFF08\u4F8B\u5982 Asia/Shanghai\uFF09",
  errorPromptRequired: "\u63D0\u793A\u8BCD\u4E0D\u80FD\u4E3A\u7A7A",
  errorCommandRequired: "\u547D\u4EE4\u4E0D\u80FD\u4E3A\u7A7A",
  errorInvalidExpires: "\u5230\u671F\u65F6\u95F4\u65E0\u6548\uFF08\u8BF7\u4F7F\u7528 ISO \u65F6\u95F4\uFF0C\u5982 2026-12-26T09:00:00.000Z\uFF09"
};
var enStrings = {
  sectionTitle: "Automations",
  refresh: "Refresh",
  create: "New",
  loading: "Loading\u2026",
  disabledHint: "Automations are disabled: set automations: true in opencode.json",
  loadError: "Load failed, click to retry",
  moreItems: "{count} more hidden",
  statusActive: "Active",
  statusPaused: "Paused",
  statusDone: "Done",
  outcomeFired: "fired",
  outcomeLate: "late",
  outcomeSkipped: "skipped",
  outcomeDisabled: "disabled",
  outcomeFailed: "failed",
  outcomeExpired: "expired",
  thisSessionMark: "this session",
  yes: "yes",
  no: "no",
  none: "\u2014",
  detailTitle: "Automation",
  fieldName: "Name",
  labelStatus: "Status",
  labelId: "ID",
  labelDirectory: "Directory",
  labelTrigger: "Trigger",
  labelTz: "Timezone",
  labelAction: "Action",
  labelExpires: "Expires",
  labelTimeout: "Timeout",
  labelRunCount: "Run count",
  labelLastRunAt: "Last run",
  labelLastOutcome: "Last outcome",
  labelRunning: "Running",
  labelLastOutput: "Last output",
  showFullOutput: "Show full output",
  hideFullOutput: "Hide output",
  outputEmpty: "(no output)",
  pause: "Pause",
  resume: "Resume",
  runNow: "Run now",
  edit: "Edit",
  delete: "Delete",
  close: "Close",
  runningAction: "Running\u2026",
  actionFailed: "Action failed",
  eventTriggerNote: "Event triggers cannot be created or edited over HTTP/TUI; use the in-session automation tool. Here you can only view, pause/resume, or delete.",
  codeActionNote: "Code actions can only be viewed and controlled; they cannot be edited in a form.",
  createTitle: "New automation",
  editTitle: "Edit automation",
  labelTriggerType: "Trigger type",
  labelActionType: "Action type",
  labelAt: "at (time)",
  labelEvery: "every (interval)",
  labelCron: "cron expression",
  labelTzOptional: "Timezone (optional)",
  tzPlaceholder: "e.g. Asia/Shanghai; empty uses the default",
  labelExpiresOptional: "Expires (optional, ISO time)",
  expiresPlaceholder: "2026-12-26T09:00:00.000Z",
  clearExpires: "Clear expiry",
  expiresHint: 'To clear an existing expiry, toggle "Clear expiry"; deleting the text alone does not clear it',
  labelTimeoutOptional: "Timeout (optional)",
  timeoutPlaceholder: "e.g. 30s / 5m; empty clears the timeout",
  placeholderAt: "e.g. 2026-12-26T09:00:00 or 2026-12-26T09:00",
  placeholderEvery: "e.g. 1 hour / 30m",
  placeholderCron: "min hour day month weekday, e.g. 0 9 * * *",
  placeholderPrompt: "Prompt text sent to the session",
  placeholderCommand: "Shell command (executed by the server)",
  labelActionBody: "Content",
  save: "Save",
  saving: "Saving\u2026",
  cancel: "Cancel",
  saveFailed: "Save failed",
  confirmDeleteTitle: "Confirm delete",
  confirmDeleteBody: 'Delete automation "{name}"? This cannot be undone.',
  confirmDelete: "Delete",
  settingsTitle: "Automation sidebar settings",
  settingAutoHide: "Auto-hide when empty",
  settingCollapsible: "Collapsible section",
  settingShowDone: "Show completed tasks",
  settingLocale: "Language",
  settingLocaleZh: "\u4E2D\u6587",
  settingLocaleEn: "English",
  settingMaxVisibleRows: "Max visible rows",
  settingReset: "Reset",
  settingClose: "Close",
  settingOn: "On",
  settingOff: "Off",
  settingImmediateHint: "Changes apply and save immediately; closing or pressing Esc does not roll back saved changes",
  errorNameRequired: "Name is required",
  errorAtInvalid: "at must be a non-empty, parseable date/time",
  errorEveryRequired: "every interval is required",
  errorEveryTooLong: "every interval must be at most 64 characters",
  errorCronInvalid: "Invalid cron expression (5 fields with valid ranges required)",
  errorTzInvalid: "Invalid timezone (e.g. Asia/Shanghai)",
  errorPromptRequired: "Prompt is required",
  errorCommandRequired: "Command is required",
  errorInvalidExpires: "Invalid expiry (use an ISO time such as 2026-12-26T09:00:00.000Z)"
};
var STRINGS = { zh: zhStrings, en: enStrings };
function t(locale, key, vars) {
  const table = STRINGS[locale] ?? STRINGS.zh;
  const template = table[key] ?? STRINGS.zh[key];
  if (!vars)
    return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

// src/format.ts
var isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
var pad2 = (value) => String(value).padStart(2, "0");
function localParts(epochMs) {
  const date = new Date(epochMs);
  if (!Number.isFinite(date.getTime()))
    return;
  return {
    y: date.getFullYear(),
    mo: date.getMonth() + 1,
    d: date.getDate(),
    h: date.getHours(),
    mi: date.getMinutes()
  };
}
function formatRelativeTime(epochMs, now, locale) {
  if (!isFiniteNumber(epochMs))
    return "\u2014";
  const reference = isFiniteNumber(now) ? now : Date.now();
  const diff = epochMs - reference;
  if (diff <= 0)
    return locale === "en" ? "overdue" : "\u5DF2\u903E\u671F";
  if (diff < 60000)
    return locale === "en" ? "in <1m" : "\u4E0D\u52301\u5206\u949F";
  if (diff < 3600000) {
    const minutes = Math.floor(diff / 60000);
    return locale === "en" ? `in ${minutes}m` : `${minutes} \u5206\u949F\u540E`;
  }
  if (diff < 48 * 3600000) {
    const hours = Math.floor(diff / 3600000);
    return locale === "en" ? `in ${hours}h` : `${hours} \u5C0F\u65F6\u540E`;
  }
  if (diff < 7 * 86400000) {
    const days = Math.floor(diff / 86400000);
    return locale === "en" ? `in ${days}d` : `${days} \u5929\u540E`;
  }
  const parts = localParts(epochMs);
  if (!parts)
    return "\u2014";
  return `${pad2(parts.mo)}-${pad2(parts.d)} ${pad2(parts.h)}:${pad2(parts.mi)}`;
}
function formatDateTimeLocal(epochMs, locale) {
  if (!isFiniteNumber(epochMs))
    return "\u2014";
  const parts = localParts(epochMs);
  if (!parts)
    return "\u2014";
  return `${parts.y}-${pad2(parts.mo)}-${pad2(parts.d)} ${pad2(parts.h)}:${pad2(parts.mi)}`;
}
var WIDE_RANGES = [
  [4352, 4447],
  [11904, 42191],
  [44032, 55203],
  [63744, 64255],
  [65072, 65103],
  [65280, 65376],
  [65504, 65510],
  [127744, 128591],
  [129280, 129535],
  [131072, 262141]
];
var ZERO_RANGES = [
  [768, 879],
  [8203, 8207],
  [65024, 65039],
  [65279, 65279]
];
function codePointWidth(cp) {
  if (cp === 0)
    return 0;
  for (const [start, end] of ZERO_RANGES)
    if (cp >= start && cp <= end)
      return 0;
  for (const [start, end] of WIDE_RANGES)
    if (cp >= start && cp <= end)
      return 2;
  return 1;
}
function displayWidth(s) {
  let width = 0;
  for (const ch of s)
    width += codePointWidth(ch.codePointAt(0) ?? 0);
  return width;
}
function takeWidth(s, maxCols) {
  if (maxCols <= 0)
    return "";
  let out = "";
  let width = 0;
  for (const ch of s) {
    const w = codePointWidth(ch.codePointAt(0) ?? 0);
    if (width + w > maxCols)
      break;
    out += ch;
    width += w;
  }
  return out;
}
function truncateDisplay(s, maxCols) {
  if (maxCols <= 0)
    return "";
  const clean = String(s ?? "").replace(/\s+/g, " ").trim();
  if (displayWidth(clean) <= maxCols)
    return clean;
  if (maxCols < 4)
    return takeWidth(clean, maxCols);
  return `${takeWidth(clean, maxCols - 1)}\u2026`;
}
function firstLines(s, maxLines, maxChars) {
  if (typeof s !== "string" || s.length === 0)
    return "";
  if (maxChars <= 0 || maxLines <= 0)
    return "";
  const normalized = s.replace(/\r\n?/g, `
`);
  const limited = normalized.split(`
`).slice(0, maxLines).join(`
`);
  const chars = [...limited];
  if (chars.length <= maxChars)
    return limited;
  return `${chars.slice(0, Math.max(0, maxChars - 1)).join("")}\u2026`;
}
function statusBadge(item) {
  let symbol;
  let tone;
  if (item.status === "active") {
    symbol = "\u25CF";
    tone = "success";
  } else if (item.status === "paused") {
    symbol = "\u2016";
    tone = "muted";
  } else if (item.status === "done") {
    symbol = "\u2713";
    tone = "faint";
  } else {
    symbol = "\u25CB";
    tone = "muted";
  }
  if (item.running) {
    symbol += "\u27F3";
    tone = "info";
  }
  if (item.lastOutcome === "failed") {
    symbol += "!";
    tone = "warning";
  }
  return { symbol, tone };
}
function outcomeLabel(outcome, locale) {
  if (outcome === null || outcome === undefined)
    return;
  switch (outcome) {
    case "fired":
      return t(locale, "outcomeFired");
    case "late":
      return t(locale, "outcomeLate");
    case "skipped":
      return t(locale, "outcomeSkipped");
    case "disabled":
      return t(locale, "outcomeDisabled");
    case "failed":
      return t(locale, "outcomeFailed");
    case "expired":
      return t(locale, "outcomeExpired");
    default: {
      const raw = String(outcome).replace(/\s+/g, " ").trim();
      return raw.length > 0 ? raw : undefined;
    }
  }
}
function statusLabel(status, locale) {
  if (status === "active")
    return t(locale, "statusActive");
  if (status === "paused")
    return t(locale, "statusPaused");
  if (status === "done")
    return t(locale, "statusDone");
  return String(status);
}
function tzSuffix(tz) {
  const trimmed = typeof tz === "string" ? tz.trim() : "";
  return trimmed.length > 0 ? ` (${trimmed})` : "";
}
function formatTrigger(trigger, tz, locale) {
  if (trigger.type === "event")
    return `event: ${trigger.server}/${trigger.event}`;
  if (trigger.type === "at")
    return `at: ${trigger.at}${tzSuffix(trigger.tz ?? tz)}`;
  if (trigger.type === "every")
    return `every: ${trigger.every}${tzSuffix(trigger.tz ?? tz)}`;
  return `cron: ${trigger.cron}${tzSuffix(trigger.tz ?? tz)}`;
}
function formatAction(action, maxChars) {
  if (action.type === "prompt") {
    const clean = action.prompt.replace(/\s+/g, " ").trim();
    return `prompt: ${maxChars === undefined ? clean : truncateDisplay(clean, maxChars)}`;
  }
  if (action.type === "shell") {
    const clean = action.command.replace(/\s+/g, " ").trim();
    return `shell: ${maxChars === undefined ? clean : truncateDisplay(clean, maxChars)}`;
  }
  const limit = maxChars ?? 80;
  return `code: ${truncateDisplay(action.code, limit)}`;
}

// src/rows.ts
function filterVisibleAutomations(items, opts) {
  if (opts.showDone)
    return [...items];
  return items.filter((item) => item.status !== "done");
}
function selectVisibleRows(items, maxVisibleRows) {
  const limit = Number.isInteger(maxVisibleRows) && maxVisibleRows >= 1 ? maxVisibleRows : 1;
  const rows = items.slice(0, limit);
  return { rows, hiddenCount: Math.max(0, items.length - rows.length) };
}
function computeSectionVisibility(input) {
  if (!input.hasDirectory)
    return "hidden";
  if (input.status === "disabled")
    return "disabled";
  if (input.status === "error")
    return "error";
  if (input.status === "loading" && input.filteredCount === 0) {
    return input.autoHide ? "hidden" : "loading";
  }
  if (input.filteredCount === 0) {
    return input.autoHide ? "hidden" : "header-only";
  }
  return input.collapsed ? "header-only" : "full";
}
function isCurrentSessionAutomation(item, currentSessionID) {
  return Boolean(item.sessionID && currentSessionID && item.sessionID === currentSessionID);
}
var LINE1_NAME_BUDGET_MIN = 1;
var LINE1_MARK_WITH_NAME_MIN = 4;
var LINE2_MAX_COLS = 30;
function buildRowModel(item, args) {
  const badge = statusBadge(item);
  const cleanName = item.name.replace(/\s+/g, " ").trim();
  const isCurrent = isCurrentSessionAutomation(item, args.currentSessionID);
  const maxCols = Math.max(LINE1_NAME_BUDGET_MIN, Math.floor(args.maxNameCols) || LINE1_NAME_BUDGET_MIN);
  let markOnLine1 = "";
  let markOnLine2 = "";
  let nameBudget = maxCols;
  if (isCurrent) {
    const markText = `\xB7${t(args.locale, "thisSessionMark")}`;
    const inlineMark = ` ${markText}`;
    const candidate = maxCols - displayWidth(inlineMark);
    if (candidate >= LINE1_MARK_WITH_NAME_MIN) {
      markOnLine1 = inlineMark;
      nameBudget = candidate;
    } else {
      markOnLine2 = markText;
    }
  }
  const shownName = truncateDisplay(item.name, nameBudget);
  const line1 = `${badge.symbol} ${shownName}${markOnLine1}`;
  const parts = markOnLine2 ? [markOnLine2] : [];
  if (item.nextDueAt !== null && item.nextDueAt !== undefined) {
    parts.push(formatRelativeTime(item.nextDueAt, args.now, args.locale));
  } else if (item.status === "done") {
    const dt = formatDateTimeLocal(item.lastRunAt, args.locale);
    parts.push(dt === "\u2014" ? "\u2014" : dt.slice(5));
  } else {
    parts.push("\u2014");
  }
  const outcome = outcomeLabel(item.lastOutcome, args.locale);
  if (outcome)
    parts.push(truncateDisplay(outcome, 16));
  return {
    id: item.id,
    line1,
    line2: truncateDisplay(parts.join(" \xB7 "), LINE2_MAX_COLS),
    line1Tone: badge.tone,
    line2Tone: "muted",
    nameTruncated: shownName !== cleanName,
    isCurrentSession: isCurrent
  };
}
function canEditAutomation(item) {
  if (item.trigger.type === "event")
    return { ok: false, reason: "event-trigger" };
  if (item.action.type === "code")
    return { ok: false, reason: "code-action" };
  return { ok: true };
}
function buildDetailModel(item, locale, now) {
  const edit = canEditAutomation(item);
  const model = {
    id: item.id,
    name: item.name,
    directory: item.directory,
    triggerText: formatTrigger(item.trigger, item.tz, locale),
    tz: (item.trigger.type === "event" ? item.tz : item.trigger.tz ?? item.tz) || "\u2014",
    actionText: formatAction(item.action, 160),
    expiresText: item.expires !== null && item.expires !== undefined ? formatDateTimeLocal(item.expires, locale) : "\u2014",
    timeout: item.timeout !== null && item.timeout !== undefined && item.timeout !== "" ? item.timeout : "\u2014",
    runCount: typeof item.runCount === "number" && Number.isFinite(item.runCount) ? item.runCount : 0,
    lastRunAt: formatDateTimeLocal(item.lastRunAt, locale),
    lastOutcome: outcomeLabel(item.lastOutcome, locale) ?? "\u2014",
    running: Boolean(item.running),
    status: item.status,
    lastOutputPreview: firstLines(item.lastOutput, 2, 120),
    editAllowed: edit.ok
  };
  if (!edit.ok) {
    model.editDisabledReason = edit.reason;
    model.editDisabledReasonKey = edit.reason === "event-trigger" ? "eventTriggerNote" : "codeActionNote";
  }
  return model;
}
function detailActionStates(item, opts) {
  const anyBusy = opts.busyAction !== null || opts.locked;
  const running = Boolean(item.running);
  const edit = canEditAutomation(item);
  const editState = {
    enabled: !anyBusy && edit.ok,
    busy: false,
    labelKey: "edit"
  };
  if (!edit.ok)
    editState.disabledReason = edit.reason;
  return {
    pause: {
      enabled: !anyBusy && item.status === "active" && !running,
      busy: opts.busyAction === "pause",
      labelKey: "pause"
    },
    resume: {
      enabled: !anyBusy && item.status === "paused" && !running,
      busy: opts.busyAction === "resume",
      labelKey: "resume"
    },
    run: {
      enabled: !anyBusy && !running,
      busy: opts.busyAction === "run",
      labelKey: "runNow"
    },
    edit: editState,
    delete: {
      enabled: !anyBusy,
      busy: opts.busyAction === "delete",
      labelKey: "delete"
    }
  };
}
function detailActionLabel(action, st, locale) {
  if (st.busy)
    return `\u27F3 ${t(locale, "runningAction")}`;
  return t(locale, st.labelKey);
}
function buildConfirmDeleteModel(item, locale) {
  return {
    title: t(locale, "confirmDeleteTitle"),
    message: t(locale, "confirmDeleteBody", { name: item.name }),
    confirmLabel: t(locale, "confirmDelete"),
    cancelLabel: t(locale, "cancel")
  };
}

// src/storage.ts
var STORAGE_KEY = "local.sidebar.automation.ui.v1";
function sanitizeUiState(raw) {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const collapsed = raw.collapsed;
    if (typeof collapsed === "boolean")
      return { collapsed };
  }
  return { collapsed: false };
}
function effectiveCollapsed(persistedCollapsed, collapsible) {
  return collapsible ? persistedCollapsed : false;
}
function createUiStateStore(storageLike) {
  const [handle, mutate] = storageLike.store(STORAGE_KEY, { initial: { collapsed: false } });
  return {
    getCollapsed() {
      return sanitizeUiState({ collapsed: handle.collapsed }).collapsed;
    },
    setCollapsed(value) {
      const next = Boolean(value);
      const result = mutate((draft) => {
        const record = draft;
        for (const key of Object.keys(record)) {
          if (key !== "collapsed")
            delete record[key];
        }
        draft.collapsed = next;
      });
      if (result instanceof Promise)
        result.catch(() => {});
    }
  };
}

// src/theme.ts
function themeColor(theme, tone) {
  switch (tone) {
    case "base":
      return theme.text.base;
    case "muted":
      return theme.text.muted;
    case "faint":
      return theme.text.faint;
    case "success":
      return theme.text.feedback.success.base;
    case "warning":
      return theme.text.feedback.warning.base;
    case "error":
      return theme.text.feedback.error.base;
    case "info":
      return theme.text.feedback.info.base;
  }
}

// src/dialogs/automation-dialog.tsx
import { memo as _$memo3 } from "@opentui/solid";
import { createComponent as _$createComponent4 } from "@opentui/solid";
import { Match, Show as Show3, Switch, createEffect, createSignal as createSignal4, onCleanup as onCleanup3 } from "solid-js";

// src/form.ts
var FORM_TRIGGER_TYPES = ["at", "every", "cron"];
var FORM_ACTION_TYPES = ["prompt", "shell"];
var EMPTY_FORM = {
  name: "",
  triggerType: "every",
  at: "",
  every: "",
  cron: "",
  tz: "",
  actionType: "prompt",
  prompt: "",
  command: "",
  expiresText: "",
  expiresClear: false,
  timeout: ""
};
function expiresToIso(expires) {
  if (typeof expires !== "number" || !Number.isFinite(expires))
    return "";
  const date = new Date(expires);
  if (!Number.isFinite(date.getTime()))
    return "";
  try {
    return date.toISOString();
  } catch {
    return "";
  }
}
function initialFormState(existing) {
  if (!existing)
    return { ...EMPTY_FORM };
  const trigger = existing.trigger;
  const state = {
    ...EMPTY_FORM,
    name: typeof existing.name === "string" ? existing.name : "",
    timeout: typeof existing.timeout === "string" ? existing.timeout : "",
    expiresText: expiresToIso(existing.expires),
    expiresClear: false
  };
  if (trigger.type === "at") {
    state.triggerType = "at";
    state.at = trigger.at;
    state.tz = trigger.tz ?? existing.tz ?? "";
  } else if (trigger.type === "cron") {
    state.triggerType = "cron";
    state.cron = trigger.cron;
    state.tz = trigger.tz ?? existing.tz ?? "";
  } else if (trigger.type === "every") {
    state.triggerType = "every";
    state.every = trigger.every;
    state.tz = trigger.tz ?? existing.tz ?? "";
  } else {
    state.triggerType = "every";
    state.tz = existing.tz ?? "";
  }
  if (existing.action.type === "shell") {
    state.actionType = "shell";
    state.command = existing.action.command;
  } else {
    state.actionType = "prompt";
    state.prompt = existing.action.type === "prompt" ? existing.action.prompt : "";
  }
  return state;
}
var CRON_RANGES = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7]
];
function validCronField(field, min, max) {
  if (field.length === 0)
    return false;
  for (const part of field.split(",")) {
    if (part.length === 0)
      return false;
    const match = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!match)
      return false;
    const [, star, startRaw, endRaw, stepRaw] = match;
    if (stepRaw !== undefined) {
      const step = Number(stepRaw);
      if (!Number.isInteger(step) || step < 1)
        return false;
    }
    if (star !== undefined)
      continue;
    const start = Number(startRaw);
    if (!Number.isInteger(start) || start < min || start > max)
      return false;
    if (endRaw !== undefined) {
      const end = Number(endRaw);
      if (!Number.isInteger(end) || end < min || end > max || end < start)
        return false;
    }
  }
  return true;
}
function validateCron(expr) {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5)
    return false;
  return fields.every((field, index) => {
    const range = CRON_RANGES[index];
    return validCronField(field, range[0], range[1]);
  });
}
function validateTimeZone(tz) {
  const trimmed = tz.trim();
  if (trimmed.length === 0)
    return true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}
function validateForm(s) {
  const errors = {};
  if (s.name.trim().length === 0)
    errors.name = "errorNameRequired";
  if (s.triggerType === "at") {
    const value = s.at.trim();
    if (value.length === 0 || !Number.isFinite(Date.parse(value)))
      errors.at = "errorAtInvalid";
  } else if (s.triggerType === "every") {
    const value = s.every.trim();
    if (value.length === 0)
      errors.every = "errorEveryRequired";
    else if (value.length > 64)
      errors.every = "errorEveryTooLong";
  } else if (!validateCron(s.cron)) {
    errors.cron = "errorCronInvalid";
  }
  if (s.tz.trim().length > 0 && !validateTimeZone(s.tz))
    errors.tz = "errorTzInvalid";
  if (s.actionType === "prompt") {
    if (s.prompt.trim().length === 0)
      errors.prompt = "errorPromptRequired";
  } else if (s.command.trim().length === 0) {
    errors.command = "errorCommandRequired";
  }
  if (!s.expiresClear) {
    const value = s.expiresText.trim();
    if (value.length > 0 && !Number.isFinite(Date.parse(value)))
      errors.expires = "errorInvalidExpires";
  }
  return errors;
}
function buildTrigger(s) {
  const tz = s.tz.trim();
  if (s.triggerType === "at") {
    const at = s.at.trim();
    return tz.length > 0 ? { type: "at", at, tz } : { type: "at", at };
  }
  if (s.triggerType === "every") {
    const every = s.every.trim();
    return tz.length > 0 ? { type: "every", every, tz } : { type: "every", every };
  }
  const cron = s.cron.trim();
  return tz.length > 0 ? { type: "cron", cron, tz } : { type: "cron", cron };
}
function buildAction(s) {
  if (s.actionType === "prompt")
    return { type: "prompt", prompt: s.prompt.trim() };
  return { type: "shell", command: s.command.trim() };
}
function buildCreateInput(s, scope) {
  const input = {
    directory: scope.directory,
    name: s.name.trim(),
    trigger: buildTrigger(s),
    action: buildAction(s)
  };
  if (scope.sessionID && scope.sessionID.length > 0)
    input.sessionID = scope.sessionID;
  const expires = s.expiresText.trim();
  if (expires.length > 0 && !s.expiresClear)
    input.expires = expires;
  const timeout = s.timeout.trim();
  if (timeout.length > 0)
    input.timeout = timeout;
  return input;
}
function normalizedTrigger(s) {
  const value = s.triggerType === "at" ? s.at.trim() : s.triggerType === "every" ? s.every.trim() : s.cron.trim();
  return { type: s.triggerType, value, tz: s.tz.trim() };
}
function buildUpdatePayload(s, args) {
  const payload = { automationID: args.automationID };
  if (s.name.trim() !== args.initial.name.trim())
    payload.name = s.name.trim();
  const currentTrigger = normalizedTrigger(s);
  const initialTrigger = normalizedTrigger(args.initial);
  if (currentTrigger.type !== initialTrigger.type || currentTrigger.value !== initialTrigger.value || currentTrigger.tz !== initialTrigger.tz) {
    payload.trigger = buildTrigger(s);
  }
  const currentActionText = s.actionType === "prompt" ? s.prompt.trim() : s.command.trim();
  const initialActionText = args.initial.actionType === "prompt" ? args.initial.prompt.trim() : args.initial.command.trim();
  if (s.actionType !== args.initial.actionType || currentActionText !== initialActionText) {
    if (s.actionType === "prompt") {
      const prompt = s.prompt.trim();
      if (args.existing.action.type === "prompt" && args.existing.action.to !== undefined) {
        payload.action = { type: "prompt", prompt, to: args.existing.action.to };
      } else {
        payload.action = { type: "prompt", prompt };
      }
    } else {
      payload.action = { type: "shell", command: s.command.trim() };
    }
  }
  if (s.expiresClear) {
    payload.expires = false;
  } else {
    const expires = s.expiresText.trim();
    if (expires.length > 0 && expires !== args.initial.expiresText.trim())
      payload.expires = expires;
  }
  const timeout = s.timeout.trim();
  if (timeout !== args.initial.timeout.trim()) {
    payload.timeout = timeout.length > 0 ? timeout : false;
  }
  return payload;
}
function isNoopUpdatePayload(payload) {
  return Object.keys(payload).length === 1 && typeof payload.automationID === "string";
}
var inFlight = false;
async function submitAutomationForm(mode, s, deps) {
  if (inFlight)
    return "busy";
  const errors = validateForm(s);
  if (Object.keys(errors).length > 0) {
    if (!deps.isClosed())
      deps.onFieldErrors(errors);
    return "invalid";
  }
  let updatePayload;
  if (mode.kind === "update") {
    updatePayload = buildUpdatePayload(s, {
      automationID: mode.automationID,
      initial: mode.initial,
      existing: mode.existing
    });
    if (isNoopUpdatePayload(updatePayload)) {
      if (!deps.isClosed())
        deps.onSuccessClose();
      return "noop";
    }
  }
  inFlight = true;
  if (!deps.isClosed())
    deps.setBusy(true);
  try {
    if (mode.kind === "create") {
      await deps.api.create(buildCreateInput(s, mode.scope));
    } else if (updatePayload) {
      await deps.api.update(updatePayload);
    }
    try {
      await deps.refreshList();
    } catch {}
    if (!deps.isClosed())
      deps.onSuccessClose();
    return "success";
  } catch (error) {
    if (!deps.isClosed())
      deps.onServerError(normalizeApiError(error).safeMessage);
    return "error";
  } finally {
    inFlight = false;
    if (!deps.isClosed())
      deps.setBusy(false);
  }
}

// src/dialogs/focus.ts
function nextFocusIndex(current, delta, total) {
  if (total <= 0)
    return 0;
  return ((current + delta) % total + total) % total;
}
function cancelTargetView(currentView, formMode) {
  if (currentView === "confirmDelete")
    return "detail";
  if (currentView === "form")
    return formMode === "edit" ? "detail" : "close";
  return "close";
}
var FORM_FOCUS_SEQUENCE = [
  "name",
  "triggerValue",
  "tz",
  "actionBody",
  "expires",
  "timeout",
  "cancelBtn",
  "saveBtn"
];
function formFocusFields(expiresClear) {
  return FORM_FOCUS_SEQUENCE.filter((field) => !(expiresClear && field === "expires"));
}
function firstErrorFocus(errors) {
  if (errors.name)
    return "name";
  if (errors.at || errors.every || errors.cron)
    return "triggerValue";
  if (errors.tz)
    return "tz";
  if (errors.prompt || errors.command)
    return "actionBody";
  if (errors.expires)
    return "expires";
  if (errors.timeout)
    return "timeout";
  return;
}
function buildFormKeymapLayer(handlers) {
  const isActive = () => !handlers.isClosed() && handlers.isActive();
  const move = (delta) => {
    const sequence = handlers.fields();
    if (sequence.length === 0)
      return;
    const index = sequence.indexOf(handlers.getActiveField());
    const next = nextFocusIndex(index < 0 ? 0 : index, delta, sequence.length);
    handlers.setActiveField(sequence[next]);
  };
  const isButtonFocused = () => {
    const field = handlers.getActiveField();
    return field === "cancelBtn" || field === "saveBtn";
  };
  return () => ({
    mode: "modal",
    priority: 11,
    enabled: () => isActive(),
    commands: [
      {
        bind: "tab",
        run: (_input, event) => {
          if (!isActive())
            return false;
          event?.preventDefault();
          move(1);
        }
      },
      {
        bind: "shift+tab",
        run: (_input, event) => {
          if (!isActive())
            return false;
          event?.preventDefault();
          move(-1);
        }
      },
      {
        bind: "return",
        enabled: () => isActive() && isButtonFocused(),
        run: (_input, event) => {
          if (!isActive())
            return false;
          event?.preventDefault();
          if (handlers.busy())
            return;
          const field = handlers.getActiveField();
          if (field === "saveBtn")
            handlers.submit();
          else if (field === "cancelBtn")
            handlers.cancel();
        }
      },
      {
        bind: "ctrl+return",
        run: (_input, event) => {
          if (!isActive())
            return false;
          event?.preventDefault();
          if (!handlers.busy())
            handlers.submit();
        }
      }
    ]
  });
}
function buildEscapeKeymapLayer(handlers) {
  return () => ({
    mode: "modal",
    priority: 10,
    enabled: () => !handlers.isClosed(),
    commands: [
      {
        bind: "escape",
        run: (_input, event) => {
          if (handlers.isClosed())
            return false;
          event?.preventDefault();
          if (handlers.isBusy())
            return;
          handlers.close();
        }
      }
    ]
  });
}
function registerModalKeymapLayer(host, factory) {
  let returned;
  try {
    returned = host.keymap.layer(factory);
  } catch {
    return () => {};
  }
  let disposed = false;
  return () => {
    if (disposed)
      return;
    disposed = true;
    if (typeof returned === "function") {
      try {
        returned();
      } catch {}
    }
  };
}

// src/dialogs/confirm.tsx
import { effect as _$effect } from "@opentui/solid";
import { memo as _$memo } from "@opentui/solid";
import { insertNode as _$insertNode } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { setProp as _$setProp } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";

// src/components/click.ts
function leftClick(event, action) {
  if (event) {
    const button = event.button;
    if (button !== undefined && button !== 0)
      return;
    event.preventDefault();
    event.stopPropagation();
  }
  action();
}

// src/dialogs/confirm.tsx
function ConfirmDeleteView(props) {
  const theme = () => props.ctx.theme;
  return (() => {
    var _el$ = _$createElement("box"), _el$2 = _$createElement("text"), _el$3 = _$createElement("b"), _el$4 = _$createElement("text"), _el$5 = _$createElement("box"), _el$6 = _$createElement("text"), _el$7 = _$createElement("text");
    _$insertNode(_el$, _el$2);
    _$insertNode(_el$, _el$4);
    _$insertNode(_el$, _el$5);
    _$setProp(_el$, "flexDirection", "column");
    _$setProp(_el$, "flexShrink", 0);
    _$setProp(_el$, "gap", 1);
    _$setProp(_el$, "padding", 1);
    _$insertNode(_el$2, _el$3);
    _$setProp(_el$2, "selectable", false);
    _$insert(_el$3, () => props.model.title);
    _$setProp(_el$4, "wrapMode", "word");
    _$insert(_el$4, () => props.model.message);
    _$insertNode(_el$5, _el$6);
    _$insertNode(_el$5, _el$7);
    _$setProp(_el$5, "flexDirection", "row");
    _$setProp(_el$5, "flexShrink", 0);
    _$setProp(_el$5, "gap", 2);
    _$setProp(_el$6, "id", "automation-confirm.confirm");
    _$setProp(_el$6, "selectable", false);
    _$setProp(_el$6, "onMouseUp", (event) => leftClick(event, () => {
      if (props.busy)
        return;
      props.onConfirm();
    }));
    _$insert(_el$6, (() => {
      var _c$ = _$memo(() => !!props.busy);
      return () => _c$() ? `\u27F3 ${t(props.locale, "runningAction")}` : props.model.confirmLabel;
    })());
    _$setProp(_el$7, "id", "automation-confirm.cancel");
    _$setProp(_el$7, "selectable", false);
    _$setProp(_el$7, "onMouseUp", (event) => leftClick(event, () => {
      if (props.busy)
        return;
      props.onCancel();
    }));
    _$insert(_el$7, () => props.model.cancelLabel);
    _$effect((_p$) => {
      var _v$ = themeColor(theme(), "base"), _v$2 = themeColor(theme(), "base"), _v$3 = themeColor(theme(), props.busy ? "muted" : "error"), _v$4 = themeColor(theme(), props.busy ? "muted" : "base");
      _v$ !== _p$.e && (_p$.e = _$setProp(_el$2, "fg", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp(_el$4, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp(_el$6, "fg", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = _$setProp(_el$7, "fg", _v$4, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$;
  })();
}

// src/dialogs/detail.tsx
import { memo as _$memo2 } from "@opentui/solid";
import { createComponent as _$createComponent } from "@opentui/solid";
import { effect as _$effect2 } from "@opentui/solid";
import { insertNode as _$insertNode2 } from "@opentui/solid";
import { insert as _$insert2 } from "@opentui/solid";
import { setProp as _$setProp2 } from "@opentui/solid";
import { createElement as _$createElement2 } from "@opentui/solid";
import { For, Show, createMemo, createSignal } from "solid-js";
var ACTION_KEYS = ["pause", "resume", "run", "edit", "delete"];
function DetailView(props) {
  const ctx = props.ctx;
  const theme = () => ctx.theme;
  const [expanded, setExpanded] = createSignal(false);
  const model = createMemo(() => buildDetailModel(props.item, props.locale, Date.now()));
  const fields = createMemo(() => {
    const m = model();
    const locale = props.locale;
    return [{
      label: t(locale, "fieldName"),
      value: m.name
    }, {
      label: t(locale, "labelStatus"),
      value: `${statusLabel(m.status, locale)}${m.running ? " \u27F3" : ""}`
    }, {
      label: t(locale, "labelId"),
      value: m.id
    }, {
      label: t(locale, "labelTrigger"),
      value: m.triggerText
    }, {
      label: t(locale, "labelTz"),
      value: m.tz
    }, {
      label: t(locale, "labelAction"),
      value: m.actionText
    }, {
      label: t(locale, "labelDirectory"),
      value: m.directory
    }, {
      label: t(locale, "labelExpires"),
      value: m.expiresText
    }, {
      label: t(locale, "labelTimeout"),
      value: m.timeout
    }, {
      label: t(locale, "labelRunCount"),
      value: String(m.runCount)
    }, {
      label: t(locale, "labelLastRunAt"),
      value: m.lastRunAt
    }, {
      label: t(locale, "labelLastOutcome"),
      value: m.lastOutcome,
      tone: props.item.lastOutcome === "failed" ? "warning" : undefined
    }, {
      label: t(locale, "labelRunning"),
      value: m.running ? t(locale, "yes") : t(locale, "no")
    }];
  });
  const isCurrent = () => isCurrentSessionAutomation(props.item, props.currentSessionID);
  const hasOutput = () => typeof props.item.lastOutput === "string" && props.item.lastOutput.length > 0;
  return (() => {
    var _el$ = _$createElement2("box"), _el$2 = _$createElement2("box"), _el$3 = _$createElement2("text"), _el$4 = _$createElement2("b"), _el$6 = _$createElement2("text"), _el$9 = _$createElement2("box"), _el$0 = _$createElement2("box"), _el$1 = _$createElement2("text");
    _$insertNode2(_el$, _el$2);
    _$insertNode2(_el$, _el$9);
    _$insertNode2(_el$, _el$0);
    _$setProp2(_el$, "flexDirection", "column");
    _$setProp2(_el$, "flexShrink", 0);
    _$setProp2(_el$, "gap", 0);
    _$setProp2(_el$, "padding", 1);
    _$insertNode2(_el$2, _el$3);
    _$insertNode2(_el$2, _el$6);
    _$setProp2(_el$2, "flexDirection", "row");
    _$setProp2(_el$2, "flexShrink", 0);
    _$setProp2(_el$2, "gap", 1);
    _$insertNode2(_el$3, _el$4);
    _$setProp2(_el$3, "selectable", false);
    _$insert2(_el$4, () => t(props.locale, "detailTitle"));
    _$insert2(_el$2, _$createComponent(Show, {
      get when() {
        return isCurrent();
      },
      get children() {
        var _el$5 = _$createElement2("text");
        _$setProp2(_el$5, "selectable", false);
        _$insert2(_el$5, () => `\xB7 ${t(props.locale, "thisSessionMark")}`);
        _$effect2((_$p) => _$setProp2(_el$5, "fg", themeColor(theme(), "info"), _$p));
        return _el$5;
      }
    }), _el$6);
    _$setProp2(_el$6, "id", "automation-detail.close");
    _$setProp2(_el$6, "flexGrow", 1);
    _$setProp2(_el$6, "textAlign", "right");
    _$setProp2(_el$6, "selectable", false);
    _$setProp2(_el$6, "onMouseUp", (event) => leftClick(event, () => props.onClose()));
    _$insert2(_el$6, () => t(props.locale, "close"));
    _$insert2(_el$, _$createComponent(For, {
      get each() {
        return fields();
      },
      children: (field) => (() => {
        var _el$13 = _$createElement2("text"), _el$14 = _$createElement2("span"), _el$15 = _$createElement2("span");
        _$insertNode2(_el$13, _el$14);
        _$insertNode2(_el$13, _el$15);
        _$setProp2(_el$13, "wrapMode", "word");
        _$insert2(_el$14, () => `${field.label}: `);
        _$insert2(_el$15, () => field.value);
        _$effect2((_p$) => {
          var _v$4 = {
            fg: themeColor(theme(), "muted")
          }, _v$5 = {
            fg: themeColor(theme(), field.tone ?? "base")
          };
          _v$4 !== _p$.e && (_p$.e = _$setProp2(_el$14, "style", _v$4, _p$.e));
          _v$5 !== _p$.t && (_p$.t = _$setProp2(_el$15, "style", _v$5, _p$.t));
          return _p$;
        }, {
          e: undefined,
          t: undefined
        });
        return _el$13;
      })()
    }), _el$9);
    _$insert2(_el$, _$createComponent(Show, {
      get when() {
        return props.item.trigger.type === "event" || model().editDisabledReason === "event-trigger";
      },
      get children() {
        var _el$7 = _$createElement2("text");
        _$setProp2(_el$7, "wrapMode", "word");
        _$insert2(_el$7, () => t(props.locale, "eventTriggerNote"));
        _$effect2((_$p) => _$setProp2(_el$7, "fg", themeColor(theme(), "warning"), _$p));
        return _el$7;
      }
    }), _el$9);
    _$insert2(_el$, _$createComponent(Show, {
      get when() {
        return props.item.action.type === "code" || model().editDisabledReason === "code-action";
      },
      get children() {
        var _el$8 = _$createElement2("text");
        _$setProp2(_el$8, "wrapMode", "word");
        _$insert2(_el$8, () => t(props.locale, "codeActionNote"));
        _$effect2((_$p) => _$setProp2(_el$8, "fg", themeColor(theme(), "warning"), _$p));
        return _el$8;
      }
    }), _el$9);
    _$setProp2(_el$9, "flexDirection", "row");
    _$setProp2(_el$9, "flexShrink", 0);
    _$setProp2(_el$9, "gap", 2);
    _$insert2(_el$9, _$createComponent(For, {
      each: ACTION_KEYS,
      children: (key) => {
        const st = () => props.states[key];
        const tone = () => {
          const state = st();
          if (state.busy)
            return "info";
          return state.enabled ? "base" : "muted";
        };
        return (() => {
          var _el$16 = _$createElement2("text");
          _$setProp2(_el$16, "id", `automation-detail.${key}`);
          _$setProp2(_el$16, "selectable", false);
          _$setProp2(_el$16, "onMouseUp", (event) => leftClick(event, () => {
            const state = st();
            if (!state.enabled)
              return;
            props.onPress(key);
          }));
          _$insert2(_el$16, () => detailActionLabel(key, st(), props.locale));
          _$effect2((_$p) => _$setProp2(_el$16, "fg", themeColor(theme(), tone()), _$p));
          return _el$16;
        })();
      }
    }));
    _$insertNode2(_el$0, _el$1);
    _$setProp2(_el$0, "flexDirection", "column");
    _$setProp2(_el$0, "flexShrink", 0);
    _$setProp2(_el$0, "gap", 0);
    _$setProp2(_el$1, "selectable", false);
    _$insert2(_el$1, () => t(props.locale, "labelLastOutput"));
    _$insert2(_el$0, _$createComponent(Show, {
      get when() {
        return hasOutput();
      },
      get fallback() {
        return (() => {
          var _el$17 = _$createElement2("text");
          _$setProp2(_el$17, "selectable", false);
          _$insert2(_el$17, () => t(props.locale, "outputEmpty"));
          _$effect2((_$p) => _$setProp2(_el$17, "fg", themeColor(theme(), "faint"), _$p));
          return _el$17;
        })();
      },
      get children() {
        return [_$createComponent(Show, {
          get when() {
            return expanded();
          },
          get fallback() {
            return (() => {
              var _el$18 = _$createElement2("text");
              _$setProp2(_el$18, "wrapMode", "word");
              _$setProp2(_el$18, "selectable", false);
              _$insert2(_el$18, () => model().lastOutputPreview);
              _$effect2((_$p) => _$setProp2(_el$18, "fg", themeColor(theme(), "base"), _$p));
              return _el$18;
            })();
          },
          get children() {
            var _el$10 = _$createElement2("scrollbox"), _el$11 = _$createElement2("text");
            _$insertNode2(_el$10, _el$11);
            _$setProp2(_el$10, "height", 8);
            _$setProp2(_el$10, "width", "100%");
            _$setProp2(_el$10, "scrollX", false);
            _$setProp2(_el$11, "wrapMode", "word");
            _$setProp2(_el$11, "selectable", false);
            _$insert2(_el$11, () => String(props.item.lastOutput ?? ""));
            _$effect2((_$p) => _$setProp2(_el$11, "fg", themeColor(theme(), "base"), _$p));
            return _el$10;
          }
        }), (() => {
          var _el$12 = _$createElement2("text");
          _$setProp2(_el$12, "id", "automation-detail.toggle-output");
          _$setProp2(_el$12, "selectable", false);
          _$setProp2(_el$12, "onMouseUp", (event) => leftClick(event, () => setExpanded(!expanded())));
          _$insert2(_el$12, (() => {
            var _c$ = _$memo2(() => !!expanded());
            return () => _c$() ? t(props.locale, "hideFullOutput") : t(props.locale, "showFullOutput");
          })());
          _$effect2((_$p) => _$setProp2(_el$12, "fg", themeColor(theme(), "info"), _$p));
          return _el$12;
        })()];
      }
    }), null);
    _$effect2((_p$) => {
      var _v$ = themeColor(theme(), "base"), _v$2 = themeColor(theme(), "muted"), _v$3 = themeColor(theme(), "muted");
      _v$ !== _p$.e && (_p$.e = _$setProp2(_el$3, "fg", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp2(_el$6, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp2(_el$1, "fg", _v$3, _p$.a));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined
    });
    return _el$;
  })();
}

// src/dialogs/form.tsx
import { effect as _$effect3 } from "@opentui/solid";
import { use as _$use } from "@opentui/solid";
import { createComponent as _$createComponent2 } from "@opentui/solid";
import { insertNode as _$insertNode3 } from "@opentui/solid";
import { insert as _$insert3 } from "@opentui/solid";
import { setProp as _$setProp3 } from "@opentui/solid";
import { createElement as _$createElement3 } from "@opentui/solid";
import { For as For2, Show as Show2, createSignal as createSignal2, onCleanup } from "solid-js";
function errorFieldFor(key) {
  switch (key) {
    case "name":
    case "at":
    case "every":
    case "cron":
    case "tz":
    case "prompt":
    case "command":
      return key;
    case "expiresText":
    case "expiresClear":
      return "expires";
    case "timeout":
      return "timeout";
    default:
      return null;
  }
}
function FormView(props) {
  const ctx = props.ctx;
  const theme = () => ctx.theme;
  const [form, setForm] = createSignal2(initialFormState(props.mode.kind === "update" ? props.mode.existing : undefined));
  const [errors, setErrors] = createSignal2({});
  const [activeField, setActiveField] = createSignal2("name");
  const [formAlive, setFormAlive] = createSignal2(true);
  let promptArea;
  const isEdit = () => props.mode.kind === "update";
  const hasExistingExpires = () => props.mode.kind === "update" && props.mode.existing.expires != null;
  function clearErrors(fields) {
    setErrors((previous) => {
      let changed = false;
      const next = {
        ...previous
      };
      for (const field of fields) {
        if (field in next) {
          delete next[field];
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }
  function update(key, value) {
    setForm((previous) => ({
      ...previous,
      [key]: value
    }));
    if (key === "triggerType")
      clearErrors(["at", "every", "cron"]);
    else if (key === "actionType")
      clearErrors(["prompt", "command"]);
    else {
      const field = errorFieldFor(key);
      if (field)
        clearErrors([field]);
    }
  }
  function submit() {
    if (!formAlive() || props.isClosed() || !props.isFormActive())
      return;
    submitAutomationForm(props.mode, form(), {
      api: props.api,
      refreshList: props.refreshList,
      isClosed: props.isClosed,
      setBusy: (busy) => {
        if (!props.isClosed())
          props.onBusyChange(busy);
      },
      onFieldErrors: (fieldErrors) => {
        if (props.isClosed())
          return;
        setErrors(fieldErrors);
        const focus = firstErrorFocus(fieldErrors);
        if (focus)
          setActiveField(focus);
      },
      onServerError: (message) => {
        if (props.isClosed())
          return;
        ctx.ui.toast.show({
          title: t(props.locale, "saveFailed"),
          message,
          variant: "error"
        });
      },
      onSuccessClose: () => {
        props.onSuccessClose();
      }
    });
  }
  const disposeFormLayer = registerModalKeymapLayer(ctx, buildFormKeymapLayer({
    isClosed: () => props.isClosed(),
    isActive: () => formAlive() && !props.isClosed() && props.isFormActive(),
    busy: () => props.busy,
    getActiveField: activeField,
    setActiveField: (field) => setActiveField(field),
    fields: () => formFocusFields(form().expiresClear),
    submit,
    cancel: () => {
      if (!props.busy && formAlive() && !props.isClosed() && props.isFormActive())
        props.onCancel();
    }
  }));
  onCleanup(() => {
    setFormAlive(false);
    disposeFormLayer();
  });
  const triggerValue = () => {
    const s = form();
    return s.triggerType === "at" ? s.at : s.triggerType === "every" ? s.every : s.cron;
  };
  const setTriggerValue = (value) => {
    const type = form().triggerType;
    if (type === "at")
      update("at", value);
    else if (type === "every")
      update("every", value);
    else
      update("cron", value);
  };
  const triggerLabel = () => {
    const type = form().triggerType;
    return type === "at" ? t(props.locale, "labelAt") : type === "every" ? t(props.locale, "labelEvery") : t(props.locale, "labelCron");
  };
  const triggerPlaceholder = () => {
    const type = form().triggerType;
    return type === "at" ? t(props.locale, "placeholderAt") : type === "every" ? t(props.locale, "placeholderEvery") : t(props.locale, "placeholderCron");
  };
  const triggerError = () => errors().at ?? errors().every ?? errors().cron;
  const actionError = () => errors().prompt ?? errors().command;
  const focusOnClick = (field) => (event) => leftClick(event, () => setActiveField(field));
  return (() => {
    var _el$ = _$createElement3("box"), _el$2 = _$createElement3("text"), _el$3 = _$createElement3("b"), _el$4 = _$createElement3("box"), _el$5 = _$createElement3("text"), _el$6 = _$createElement3("box"), _el$7 = _$createElement3("input"), _el$8 = _$createElement3("box"), _el$9 = _$createElement3("text"), _el$0 = _$createElement3("box"), _el$1 = _$createElement3("text"), _el$10 = _$createElement3("box"), _el$11 = _$createElement3("text"), _el$12 = _$createElement3("box"), _el$13 = _$createElement3("input"), _el$14 = _$createElement3("box"), _el$15 = _$createElement3("text"), _el$16 = _$createElement3("box"), _el$17 = _$createElement3("input"), _el$18 = _$createElement3("box"), _el$19 = _$createElement3("text"), _el$20 = _$createElement3("box"), _el$21 = _$createElement3("box"), _el$22 = _$createElement3("text"), _el$25 = _$createElement3("box"), _el$26 = _$createElement3("text"), _el$29 = _$createElement3("box"), _el$30 = _$createElement3("input"), _el$32 = _$createElement3("box"), _el$33 = _$createElement3("text"), _el$34 = _$createElement3("box"), _el$35 = _$createElement3("input"), _el$36 = _$createElement3("box"), _el$37 = _$createElement3("text"), _el$38 = _$createElement3("text");
    _$insertNode3(_el$, _el$2);
    _$insertNode3(_el$, _el$4);
    _$insertNode3(_el$, _el$8);
    _$insertNode3(_el$, _el$10);
    _$insertNode3(_el$, _el$14);
    _$insertNode3(_el$, _el$18);
    _$insertNode3(_el$, _el$21);
    _$insertNode3(_el$, _el$25);
    _$insertNode3(_el$, _el$32);
    _$insertNode3(_el$, _el$36);
    _$setProp3(_el$, "flexDirection", "column");
    _$setProp3(_el$, "flexShrink", 0);
    _$setProp3(_el$, "gap", 0);
    _$setProp3(_el$, "padding", 1);
    _$insertNode3(_el$2, _el$3);
    _$setProp3(_el$2, "selectable", false);
    _$insert3(_el$3, () => t(props.locale, isEdit() ? "editTitle" : "createTitle"));
    _$insertNode3(_el$4, _el$5);
    _$insertNode3(_el$4, _el$6);
    _$setProp3(_el$4, "flexDirection", "column");
    _$setProp3(_el$4, "flexShrink", 0);
    _$setProp3(_el$5, "selectable", false);
    _$insert3(_el$5, () => t(props.locale, "fieldName"));
    _$insertNode3(_el$6, _el$7);
    _$setProp3(_el$7, "id", "automation-form.name");
    _$setProp3(_el$7, "onInput", (value) => update("name", value));
    _$setProp3(_el$7, "onSubmit", () => {
      if (!props.busy)
        submit();
    });
    _$insert3(_el$4, _$createComponent2(Show2, {
      get when() {
        return errors().name;
      },
      children: (key) => (() => {
        var _el$39 = _$createElement3("text");
        _$setProp3(_el$39, "wrapMode", "word");
        _$insert3(_el$39, () => t(props.locale, key()));
        _$effect3((_$p) => _$setProp3(_el$39, "fg", themeColor(theme(), "error"), _$p));
        return _el$39;
      })()
    }), null);
    _$insertNode3(_el$8, _el$9);
    _$insertNode3(_el$8, _el$0);
    _$insertNode3(_el$8, _el$1);
    _$setProp3(_el$8, "flexDirection", "column");
    _$setProp3(_el$8, "flexShrink", 0);
    _$setProp3(_el$9, "selectable", false);
    _$insert3(_el$9, () => t(props.locale, "labelTriggerType"));
    _$setProp3(_el$0, "flexDirection", "row");
    _$setProp3(_el$0, "flexShrink", 0);
    _$setProp3(_el$0, "gap", 2);
    _$insert3(_el$0, _$createComponent2(For2, {
      each: FORM_TRIGGER_TYPES,
      children: (type) => (() => {
        var _el$40 = _$createElement3("text");
        _$setProp3(_el$40, "id", `automation-form.trigger-${type}`);
        _$setProp3(_el$40, "selectable", false);
        _$setProp3(_el$40, "onMouseUp", (event) => leftClick(event, () => {
          update("triggerType", type);
          setActiveField("triggerValue");
        }));
        _$insert3(_el$40, () => `${form().triggerType === type ? "(\u25CF)" : "( )"} ${type}`);
        _$effect3((_$p) => _$setProp3(_el$40, "fg", themeColor(theme(), form().triggerType === type ? "success" : "muted"), _$p));
        return _el$40;
      })()
    }));
    _$setProp3(_el$1, "wrapMode", "word");
    _$insert3(_el$1, () => t(props.locale, "eventTriggerNote"));
    _$insertNode3(_el$10, _el$11);
    _$insertNode3(_el$10, _el$12);
    _$setProp3(_el$10, "flexDirection", "column");
    _$setProp3(_el$10, "flexShrink", 0);
    _$setProp3(_el$11, "selectable", false);
    _$insert3(_el$11, triggerLabel);
    _$insertNode3(_el$12, _el$13);
    _$setProp3(_el$13, "id", "automation-form.trigger-value");
    _$setProp3(_el$13, "onInput", setTriggerValue);
    _$setProp3(_el$13, "onSubmit", () => {
      if (!props.busy)
        submit();
    });
    _$insert3(_el$10, _$createComponent2(Show2, {
      get when() {
        return triggerError();
      },
      children: (key) => (() => {
        var _el$41 = _$createElement3("text");
        _$setProp3(_el$41, "wrapMode", "word");
        _$insert3(_el$41, () => t(props.locale, key()));
        _$effect3((_$p) => _$setProp3(_el$41, "fg", themeColor(theme(), "error"), _$p));
        return _el$41;
      })()
    }), null);
    _$insertNode3(_el$14, _el$15);
    _$insertNode3(_el$14, _el$16);
    _$setProp3(_el$14, "flexDirection", "column");
    _$setProp3(_el$14, "flexShrink", 0);
    _$setProp3(_el$15, "selectable", false);
    _$insert3(_el$15, () => t(props.locale, "labelTzOptional"));
    _$insertNode3(_el$16, _el$17);
    _$setProp3(_el$17, "id", "automation-form.tz");
    _$setProp3(_el$17, "onInput", (value) => update("tz", value));
    _$setProp3(_el$17, "onSubmit", () => {
      if (!props.busy)
        submit();
    });
    _$insert3(_el$14, _$createComponent2(Show2, {
      get when() {
        return errors().tz;
      },
      children: (key) => (() => {
        var _el$42 = _$createElement3("text");
        _$setProp3(_el$42, "wrapMode", "word");
        _$insert3(_el$42, () => t(props.locale, key()));
        _$effect3((_$p) => _$setProp3(_el$42, "fg", themeColor(theme(), "error"), _$p));
        return _el$42;
      })()
    }), null);
    _$insertNode3(_el$18, _el$19);
    _$insertNode3(_el$18, _el$20);
    _$setProp3(_el$18, "flexDirection", "column");
    _$setProp3(_el$18, "flexShrink", 0);
    _$setProp3(_el$19, "selectable", false);
    _$insert3(_el$19, () => t(props.locale, "labelActionType"));
    _$setProp3(_el$20, "flexDirection", "row");
    _$setProp3(_el$20, "flexShrink", 0);
    _$setProp3(_el$20, "gap", 2);
    _$insert3(_el$20, _$createComponent2(For2, {
      each: FORM_ACTION_TYPES,
      children: (type) => (() => {
        var _el$43 = _$createElement3("text");
        _$setProp3(_el$43, "id", `automation-form.action-${type}`);
        _$setProp3(_el$43, "selectable", false);
        _$setProp3(_el$43, "onMouseUp", (event) => leftClick(event, () => {
          update("actionType", type);
          setActiveField("actionBody");
        }));
        _$insert3(_el$43, () => `${form().actionType === type ? "(\u25CF)" : "( )"} ${type}`);
        _$effect3((_$p) => _$setProp3(_el$43, "fg", themeColor(theme(), form().actionType === type ? "success" : "muted"), _$p));
        return _el$43;
      })()
    }));
    _$insertNode3(_el$21, _el$22);
    _$setProp3(_el$21, "flexDirection", "column");
    _$setProp3(_el$21, "flexShrink", 0);
    _$setProp3(_el$22, "selectable", false);
    _$insert3(_el$22, () => t(props.locale, "labelActionBody"));
    _$insert3(_el$21, _$createComponent2(Show2, {
      get when() {
        return form().actionType === "prompt";
      },
      get fallback() {
        return (() => {
          var _el$44 = _$createElement3("box"), _el$45 = _$createElement3("input");
          _$insertNode3(_el$44, _el$45);
          _$setProp3(_el$45, "id", "automation-form.command");
          _$setProp3(_el$45, "onInput", (value) => update("command", value));
          _$setProp3(_el$45, "onSubmit", () => {
            if (!props.busy)
              submit();
          });
          _$effect3((_p$) => {
            var _v$35 = focusOnClick("actionBody"), _v$36 = form().command, _v$37 = t(props.locale, "placeholderCommand"), _v$38 = activeField() === "actionBody";
            _v$35 !== _p$.e && (_p$.e = _$setProp3(_el$44, "onMouseUp", _v$35, _p$.e));
            _v$36 !== _p$.t && (_p$.t = _$setProp3(_el$45, "value", _v$36, _p$.t));
            _v$37 !== _p$.a && (_p$.a = _$setProp3(_el$45, "placeholder", _v$37, _p$.a));
            _v$38 !== _p$.o && (_p$.o = _$setProp3(_el$45, "focused", _v$38, _p$.o));
            return _p$;
          }, {
            e: undefined,
            t: undefined,
            a: undefined,
            o: undefined
          });
          return _el$44;
        })();
      },
      get children() {
        var _el$23 = _$createElement3("box"), _el$24 = _$createElement3("textarea");
        _$insertNode3(_el$23, _el$24);
        _$use((value) => {
          promptArea = value;
        }, _el$24);
        _$setProp3(_el$24, "id", "automation-form.prompt");
        _$setProp3(_el$24, "height", 4);
        _$setProp3(_el$24, "onContentChange", () => update("prompt", promptArea?.plainText ?? ""));
        _$effect3((_p$) => {
          var _v$ = focusOnClick("actionBody"), _v$2 = form().prompt, _v$3 = t(props.locale, "placeholderPrompt"), _v$4 = activeField() === "actionBody";
          _v$ !== _p$.e && (_p$.e = _$setProp3(_el$23, "onMouseUp", _v$, _p$.e));
          _v$2 !== _p$.t && (_p$.t = _$setProp3(_el$24, "initialValue", _v$2, _p$.t));
          _v$3 !== _p$.a && (_p$.a = _$setProp3(_el$24, "placeholder", _v$3, _p$.a));
          _v$4 !== _p$.o && (_p$.o = _$setProp3(_el$24, "focused", _v$4, _p$.o));
          return _p$;
        }, {
          e: undefined,
          t: undefined,
          a: undefined,
          o: undefined
        });
        return _el$23;
      }
    }), null);
    _$insert3(_el$21, _$createComponent2(Show2, {
      get when() {
        return actionError();
      },
      children: (key) => (() => {
        var _el$46 = _$createElement3("text");
        _$setProp3(_el$46, "wrapMode", "word");
        _$insert3(_el$46, () => t(props.locale, key()));
        _$effect3((_$p) => _$setProp3(_el$46, "fg", themeColor(theme(), "error"), _$p));
        return _el$46;
      })()
    }), null);
    _$insertNode3(_el$25, _el$26);
    _$insertNode3(_el$25, _el$29);
    _$setProp3(_el$25, "flexDirection", "column");
    _$setProp3(_el$25, "flexShrink", 0);
    _$setProp3(_el$26, "selectable", false);
    _$insert3(_el$26, () => t(props.locale, "labelExpiresOptional"));
    _$insert3(_el$25, _$createComponent2(Show2, {
      get when() {
        return hasExistingExpires();
      },
      get children() {
        var _el$27 = _$createElement3("box"), _el$28 = _$createElement3("text");
        _$insertNode3(_el$27, _el$28);
        _$setProp3(_el$27, "flexDirection", "row");
        _$setProp3(_el$27, "flexShrink", 0);
        _$setProp3(_el$27, "gap", 1);
        _$setProp3(_el$28, "id", "automation-form.clear-expires");
        _$setProp3(_el$28, "selectable", false);
        _$setProp3(_el$28, "onMouseUp", (event) => leftClick(event, () => {
          const next = !form().expiresClear;
          update("expiresClear", next);
          if (next && activeField() === "expires")
            setActiveField("timeout");
        }));
        _$insert3(_el$28, () => `${form().expiresClear ? "[x]" : "[ ]"} ${t(props.locale, "clearExpires")}`);
        _$effect3((_$p) => _$setProp3(_el$28, "fg", themeColor(theme(), form().expiresClear ? "warning" : "muted"), _$p));
        return _el$27;
      }
    }), _el$29);
    _$insertNode3(_el$29, _el$30);
    _$setProp3(_el$29, "onMouseUp", (event) => leftClick(event, () => {
      if (!form().expiresClear)
        setActiveField("expires");
    }));
    _$setProp3(_el$30, "id", "automation-form.expires");
    _$setProp3(_el$30, "onInput", (value) => update("expiresText", value));
    _$setProp3(_el$30, "onSubmit", () => {
      if (!props.busy)
        submit();
    });
    _$insert3(_el$25, _$createComponent2(Show2, {
      get when() {
        return hasExistingExpires();
      },
      get children() {
        var _el$31 = _$createElement3("text");
        _$setProp3(_el$31, "wrapMode", "word");
        _$insert3(_el$31, () => t(props.locale, "expiresHint"));
        _$effect3((_$p) => _$setProp3(_el$31, "fg", themeColor(theme(), "muted"), _$p));
        return _el$31;
      }
    }), null);
    _$insert3(_el$25, _$createComponent2(Show2, {
      get when() {
        return errors().expires;
      },
      children: (key) => (() => {
        var _el$47 = _$createElement3("text");
        _$setProp3(_el$47, "wrapMode", "word");
        _$insert3(_el$47, () => t(props.locale, key()));
        _$effect3((_$p) => _$setProp3(_el$47, "fg", themeColor(theme(), "error"), _$p));
        return _el$47;
      })()
    }), null);
    _$insertNode3(_el$32, _el$33);
    _$insertNode3(_el$32, _el$34);
    _$setProp3(_el$32, "flexDirection", "column");
    _$setProp3(_el$32, "flexShrink", 0);
    _$setProp3(_el$33, "selectable", false);
    _$insert3(_el$33, () => t(props.locale, "labelTimeoutOptional"));
    _$insertNode3(_el$34, _el$35);
    _$setProp3(_el$35, "id", "automation-form.timeout");
    _$setProp3(_el$35, "onInput", (value) => update("timeout", value));
    _$setProp3(_el$35, "onSubmit", () => {
      if (!props.busy)
        submit();
    });
    _$insertNode3(_el$36, _el$37);
    _$insertNode3(_el$36, _el$38);
    _$setProp3(_el$36, "flexDirection", "row");
    _$setProp3(_el$36, "flexShrink", 0);
    _$setProp3(_el$36, "gap", 2);
    _$setProp3(_el$36, "paddingTop", 1);
    _$setProp3(_el$37, "id", "automation-form.cancel");
    _$setProp3(_el$37, "selectable", false);
    _$setProp3(_el$37, "onMouseUp", (event) => leftClick(event, () => {
      if (props.busy)
        return;
      props.onCancel();
    }));
    _$insert3(_el$37, () => `${activeField() === "cancelBtn" ? "\u25B6 " : ""}${t(props.locale, "cancel")}`);
    _$setProp3(_el$38, "id", "automation-form.save");
    _$setProp3(_el$38, "selectable", false);
    _$setProp3(_el$38, "onMouseUp", (event) => leftClick(event, () => {
      if (props.busy)
        return;
      submit();
    }));
    _$insert3(_el$38, () => `${activeField() === "saveBtn" ? "\u25B6 " : ""}${props.busy ? t(props.locale, "saving") : t(props.locale, "save")}`);
    _$effect3((_p$) => {
      var _v$5 = themeColor(theme(), "base"), _v$6 = themeColor(theme(), "muted"), _v$7 = focusOnClick("name"), _v$8 = form().name, _v$9 = t(props.locale, "fieldName"), _v$0 = activeField() === "name", _v$1 = themeColor(theme(), "muted"), _v$10 = themeColor(theme(), "muted"), _v$11 = themeColor(theme(), "muted"), _v$12 = focusOnClick("triggerValue"), _v$13 = triggerValue(), _v$14 = triggerPlaceholder(), _v$15 = activeField() === "triggerValue", _v$16 = themeColor(theme(), "muted"), _v$17 = focusOnClick("tz"), _v$18 = form().tz, _v$19 = t(props.locale, "tzPlaceholder"), _v$20 = activeField() === "tz", _v$21 = themeColor(theme(), "muted"), _v$22 = themeColor(theme(), "muted"), _v$23 = themeColor(theme(), "muted"), _v$24 = form().expiresText, _v$25 = t(props.locale, "expiresPlaceholder"), _v$26 = activeField() === "expires" && !form().expiresClear, _v$27 = themeColor(theme(), form().expiresClear ? "faint" : "base"), _v$28 = themeColor(theme(), "muted"), _v$29 = focusOnClick("timeout"), _v$30 = form().timeout, _v$31 = t(props.locale, "timeoutPlaceholder"), _v$32 = activeField() === "timeout", _v$33 = themeColor(theme(), activeField() === "cancelBtn" ? "base" : "muted"), _v$34 = themeColor(theme(), props.busy ? "muted" : activeField() === "saveBtn" ? "success" : "base");
      _v$5 !== _p$.e && (_p$.e = _$setProp3(_el$2, "fg", _v$5, _p$.e));
      _v$6 !== _p$.t && (_p$.t = _$setProp3(_el$5, "fg", _v$6, _p$.t));
      _v$7 !== _p$.a && (_p$.a = _$setProp3(_el$6, "onMouseUp", _v$7, _p$.a));
      _v$8 !== _p$.o && (_p$.o = _$setProp3(_el$7, "value", _v$8, _p$.o));
      _v$9 !== _p$.i && (_p$.i = _$setProp3(_el$7, "placeholder", _v$9, _p$.i));
      _v$0 !== _p$.n && (_p$.n = _$setProp3(_el$7, "focused", _v$0, _p$.n));
      _v$1 !== _p$.s && (_p$.s = _$setProp3(_el$9, "fg", _v$1, _p$.s));
      _v$10 !== _p$.h && (_p$.h = _$setProp3(_el$1, "fg", _v$10, _p$.h));
      _v$11 !== _p$.r && (_p$.r = _$setProp3(_el$11, "fg", _v$11, _p$.r));
      _v$12 !== _p$.d && (_p$.d = _$setProp3(_el$12, "onMouseUp", _v$12, _p$.d));
      _v$13 !== _p$.l && (_p$.l = _$setProp3(_el$13, "value", _v$13, _p$.l));
      _v$14 !== _p$.u && (_p$.u = _$setProp3(_el$13, "placeholder", _v$14, _p$.u));
      _v$15 !== _p$.c && (_p$.c = _$setProp3(_el$13, "focused", _v$15, _p$.c));
      _v$16 !== _p$.w && (_p$.w = _$setProp3(_el$15, "fg", _v$16, _p$.w));
      _v$17 !== _p$.m && (_p$.m = _$setProp3(_el$16, "onMouseUp", _v$17, _p$.m));
      _v$18 !== _p$.f && (_p$.f = _$setProp3(_el$17, "value", _v$18, _p$.f));
      _v$19 !== _p$.y && (_p$.y = _$setProp3(_el$17, "placeholder", _v$19, _p$.y));
      _v$20 !== _p$.g && (_p$.g = _$setProp3(_el$17, "focused", _v$20, _p$.g));
      _v$21 !== _p$.p && (_p$.p = _$setProp3(_el$19, "fg", _v$21, _p$.p));
      _v$22 !== _p$.b && (_p$.b = _$setProp3(_el$22, "fg", _v$22, _p$.b));
      _v$23 !== _p$.T && (_p$.T = _$setProp3(_el$26, "fg", _v$23, _p$.T));
      _v$24 !== _p$.A && (_p$.A = _$setProp3(_el$30, "value", _v$24, _p$.A));
      _v$25 !== _p$.O && (_p$.O = _$setProp3(_el$30, "placeholder", _v$25, _p$.O));
      _v$26 !== _p$.I && (_p$.I = _$setProp3(_el$30, "focused", _v$26, _p$.I));
      _v$27 !== _p$.S && (_p$.S = _$setProp3(_el$30, "textColor", _v$27, _p$.S));
      _v$28 !== _p$.W && (_p$.W = _$setProp3(_el$33, "fg", _v$28, _p$.W));
      _v$29 !== _p$.C && (_p$.C = _$setProp3(_el$34, "onMouseUp", _v$29, _p$.C));
      _v$30 !== _p$.B && (_p$.B = _$setProp3(_el$35, "value", _v$30, _p$.B));
      _v$31 !== _p$.v && (_p$.v = _$setProp3(_el$35, "placeholder", _v$31, _p$.v));
      _v$32 !== _p$.k && (_p$.k = _$setProp3(_el$35, "focused", _v$32, _p$.k));
      _v$33 !== _p$.x && (_p$.x = _$setProp3(_el$37, "fg", _v$33, _p$.x));
      _v$34 !== _p$.j && (_p$.j = _$setProp3(_el$38, "fg", _v$34, _p$.j));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined,
      n: undefined,
      s: undefined,
      h: undefined,
      r: undefined,
      d: undefined,
      l: undefined,
      u: undefined,
      c: undefined,
      w: undefined,
      m: undefined,
      f: undefined,
      y: undefined,
      g: undefined,
      p: undefined,
      b: undefined,
      T: undefined,
      A: undefined,
      O: undefined,
      I: undefined,
      S: undefined,
      W: undefined,
      C: undefined,
      B: undefined,
      v: undefined,
      k: undefined,
      x: undefined,
      j: undefined
    });
    return _el$;
  })();
}

// src/dialogs/settings.tsx
import { effect as _$effect4 } from "@opentui/solid";
import { createTextNode as _$createTextNode } from "@opentui/solid";
import { createComponent as _$createComponent3 } from "@opentui/solid";
import { insertNode as _$insertNode4 } from "@opentui/solid";
import { insert as _$insert4 } from "@opentui/solid";
import { setProp as _$setProp4 } from "@opentui/solid";
import { createElement as _$createElement4 } from "@opentui/solid";
import { For as For3, createSignal as createSignal3, onCleanup as onCleanup2 } from "solid-js";

// src/settings.ts
var SETTINGS_STORAGE_KEY = "local.sidebar.automation.settings.v1";
var MAX_VISIBLE_ROWS_MIN = 1;
var MAX_VISIBLE_ROWS_MAX = 50;
var isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isRowLimit = (value) => typeof value === "number" && Number.isInteger(value) && value >= MAX_VISIBLE_ROWS_MIN && value <= MAX_VISIBLE_ROWS_MAX;
function sanitizeSettingsOverrides(raw) {
  const out = {};
  if (!isPlainObject(raw))
    return out;
  if (typeof raw.autoHide === "boolean")
    out.autoHide = raw.autoHide;
  if (typeof raw.collapsible === "boolean")
    out.collapsible = raw.collapsible;
  if (typeof raw.showDone === "boolean")
    out.showDone = raw.showDone;
  if (raw.locale === "zh" || raw.locale === "en")
    out.locale = raw.locale;
  if (isRowLimit(raw.maxVisibleRows))
    out.maxVisibleRows = raw.maxVisibleRows;
  return out;
}
function mergeSettingsOverrides(base, overrides) {
  const clean = sanitizeSettingsOverrides(overrides);
  return { ...base, ...clean };
}
function clampMaxVisibleRows(value) {
  if (Number.isNaN(value))
    return MAX_VISIBLE_ROWS_MIN;
  const truncated = Math.trunc(value);
  return Math.min(MAX_VISIBLE_ROWS_MAX, Math.max(MAX_VISIBLE_ROWS_MIN, truncated));
}
function stepMaxVisibleRows(current, delta) {
  return clampMaxVisibleRows(current + delta);
}

// src/dialogs/settings.tsx
var SETTINGS_FOCUS_SEQUENCE = ["autoHide", "collapsible", "showDone", "locale", "maxVisibleRows", "reset", "close"];
var TOGGLE_FIELDS = [{
  field: "autoHide",
  labelKey: "settingAutoHide"
}, {
  field: "collapsible",
  labelKey: "settingCollapsible"
}, {
  field: "showDone",
  labelKey: "settingShowDone"
}];
function SettingsDialogContent(props) {
  const theme = () => props.ctx.theme;
  const [alive, setAlive] = createSignal3(true);
  const [focus, setFocus] = createSignal3("autoHide");
  const effective = () => props.settings.getEffective();
  const locale = () => effective().locale;
  const isActive = () => alive() && !props.isClosed();
  const moveFocus = (delta) => {
    const sequence = SETTINGS_FOCUS_SEQUENCE;
    const index = sequence.indexOf(focus());
    const next = nextFocusIndex(index < 0 ? 0 : index, delta, sequence.length);
    setFocus(sequence[next]);
  };
  const decRows = () => {
    if (effective().maxVisibleRows <= MAX_VISIBLE_ROWS_MIN)
      return;
    props.settings.stepMaxVisibleRows(-1);
  };
  const incRows = () => {
    if (effective().maxVisibleRows >= MAX_VISIBLE_ROWS_MAX)
      return;
    props.settings.stepMaxVisibleRows(1);
  };
  const activate = (field) => {
    if (!isActive())
      return;
    if (field === "autoHide" || field === "collapsible" || field === "showDone") {
      props.settings.toggleBoolean(field);
    } else if (field === "locale") {
      props.settings.setLocale(locale() === "zh" ? "en" : "zh");
    } else if (field === "maxVisibleRows") {} else if (field === "reset") {
      props.settings.resetOverrides();
    } else if (field === "close") {
      props.onClose();
    }
  };
  const disposeLayer = registerModalKeymapLayer(props.ctx, () => ({
    mode: "modal",
    priority: 11,
    enabled: () => isActive(),
    commands: [{
      bind: "tab",
      run: (_input, event) => {
        if (!isActive())
          return false;
        event?.preventDefault();
        moveFocus(1);
      }
    }, {
      bind: "shift+tab",
      run: (_input, event) => {
        if (!isActive())
          return false;
        event?.preventDefault();
        moveFocus(-1);
      }
    }, {
      bind: "return,space",
      run: (_input, event) => {
        if (!isActive())
          return false;
        event?.preventDefault();
        activate(focus());
      }
    }, {
      bind: "left",
      run: (_input, event) => {
        if (!isActive() || focus() !== "maxVisibleRows")
          return false;
        event?.preventDefault();
        decRows();
      }
    }, {
      bind: "right",
      run: (_input, event) => {
        if (!isActive() || focus() !== "maxVisibleRows")
          return false;
        event?.preventDefault();
        incRows();
      }
    }, {
      bind: "escape",
      run: (_input, event) => {
        if (!isActive())
          return false;
        event?.preventDefault();
        props.onClose();
      }
    }]
  }));
  onCleanup2(() => {
    setAlive(false);
    disposeLayer();
  });
  const clickFocus = (field) => (event) => leftClick(event, () => setFocus(field));
  const prefix = (field) => focus() === field ? "\u25B6 " : "  ";
  return (() => {
    var _el$ = _$createElement4("box"), _el$2 = _$createElement4("text"), _el$3 = _$createElement4("b"), _el$4 = _$createElement4("text"), _el$5 = _$createElement4("box"), _el$6 = _$createElement4("text"), _el$7 = _$createElement4("box"), _el$8 = _$createElement4("text"), _el$9 = _$createElement4("text"), _el$0 = _$createElement4("box"), _el$1 = _$createElement4("text"), _el$10 = _$createElement4("box"), _el$11 = _$createElement4("text"), _el$13 = _$createElement4("text"), _el$14 = _$createElement4("text"), _el$16 = _$createElement4("box"), _el$17 = _$createElement4("text"), _el$18 = _$createElement4("text");
    _$insertNode4(_el$, _el$2);
    _$insertNode4(_el$, _el$4);
    _$insertNode4(_el$, _el$5);
    _$insertNode4(_el$, _el$0);
    _$insertNode4(_el$, _el$16);
    _$setProp4(_el$, "flexDirection", "column");
    _$setProp4(_el$, "flexShrink", 0);
    _$setProp4(_el$, "gap", 0);
    _$setProp4(_el$, "padding", 1);
    _$insertNode4(_el$2, _el$3);
    _$setProp4(_el$2, "selectable", false);
    _$insert4(_el$3, () => t(locale(), "settingsTitle"));
    _$setProp4(_el$4, "wrapMode", "word");
    _$setProp4(_el$4, "selectable", false);
    _$insert4(_el$4, () => t(locale(), "settingImmediateHint"));
    _$insert4(_el$, _$createComponent3(For3, {
      each: TOGGLE_FIELDS,
      children: (entry) => {
        const value = () => Boolean(effective()[entry.field]);
        return (() => {
          var _el$19 = _$createElement4("text");
          _$setProp4(_el$19, "selectable", false);
          _$setProp4(_el$19, "onMouseUp", (event) => leftClick(event, () => {
            setFocus(entry.field);
            props.settings.toggleBoolean(entry.field);
          }));
          _$insert4(_el$19, () => `${prefix(entry.field)}[${value() ? "x" : " "}] ${t(locale(), entry.labelKey)}: ${t(locale(), value() ? "settingOn" : "settingOff")}`);
          _$effect4((_p$) => {
            var _v$12 = `automation-settings.${entry.field}`, _v$13 = themeColor(theme(), "base");
            _v$12 !== _p$.e && (_p$.e = _$setProp4(_el$19, "id", _v$12, _p$.e));
            _v$13 !== _p$.t && (_p$.t = _$setProp4(_el$19, "fg", _v$13, _p$.t));
            return _p$;
          }, {
            e: undefined,
            t: undefined
          });
          return _el$19;
        })();
      }
    }), _el$5);
    _$insertNode4(_el$5, _el$6);
    _$insertNode4(_el$5, _el$7);
    _$setProp4(_el$5, "flexDirection", "column");
    _$setProp4(_el$5, "flexShrink", 0);
    _$setProp4(_el$5, "gap", 0);
    _$setProp4(_el$6, "selectable", false);
    _$insert4(_el$6, () => `${prefix("locale")}${t(locale(), "settingLocale")}:`);
    _$insertNode4(_el$7, _el$8);
    _$insertNode4(_el$7, _el$9);
    _$setProp4(_el$7, "flexDirection", "row");
    _$setProp4(_el$7, "flexShrink", 0);
    _$setProp4(_el$7, "gap", 2);
    _$setProp4(_el$8, "id", "automation-settings.locale-zh");
    _$setProp4(_el$8, "selectable", false);
    _$setProp4(_el$8, "onMouseUp", (event) => leftClick(event, () => {
      setFocus("locale");
      props.settings.setLocale("zh");
    }));
    _$insert4(_el$8, () => `${locale() === "zh" ? "(\u25CF)" : "( )"} ${t(locale(), "settingLocaleZh")}`);
    _$setProp4(_el$9, "id", "automation-settings.locale-en");
    _$setProp4(_el$9, "selectable", false);
    _$setProp4(_el$9, "onMouseUp", (event) => leftClick(event, () => {
      setFocus("locale");
      props.settings.setLocale("en");
    }));
    _$insert4(_el$9, () => `${locale() === "en" ? "(\u25CF)" : "( )"} ${t(locale(), "settingLocaleEn")}`);
    _$insertNode4(_el$0, _el$1);
    _$insertNode4(_el$0, _el$10);
    _$setProp4(_el$0, "flexDirection", "column");
    _$setProp4(_el$0, "flexShrink", 0);
    _$setProp4(_el$0, "gap", 0);
    _$setProp4(_el$1, "selectable", false);
    _$insert4(_el$1, () => `${prefix("maxVisibleRows")}${t(locale(), "settingMaxVisibleRows")}:`);
    _$insertNode4(_el$10, _el$11);
    _$insertNode4(_el$10, _el$13);
    _$insertNode4(_el$10, _el$14);
    _$setProp4(_el$10, "flexDirection", "row");
    _$setProp4(_el$10, "flexShrink", 0);
    _$setProp4(_el$10, "gap", 1);
    _$insertNode4(_el$11, _$createTextNode(`[ \u2212 ]`));
    _$setProp4(_el$11, "id", "automation-settings.max-rows-dec");
    _$setProp4(_el$11, "selectable", false);
    _$setProp4(_el$11, "onMouseUp", (event) => leftClick(event, () => {
      setFocus("maxVisibleRows");
      decRows();
    }));
    _$setProp4(_el$13, "id", "automation-settings.max-rows-value");
    _$setProp4(_el$13, "selectable", false);
    _$insert4(_el$13, () => String(effective().maxVisibleRows));
    _$insertNode4(_el$14, _$createTextNode(`[ + ]`));
    _$setProp4(_el$14, "id", "automation-settings.max-rows-inc");
    _$setProp4(_el$14, "selectable", false);
    _$setProp4(_el$14, "onMouseUp", (event) => leftClick(event, () => {
      setFocus("maxVisibleRows");
      incRows();
    }));
    _$insertNode4(_el$16, _el$17);
    _$insertNode4(_el$16, _el$18);
    _$setProp4(_el$16, "flexDirection", "row");
    _$setProp4(_el$16, "flexShrink", 0);
    _$setProp4(_el$16, "gap", 2);
    _$setProp4(_el$16, "paddingTop", 1);
    _$setProp4(_el$17, "id", "automation-settings.reset");
    _$setProp4(_el$17, "selectable", false);
    _$setProp4(_el$17, "onMouseUp", (event) => leftClick(event, () => {
      setFocus("reset");
      props.settings.resetOverrides();
    }));
    _$insert4(_el$17, () => `${prefix("reset")}${t(locale(), "settingReset")}`);
    _$setProp4(_el$18, "id", "automation-settings.close");
    _$setProp4(_el$18, "selectable", false);
    _$setProp4(_el$18, "onMouseUp", (event) => leftClick(event, () => props.onClose()));
    _$insert4(_el$18, () => `${prefix("close")}${t(locale(), "settingClose")}`);
    _$effect4((_p$) => {
      var _v$ = themeColor(theme(), "base"), _v$2 = themeColor(theme(), "muted"), _v$3 = themeColor(theme(), "muted"), _v$4 = clickFocus("locale"), _v$5 = themeColor(theme(), locale() === "zh" ? "success" : "muted"), _v$6 = themeColor(theme(), locale() === "en" ? "success" : "muted"), _v$7 = themeColor(theme(), "muted"), _v$8 = clickFocus("maxVisibleRows"), _v$9 = themeColor(theme(), effective().maxVisibleRows <= MAX_VISIBLE_ROWS_MIN ? "faint" : "base"), _v$0 = themeColor(theme(), "base"), _v$1 = themeColor(theme(), effective().maxVisibleRows >= MAX_VISIBLE_ROWS_MAX ? "faint" : "base"), _v$10 = themeColor(theme(), "base"), _v$11 = themeColor(theme(), "base");
      _v$ !== _p$.e && (_p$.e = _$setProp4(_el$2, "fg", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp4(_el$4, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp4(_el$6, "fg", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = _$setProp4(_el$6, "onMouseUp", _v$4, _p$.o));
      _v$5 !== _p$.i && (_p$.i = _$setProp4(_el$8, "fg", _v$5, _p$.i));
      _v$6 !== _p$.n && (_p$.n = _$setProp4(_el$9, "fg", _v$6, _p$.n));
      _v$7 !== _p$.s && (_p$.s = _$setProp4(_el$1, "fg", _v$7, _p$.s));
      _v$8 !== _p$.h && (_p$.h = _$setProp4(_el$1, "onMouseUp", _v$8, _p$.h));
      _v$9 !== _p$.r && (_p$.r = _$setProp4(_el$11, "fg", _v$9, _p$.r));
      _v$0 !== _p$.d && (_p$.d = _$setProp4(_el$13, "fg", _v$0, _p$.d));
      _v$1 !== _p$.l && (_p$.l = _$setProp4(_el$14, "fg", _v$1, _p$.l));
      _v$10 !== _p$.u && (_p$.u = _$setProp4(_el$17, "fg", _v$10, _p$.u));
      _v$11 !== _p$.c && (_p$.c = _$setProp4(_el$18, "fg", _v$11, _p$.c));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined,
      n: undefined,
      s: undefined,
      h: undefined,
      r: undefined,
      d: undefined,
      l: undefined,
      u: undefined,
      c: undefined
    });
    return _el$;
  })();
}

// src/dialogs/automation-dialog.tsx
var activeToken = null;
var activeHandle = null;
function closeActiveAutomationDialog() {
  if (activeHandle && !activeHandle.closed) {
    activeHandle.close();
    return;
  }
  activeToken = null;
  activeHandle = null;
}
function openManagedDialog(ctx, size, renderContent) {
  if (activeHandle && !activeHandle.closed)
    activeHandle.teardown();
  const token = Symbol("local.sidebar.automation.dialog");
  activeToken = token;
  const closedListeners = new Set;
  let handle;
  const markClosed = (clearHost) => {
    if (handle.closed)
      return;
    const owned = activeToken === token;
    handle.closed = true;
    if (owned)
      activeToken = null;
    if (activeHandle === handle)
      activeHandle = null;
    for (const listener of [...closedListeners]) {
      try {
        listener();
      } catch {}
    }
    closedListeners.clear();
    if (clearHost && owned)
      ctx.ui.dialog.clear();
  };
  handle = {
    token,
    closed: false,
    isClosed: () => handle.closed,
    onClosed(listener) {
      if (handle.closed) {
        listener();
        return () => {};
      }
      closedListeners.add(listener);
      return () => {
        closedListeners.delete(listener);
      };
    },
    close() {
      if (handle.closed)
        return;
      markClosed(true);
    },
    teardown() {
      if (handle.closed)
        return;
      markClosed(false);
    }
  };
  activeHandle = handle;
  ctx.ui.dialog.show(() => renderContent(handle), () => {
    handle.teardown();
  });
  ctx.ui.dialog.set({
    size
  });
  return handle;
}
function openAutomationDialog(deps, target) {
  return openManagedDialog(deps.ctx, "xlarge", (handle) => _$createComponent4(AutomationDialogRoot, {
    deps,
    target,
    handle
  }));
}
function openSettingsDialog(deps) {
  return openManagedDialog(deps.context, "medium", (handle) => _$createComponent4(SettingsDialogRoot, {
    get context() {
      return deps.context;
    },
    get settings() {
      return deps.settings;
    },
    handle
  }));
}
function SettingsDialogRoot(props) {
  const [closedSignal, setClosedSignal] = createSignal4(false);
  const unsubscribeClosed = props.handle.onClosed(() => setClosedSignal(true));
  onCleanup3(() => {
    unsubscribeClosed();
    props.handle.teardown();
  });
  return _$createComponent4(Show3, {
    get when() {
      return _$memo3(() => !!!closedSignal())() && !props.handle.isClosed();
    },
    get children() {
      return _$createComponent4(SettingsDialogContent, {
        get ctx() {
          return props.context;
        },
        get settings() {
          return props.settings;
        },
        isClosed: () => closedSignal() || props.handle.isClosed(),
        onClose: () => props.handle.close()
      });
    }
  });
}
function AutomationDialogRoot(props) {
  const ctx = props.deps.ctx;
  const locale = () => props.deps.getOptions().locale;
  const [view, setView] = createSignal4(props.target.type === "create" ? "form" : "detail");
  const [currentItem, setCurrentItem] = createSignal4(props.target.type === "detail" ? props.target.item : undefined);
  const [formMode, setFormMode] = createSignal4(props.target.type === "create" ? {
    kind: "create",
    scope: {
      directory: props.deps.directory,
      sessionID: props.deps.currentSessionID
    }
  } : null);
  const [busyAction, setBusyAction] = createSignal4(null);
  const [formBusy, setFormBusy] = createSignal4(false);
  const [closedSignal, setClosedSignal] = createSignal4(false);
  const isClosed = () => props.handle.isClosed();
  const unsubscribeClosed = props.handle.onClosed(() => setClosedSignal(true));
  const disposeEscapeLayer = registerModalKeymapLayer(ctx, buildEscapeKeymapLayer({
    isClosed: () => closedSignal() || props.handle.isClosed(),
    isBusy: () => formBusy() || busyAction() !== null,
    close: () => props.handle.close()
  }));
  createEffect(() => {
    if (closedSignal())
      disposeEscapeLayer();
  });
  onCleanup3(() => {
    disposeEscapeLayer();
    unsubscribeClosed();
    props.handle.teardown();
  });
  const hooks = {
    isClosed,
    onBusyChange: (action) => {
      if (!isClosed())
        setBusyAction(action);
    },
    onSuccessItem: (item) => {
      if (!isClosed() && item !== undefined)
        setCurrentItem(item);
    },
    onCloseDialog: () => {
      if (!isClosed())
        props.handle.close();
    },
    toastError: (message) => {
      if (isClosed())
        return;
      ctx.ui.toast.show({
        title: t(locale(), "actionFailed"),
        message,
        variant: "error"
      });
    }
  };
  const statesFor = (item) => detailActionStates(item, {
    busyAction: busyAction(),
    locked: props.deps.runner.isLocked(item.id)
  });
  const onDetailPress = (action) => {
    const item = currentItem();
    if (!item || isClosed())
      return;
    if (!statesFor(item)[action].enabled)
      return;
    if (action === "edit") {
      if (!canEditAutomation(item).ok)
        return;
      setFormMode({
        kind: "update",
        automationID: item.id,
        initial: initialFormState(item),
        existing: item
      });
      setFormBusy(false);
      setView("form");
      return;
    }
    if (action === "delete") {
      setView("confirmDelete");
      return;
    }
    if (action === "pause" || action === "resume" || action === "run") {
      props.deps.runner.run(action, {
        id: item.id,
        name: item.name
      }, hooks);
    }
  };
  const onConfirmDelete = () => {
    const item = currentItem();
    if (!item || isClosed())
      return;
    if (busyAction() !== null || props.deps.runner.isLocked(item.id))
      return;
    props.deps.runner.run("delete", {
      id: item.id,
      name: item.name
    }, hooks);
  };
  const onCancelConfirm = () => {
    if (isClosed() || busyAction() !== null)
      return;
    if (cancelTargetView("confirmDelete") === "detail")
      setView("detail");
    else
      props.handle.close();
  };
  const onFormCancel = () => {
    if (isClosed() || formBusy() || view() !== "form")
      return;
    const mode = formMode();
    const destination = cancelTargetView("form", mode && mode.kind === "update" ? "edit" : "create");
    if (destination === "detail" && currentItem())
      setView("detail");
    else
      props.handle.close();
  };
  const onFormBusyChange = (busy) => {
    if (!isClosed())
      setFormBusy(busy);
  };
  const onFormSuccessClose = () => {
    props.handle.close();
  };
  return _$createComponent4(Show3, {
    get when() {
      return _$memo3(() => !!!closedSignal())() && !props.handle.isClosed();
    },
    get children() {
      return _$createComponent4(Switch, {
        get children() {
          return [_$createComponent4(Match, {
            get when() {
              return _$memo3(() => view() === "form")() ? formMode() : undefined;
            },
            children: (mode) => _$createComponent4(FormView, {
              ctx,
              get locale() {
                return locale();
              },
              get mode() {
                return mode();
              },
              get busy() {
                return formBusy();
              },
              onBusyChange: onFormBusyChange,
              isClosed,
              isFormActive: () => view() === "form",
              get api() {
                return props.deps.api;
              },
              get refreshList() {
                return props.deps.refreshList;
              },
              onSuccessClose: onFormSuccessClose,
              onCancel: onFormCancel
            })
          }), _$createComponent4(Match, {
            get when() {
              return _$memo3(() => view() === "confirmDelete")() ? currentItem() : undefined;
            },
            children: (item) => _$createComponent4(ConfirmDeleteView, {
              ctx,
              get locale() {
                return locale();
              },
              get model() {
                return buildConfirmDeleteModel(item(), locale());
              },
              get busy() {
                return busyAction() === "delete" || props.deps.runner.isLocked(item().id);
              },
              onConfirm: onConfirmDelete,
              onCancel: onCancelConfirm
            })
          }), _$createComponent4(Match, {
            get when() {
              return _$memo3(() => view() === "detail")() ? currentItem() : undefined;
            },
            children: (item) => _$createComponent4(DetailView, {
              ctx,
              get locale() {
                return locale();
              },
              get item() {
                return item();
              },
              get states() {
                return statesFor(item());
              },
              get currentSessionID() {
                return props.deps.currentSessionID;
              },
              onPress: onDetailPress,
              onClose: () => props.handle.close()
            })
          })];
        }
      });
    }
  });
}

// src/components/refresh-spinner.tsx
import { effect as _$effect5 } from "@opentui/solid";
import { insert as _$insert5 } from "@opentui/solid";
import { memo as _$memo4 } from "@opentui/solid";
import { setProp as _$setProp5 } from "@opentui/solid";
import { createElement as _$createElement5 } from "@opentui/solid";
import { createEffect as createEffect2, createSignal as createSignal5, onCleanup as onCleanup4 } from "solid-js";
var SPINNER_FRAMES = ["\u280B", "\u2819", "\u2839", "\u2838", "\u283C", "\u2834", "\u2826", "\u2827", "\u2807", "\u280F"];
var SPINNER_INTERVAL_MS = 100;
var IDLE_GLYPH = "\u21BB";
function RefreshSpinner(props) {
  const [frame, setFrame] = createSignal5(0);
  createEffect2(() => {
    if (!props.active()) {
      setFrame(0);
      return;
    }
    setFrame(0);
    const timer = setInterval(() => {
      setFrame((index) => (index + 1) % SPINNER_FRAMES.length);
    }, SPINNER_INTERVAL_MS);
    onCleanup4(() => clearInterval(timer));
  });
  return (() => {
    var _el$ = _$createElement5("text");
    _$setProp5(_el$, "selectable", false);
    _$setProp5(_el$, "flexShrink", 0);
    _$insert5(_el$, (() => {
      var _c$ = _$memo4(() => !!props.active());
      return () => _c$() ? SPINNER_FRAMES[frame()] : IDLE_GLYPH;
    })());
    _$effect5((_p$) => {
      var { id: _v$, onMouseUp: _v$2, fg: _v$3 } = props;
      _v$ !== _p$.e && (_p$.e = _$setProp5(_el$, "id", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp5(_el$, "onMouseUp", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp5(_el$, "fg", _v$3, _p$.a));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined
    });
    return _el$;
  })();
}

// src/components/sidebar.tsx
var MAX_NAME_COLS = 24;
function AutomationSidebar(props) {
  const ctx = props.context;
  const opts = () => props.settings.getEffective();
  const sessionID = () => typeof props.sessionID === "string" ? props.sessionID : "";
  const directory = createMemo2(() => {
    const sid = sessionID();
    const session = sid ? ctx.data?.session?.get(sid) : undefined;
    const sessionDirectory = session?.location?.directory;
    const locationDirectory = ctx.location?.directory;
    const defaultDirectory = ctx.data?.location?.default?.()?.directory;
    return sessionDirectory ?? locationDirectory ?? defaultDirectory ?? "";
  });
  const api = createMemo2(() => createAutomationApi(ctx.client));
  const controller = createRefreshController({
    fetchList: (input) => api().list(input),
    getDirectory: () => directory()
  });
  const [state, setState] = createSignal6(controller.getState());
  const unsubscribe = controller.subscribe((next) => setState(next));
  const uiStore = createUiStateStore(ctx.storage);
  const runner = createActionRunner({
    api: api(),
    refreshList: () => controller.refresh("mutation")
  });
  const filtered = createMemo2(() => filterVisibleAutomations(state().items, {
    showDone: opts().showDone
  }));
  const selection = createMemo2(() => selectVisibleRows(filtered(), opts().maxVisibleRows));
  const collapsed = () => effectiveCollapsed(uiStore.getCollapsed(), opts().collapsible);
  const mode = createMemo2(() => computeSectionVisibility({
    status: state().status,
    autoHide: opts().autoHide,
    collapsed: collapsed(),
    filteredCount: filtered().length,
    hasDirectory: directory().length > 0
  }));
  const rowModels = createMemo2(() => {
    const now = Date.now();
    const currentSessionID = sessionID() || undefined;
    return selection().rows.map((item) => ({
      item,
      model: buildRowModel(item, {
        now,
        currentSessionID,
        maxNameCols: MAX_NAME_COLS,
        locale: opts().locale
      })
    }));
  });
  let lastDirectory;
  createEffect3(() => {
    const current = directory();
    if (current === lastDirectory)
      return;
    const hadPrevious = lastDirectory !== undefined;
    lastDirectory = current;
    if (hadPrevious)
      controller.reset();
    if (current)
      controller.refresh(hadPrevious ? "directory" : "mount");
  });
  onCleanup5(() => {
    unsubscribe();
    controller.dispose();
  });
  const refreshManual = () => {
    controller.refresh("manual");
  };
  const refreshHeader = () => {
    controller.refresh("header");
  };
  const toggleCollapsed = () => {
    if (!opts().collapsible)
      return;
    uiStore.setCollapsed(!uiStore.getCollapsed());
  };
  const dialogDeps = () => ({
    ctx,
    getOptions: () => props.settings.getEffective(),
    directory: directory(),
    currentSessionID: sessionID() || undefined,
    api: api(),
    runner,
    refreshList: () => controller.refresh("mutation")
  });
  const openDetail = (item) => {
    openAutomationDialog(dialogDeps(), {
      type: "detail",
      item
    });
  };
  const openCreate = () => {
    openAutomationDialog(dialogDeps(), {
      type: "create"
    });
  };
  return _$createComponent5(Show4, {
    get when() {
      return mode() !== "hidden";
    },
    get children() {
      var _el$ = _$createElement6("box"), _el$2 = _$createElement6("box"), _el$4 = _$createElement6("text"), _el$5 = _$createElement6("box"), _el$6 = _$createElement6("text");
      _$insertNode5(_el$, _el$2);
      _$setProp6(_el$, "flexDirection", "column");
      _$setProp6(_el$, "flexShrink", 0);
      _$setProp6(_el$, "gap", 0);
      _$insertNode5(_el$2, _el$4);
      _$insertNode5(_el$2, _el$5);
      _$insertNode5(_el$2, _el$6);
      _$setProp6(_el$2, "flexDirection", "row");
      _$setProp6(_el$2, "flexShrink", 0);
      _$setProp6(_el$2, "gap", 1);
      _$insert6(_el$2, _$createComponent5(Show4, {
        get when() {
          return opts().collapsible;
        },
        get children() {
          var _el$3 = _$createElement6("text");
          _$setProp6(_el$3, "id", "automation-sidebar.toggle");
          _$setProp6(_el$3, "selectable", false);
          _$setProp6(_el$3, "onMouseUp", (event) => leftClick(event, toggleCollapsed));
          _$insert6(_el$3, () => collapsed() ? "\u25B6" : "\u25BC");
          _$effect6((_$p) => _$setProp6(_el$3, "fg", themeColor(ctx.theme, "base"), _$p));
          return _el$3;
        }
      }), _el$4);
      _$setProp6(_el$4, "id", "automation-sidebar.title");
      _$setProp6(_el$4, "selectable", false);
      _$setProp6(_el$4, "onMouseUp", (event) => leftClick(event, refreshHeader));
      _$insert6(_el$4, () => `${t(opts().locale, "sectionTitle")} (${filtered().length})`);
      _$setProp6(_el$5, "flexGrow", 1);
      _$insert6(_el$2, _$createComponent5(RefreshSpinner, {
        id: "automation-sidebar.refresh",
        active: () => state().status === "loading",
        get fg() {
          return themeColor(ctx.theme, "muted");
        },
        onMouseUp: (event) => leftClick(event, refreshManual)
      }), _el$6);
      _$insertNode5(_el$6, _$createTextNode2(`\uFF0B`));
      _$setProp6(_el$6, "id", "automation-sidebar.create");
      _$setProp6(_el$6, "selectable", false);
      _$setProp6(_el$6, "onMouseUp", (event) => leftClick(event, openCreate));
      _$insert6(_el$, _$createComponent5(Show4, {
        get when() {
          return mode() === "loading";
        },
        get children() {
          var _el$8 = _$createElement6("text");
          _$insert6(_el$8, () => t(opts().locale, "loading"));
          _$effect6((_$p) => _$setProp6(_el$8, "fg", themeColor(ctx.theme, "muted"), _$p));
          return _el$8;
        }
      }), null);
      _$insert6(_el$, _$createComponent5(Show4, {
        get when() {
          return mode() === "disabled";
        },
        get children() {
          var _el$9 = _$createElement6("text");
          _$setProp6(_el$9, "wrapMode", "word");
          _$insert6(_el$9, () => t(opts().locale, "disabledHint"));
          _$effect6((_$p) => _$setProp6(_el$9, "fg", themeColor(ctx.theme, "warning"), _$p));
          return _el$9;
        }
      }), null);
      _$insert6(_el$, _$createComponent5(Show4, {
        get when() {
          return mode() === "error";
        },
        get children() {
          return [(() => {
            var _el$0 = _$createElement6("text");
            _$setProp6(_el$0, "id", "automation-sidebar.retry");
            _$setProp6(_el$0, "selectable", false);
            _$setProp6(_el$0, "wrapMode", "word");
            _$setProp6(_el$0, "onMouseUp", (event) => leftClick(event, refreshManual));
            _$insert6(_el$0, () => t(opts().locale, "loadError"));
            _$effect6((_$p) => _$setProp6(_el$0, "fg", themeColor(ctx.theme, "error"), _$p));
            return _el$0;
          })(), _$createComponent5(Show4, {
            get when() {
              return state().errorMessage;
            },
            get children() {
              var _el$1 = _$createElement6("text");
              _$setProp6(_el$1, "wrapMode", "word");
              _$insert6(_el$1, () => state().errorMessage);
              _$effect6((_$p) => _$setProp6(_el$1, "fg", themeColor(ctx.theme, "muted"), _$p));
              return _el$1;
            }
          })];
        }
      }), null);
      _$insert6(_el$, _$createComponent5(Show4, {
        get when() {
          return mode() === "full";
        },
        get children() {
          return [_$createComponent5(For4, {
            get each() {
              return rowModels();
            },
            children: (row) => (() => {
              var _el$11 = _$createElement6("box"), _el$12 = _$createElement6("text"), _el$13 = _$createElement6("text");
              _$insertNode5(_el$11, _el$12);
              _$insertNode5(_el$11, _el$13);
              _$setProp6(_el$11, "flexDirection", "column");
              _$setProp6(_el$11, "flexShrink", 0);
              _$setProp6(_el$11, "onMouseUp", (event) => leftClick(event, () => openDetail(row.item)));
              _$setProp6(_el$12, "wrapMode", "none");
              _$setProp6(_el$12, "selectable", false);
              _$insert6(_el$12, () => row.model.line1);
              _$setProp6(_el$13, "wrapMode", "none");
              _$setProp6(_el$13, "selectable", false);
              _$insert6(_el$13, () => row.model.line2);
              _$effect6((_p$) => {
                var _v$3 = `automation-sidebar.row.${row.item.id}`, _v$4 = themeColor(ctx.theme, row.model.line1Tone), _v$5 = themeColor(ctx.theme, row.model.line2Tone);
                _v$3 !== _p$.e && (_p$.e = _$setProp6(_el$11, "id", _v$3, _p$.e));
                _v$4 !== _p$.t && (_p$.t = _$setProp6(_el$12, "fg", _v$4, _p$.t));
                _v$5 !== _p$.a && (_p$.a = _$setProp6(_el$13, "fg", _v$5, _p$.a));
                return _p$;
              }, {
                e: undefined,
                t: undefined,
                a: undefined
              });
              return _el$11;
            })()
          }), _$createComponent5(Show4, {
            get when() {
              return selection().hiddenCount > 0;
            },
            get children() {
              var _el$10 = _$createElement6("text");
              _$insert6(_el$10, () => t(opts().locale, "moreItems", {
                count: selection().hiddenCount
              }));
              _$effect6((_$p) => _$setProp6(_el$10, "fg", themeColor(ctx.theme, "muted"), _$p));
              return _el$10;
            }
          })];
        }
      }), null);
      _$effect6((_p$) => {
        var _v$ = themeColor(ctx.theme, "base"), _v$2 = themeColor(ctx.theme, "success");
        _v$ !== _p$.e && (_p$.e = _$setProp6(_el$4, "fg", _v$, _p$.e));
        _v$2 !== _p$.t && (_p$.t = _$setProp6(_el$6, "fg", _v$2, _p$.t));
        return _p$;
      }, {
        e: undefined,
        t: undefined
      });
      return _el$;
    }
  });
}

// src/options.ts
var DEFAULT_OPTIONS = {
  autoHide: true,
  collapsible: true,
  showDone: false,
  maxVisibleRows: 8,
  locale: "zh",
  confirmDelete: true
};
var isPlainObject2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function parseOptions(raw) {
  if (!isPlainObject2(raw))
    return { ...DEFAULT_OPTIONS };
  const autoHide = typeof raw.autoHide === "boolean" ? raw.autoHide : DEFAULT_OPTIONS.autoHide;
  const collapsible = typeof raw.collapsible === "boolean" ? raw.collapsible : DEFAULT_OPTIONS.collapsible;
  const showDone = typeof raw.showDone === "boolean" ? raw.showDone : DEFAULT_OPTIONS.showDone;
  const rows = raw.maxVisibleRows;
  const maxVisibleRows = typeof rows === "number" && Number.isInteger(rows) && rows >= 1 && rows <= 50 ? rows : DEFAULT_OPTIONS.maxVisibleRows;
  const locale = raw.locale === "en" || raw.locale === "zh" ? raw.locale : DEFAULT_OPTIONS.locale;
  const confirmDelete = typeof raw.confirmDelete === "boolean" ? raw.confirmDelete : DEFAULT_OPTIONS.confirmDelete;
  return { autoHide, collapsible, showDone, maxVisibleRows, locale, confirmDelete };
}

// src/settings-command.ts
var SETTINGS_COMMAND_ID = "local.sidebar.automation.settings";
var SETTINGS_COMMAND_TITLE = "Automation sidebar settings / \u5B9A\u65F6\u4EFB\u52A1\u8BBE\u7F6E";
var SETTINGS_COMMAND_DESCRIPTION = "Open runtime settings for the Automations sidebar / \u6253\u5F00\u5B9A\u65F6\u4EFB\u52A1\u4FA7\u680F\u8FD0\u884C\u65F6\u8BBE\u7F6E";
function buildSettingsCommand(onTrigger) {
  return {
    id: SETTINGS_COMMAND_ID,
    title: SETTINGS_COMMAND_TITLE,
    description: SETTINGS_COMMAND_DESCRIPTION,
    slash: { name: "automation-sidebar", aliases: ["auto-sidebar"] },
    palette: true,
    bind: false,
    run: () => {
      onTrigger();
    }
  };
}
function registerSettingsCommand(host, onOpenSettings) {
  let disposed = false;
  const command = buildSettingsCommand(() => {
    if (disposed)
      return;
    onOpenSettings();
  });
  let returned;
  try {
    returned = host.keymap.layer(() => ({
      mode: "global",
      commands: [command]
    }));
  } catch {
    returned = undefined;
  }
  let released = false;
  return () => {
    if (released)
      return;
    released = true;
    disposed = true;
    if (typeof returned === "function") {
      try {
        returned();
      } catch {}
    }
  };
}

// src/settings-controller.ts
import { createRoot, createSignal as createSignal7 } from "solid-js";
function createSettingsController(deps) {
  const baseOptions = parseOptions(deps.baseOptions);
  const [handle, mutate] = deps.storage.store(SETTINGS_STORAGE_KEY, { initial: {} });
  const initialOverrides = sanitizeSettingsOverrides(handle);
  let overridesSignal;
  let setOverrides;
  const disposeRoot = createRoot((dispose) => {
    const [read2, write] = createSignal7(initialOverrides);
    overridesSignal = read2;
    setOverrides = write;
    return dispose;
  });
  let disposed = false;
  const getOverrides = () => sanitizeSettingsOverrides(overridesSignal());
  const getEffective = () => mergeSettingsOverrides(baseOptions, overridesSignal());
  function writeOverrides(next) {
    if (disposed)
      return;
    const clean = sanitizeSettingsOverrides(next);
    setOverrides(clean);
    let result;
    try {
      result = mutate((draft) => {
        const record = draft;
        for (const key of Object.keys(record))
          delete record[key];
        const whitelisted = clean;
        for (const key of Object.keys(whitelisted))
          record[key] = whitelisted[key];
      });
    } catch {
      return;
    }
    if (result instanceof Promise)
      result.catch(() => {});
  }
  return {
    getEffective,
    getOverrides,
    toggleBoolean(key) {
      if (disposed)
        return;
      const effective = getEffective();
      writeOverrides({ ...getOverrides(), [key]: !effective[key] });
    },
    setLocale(locale) {
      if (disposed || locale !== "zh" && locale !== "en")
        return;
      if (getEffective().locale === locale)
        return;
      writeOverrides({ ...getOverrides(), locale });
    },
    setMaxVisibleRows(value) {
      if (disposed)
        return;
      const next = clampMaxVisibleRows(value);
      if (next === getEffective().maxVisibleRows)
        return;
      writeOverrides({ ...getOverrides(), maxVisibleRows: next });
    },
    stepMaxVisibleRows(delta) {
      if (disposed)
        return;
      const current = getEffective().maxVisibleRows;
      const next = stepMaxVisibleRows(current, delta);
      if (next === current)
        return;
      writeOverrides({ ...getOverrides(), maxVisibleRows: next });
    },
    resetOverrides() {
      if (disposed)
        return;
      if (Object.keys(getOverrides()).length === 0)
        return;
      writeOverrides({});
    },
    dispose() {
      if (disposed)
        return;
      disposed = true;
      disposeRoot();
    }
  };
}

// tui.tsx
var tui_default = Plugin.define({
  id: "local.sidebar.automation",
  setup(context) {
    const baseOptions = parseOptions(context.options);
    const settings = createSettingsController({
      storage: context.storage,
      baseOptions
    });
    const unregisterSettingsCommand = registerSettingsCommand(context, () => {
      openSettingsDialog({
        context,
        settings
      });
    });
    const remove = context.ui.slot({
      append: "sidebar.content",
      render: (props) => _$createComponent6(AutomationSidebar, {
        context,
        settings,
        get sessionID() {
          return props.sessionID;
        }
      })
    });
    let cleanedUp = false;
    return () => {
      if (cleanedUp)
        return;
      cleanedUp = true;
      unregisterSettingsCommand();
      closeActiveAutomationDialog();
      settings.dispose();
      if (typeof remove === "function")
        remove();
    };
  }
});
export {
  tui_default as default
};
