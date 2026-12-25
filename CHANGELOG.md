# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-25

### Added

- Initial public release of the TUI-only OpenCode V2 plugin (`local.sidebar.automation`) mounting in `sidebar.content` (append) and listing native Automations of the current project directory via `context.client.experimental.automation.list({ directory })`.
- Sidebar rows with status markers (`active`/`paused`/`done`, running `⟳`, failed `!`), truncated names within a narrow-sidebar width budget, current-session mark, relative next-due time and last-outcome hint; auto-hide when empty (`autoHide`), collapse toggle persisted as `{ collapsed }`, `maxVisibleRows` overflow hint and dynamic project-directory tracking with stale-response discarding.
- Detail Dialog with complete fields, truncated/full `lastOutput` toggle and lifecycle actions: pause, resume, run-now, edit, delete (always confirmed per SEC-003) with per-automation in-flight locks, busy labels, error toasts and unconditional single refresh on success.
- Create/edit form Dialog for `at`/`every`/`cron` triggers × `prompt`/`shell` actions, optional `expires`/`timeout`, client-side field validation, server error toast, dirty-field update payloads, `expires: false` / `timeout: false` clearing, `to` target preservation and no-op close; `event` triggers and `code` actions remain view-only with explanatory notes.
- Runtime Settings Dialog opened by the single global slash/palette command `/automation-sidebar` (alias `/auto-sidebar`, palette title `Automation sidebar settings / 定时任务设置`, no default keybinding). Works even when the sidebar is hidden or not mounted, and never triggers an automation `list` request.
- Live, persisted runtime overrides for `autoHide`, `collapsible`, `showDone`, `locale` and `maxVisibleRows` under the whitelisted storage key `local.sidebar.automation.settings.v1` (`options` in `cli.json` act as defaults; Reset clears overrides to `{}` without touching the collapsed UI state).
- Settings Dialog controls with mouse and keyboard support: toggle chips, `zh`/`en` locale switch, bounded `1–50` `maxVisibleRows` stepper (`[ − ] N [ + ]`, arrow keys), Reset and Close; `Tab`/`Shift+Tab` cycle focus, `Enter`/`Space` activate, `Esc` closes without rolling back already-persisted changes. `confirmDelete` is never shown.
- Reactive locale propagation: switching locale in Settings updates the sidebar header and any open plugin dialog labels immediately.
- Animated refresh control: the header refresh glyph becomes a 100 ms braille spinner while a list refresh is in flight and returns to the static `↻` when the refresh settles or the view unmounts (the only timer permitted in the plugin, zero timers while idle).
- Shared managed dialog helper (single token-owned dialog slot) so opening Settings while a detail/form dialog is open replaces it cleanly without duplicate `clear()` calls; stale dialog handles can never close a newer dialog.
- Chinese (default) and English UI labels; all fields validated from `context.options` with per-field fallback defaults.
- Strict storage contract: only `{ collapsed }` under `local.sidebar.automation.ui.v1` and whitelisted runtime overrides under `local.sidebar.automation.settings.v1`; no automation content persisted or logged; no direct database access, no raw `fetch`, no shell execution, no `cli.json` or filesystem writes.
- On-demand refresh controller: mount/directory/manual/header/mutation refreshes, concurrent-trigger merging with at most one trailing refresh, stale-response guard, and full cleanup on unmount.
- Documentation for public npm/GitHub installation, usage, configuration precedence, runtime settings, persistence, security, troubleshooting and development; MIT license and npm package metadata with committed compiled `dist/tui.tsx`.

### Fixed

- Auto-hidden empty sections stay invisible during the initial loading refresh instead of briefly flashing a loading header; loading UI still appears when `autoHide: false` or items exist, and disabled/error hints remain visible.
- Cancelled edit forms can never be resubmitted by a stale modal keymap layer; form layers are gated per form instance and disposed on close/unmount.
- Current-session mark width is counted inside the line-1 budget so long names truncate within the narrow sidebar; detail and confirm dialogs still show the full name.
- `at` trigger placeholder advertises only absolute/ISO datetime formats accepted by validation.

### Tests

- Automated `bun:test` suite (175 tests across 13 files) covering pure logic, adapter contracts, refresh controller, settings model/controller/command, Settings Dialog headless interaction, dialog replacement/in-flight refresh, reactive propagation, spinner lifecycle and headless sidebar/dialog rendering.
