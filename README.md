> [!IMPORTANT]
> **已迁移 / Moved:** 本仓库已停止维护并归档，后续开发、发布与问题反馈统一迁移到 [opencode-plugin-suite](https://github.com/VipCrazyMaster/opencode-plugin-suite) 的 `packages/automation-sidebar`。
> This repository is retired and archived; active development moved to [https://github.com/VipCrazyMaster/opencode-plugin-suite](https://github.com/VipCrazyMaster/opencode-plugin-suite) under `packages/automation-sidebar`.

# opencode-automation-sidebar

[![npm version](https://img.shields.io/npm/v/opencode-automation-sidebar)](https://www.npmjs.com/package/opencode-automation-sidebar)
[![license MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode 2.6.7+](https://img.shields.io/badge/OpenCode-2.6.7%2B-3b82f6.svg)](https://opencode.ai/docs/build/plugins)

OpenCode 2.x 的 TUI 侧栏插件（插件 id：`local.sidebar.automation`）。它把 OpenCode 原生 **Automations**（`at` / `every` / `cron` / MCP `event` 触发的后台任务）展示在会话侧栏 `sidebar.content` 的末尾，并支持在 TUI 内查看、暂停、恢复、立即运行、编辑、创建、删除，以及通过 `/automation-sidebar` 命令在运行时调整侧栏设置。

插件本身**不实现调度器**：任务存储、调度、执行都由 OpenCode 原生 Automation 引擎完成，插件仅通过 `context.client.experimental.automation` 调用服务端 API。

- 中文文档（本文件） | [English README](README.en.md) | [更新日志](CHANGELOG.md) | [MIT License](LICENSE)

## 目录

- [截图](#截图)
- [功能特性](#功能特性)
- [环境要求](#环境要求)
- [安装](#安装)
  - [方式 A：npm（推荐）](#方式-a npm推荐)
  - [方式 B：GitHub 源码或 git 包](#方式-b-github-源码或-git-包)
  - [方式 C：本地开发与调试](#方式-c-本地开发与调试)
- [快速开始 / 首次使用](#快速开始--首次使用)
- [配置项（`options`）](#配置项options)
- [详细使用说明](#详细使用说明)
- [持久化与状态](#持久化与状态)
- [安全说明](#安全说明)
- [常见问题与故障排查](#常见问题与故障排查)
- [兼容性与已知限制](#兼容性与已知限制)
- [开发与贡献](#开发与贡献)
- [License](#license)

## 截图

### 侧栏列表

![侧栏列表：定时任务 (1) 区块及折叠、刷新、新建控件](https://raw.githubusercontent.com/VipCrazyMaster/opencode-automation-sidebar/main/docs/screenshots/sidebar.png)

### 设置对话框（`/automation-sidebar`）

![设置对话框：定时任务设置，含自动隐藏、折叠、显示已完成、界面语言、最多显示行数、恢复默认与关闭](https://raw.githubusercontent.com/VipCrazyMaster/opencode-automation-sidebar/main/docs/screenshots/settings.png)

## 功能特性

- **项目级任务列表**：通过 `experimental.automation.list({ directory })` 列出当前项目目录的全部 Automation。行内显示状态标记、截断后的名称、当前会话创建标记（`·本会话` / `·this session`）、下次到期相对时间与上次结果提示。
- **详情 Dialog**：点击任一行打开，展示完整字段（全名不截断、id、目录、触发器、时区、动作、到期时间、超时、运行次数、上次运行、上次结果、运行中、最近输出）并提供 `暂停 / 恢复 / 立即运行 / 编辑 / 删除` 与 `查看完整输出` 切换。
- **生命周期操作**：每个 automation 独立 in-flight 锁防重复点击；按状态禁用按钮；操作中显示 `⟳ 执行中…` / `⟳ Running…`；失败通过 error toast 展示脱敏后的服务端消息且 Dialog 保持打开；成功后无条件恰好刷新列表一次。
- **创建 / 编辑表单**：支持 `at | every | cron` 触发器 × `prompt | shell` 动作，可选 `expires` / `timeout`；客户端字段级校验 + 服务端错误 toast；编辑仅发送脏字段，`no-op` 保存直接关闭；`event` 触发与 `code` 动作不提供新建/编辑入口但保留查看与生命周期操作，并常驻 HTTP 限制说明。
- **运行时 Settings Dialog**：唯一的全局 slash/palette 命令 `/automation-sidebar`（别名 `/auto-sidebar`，无默认快捷键）打开 Settings Dialog，可即时切换 `autoHide`、`collapsible`、`showDone`、`locale`（中文 / English）与 `maxVisibleRows`（1–50 步进），或一键恢复默认；修改立即生效并立即持久化，侧栏为空隐藏时命令同样可用，且不触发任何 `list` 请求。
- **无后台轮询**：仅在挂载时、项目目录变化时、点击 `↻` / 区块标题、每次 mutation 成功后刷新；并发触发合并，任意时刻最多 1 个活跃请求 + 至多 1 次尾随刷新；过期响应丢弃；卸载时释放。
- **刷新动画**：列表刷新进行中，刷新控件显示 10 fps 的 braille spinner（100ms/帧），刷新 settle（ready / error / disabled）或卸载后立即清理定时器并回到静态 `↻`；空闲时零定时器。
- **自动隐藏与折叠**：`autoHide` 在无可见任务时隐藏整个区块；`collapsible` 折叠状态持久化；`disabled` / `error` 状态优先于 `autoHide`，不会被隐藏。
- **双语与主题**：默认中文 `zh`，可切换英文 `en`；只使用 `context.theme` 文本 token，无硬编码颜色。
- **安全**：只读/只写原生 API 与自己的两个 storage key；不访问 SQLite、不发裸 `fetch`、不执行 shell、不写 `cli.json` 或磁盘文件、不记录日志。

## 环境要求

- **OpenCode 2.6.7 或更高版本**（TUI Plugin API V2，`@opencode/plugin/tui`）。原生 Automations 功能需启用：`opencode.json` 中 `automations` 默认为 `true`；若被设为 `false`，侧栏会显示包含 `automations: true` 的启用提示。
- 终端建议支持 truecolor（OpenTUI 渲染需要）；窄终端或 `session.sidebar: 'auto'` 下侧栏可能被宿主隐藏。
- **通过 npm 安装**：不需要 Bun，也不需要本地构建（包内已包含编译后的 `dist/tui.tsx`）。
- **从源码构建/开发**：需要 Bun 1.3+（本项目在 Bun 1.3.14 下开发与测试）与 git。

## 安装

> 本插件是 **TUI-only** 插件：入口通过 `package.json` 的 `exports["./tui"]` 暴露为编译后的 `dist/tui.tsx`，应注册在 OpenCode 的全局 TUI 插件配置 `~/.config/opencode/cli.json` 的 `plugins` 数组中；不要把它当成 server plugin 写进 `opencode.json` / `opencode.jsonc` 的 server 插件列表。

### 方式 A：npm（推荐）

```sh
opencode plugin add opencode-automation-sidebar@latest
```

`opencode plugin add` 安装包并把插件写入 OpenCode 全局配置（TUI-only 插件对应 `~/.config/opencode/cli.json` 的 `plugins`）。安装后：

1. **完全退出并重新启动 OpenCode TUI**（不是仅开新会话）。
2. 验证安装：
   ```sh
   opencode plugin list
   # 或查看 cli.json 中是否出现 opencode-automation-sidebar
   ```
3. 在包含至少一条可见 Automation 的项目中打开会话，侧栏应出现“定时任务”区块；空项目默认因 `autoHide: true` 而隐藏（见[快速开始](#快速开始--首次使用)）。

版本与更新语义：

- `opencode plugin add opencode-automation-sidebar@latest` 或版本范围（如 `@^0.1.0`）会按该范围自动更新；不带版本号的裸包名会固定当前解析到的版本。
- 使用 `opencode plugin update`（或 `opencode plugin check` 检查更新）更新已配置的包插件；使用 `opencode plugin remove opencode-automation-sidebar` 移除。

手动编辑 `cli.json` 的替代方式（等价于插件管理器写入的条目）：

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

修改前建议先备份，例如：

```sh
cp -p ~/.config/opencode/cli.json ~/.config/opencode/cli-backup-$(date +%Y%m%d-%H%M%S).json
```

编辑后请确认 `cli.json` 仍是合法 JSON（保留已有其他插件条目），然后完全重启 TUI。`options` 中的值只是默认值，可被运行时 Settings 的持久化 overrides 覆盖（见[配置项](#配置项options)）。

### 方式 B：GitHub 源码或 git 包

仓库已提交预构建的 `dist/tui.tsx`，因此从 GitHub 安装不需要先本地构建：

```sh
# 方式 1：克隆后以本地目录安装
git clone https://github.com/VipCrazyMaster/opencode-automation-sidebar.git
cd opencode-automation-sidebar
opencode plugin add "$PWD"
# 或在 ~/.config/opencode/cli.json 的 plugins 中写入该目录的绝对路径：
# { "package": "<该仓库的绝对路径>", "options": { "autoHide": true, "locale": "zh" } }
```

```sh
# 方式 2：让 OpenCode 从 GitHub 拉取（仓库内含 dist/tui.tsx）
opencode plugin add github:VipCrazyMaster/opencode-automation-sidebar
```

如果你修改了源码，可在仓库目录运行 `bun install && bun run build` 重新生成 `dist/tui.tsx`。安装/更新后请完全重启 OpenCode TUI。

### 方式 C：本地开发与调试

```sh
git clone https://github.com/VipCrazyMaster/opencode-automation-sidebar.git
cd opencode-automation-sidebar
bun install
bun run typecheck
bun test --conditions=browser --preload @opentui/solid/preload
bun run build        # 生成 dist/tui.tsx（已编译 JSX）
```

然后在 `~/.config/opencode/cli.json` 的 `plugins` 中注册本地路径（或使用 `opencode plugin add "$PWD"`）：

```json
{
  "plugins": [
    { "package": "<本地仓库绝对路径>", "options": { "autoHide": true, "locale": "zh" } }
  ]
}
```

- 本地挂载时宿主在运行时提供 `@opencode/plugin`、`@opentui/core`、`@opentui/solid`、`solid-js` 等 peer 依赖；开发依赖仅用于类型检查、测试与构建，不会打进产物（`packages: 'external'`）。
- 修改源码后重新执行 `bun run build` 并重启 TUI 才能加载新的 `dist/tui.tsx`。

## 快速开始 / 首次使用

1. 在 OpenCode 中打开一个**项目目录**并进入普通会话视图（`session.sidebar: 'auto'` 时请确保终端足够宽）。
2. 若该项目已有可见 Automations，侧栏末尾会出现 `定时任务 (N)` 区块与两行任务行。
3. 若项目还没有任何可见任务，`autoHide` 默认 `true`，区块**不会显示**，因此也没有 `＋` 按钮（插件不提供空态创建快捷键；唯一的全局命令是设置命令）。首次创建任务任选其一：
   - 在会话中运行内置 `/automation` 命令，或让 Agent 调用 `automation_create` 工具创建任务，然后点击侧栏 `↻` 或重新进入会话即可看到列表；
   - 运行 `/automation-sidebar`（或 `/auto-sidebar`）打开 Settings，把“自动隐藏空列表（`autoHide`）”切到 `关` 并关闭 Settings：侧栏会**立即**显示 `定时任务 (0)` 标题与 `＋` 按钮（无需重启），点击 `＋` 通过表单创建第一条任务；之后可在 Settings 中重新开启 `autoHide`；
   - 或在 `cli.json` 的 `options` 中设置 `{ "autoHide": false }` 并重启 TUI。
4. 点击任一行打开详情 Dialog；点击标题或 `↻` 手动刷新；点击折叠箭头折叠/展开；点击 `＋` 打开创建表单。

## 配置项（`options`）

`cli.json` / `context.options` 中的 `options` 经 `parseOptions` 逐字段校验；非法字段独立回退到默认值。运行时通过 Settings 修改的五项设置以 overrides 形式持久化在 storage key `local.sidebar.automation.settings.v1`，对有效字段逐项覆盖 `options`；Reset 清空 overrides 即恢复 `options` / 默认值。

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `autoHide` | boolean | `true` | 可见列表为空时（例如仅存在 `done` 且 `showDone:false`）隐藏整个区块；`false` 时保留紧凑标题行（计数 `0` 与 `＋`）。`disabled`/`error` 状态优先于 `autoHide`，不会被隐藏。可在 Settings 运行时覆盖。 |
| `collapsible` | boolean | `true` | 是否显示折叠箭头；`false` 时忽略已持久化的 `collapsed:true` 并强制展开；重新设为 `true` 时恢复已持久化的折叠值。可在 Settings 运行时覆盖。 |
| `showDone` | boolean | `false` | 是否列出 `done` 任务（关闭时仅 `done` 的列表按空列表处理，继续受 `autoHide` 约束）。可在 Settings 运行时开关并立即持久化覆盖。 |
| `maxVisibleRows` | number | `8` | 列表最多显示行数。`options` 必须是 1–50 的整数，否则回退 `8`；Settings 步进器 / 键盘 ←→ 在 1–50 间 clamp；超出部分显示 `还有 N 项未显示` / `N more hidden`。 |
| `locale` | `'zh' \| 'en'` | `'zh'` | UI 语言；其他值回退 `zh`。运行时切换会立即更新侧栏与已打开 Dialog 的文案。 |
| `confirmDelete` | boolean | `true` | 按规格解析与回退，但受 SEC-003 约束：删除 UI **始终**弹出确认视图并显示完整任务名；该选项不豁免确认，也**不**出现在 Settings 中、不在运行时覆盖白名单内。 |

**优先级**：`Effective = { ...parseOptions(cli.json options), ...sanitizeSettingsOverrides(storage settings.v1) }`。存储中非法类型/越界 `maxVisibleRows`（如 `0`、`51`、`1.5`）/`locale: 'fr'` 等非法字段在读取时**单独丢弃**并回退到 `options`/默认值（读取时不 clamp）；未知键（如 `confirmDelete`、automation 内容、`__proto__`）永不生效、永不写入。

## 详细使用说明

### 侧栏区块

- **标题行**：折叠箭头（`collapsible:true` 时 `▼` / `▶`，使用 `text.base` 主题色）、`定时任务 (N)` / `Automations (N)`（`N` 为当前过滤后的可见任务数，点击标题等同于手动刷新）、刷新控件 `↻`（加载中为动画 spinner）、`＋` 创建按钮。
- **行布局**（适配约 30 列窄侧栏）：两行显示。
  - 第 1 行：状态标记 + 截断后的名称 + 当前会话标记（仅当 `sessionID` 与当前会话一致且非空时显示 `·本会话` / `·this session`）。状态标记：`●` active、`‖` paused、`✓` done；运行中追加 `⟳`；`lastOutcome === 'failed'` 追加 `!` 且整行使用 warning 色。当前会话标记的显示宽度计入第 1 行预算，长名称会按显示宽度截断并加 `…`（CJK/全角/emoji 计 2 列），不会静默裁切；完整名称始终在详情 Dialog 中显示。
  - 第 2 行：下次到期相对时间（`in 12m` / `5 分钟后` / 超过 7 天显示本地 `MM-DD HH:mm`；无 `nextDueAt` 的 `done` 任务显示上次运行时间，否则显示 `—`）以及上次结果提示（`已触发` / `失败` 等）；整行限制在 30 列内。
- **行内所有文本均按纯文本渲染**，不解释名称中的 `<tag>`、大括号或换行标记。
- **溢出提示**：超出 `maxVisibleRows` 的任务不渲染，底部显示 `还有 N 项未显示` / `N more hidden`。
- **自动隐藏**：仅当状态为 ready（或已有条目的 loading）且过滤后数量为 0 时按 `autoHide` 隐藏或显示空标题；`disabled` / `error` 状态始终可见。

### 详情 Dialog（点击任务行）

- 展示字段：完整名称（不截断，可换行）、状态（含运行中 `⟳`）、ID、触发器、时区（优先 `trigger.tz`，否则 `item.tz`）、动作摘要、目录、到期时间（epoch ms 转本地时间 `YYYY-MM-DD HH:mm`）、超时、运行次数、上次运行、上次结果、是否运行中、最近输出。
- **最近输出**：默认展示最多 2 行且最多 120 字符的预览；点击 `查看完整输出` / `收起输出` 切换完整 `lastOutput`（固定高度 8 行的可滚动区域）。
- **操作按钮与可用规则**：
  - `暂停`：仅 `status === 'active'` 且未 `running` 且无其他忙碌操作时可点；非 active 时置灰且不触发任何请求/toast。
  - `恢复`：仅 `status === 'paused'` 且未 `running` 且无其他忙碌操作时可点。
  - `立即运行`：仅 `running` 或忙碌时禁用（非 timer / inactive 也可点，由服务端拒绝并弹 error toast，符合 AC-007）。
  - `编辑`：忙碌时禁用；`event` 触发或 `code` 动作的条目禁用并显示原因说明（`eventTriggerNote` / `codeActionNote`）。
  - `删除`：忙碌时禁用；点击进入独立确认视图（SEC-003）。
- **忙碌与并发**：同一 automation 的请求进行中所有生命周期按钮禁用，被点按钮显示 `⟳ 执行中…` / `⟳ Running…`；per-automation 锁防止双击重复提交；锁跨详情重新打开仍生效直到请求结束。
- **成功/失败语义**：成功时更新详情当前条目并**无条件恰好刷新列表一次**（即使 Dialog 在此期间已关闭），`delete` 成功关闭 Dialog；失败时不刷新列表，仅在 Dialog 仍打开时弹 error toast（只含脱敏后的服务端 `message`，不含 header/token/JSON），输入/详情保持。
- **删除确认**：确认视图显示 `确认删除` 标题与完整未截断任务名（含换行/标记字符按纯文本拼接），`删除` / `取消`；取消返回详情且不发任何 API；确认仅调用一次 `delete`、刷新一次列表并关闭 Dialog。`confirmDelete` 选项不豁免此确认。
- **关闭**：右上角 `关闭` 按钮或 `Esc`；任何 mutation 进行中时 `Esc` 被忽略（若宿主优先级更高直接关闭 Dialog，清理安全且成功后仍刷新列表）。

### 创建 / 编辑表单 Dialog

- **入口**：标题行 `＋` 打开创建表单；详情 `编辑` 打开编辑表单（仅 `canEditAutomation` 通过的条目：非 `event` 触发且非 `code` 动作）。
- **字段顺序**：名称 → 触发器类型 chips（`at` / `every` / `cron`，无 `event`，下方常驻 HTTP 限制说明）→ 当前触发器值 → 时区（可选）→ 动作类型 chips（`prompt` / `shell`）→ 提示词（多行文本框，4 行）或命令（单行）→ 到期时间（编辑且已有 `expires` 时额外显示 `[ ] 清除到期` 开关与提示）→ 超时 → `取消 / 保存`。
- **客户端校验**（校验失败不发 API、不关 Dialog，字段下方显示错误并聚焦首个出错字段）：
  - 名称：trim 后非空。
  - `at`：非空且 `Date.parse` 可解析（支持 ISO 绝对时间，如 `2026-12-26T09:00:00` 或 `2026-12-26T09:00`；不支持 `10m` 等相对时长写法）。
  - `every`：非空且长度 ≤ 64。
  - `cron`：必需恰好 5 段，逐段校验 `*`、数字、`a-b`、`/step`、逗号列表及范围（分 0–59、时 0–23、日 1–31、月 1–12、周 0–7）。
  - `prompt` 动作：提示词非空；`shell` 动作：命令非空。
  - 时区：留空合法，否则必须被 `Intl.DateTimeFormat` 接受。
  - `expires`：未勾选“清除到期”时，若文本非空必须可被 `Date.parse` 解析；勾选后跳过校验。
- **创建 payload**：仅带当前触发器分支字段与（非空时）`tz`；`prompt` 只带 `{ type: 'prompt', prompt }`（创建不带 `to`）；`shell` 只为 `{ type: 'shell', command }`；`expires` / `timeout` 仅在非空时携带；`directory` 必传，`sessionID` 非空才携带。
- **编辑脏字段**（避免普通改名意外重激活 `done` 任务）：
  - 仅当名称 trim 后变化才带 `name`。
  - 触发器按 `triggerType + 当前分支值 + tz.trim()` 与初始表单比较，变化才带 `trigger`；未改触发器绝不发送。
  - 动作类型或当前分支文本变化才带 `action`；发送 `prompt` 时保留原有 `to` 目标（改提示词仍保留，无 `to` 不发明），切换为 `shell` 不带 `to`。
  - `expires`：未勾选“清除到期”时仅在新 ISO 文本非空且与初始不同才发送字符串；勾选“清除到期”显式发送 `expires: false`；仅删空文本不勾选视为未改、不发送。
  - `timeout`：trim 后与初始相同省略；原值非空被清空发送 `timeout: false`；否则发送新字符串。
  - 除 `automationID` 外无任何字段的 no-op 保存直接关闭 Dialog，不发 `update`、不刷新列表。
- **服务端错误**：只显示脱敏后的服务端 `message`（清洗控制字符/折叠空白/截断 300 字符），保存失败 error toast，Dialog 保持打开且输入不丢。
- **取消语义**：编辑表单 `取消` 返回原条目详情（不关闭 Dialog）；创建表单 `取消` 关闭 Dialog；无 API 调用。
- **成功语义**：create/update 成功后无条件恰好刷新列表一次（即使 Dialog 已关闭），随后幂等关闭 Dialog；`expires` / `timeout` 的清除遵循上述规则。
- **限制说明**：`event` 触发与 `code` 动作不能通过 HTTP/TUI 新建或修改（OpenCode 2.6.7 限制：event watch 只能由会话内 `automation_create` / `automation_update` 工具授权）；这类条目照常展示、可查看摘要与执行生命周期操作，`编辑` 置灰并显示 `eventTriggerNote` / `codeActionNote`。

### 运行时 Settings Dialog（`/automation-sidebar`）

- **命令**：插件在 `setup` 中注册**唯一一个**全局命令（`mode: 'global'`）：
  - 命令 id：`local.sidebar.automation.settings`；命令面板（palette）固定双语标题：`Automation sidebar settings / 定时任务设置`。
  - slash：`/automation-sidebar`，别名 `/auto-sidebar`；`palette: true`；**无默认快捷键**（`bind: false`）；不提供创建任务命令或快捷键。
  - 即使侧栏因 `autoHide` 隐藏、slot 未挂载或无会话/目录也可用；不触发任何 automation `list` 请求；插件卸载时命令层被释放且回调变为 no-op。
- **控件**：`autoHide`、`collapsible`、`showDone` 开关 chip；`locale` 中文 / English 并列 chip（高亮当前生效）；`maxVisibleRows` 步进器 `[ − ] N [ + ]`（1–50 整数，到边界置灰且不再写入）；`恢复默认`（Reset）；`关闭`（Close）。**不包含** `confirmDelete`。
- **即时生效与持久化**：每次合法修改立即更新响应式状态与持久化（全新白名单对象）并立即重绘侧栏与已打开的插件 Dialog 文案；不触发额外 `list` 刷新；不写 `cli.json` 或任何磁盘文件。Reset 将 overrides 写为 `{}`（恢复 `options`/默认值），**不触碰**折叠状态 `local.sidebar.automation.ui.v1`。
- **关闭语义**：`Esc` 或 `关闭` 不产生额外设置写入，也不会回滚已即时持久化的修改；打开后未做任何修改直接 `Esc`/`关闭` 时 storage 写入为 0 次。
- **替换已有 Dialog**：若打开 Settings 时已有详情/编辑/创建 Dialog，当前插件 Dialog 会被干净替换为 Settings（旧句柄内部 teardown，不重复调用 `dialog.clear()`，不叠层）；旧 Dialog 迟到关闭不会清掉新 Settings Dialog；未提交的表单内容被丢弃；在飞的 mutation 继续执行并在成功后照常恰好刷新列表一次，Settings 保持打开。
- **键盘**：`Tab` / `Shift+Tab` 在 `autoHide → collapsible → showDone → locale → maxVisibleRows → 恢复默认 → 关闭` 间循环；`Enter` / `Space` 激活/切换（`locale` 上切换语言）；`←` / `→` 调整 `maxVisibleRows`；`Esc` 关闭。

### 刷新行为与 spinner

- 刷新时机：挂载时 1 次；项目目录变化时清空旧项目行并刷新新目录（旧目录迟到响应丢弃）；点击 `↻` 或区块标题；任何成功 mutation（pause/resume/run/delete/create/update）后**无条件恰好 1 次**；之后不再自动刷新。
- 刷新控制器保证：同一时刻最多 1 个活跃请求；进行中再次触发合并为至多 1 次尾随刷新；响应仅在序号仍为最新且未 dispose 时写入；fetch 失败进入 `error`（保留旧列表，可点击重试）或 `disabled`（`Automation.DisabledError` / 消息含 `automations disabled` / 403，显示含 `automations: true` 的提示，不自动重试）。
- **spinner**：仅当 `status === 'loading'` 时刷新控件渲染 10 帧 braille spinner（`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`，每 100ms 一帧）；刷新 settle（ready / error / disabled）或组件卸载时立即 `clearInterval` 并回到静态 `↻`；空闲时不存在任何定时器。整个插件只有这一处允许的 UI 动画 `setInterval`，无 `setTimeout`、无轮询。

### 折叠持久化

- 点击标题行折叠箭头只切换并持久化 `{ collapsed }`（storage key `local.sidebar.automation.ui.v1`），**不**触发列表请求；重启 TUI 后保持。
- `collapsible: false` 时强制展开、隐藏箭头，且忽略已持久化的 `collapsed:true`；重新启用 `collapsible` 后恢复已持久化的折叠值。

### 键盘操作

对话框/Settings 存活期间注册 modal keymap layer（仅作用于当前 Dialog 与当前表单/设置实例，不是全局命令；关闭后该层立即禁用并在可用时显式 dispose，旧层不会在新表单/新 Dialog 中生效；若宿主 `keymap.layer` 不可用则自动退化为鼠标点击 + 输入框 Enter 提交 + 宿主默认 Esc）。

| 场景 | 按键 | 行为 |
| --- | --- | --- |
| 全局命令 | `/automation-sidebar` / `/auto-sidebar`（命令面板搜索 `Automation sidebar settings`） | 打开 Settings Dialog（无默认快捷键） |
| 详情 Dialog | `Esc` | 非忙碌时关闭 Dialog；忙碌（生命周期操作进行中）时忽略 |
| 删除确认 | `Esc` | 返回详情（非忙碌时） |
| 表单 | `Tab` / `Shift+Tab` | 在 名称 → 触发器值 → 时区 → 动作内容 → 到期时间 → 超时 → 取消 → 保存 间移动焦点（勾选“清除到期”时跳过 `expires`；chips 仅鼠标点击） |
| 表单 | `Enter` | 单行输入框内提交；焦点位于 `保存` / `取消` 按钮（前缀 `▶`）时激活对应按钮；多行文本框内换行 |
| 表单 | `Ctrl+Enter` | 提交（忙碌时忽略） |
| 表单 | `Esc` | 非忙碌时关闭整个 Dialog（忙碌时忽略） |
| Settings | `Tab` / `Shift+Tab` | 在 `autoHide → collapsible → showDone → locale → maxVisibleRows → 恢复默认 → 关闭` 间循环焦点 |
| Settings | `Enter` / `Space` | 激活/切换当前焦点项（`locale` 上切换语言） |
| Settings | `←` / `→` | 焦点在 `maxVisibleRows` 时减/加 1（边界无效） |
| Settings | `Esc` | 关闭 Settings（不写 storage、不回滚已持久化修改） |

## 持久化与状态

仅使用 `context.storage.store`，并且**只使用两个固定 key**：

| Key | 内容 | 说明 |
| --- | --- | --- |
| `local.sidebar.automation.ui.v1` | `{ "collapsed": boolean }` | 折叠状态，初始 `{ "collapsed": false }`。读取经 `sanitizeUiState` 清洗（只保留 boolean `collapsed`，剥离任意多余键）；写入只写 `{ collapsed }` 并清除 draft 上旧键。Reset 设置不触碰此 key。 |
| `local.sidebar.automation.settings.v1` | 运行时 overrides 白名单（均可选）：`autoHide`、`collapsible`、`showDone`（boolean）、`locale`（`'zh' \| 'en'`）、`maxVisibleRows`（整数 1–50） | 初始 `{}`。读取经 `sanitizeSettingsOverrides` 逐字段清洗；每次写入都是全新白名单对象（清除历史未知键，不原样展开旧存储对象）。仅存合法值。 |

- **绝不**向 storage 写入名称、prompt、command、state、lastOutput、`confirmDelete`、路径、token 等任何自动化内容或敏感信息；不写 `cli.json` 或任何文件；不输出 console 日志。
- 刷新控制器纯内存状态：`{ status: 'idle' \| 'loading' \| 'ready' \| 'error' \| 'disabled', items, errorKind?, errorMessage? }`；目录切换时 `reset()` 清空旧行、使在飞旧目录响应失效并允许新目录立即发起刷新。

## 安全说明

- **SEC-001**：所有 automation 提供的字符串（name、prompt、command、output）仅作为纯文本渲染，不解释标记、不 eval、不传给 shell；插件自身不执行任何命令。
- **SEC-002**：不直接读写 `opencode.db`/SQLite，不发裸 `fetch`，不使用 `child_process`/`Bun.spawn`/`Bun.$`，无拆包/外连；唯一数据出口是 `src/api.ts` 对 `context.client.experimental.automation` 的包装。
- **SEC-003**：删除必须经过确认视图，且确认文本包含完整未截断的任务名称；无批量删除；`confirmDelete` 选项不豁免、不展示于 Settings。
- **SEC-004**：UI/toast 只显示脱敏后的服务端 `message` 字符串（清洗控制字符、折叠空白、截断 300 字符），不拼接错误 JSON、响应头、DB 路径或 token。
- **SEC-005**：Settings 存储只写入经白名单清洗的全新对象（五个原始值字段），绝不包含 `confirmDelete`、automation 内容、路径或 token；Settings UI 与运行时 overrides 绝不读写 `cli.json` 或任何磁盘文件。

## 常见问题与故障排查

- **侧栏没有“定时任务”区块**：默认 `autoHide: true` 且项目没有可见任务时会隐藏。用 `/automation` 或 `automation_create` 创建任务后点击 `↻`；或运行 `/automation-sidebar` 关闭 `autoHide` 立即显示 `定时任务 (0)` + `＋`。另外请确认处于普通会话视图且终端宽度足够（`session.sidebar: 'auto'` 可能在窄终端/子代理视图隐藏侧栏）。
- **提示 `automations: true` / 未启用**：OpenCode 配置中 `automations` 被设为 `false`。在 `opencode.json` 中设置 `automations: true`（或删除该禁用项），然后点击侧栏 `↻` / 标题手动重试（不会自动轮询重试）。
- **`/automation-sidebar` 找不到或命令面板无条目**：确认安装后**完全重启**了 TUI；用 `opencode plugin list` 或查看 `~/.config/opencode/cli.json` 确认包含 `opencode-automation-sidebar`（本地路径则为目录路径）且版本 ≥ 0.1.0；确认没有把 TUI-only 插件只写进 `opencode.json` 的 server 插件列表。
- **修改 Settings 后没有重启也生效吗**：是。五项运行时设置立即生效并立即持久化，重启 TUI 后保持；Reset 恢复 `cli.json` 默认值。若你在修改后按 `Esc`/`关闭`，修改仍保持（不会回滚），只有未做任何修改就关闭时 storage 写入为 0 次。设置变化不会触发额外的 `list` 请求。
- **打开 Settings 后刚才编辑的表单内容不见了**：这是预期行为——单一插件 Dialog 槽位会用 Settings 干净替换当前详情/编辑/创建 Dialog，未提交的表单输入被丢弃；在飞的 mutation 仍会完成并刷新列表一次。
- **`at` 触发器提示格式**：仅支持绝对/ISO 时间（`2026-12-26T09:00:00` 或 `2026-12-26T09:00`）或服务端可解析的绝对日期；`10m` 等相对时长不会被 `Date.parse` 接受，校验会拦截。
- **事件条目或 `code` 动作无法编辑**：`event` 触发与 `code` 动作受 OpenCode HTTP 限制只能由会话内工具创建/修改，TUI 中 `编辑` 置灰并显示原因；查看、暂停/恢复/立即运行/删除仍可用。
- **删除没有弹出确认？** 不会：SEC-003 始终弹出确认并显示完整名称，`confirmDelete:false` 不豁免。
- **npm 安装后依赖/构建问题**：npm 包已包含编译后的 `dist/tui.tsx`，消费者不需要 Bun，也不需要安装 devDependencies；peer 依赖由 OpenCode 宿主提供。仅本地从源码开发时 `bun install` 会安装开发依赖（固定了与 OpenCode 2.6.7 类型对齐的版本，并通过 `overrides` 将 `@opentui/core` 固定为单一副本以避免类型冲突）；若看到关于 `@opentui/core` 存在多版本的开发警告，仅影响本地 devDependencies 类型检查，不影响运行时（运行时使用宿主副本）。
- **刷新时只看到 `↻` 不转**：只有列表刷新真正进行中（`loading`）才显示 spinner；若请求瞬间完成会直接回到 `↻`；若停留 `↻` 且无行，检查 `error`/`disabled` 提示。spinner 在错误/完成/卸载时必定停止。

## 兼容性与已知限制

- 目标 OpenCode 2.6.7+；`/api/experimental/automation` 为实验性 API，行为可能随 OpenCode 版本变化，全部调用隔离在 `src/api.ts`。
- `event` 触发器与 `code` 动作在 TUI 中不可新建/编辑（仅查看与生命周期操作）。
- 唯一全局入口是 `/automation-sidebar` 设置命令；不提供创建 automation 的命令/快捷键/空态按钮，首次创建见[快速开始](#快速开始--首次使用)。
- Dialog 键盘层依赖宿主 `keymap.layer`（`mode: 'modal'` / `'global'`）对 `tab` / `shift+tab` / `return,space` / `left` / `right` / `ctrl+return` / `escape` 的绑定解析与优先级；若某宿主版本无法拦截，鼠标点击、按钮与输入框 `Enter` 仍可用，`Esc` 由宿主默认 `onClose` 安全清理（刷新与清理语义不变）。
- Settings 暂不提供 `confirmDelete`（SEC-003 始终确认）；`collapsible:false` 时折叠箭头隐藏并强制展开；完整输出区域为固定 8 行高度滚动框；极长 `lastOutput` 不撑破 Dialog。
- 侧栏布局面向窄终端优化（行内名称与当前会话标记共享约 30 列预算），极窄终端可能由宿主隐藏侧栏；无会话/无目录时安全隐藏且不发起 `list`，清理不依赖视图曾渲染成功。
- 无运行时自动化加载器可用于 headless 端到端测试；自动门禁为 `tsc --noEmit`、`bun test`（纯逻辑/适配器/控制器 + `@opentui/core/testing` 轻量组件渲染）、`bun run build`、静态 grep 与 `npm pack --dry-run`；真实 TUI 交互请按仓库规格中的人工冒烟清单在隔离 scratch 目录验证（创建测试 automation → 检查列表/详情/生命周期/表单/校验/设置/删除/折叠重载/autoHide/spinner → 清理测试数据）。

## 开发与贡献

```sh
bun install
bun run typecheck    # tsc --noEmit
bun test --conditions=browser --preload @opentui/solid/preload
bun run build        # 产出 dist/tui.tsx（已编译 JSX，含插件 id 校验）
```

当前测试：175 个用例，13 个文件（纯逻辑、适配器契约、设置模型/控制器/命令、headless 组件渲染、spinner 生命周期）。

- 运行时 `dependencies` 为空；`peerDependencies` 为 `@opencode/plugin`、`@opentui/core`、`@opentui/solid`、`solid-js`；构建使用 `@opentui/solid/bun-plugin`、`packages: 'external'`，不打包宿主依赖。
- 开发依赖固定 OpenCode `2.6.7` 类型包与 `@opentui/solid@0.9.19`；通过 `devDependencies` `@opentui/core@0.9.18` + `overrides: { "@opentui/core": "0.9.18" }` 保持单一副本。类型检查包为 `bun-types@1.3.14`，`tsconfig.json` 使用 `types: ["bun-types"]`。
- 纯逻辑模块（`options`、`i18n`、`errors`、`format`、`rows`、`form`、`refresh`、`actions`、`storage`、`settings`、`settings-command`、`dialogs/focus`、`types`）不 import 任何 `@opentui/*` 或 `solid-js` 运行时值（仅 `import type`；`theme.ts` 仅类型导入 `@opencode/theme/tui`），可直接由 Bun 测试。
- 静态自检（在仓库根执行）：

```sh
# 允许的唯一 setInterval 命中：src/components/refresh-spinner.tsx（100ms spinner，结束/卸载即 clearInterval）
# 其余模式必须零命中；setTimeout 不允许出现在 src/tui.tsx
rg -n 'opencode\.db|fetch\(|setInterval|setTimeout|child_process|Bun\.spawn|Bun\.\$|eval\(|new Function' src tui.tsx
rg -n 'console\.(log|info|warn|error|debug)|minLength|<button' src tui.tsx
rg -n "node:fs|from ['\"]fs['\"]|Bun\.file|Bun\.write" src tui.tsx
rg -n 'storage\.store' src      # 仅 src/storage.ts 与 src/settings-controller.ts
rg -n 'keymap\.layer' src       # 仅 Dialog modal 层辅助（src/dialogs/focus.ts）与 src/settings-command.ts
rg -n 'confirmDelete' src/settings.ts src/settings-controller.ts src/settings-command.ts src/dialogs/settings.tsx  # 零命中
npm pack --dry-run --json
```

- 目录结构：

```text
tui.tsx                     # 入口：Plugin.define({ id: 'local.sidebar.automation' })，slot append 'sidebar.content'
scripts/build.ts            # Bun.build + @opentui/solid/bun-plugin + packages:'external' → dist/tui.tsx
dist/tui.tsx                # 提交的编译产物（npm/GitHub 安装直接使用）
src/
  types.ts options.ts i18n.ts errors.ts format.ts rows.ts form.ts
  refresh.ts actions.ts storage.ts api.ts theme.ts
  settings.ts settings-controller.ts settings-command.ts
  components/sidebar.tsx components/click.ts components/refresh-spinner.tsx
  dialogs/focus.ts dialogs/automation-dialog.tsx dialogs/settings.tsx
  dialogs/detail.tsx dialogs/confirm.tsx dialogs/form.tsx
test/                       # bun:test 单测 + headless 组件渲染测试
```

欢迎提交 Issue 与 Pull Request（GitHub：`VipCrazyMaster/opencode-automation-sidebar`）。提交前请确保 `bun run typecheck`、`bun test --conditions=browser --preload @opentui/solid/preload`、`bun run build` 与上述静态自检全部通过，并同步更新 `dist/tui.tsx`、README（中英文）与 `CHANGELOG.md`。

## License

[MIT](LICENSE) © 2026 VipCrazyMaster
