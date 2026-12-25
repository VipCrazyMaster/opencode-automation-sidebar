# opencode-automation-sidebar

[![npm version](https://img.shields.io/npm/v/opencode-automation-sidebar)](https://www.npmjs.com/package/opencode-automation-sidebar)
[![license MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode 2.6.7+](https://img.shields.io/badge/OpenCode-2.6.7%2B-3b82f6.svg)](https://opencode.ai/docs/build/plugins)

A TUI-only plugin for OpenCode 2.x (plugin id `local.sidebar.automation`) that surfaces OpenCode's native **Automations** (`at` / `every` / `cron` / MCP `event` tasks) in the session sidebar (`sidebar.content`, appended below existing widgets). It lets you inspect, pause, resume, run now, edit, create and delete automations without leaving the TUI, and tune sidebar behavior at runtime with the `/automation-sidebar` settings command.

The plugin does **not** implement a scheduler. Storage, scheduling and execution stay in OpenCode's native Automation engine; the plugin only calls `context.client.experimental.automation`.

- [中文 README（主文档）](README.md) | English (this file) | [Changelog](CHANGELOG.md) | [MIT License](LICENSE)

## Table of contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
  - [Option A: npm (recommended)](#option-a-npm-recommended)
  - [Option B: GitHub source or git package](#option-b-github-source-or-git-package)
  - [Option C: local development](#option-c-local-development)
- [Quick start / first automation](#quick-start--first-automation)
- [Options (`options`)](#options-options)
- [Usage guide](#usage-guide)
- [Persistence and state](#persistence-and-state)
- [Security](#security)
- [Troubleshooting and FAQ](#troubleshooting-and-faq)
- [Compatibility and known limitations](#compatibility-and-known-limitations)
- [Development and contributing](#development-and-contributing)
- [License](#license)

## Screenshots

### Sidebar section

![Sidebar section: Automations (1) with collapse chevron, refresh and create controls](https://raw.githubusercontent.com/VipCrazyMaster/opencode-automation-sidebar/main/docs/screenshots/sidebar.png)

### Settings dialog (`/automation-sidebar`)

![Settings dialog: Automation sidebar settings with autoHide, collapsible, showDone, locale, maxVisibleRows, Reset and Close](https://raw.githubusercontent.com/VipCrazyMaster/opencode-automation-sidebar/main/docs/screenshots/settings.png)

## Features

- **Project-wide list**: loads all automations for the current project directory via `experimental.automation.list({ directory })`. Rows show a status marker, truncated name, current-session marker (`·this session` / `·本会话`), relative next-due time and last-outcome hint.
- **Detail dialog**: click any row to see all fields (full untruncated name, id, directory, trigger, timezone, action, expires, timeout, run count, last run, last outcome, running, recent output) with `Pause / Resume / Run now / Edit / Delete` and a `Show full output` toggle.
- **Lifecycle actions**: per-automation in-flight locks prevent duplicate clicks; buttons are disabled according to status/state; busy actions show `⟳ Running…`; failures surface a sanitized server message via error toast and keep the dialog open; every successful mutation triggers **exactly one** list refresh unconditionally.
- **Create/edit form**: `at | every | cron` triggers × `prompt | shell` actions, optional `expires` / `timeout`, field-level client validation, server error toast, dirty-field updates, no-op close, and `expires: false` / `timeout: false` clearing. `event` triggers and `code` actions have no create/edit path (HTTP restriction) but remain viewable and controllable, with an explanatory note.
- **Runtime Settings Dialog**: the single global slash/palette command `/automation-sidebar` (alias `/auto-sidebar`, no default keybinding) opens a Settings Dialog for live, persisted changes to `autoHide`, `collapsible`, `showDone`, `locale` (`zh`/`en`) and `maxVisibleRows` (1–50 stepper), plus Reset-to-defaults. It works even when the sidebar is hidden or unmounted and never triggers a `list` request.
- **No background polling**: refreshes only on mount, directory changes, explicit refresh clicks/header clicks, and after each successful mutation. Concurrent triggers merge into at most one active request plus one trailing refresh; stale responses are discarded; cleanup runs on unmount.
- **Refresh spinner**: while a refresh is in flight, the refresh control animates a 10 fps braille spinner (100 ms/frame); when the refresh settles (ready/error/disabled) or the view unmounts, the interval is cleared and the control returns to the static `↻`. No timer exists while idle.
- **Auto-hide and collapse**: `autoHide` hides the whole section when there are no visible automations; `collapsible` persists collapsed state. `disabled`/`error` states take priority over `autoHide` and stay visible.
- **Bilingual and theme-native**: Chinese (`zh`) by default, English (`en`) via option or runtime switch; colors come only from `context.theme` text tokens.
- **Security-minded**: uses the native client API and two local storage keys only; no SQLite access, no raw `fetch`, no shell execution, no file writes, no console logging.

## Requirements

- **OpenCode 2.6.7 or newer** (TUI Plugin API V2, `@opencode/plugin/tui`). Native automations must be enabled: `automations` defaults to `true` in OpenCode config; if set to `false`, the sidebar shows an enabling hint containing `automations: true`.
- A truecolor-capable terminal is recommended. On narrow terminals or with `session.sidebar: 'auto'`, the host may hide the sidebar.
- **Installing from npm**: no Bun and no local build required (the package ships the compiled `dist/tui.tsx`).
- **Building from source**: Bun 1.3+ (developed and tested with Bun 1.3.14) and git.

## Installation

> This is a **TUI-only** plugin: its entry is the compiled `dist/tui.tsx` exposed through `package.json` `exports["./tui"]`. It belongs in the global TUI plugin list in `~/.config/opencode/cli.json` (`plugins` array), not in the server plugin list of `opencode.json` / `opencode.jsonc`.

### Option A: npm (recommended)

```sh
opencode plugin add opencode-automation-sidebar@latest
```

`opencode plugin add` installs the package and adds it to OpenCode's global configuration (for TUI-only plugins this is the `plugins` entry in `~/.config/opencode/cli.json`). Then:

1. **Fully quit and restart OpenCode TUI** (opening a new session is not enough).
2. Verify the installation:
   ```sh
   opencode plugin list
   # or check that opencode-automation-sidebar appears in ~/.config/opencode/cli.json
   ```
3. Open a session in a project with at least one visible automation; the `Automations` section should appear in the sidebar. Empty projects are hidden by default because `autoHide: true` (see [Quick start](#quick-start--first-automation)).

Version and update semantics:

- `opencode plugin add opencode-automation-sidebar@latest` (or a version range such as `@^0.1.0`) follows that range for future updates; a bare package name is pinned to the resolved version.
- Use `opencode plugin update` (and `opencode plugin check` to check for newer versions) to update configured package plugins; use `opencode plugin remove opencode-automation-sidebar` to remove it.

Manual `cli.json` alternative (equivalent to the entry written by the plugin manager):

```json
{
  "plugins": [
    {
      "package": "opencode-automation-sidebar",
      "options": { "autoHide": true, "locale": "zh", "showDone": false }
    }
  ]
}
```

Back up the file before editing, for example:

```sh
cp -p ~/.config/opencode/cli.json ~/.config/opencode/cli-backup-$(date +%Y%m%d-%H%M%S).json
```

Keep `cli.json` valid JSON and preserve other plugin entries, then fully restart the TUI. Values in `options` are defaults and can be overridden per field by runtime Settings overrides (see [Options](#options-options)).

### Option B: GitHub source or git package

The repository commits the prebuilt `dist/tui.tsx`, so installing from GitHub does not require a local build:

```sh
# Clone and install from the local directory
git clone https://github.com/VipCrazyMaster/opencode-automation-sidebar.git
cd opencode-automation-sidebar
opencode plugin add "$PWD"
# Or add the absolute directory path to ~/.config/opencode/cli.json:
# { "package": "<absolute path to this repo>", "options": { "autoHide": true, "locale": "zh" } }
```

```sh
# Or let OpenCode fetch it from GitHub (prebuilt dist/tui.tsx is included in the repo)
opencode plugin add github:VipCrazyMaster/opencode-automation-sidebar
```

If you modify the source, run `bun install && bun run build` in the repository to regenerate `dist/tui.tsx`. Fully restart OpenCode TUI after installing or updating.

### Option C: local development

```sh
git clone https://github.com/VipCrazyMaster/opencode-automation-sidebar.git
cd opencode-automation-sidebar
bun install
bun run typecheck
bun test --conditions=browser --preload @opentui/solid/preload
bun run build        # writes compiled dist/tui.tsx
```

Then register the local path using `opencode plugin add "$PWD"` or add an entry such as `{ "package": "<absolute repo path>", "options": { "autoHide": true, "locale": "zh" } }` to `~/.config/opencode/cli.json` and restart the TUI.

- When loaded from a local directory, the host provides the peer dependencies (`@opencode/plugin`, `@opentui/core`, `@opentui/solid`, `solid-js`) at runtime. Dev dependencies are pinned for typechecking/tests/build and are not bundled (`packages: 'external'`).
- Re-run `bun run build` after source changes, then restart the TUI to load the new `dist/tui.tsx`.

## Quick start / first automation

1. Open a project directory in OpenCode and enter a normal session view (with `session.sidebar: 'auto'`, make sure the terminal is wide enough).
2. If the project has visible automations, the sidebar shows `Automations (N)` (or `定时任务 (N)`) with two-line rows.
3. If there are no visible automations, `autoHide` defaults to `true`, so the section is hidden and there is no `＋` button. The plugin intentionally has no empty-state create shortcut (the only global command is Settings). Create the first automation by any of:
   - Run the built-in `/automation` command or ask the agent to call the `automation_create` tool, then click `↻` or reopen the session to load the list.
   - Run `/automation-sidebar` (or `/auto-sidebar`), toggle `Auto-hide when empty` (`autoHide`) to `Off`, and close Settings: the sidebar immediately shows `Automations (0)` (or `定时任务 (0)`) with `＋` (no restart required). Click `＋` to create the first automation; turn `autoHide` back on later if desired.
   - Or set `{ "autoHide": false }` in the `options` of `cli.json` and restart the TUI.
4. Click a row for details, click the header or `↻` to refresh manually, click the chevron to collapse/expand, and click `＋` to open the create form.

## Options (`options`)

`options` from `cli.json` / `context.options` are validated field-by-field by `parseOptions` (invalid fields fall back to defaults). The five runtime-settable settings can be overridden per field by persisted overrides under storage key `local.sidebar.automation.settings.v1`; Reset clears overrides back to `{}` and restores `options`/defaults.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `autoHide` | boolean | `true` | Hide the whole section when the visible list is empty (e.g. only `done` automations with `showDone: false`). `false` keeps a compact header with count `0` and `＋`. `disabled`/`error` states take priority and are never hidden. Runtime-overridable in Settings. |
| `collapsible` | boolean | `true` | Show the collapse chevron. `false` forces expanded and ignores persisted `collapsed: true`; switching back to `true` restores the persisted collapsed value. Runtime-overridable in Settings. |
| `showDone` | boolean | `false` | Include `done` automations. Toggleable at runtime in Settings and persisted as an override. |
| `maxVisibleRows` | number | `8` | Maximum visible rows. `options` must be an integer 1–50 or it falls back to `8`; the Settings stepper/arrow keys clamp to 1–50. Overflow shows `N more hidden` / `还有 N 项未显示`. Runtime-overridable in Settings. |
| `locale` | `'zh' \| 'en'` | `'zh'` | UI language; other values fall back to `zh`. Runtime switching updates the sidebar and open plugin dialogs immediately. |
| `confirmDelete` | boolean | `true` | Parsed with fallback defaults, but SEC-003 always requires explicit delete confirmation showing the full name. This option never exempts confirmation, is not shown in Settings and is not part of runtime overrides. |

**Precedence**: `Effective = { ...parseOptions(cli.json options), ...sanitizeSettingsOverrides(storage settings.v1) }`. Invalid stored fields (wrong types, out-of-range `maxVisibleRows` such as `0`/`51`/`1.5`, `locale: 'fr'`) are dropped individually at read time and fall back to `options`/defaults (no clamping on read). Unknown keys (e.g. `confirmDelete`, automation content, `__proto__`) are never applied and never written.

## Usage guide

### Sidebar section

- **Header row**: collapse chevron (`▼` / `▶`, `text.base` theme color, only when `collapsible: true`), `定时任务 (N)` / `Automations (N)` where `N` is the filtered visible count (clicking the title refreshes like the `↻` control), refresh control `↻` (animated spinner while loading), and `＋` create button.
- **Row layout** (designed for a ~30-column narrow sidebar), two lines:
  - Line 1: status marker + truncated name + current-session marker (`·本会话` / `·this session`, only when both `sessionID`s are non-empty and match). Markers: `●` active, `‖` paused, `✓` done; running adds `⟳`; `lastOutcome === 'failed'` adds `!` and uses the warning tone. The current-session mark is counted inside the line-1 width budget; long names truncate by display width with `…` (CJK/fullwidth/emoji count as 2 columns) without silent clipping. The full name is always shown untruncated in the detail dialog.
  - Line 2: relative next-due time (`in 12m` / `5 分钟后`; local `MM-DD HH:mm` beyond 7 days; `done` without `nextDueAt` shows the last-run time; otherwise `—`) plus a last-outcome hint. Line 2 is capped at 30 columns.
- All names/output are rendered as plain text; `<tag>`, braces or newlines in names are never interpreted as markup.
- Overflow beyond `maxVisibleRows` is replaced by `还有 N 项未显示` / `N more hidden`.
- Auto-hide applies only when the refresh status is ready (or loading with existing items) and the filtered count is 0; `disabled`/`error` states always remain visible.

### Detail dialog (click a row)

- Shows: full untruncated name, status (with `⟳` when running), id, trigger, timezone (`trigger.tz` else `item.tz`), action summary, directory, expires (epoch ms rendered in local `YYYY-MM-DD HH:mm`), timeout, run count, last run, last outcome, running and recent output.
- **Recent output**: defaults to a preview of at most 2 lines / 120 characters; `Show full output` / `Hide output` switches to the complete `lastOutput` in a fixed 8-row scrollable area.
- **Action availability**:
  - `Pause`: enabled only when `status === 'active'`, not `running`, and nothing else is busy. Disabled for non-active items without any request/toast.
  - `Resume`: enabled only when `status === 'paused'`, not `running`, and nothing else is busy.
  - `Run now`: disabled only while `running` or busy (non-timer/inactive items remain clickable; the server rejects them and an error toast is shown).
  - `Edit`: disabled while busy, and for `event` trigger or `code` action items (with `eventTriggerNote` / `codeActionNote` displayed).
  - `Delete`: disabled while busy; opens a separate confirmation view (SEC-003).
- **Busy/locking**: while a lifecycle request for an automation is in flight all lifecycle buttons are disabled, the clicked button shows `⟳ 执行中…` / `⟳ Running…`, and a per-automation lock prevents duplicate submissions (kept across closing/reopening the detail dialog until the request settles).
- **Success/failure**: on success the detail's current item is updated and the list is refreshed **exactly once unconditionally** (even if the dialog closed meanwhile); `delete` success closes the dialog. On failure the list is not refreshed and an error toast with the sanitized server `message` (no headers/tokens/JSON) is shown only while the dialog is still open; the dialog stays open with inputs intact.
- **Delete confirmation**: shows `确认删除` / `Confirm delete` and the complete untruncated automation name as plain text, with `Delete` / `Cancel`. Cancel returns to detail with zero API calls; confirm calls `delete` once, refreshes once and closes the dialog. `confirmDelete: false` never bypasses this.
- **Close**: `Close` button or `Esc` (ignored while a mutation is busy; if the host closes the dialog first via its own Esc/backdrop, cleanup is still safe and a successful mutation still refreshes the list).

### Create/edit form

- **Entry**: header `＋` opens create; detail `Edit` opens edit (only for items allowed by `canEditAutomation`: not an `event` trigger and not a `code` action).
- **Field order**: name → trigger chips (`at` / `every` / `cron`; no `event`, with a persistent HTTP restriction note) → current trigger value → timezone (optional) → action chips (`prompt` / `shell`) → prompt (4-row multiline) or command (single line) → expires (edit with existing `expires` also shows a `[ ] Clear expiry` toggle and hint) → timeout → `Cancel / Save`.
- **Client validation** (failure performs no API call, keeps the dialog open, shows field errors and focuses the first invalid field):
  - Name: non-empty after trim.
  - `at`: non-empty and parseable by `Date.parse` (absolute/ISO datetime such as `2026-12-26T09:00:00` or `2026-12-26T09:00`; relative durations like `10m` are not accepted).
  - `every`: non-empty, length ≤ 64.
  - `cron`: exactly 5 fields; each supports `*`, numbers, `a-b`, `/step`, comma lists and valid ranges (minute 0–59, hour 0–23, day 1–31, month 1–12, weekday 0–7).
  - Action: prompt non-empty for `prompt`; command non-empty for `shell`.
  - Timezone: empty is valid, otherwise accepted by `Intl.DateTimeFormat`.
  - `expires`: when Clear expiry is not checked, non-empty text must parse via `Date.parse`; checking Clear expiry skips this check.
- **Create payload**: only the current trigger branch plus non-empty `tz`; `prompt` sends `{ type: 'prompt', prompt }` only (no `to` on create); `shell` sends `{ type: 'shell', command }`; `expires`/`timeout` only when non-empty; `directory` always, `sessionID` only when non-empty.
- **Edit dirty-field rules** (avoid accidental reactivation of `done` automations):
  - Send `name` only when the trimmed name changed.
  - Send `trigger` only when normalized `triggerType + current branch value + tz.trim()` changed; untouched triggers are never sent.
  - Send `action` only when action type or current branch text changed; a sent `prompt` action preserves the existing `to` target (also when the prompt text changed; no `to` is invented), switching to `shell` never sends `to`.
  - `expires`: without Clear expiry, send the string only when non-empty and different from initial; with Clear expiry send `expires: false`; deleting the text without checking Clear expiry is treated as unchanged and omitted.
  - `timeout`: omitted when unchanged; clearing a non-empty initial value sends `timeout: false`; otherwise send the new string.
  - A no-op save (only `automationID`) closes the dialog directly with zero `update` calls and zero list refreshes.
- **Server errors**: show only the sanitized server `message` (control chars collapsed, whitespace folded, capped at 300 chars) via error toast; the dialog stays open and input is preserved.
- **Cancel semantics**: edit `Cancel` returns to that automation's detail view (dialog stays open); create `Cancel` closes the dialog; no API calls.
- **Success**: after successful create/update the list is refreshed exactly once unconditionally (even if the dialog has closed), then the dialog closes idempotently.
- **Event/code restriction**: `event` triggers and `code` actions cannot be created or edited over HTTP/TUI (OpenCode 2.6.7 restricts event watches to the in-session `automation_create` / `automation_update` tools). Such items remain listed, viewable and controllable; `Edit` is disabled with an explanatory note.

### Runtime Settings Dialog (`/automation-sidebar`)

- **Command**: registered once in plugin `setup` as the **only** global command (`mode: 'global'`):
  - id `local.sidebar.automation.settings`; palette title `Automation sidebar settings / 定时任务设置`.
  - slash `/automation-sidebar` with alias `/auto-sidebar`; `palette: true`; **no default keybinding** (`bind: false`); no command or keybinding for creating automations.
  - Works even when the sidebar is hidden by `autoHide`, unmounted, or has no session/directory; never triggers an automation `list` request. The layer is disposed on plugin cleanup and its handler becomes a no-op after dispose.
- **Controls**: `autoHide`, `collapsible`, `showDone` toggle chips; `locale` `中文` / `English` chips (highlighting the effective locale); `maxVisibleRows` stepper `[ − ] N [ + ]` (integers 1–50; boundary controls are dimmed and make no write); `Reset` (`恢复默认`); `Close` (`关闭`). `confirmDelete` is **not shown**.
- **Immediate effect and persistence**: every valid change updates reactive state, persists immediately as a fresh whitelisted object, and re-renders the sidebar and any open plugin dialog labels; no extra `list` refresh; no writes to `cli.json` or disk files. Reset writes overrides `{}` (restoring `options`/defaults) and does **not** touch collapsed UI state in `local.sidebar.automation.ui.v1`.
- **Closing**: `Esc` or `Close` performs no extra settings write and does not roll back changes already persisted; opening Settings and closing with no edits causes 0 storage writes.
- **Replacing an open dialog**: opening Settings while a detail/edit/create dialog is open cleanly replaces the current plugin dialog (internal teardown of the old handle without duplicate `dialog.clear()`, no stacking); late closes from stale handles never clear the new Settings dialog; unsaved form input is discarded; in-flight mutations still complete and refresh the list exactly once, leaving Settings open.
- **Keyboard**: `Tab` / `Shift+Tab` cycle `autoHide → collapsible → showDone → locale → maxVisibleRows → Reset → Close`; `Enter` / `Space` activate/toggle (locale switches language); `←` / `→` adjust `maxVisibleRows`; `Esc` closes.

### Refresh behavior and spinner

- Refresh triggers: once on mount; on project directory changes (stale rows cleared and late old-directory responses discarded); clicking `↻` or the section header; and **exactly once unconditionally** after every successful mutation (pause/resume/run/delete/create/update). Nothing refreshes automatically afterwards.
- Refresh controller guarantees: at most one active request; triggers during a request merge into at most one trailing refresh; responses commit only if still latest and not disposed; failures become `error` (keeping old items, clickable retry) or `disabled` (`Automation.DisabledError` / message containing `automations disabled` / 403 → hint containing `automations: true`, no automatic retry).
- **Spinner**: only while `status === 'loading'`, the refresh control renders 10 braille frames (`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`) advancing every 100 ms; on settle (ready/error/disabled) or unmount the interval is cleared and the static `↻` returns. No timer exists while idle. This is the only permitted UI-animation `setInterval` in the plugin; there is no `setTimeout` and no polling.

### Collapse persistence

- Clicking the header chevron only toggles and persists `{ collapsed }` (storage key `local.sidebar.automation.ui.v1`) and never triggers a list request; the state survives TUI restarts.
- With `collapsible: false` the section is forced expanded, the chevron is hidden, and persisted `collapsed: true` is ignored; re-enabling `collapsible` restores the persisted collapsed value.

### Keyboard reference

Modal keymap layers exist only while the dialog/form/settings view is alive (not global commands; disabled and disposed when closed/unmounted when the host supports disposal, and every handler re-checks liveness). If the host's `keymap.layer` is unavailable, mouse clicks, input Enter submission and the host's default Esc/onClose remain usable.

| Context | Keys | Action |
| --- | --- | --- |
| Global command | `/automation-sidebar` / `/auto-sidebar` (palette search `Automation sidebar settings`) | Open Settings Dialog (no default keybinding) |
| Detail dialog | `Esc` | Close when not busy; ignored while a lifecycle action is busy |
| Delete confirmation | `Esc` | Return to detail (when not busy) |
| Form | `Tab` / `Shift+Tab` | Cycle name → trigger value → timezone → action body → expires → timeout → Cancel → Save (`expires` skipped while Clear expiry is checked; chips are mouse-only) |
| Form | `Enter` | Submit from single-line inputs; activate the focused `Save`/`Cancel` button (`▶` prefix); newline inside the multiline prompt |
| Form | `Ctrl+Enter` | Submit (ignored while busy) |
| Form | `Esc` | Close the dialog when not busy; ignored while saving |
| Settings | `Tab` / `Shift+Tab` | Cycle `autoHide → collapsible → showDone → locale → maxVisibleRows → Reset → Close` |
| Settings | `Enter` / `Space` | Activate/toggle the focused control (locale switches language) |
| Settings | `←` / `→` | Step `maxVisibleRows` down/up when focused (bounds no-op) |
| Settings | `Esc` | Close Settings without writing storage or rolling back persisted changes |

## Persistence and state

Only `context.storage.store` is used, under exactly **two fixed keys**:

| Key | Content | Notes |
| --- | --- | --- |
| `local.sidebar.automation.ui.v1` | `{ "collapsed": boolean }` | Collapsed state, initial `{ "collapsed": false }`. Reads pass through `sanitizeUiState` (keeps only boolean `collapsed`, strips extra keys); writes persist only `{ collapsed }` and clear old draft keys. Settings Reset does not touch this key. |
| `local.sidebar.automation.settings.v1` | Optional runtime overrides whitelist: `autoHide`, `collapsible`, `showDone` (boolean), `locale` (`'zh' \| 'en'`), `maxVisibleRows` (integer 1–50) | Initial `{}`. Reads pass through `sanitizeSettingsOverrides` per field; each write is a freshly built whitelist object (unknown draft keys deleted; old stored objects are never spread verbatim). Only valid values are persisted. |

- Automation names, prompts, commands, state, outputs, `confirmDelete`, paths or tokens are **never** written to storage; no console logs; `cli.json` and filesystem files are never written.
- Refresh controller state is in memory only: `{ status: 'idle' \| 'loading' \| 'ready' \| 'error' \| 'disabled', items, errorKind?, errorMessage? }`; `reset()` on directory change clears stale rows, invalidates in-flight old-directory responses and lets the new directory fetch immediately.

## Security

- **SEC-001**: All automation-supplied strings (name, prompt, command, output) are rendered as plain text only; nothing is evaluated or passed to a shell; the plugin executes no commands.
- **SEC-002**: No direct `opencode.db`/SQLite access, no raw `fetch`, no `child_process`/`Bun.spawn`/`Bun.$`, no outbound network calls; the only data path is `src/api.ts` wrapping `context.client.experimental.automation`.
- **SEC-003**: Delete always requires explicit confirmation naming the complete automation; no bulk delete; `confirmDelete` never exempts confirmation and is not shown in Settings.
- **SEC-004**: UI/toasts show only the sanitized server `message` string (control characters collapsed, whitespace folded, truncated to 300 chars); error JSON, response headers, DB paths and tokens are never exposed.
- **SEC-005**: Settings storage writes only a freshly constructed whitelist of five primitive fields; never `confirmDelete`, automation content, paths or tokens. Settings UI and runtime overrides never read or write `cli.json` or any file on disk.

## Troubleshooting and FAQ

- **The Automations section is missing**: with `autoHide: true` and no visible automations the section is intentionally hidden. Create a task via `/automation` or `automation_create` and click `↻`; or run `/automation-sidebar` and turn `autoHide` off to immediately reveal `定时任务 (0)` + `＋`. Also confirm you are in a normal session view with enough terminal width (`session.sidebar: 'auto'` may hide the sidebar on narrow terminals/subagent views).
- **Hint mentions `automations: true` / automations disabled**: OpenCode config has `automations: false`. Set `automations: true` in `opencode.json` (or remove the disable entry), then click `↻` or the title to retry manually (there is no automatic retry loop).
- **`/automation-sidebar` not found / not in palette**: fully restart the TUI after installing; run `opencode plugin list` or check `~/.config/opencode/cli.json` for `opencode-automation-sidebar` (or the local directory path) at version ≥ 0.1.0; make sure the TUI-only plugin was not only added to the server plugin list in `opencode.json`.
- **Do Settings changes need a restart?** No. All five settings apply and persist immediately and survive TUI restarts; Reset restores `options`/defaults. Pressing `Esc`/`Close` keeps changes already made; closing without any edit causes zero storage writes. Changing settings never causes extra `list` requests.
- **My unsaved form disappeared after opening Settings**: expected. The single plugin dialog slot cleanly replaces the current detail/edit/create dialog with Settings, discarding unsaved form input; in-flight mutations still finish and refresh the list once.
- **`at` format hint**: only absolute/ISO datetime values such as `2026-12-26T09:00:00` or `2026-12-26T09:00` (or absolute dates accepted by `Date.parse`) are valid; relative durations like `10m` are rejected by validation.
- **Event or code items cannot be edited**: `event` triggers and `code` actions are restricted by OpenCode over HTTP; `Edit` is disabled with an explanation while viewing, pause/resume/run-now/delete remain available.
- **Delete confirm is missing?**: it never is. SEC-003 always shows the confirmation with the full name; `confirmDelete: false` is ignored for confirmation behavior.
- **npm install issues / peer deps**: the npm tarball includes the compiled `dist/tui.tsx`; consumers need no Bun and no devDependencies. Peer dependencies are supplied by the OpenCode host. Only local source development runs `bun install` and installs pinned devDependencies (aligned with OpenCode 2.6.7 types, with `overrides` keeping a single `@opentui/core` copy to avoid type conflicts); any duplicate-version warning for `@opentui/core` concerns local devDependencies/typecheck only and does not affect runtime.
- **Refresh icon stays `↻`**: the spinner animates only while a refresh is actually in flight (`loading`); very fast requests return to `↻` immediately. If the list stays empty, check the `error`/`disabled` hints. The spinner always stops on success, failure or unmount.

## Compatibility and known limitations

- Targets OpenCode 2.6.7+; `/api/experimental/automation` is experimental and may change, with all calls isolated in `src/api.ts`.
- `event` triggers and `code` actions cannot be created/edited in the TUI (view and lifecycle actions only).
- The only global entry point is the `/automation-sidebar` settings command; there is no command, keybinding or empty-state button to create automations (see [Quick start](#quick-start--first-automation)).
- Dialog keyboards rely on the host `keymap.layer` (`mode: 'modal'` / `'global'`) parsing and precedence for `tab`, `shift+tab`, `return,space`, `left`, `right`, `ctrl+return`, `escape`. If a host version cannot intercept a key, mouse clicks, buttons and input Enter still work, and host-default `Esc`/`onClose` cleans up safely with unchanged refresh/cleanup semantics.
- Settings does not expose `confirmDelete` (SEC-003 always confirms); `collapsible: false` hides the chevron and forces expansion; the full output area is a fixed 8-row scroll box so very long `lastOutput` cannot break the dialog.
- The sidebar layout targets narrow terminals (name + current-session mark share a ~30-column budget); extremely narrow terminals may hide the sidebar via the host. Missing session/directory hides safely without calling `list`, and cleanup does not depend on the view having rendered.
- No runtime automation loader is available for headless end-to-end tests; automated gates are `tsc --noEmit`, `bun test` (pure logic, adapter contracts, settings, controllers, headless component rendering), `bun run build`, static greps and `npm pack --dry-run`. Real TUI interaction should be verified with the manual smoke checklist in a scratch project, then cleaned up.

## Development and contributing

```sh
bun install
bun run typecheck    # tsc --noEmit
bun test --conditions=browser --preload @opentui/solid/preload
bun run build        # emits compiled dist/tui.tsx (validates plugin id)
```

Current test suite: 175 tests in 13 files (pure logic, adapter contract, settings model/controller/command, headless component rendering, spinner lifecycle).

- Runtime `dependencies` is empty; `peerDependencies` are `@opencode/plugin`, `@opentui/core`, `@opentui/solid`, `solid-js`. Build uses `@opentui/solid/bun-plugin` with `packages: 'external'` so host dependencies are never bundled.
- Dev dependencies pin OpenCode `2.6.7` type packages and `@opentui/solid@0.9.19`; `@opentui/core@0.9.18` plus `overrides: { "@opentui/core": "0.9.18" }` keeps a single physical copy. Typechecking uses `bun-types@1.3.14` with `tsconfig.json` `types: ["bun-types"]`.
- Pure modules (`options`, `i18n`, `errors`, `format`, `rows`, `form`, `refresh`, `actions`, `storage`, `settings`, `settings-command`, `dialogs/focus`, `types`) import no runtime values from `@opentui/*` or `solid-js` (type-only imports; `theme.ts` imports `@opencode/theme/tui` as types only) and are testable with Bun directly.
- Static checks (run from the repo root):

```sh
# The only allowed setInterval hit is src/components/refresh-spinner.tsx (100ms spinner, cleared on settle/unmount)
# Every other pattern must have zero hits; setTimeout is forbidden in src/tui.tsx
rg -n 'opencode\.db|fetch\(|setInterval|setTimeout|child_process|Bun\.spawn|Bun\.\$|eval\(|new Function' src tui.tsx
rg -n 'console\.(log|info|warn|error|debug)|minLength|<button' src tui.tsx
rg -n "node:fs|from ['\"]fs['\"]|Bun\.file|Bun\.write" src tui.tsx
rg -n 'storage\.store' src      # only src/storage.ts and src/settings-controller.ts
rg -n 'keymap\.layer' src       # only src/dialogs/focus.ts and src/settings-command.ts
rg -n 'confirmDelete' src/settings.ts src/settings-controller.ts src/settings-command.ts src/dialogs/settings.tsx  # zero hits
npm pack --dry-run --json
```

- Layout:

```text
tui.tsx                     # entry: Plugin.define({ id: 'local.sidebar.automation' }), appends sidebar.content slot
scripts/build.ts            # Bun.build + @opentui/solid/bun-plugin + packages:'external' → dist/tui.tsx
dist/tui.tsx                # committed compiled output used by npm/GitHub installs
src/
  types.ts options.ts i18n.ts errors.ts format.ts rows.ts form.ts
  refresh.ts actions.ts storage.ts api.ts theme.ts
  settings.ts settings-controller.ts settings-command.ts
  components/sidebar.tsx components/click.ts components/refresh-spinner.tsx
  dialogs/focus.ts dialogs/automation-dialog.tsx dialogs/settings.tsx
  dialogs/detail.tsx dialogs/confirm.tsx dialogs/form.tsx
test/                       # bun:test unit + headless component tests
```

Issues and pull requests are welcome at `VipCrazyMaster/opencode-automation-sidebar`. Before submitting, run `bun run typecheck`, `bun test --conditions=browser --preload @opentui/solid/preload`, `bun run build`, the static checks above, and update `dist/tui.tsx`, both READMEs and `CHANGELOG.md` as needed.

## License

[MIT](LICENSE) © 2026 VipCrazyMaster
