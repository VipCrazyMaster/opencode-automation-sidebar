# opencode-automation-sidebar

OpenCode 2.x 的 TUI 侧栏插件（插件 id：`local.sidebar.automation`），把 OpenCode 原生 **Automations**（定时 / 间隔 / cron / MCP event 触发的任务）展示在会话侧栏 `sidebar.content` 的末尾，并支持在 TUI 内查看、暂停、恢复、立即运行、编辑、创建与删除。插件本身**不实现调度器**，只通过 `context.client.experimental.automation` 调用服务端原生 API。

> 目标版本：OpenCode 2.6.7（`/Users/crazymaster/.opencode/bin/opencode`）；`/api/experimental/automation` 为实验性 API，全部调用隔离在 `src/api.ts`。

## 功能概览

- 项目级列表：通过 `experimental.automation.list({ directory })` 列出当前项目目录的全部 Automation，行内显示状态标记（`●` active / `‖` paused / `✓` done；失败 `!`；运行中 `⟳`）、截断后的名称、当前会话创建标记（`·本会话` / `·this session`）、下次到期相对时间（`in 12m` / `5 分钟后` / `已逾期`）与上次结果提示。
- 详情 Dialog：点击任一行打开，展示完整字段（全名不截断、id、目录、触发器、时区、动作、到期时间、超时、运行次数、上次运行、上次结果、运行中、截断的最近输出），提供 `暂停 / 恢复 / 立即运行 / 编辑 / 删除` 与 `查看完整输出` 切换。
- 生命周期操作：每个 automation 独立 in-flight 锁防重复点击；按钮按状态禁用（`pause` 仅 active 且未运行；`resume` 仅 paused 且未运行；`run` 仅在运行中/忙碌时禁用，非 timer 或 inactive 由服务端拒绝并弹 error toast；`delete/edit` 忙碌时禁用）；操作中显示 `⟳ 执行中…` / `⟳ Running…`。
- 创建 / 编辑表单：支持 `at | every | cron` 触发器 × `prompt | shell` 动作，可选 `expires` / `timeout`；客户端字段级校验 + 服务端错误 toast；`event` 触发与 `code` 动作不提供新建/编辑入口（表单常驻说明 HTTP 限制），已有条目仍可查看并执行生命周期操作。
- 无后台轮询：仅在挂载时、项目目录变化时（切换到新目录立即清空旧项目行并丢弃迟到响应）、点击 `↻` / 区块标题、每次 mutation 成功后刷新；并发触发合并，任意时刻最多 1 个活跃 in-flight 请求 + 至多 1 次尾随刷新；过期响应丢弃；卸载时 `dispose()` 立即结束等待且不再写状态。列表刷新进行中时，刷新控件显示 100ms/帧的动画 spinner，刷新结束或卸载即清理定时器并回到静态 `↻`（整个插件仅允许这一处 UI 动画定时器，空闲时零定时器）。
- 运行时设置：注册唯一的全局 slash/palette 命令 `/automation-sidebar`（别名 `/auto-sidebar`，无默认快捷键），打开 Settings Dialog 即时切换 `autoHide` / `collapsible` / `showDone` / `locale` / `maxVisibleRows`（1–50 步进）或恢复默认；修改即时生效、即时持久化并覆盖 `cli.json` options，不触发额外 `list` 调用，不写 `cli.json` 或任何磁盘文件。
- 自动隐藏与折叠：`autoHide`（默认 `true`）在无可见任务时隐藏整个区块；`collapsible`（默认 `true`）折叠状态持久化；全部 options 经 `parseOptions` 逐字段校验并回退默认值，运行时 overrides 逐字段覆盖。
- 双语：默认 `zh`，`locale: 'en'` 切换英文；Settings 中可运行时切换并立即更新侧栏与已打开 Dialog 文案。
- 主题：仅使用 `context.theme` token（`text.base/muted/faint`、`text.feedback.{error,warning,success,info}.base`）。

## 构建与验证

```sh
bun install
bun run typecheck    # tsc --noEmit
bun test --conditions=browser --preload @opentui/solid/preload
bun run build        # 产出 dist/tui.tsx（已编译 JSX，插件 id 校验）
```

- `package.json` 运行时 `dependencies` 为空；`peerDependencies` 为 `@opencode/plugin`、`@opentui/core`、`@opentui/solid`、`solid-js`，构建时 `packages: 'external'` 不打包宿主依赖。
- 开发依赖固定 OpenCode `2.6.7` 类型包与 `@opentui/solid@0.9.19`；因 `@opencode/theme@2.6.7` 声明 `@opentui/core@0.9.18`，而 `@opentui/solid@0.9.19` 声明 `0.9.19`，本仓库通过 `devDependencies` 固定 `@opentui/core@0.9.18` + `overrides: { "@opentui/core": "0.9.18" }` 保证 `node_modules` 中只有**一份** `@opentui/core` 物理副本（单一版本对齐；`tsc`、headless component 渲染测试与构建均在该组合下通过）。运行时仍使用宿主机自带的 OpenTUI 副本。
- 类型检查包：`bun-types@1.3.14`（与 bun 1.3.14 对齐），`tsconfig.json` 使用 `types: ["bun-types"]`。
- 静态自检（均要求无命中）：

```sh
rg -n 'opencode\.db|fetch\(|setInterval|setTimeout|child_process|Bun\.spawn|Bun\.\$|eval\(|new Function' src tui.tsx
# 说明：`setInterval` 仅允许命中 src/components/refresh-spinner.tsx（唯一的刷新 spinner 动画，100ms，刷新结束/卸载即 clearInterval）；
# 其余模式（以及除该文件外的 setInterval）必须零命中；`setTimeout`、轮询/后台定时器全部禁止。
rg -n 'console\.(log|info|warn|error|debug)' src tui.tsx
rg -n 'minLength|<button' src
rg -n 'storage\.store' src   # 仅允许出现在 src/storage.ts 与 src/settings-controller.ts
rg -n 'keymap\.layer' src    # 仅允许出现在 Dialog modal 层辅助（src/dialogs/focus.ts）与 src/settings-command.ts
rg -n 'node:fs|from ["\']fs["\']|Bun\.file|Bun\.write' src tui.tsx
```

附加约束：`confirmDelete` 不出现在 Settings 的写入/展示路径；Settings 只持久化白名单字段。

## 注册到 OpenCode（`~/.config/opencode/cli.json`）

先构建（`bun run build`），然后在 `~/.config/opencode/cli.json` 的 `plugins` 数组中加入目录路径项（仓库本身**不会**自动修改此配置）：

```jsonc
{
  "plugins": [
    {
      "package": "/Users/crazymaster/dev/opencode-automation-sidebar",
      "options": { "autoHide": true, "locale": "zh", "showDone": false }
    }
  ]
}
```

修改前建议备份：`cp -p ~/.config/opencode/cli.json ~/.config/opencode/cli.json.bak-automation-sidebar-$(date +%Y%m%d-%H%M%S)`。重启 OpenCode TUI 后生效。

## 配置项（`options`）

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `autoHide` | boolean | `true` | 可见列表为空时（例如仅存在 `done` 且 `showDone:false`）隐藏整个区块；`false` 时保留紧凑标题行（显示计数 `0` 与 `＋`）。`disabled`/`error` 状态优先于 `autoHide`，不会被隐藏。可在 Settings 运行时覆盖。 |
| `collapsible` | boolean | `true` | 是否显示折叠箭头；`false` 时忽略已持久化的 `collapsed:true` 并强制展开；重新设为 `true` 时恢复已持久化的折叠值。可在 Settings 运行时覆盖。 |
| `showDone` | boolean | `false` | 是否列出 `done` 任务。可在 Settings 运行时开关并立即持久化覆盖（无需重启）；Reset 后恢复本项 options/默认值。 |
| `maxVisibleRows` | number | `8` | 列表最多显示行数（`cli.json`/校验要求 1–50 的整数，否则回退 `8`）；Settings 步进器与键盘 ←/→ 在 1–50 间 clamp；超出部分显示 `还有 N 项未显示` / `N more hidden`。可在 Settings 运行时覆盖。 |
| `locale` | `'zh' \| 'en'` | `'zh'` | UI 语言；其他值回退 `zh`。可在 Settings 运行时覆盖。 |
| `confirmDelete` | boolean | `true` | 按规格解析并回退默认；但受 **SEC-003** 约束，删除 UI **始终**弹出确认视图并显示完整任务名，该选项不豁免确认，也**不**出现在 Settings 中、不在运行时覆盖白名单内。 |

> `cli.json` 中的 `options` 只是**默认值**；`autoHide`、`collapsible`、`showDone`、`locale`、`maxVisibleRows` 五项可被运行时 Settings 持久化的 overrides（storage key `local.sidebar.automation.settings.v1`）逐字段覆盖。Reset 清空 overrides（写入 `{}`）即恢复 `cli.json`/默认值。

## 使用说明

- **首次创建任务**：`autoHide` 默认 `true`，项目没有任何可见任务时侧栏不会显示“定时任务”区块，也就没有 `＋` 按钮（插件不提供空态创建入口或快捷键；唯一注册的全局命令是设置命令，它不创建任务）。首次创建请任选其一：
  1. 在会话中使用内置 `/automation` 命令或 Agent 工具（`automation_create`）创建任务，然后点击侧栏 `↻` 或重新进入会话即可看到列表；
  2. 运行 `/automation-sidebar`（或 `/auto-sidebar`）打开 Settings，关闭“自动隐藏空列表”（`autoHide` → `关`）并关闭 Settings：侧栏立即显示 `定时任务 (0)` 标题与 `＋` 按钮，通过表单创建第一条任务；之后可在 Settings 中重新开启 `autoHide`。也可在 `cli.json` 中设置 `{ "autoHide": false }` 后重启 TUI。
- **刷新**：挂载时自动刷新 1 次；点击 `↻` 或区块标题触发手动刷新；任何 mutation 成功后无条件恰好刷新 1 次（即使 Dialog 在此期间已关闭）。不订阅事件、不轮询。刷新进行中 `↻` 变为旋转 spinner（10 fps），刷新 settle（ready / error / disabled）或离开页面后立即停止并恢复静态 `↻`；空闲时不存在动画定时器。
- **运行时设置（`/automation-sidebar` / `/auto-sidebar`）**：命令全局注册一次，即使侧栏因 `autoHide` 隐藏、未挂载或无会话/目录也可用（不触发任何 `list` 请求、无创建任务入口、无默认快捷键）。在命令面板（palette）中标题固定为 `Automation sidebar settings / 定时任务设置`，`run` 打开 Settings Dialog：
  - 控件：`autoHide`、`collapsible`、`showDone` 开关；`locale`（中文 / English）切换；`maxVisibleRows` 步进器 `[ − ] N [ + ]`（1–50，边界置灰且不写入）；`恢复默认`（Reset）；`关闭`（Close）。**不显示** `confirmDelete`。
  - 行为：每次合法修改**立即**更新侧栏/已打开插件的 Dialog 文案并立即持久化到 `local.sidebar.automation.settings.v1`（全新白名单对象；不含任何 automation 内容或 `confirmDelete`），不触发额外 `list` 刷新，不写 `cli.json` 或任何磁盘文件。Reset 将 overrides 写为 `{}`（恢复 `cli.json`/默认值），不触碰折叠状态 `local.sidebar.automation.ui.v1`。
  - 键盘：`Tab` / `Shift+Tab` 在 `autoHide → collapsible → showDone → locale → maxVisibleRows → 恢复默认 → 关闭` 间循环；`Enter` / `Space` 激活/切换（`locale` 上切换语言）；`←` / `→` 调整 `maxVisibleRows`；`Esc` 关闭。
  - 关闭语义：`Esc` 或 `关闭` 不产生额外设置写入，也不会回滚已经即时持久化的修改；打开后未做任何修改直接 `Esc`/`关闭` 时 storage 写入为 0 次。
  - 若打开 Settings 时已有详情/编辑/创建 Dialog，当前插件 Dialog 会被干净替换为 Settings（不调用重复 `clear()`、不叠层）；未提交的表单输入被丢弃；在飞的 mutation 继续执行并在成功后照常恰好刷新列表一次，Settings 保持打开。旧 Dialog 句柄的迟到关闭不会清掉新的 Settings Dialog。
  - 持久化优先级：Effective = `parseOptions(cli.json options)` 逐字段叠加清洗后的存储 overrides；存储中非法/越界字段单独丢弃并回退 `options`/默认值（不在读取时 clamp）。
- **折叠**：点击 `▼/▶` 切换折叠，只写入持久化 `{ collapsed }`，不触发列表请求；重启 TUI（同目录/同机器）保持折叠状态。
- **详情与生命周期**：
  - 点击行打开详情 Dialog；`查看完整输出` / `收起输出` 切换截断预览与完整 `lastOutput`（完整内容位于固定高度可滚动区域）。
  - `暂停` 仅 active 且未运行时可点；`恢复` 仅 paused 且未运行时可点；`立即运行` 对非运行中的任务可点，若服务端拒绝（例如非 timer / inactive）会弹出 error toast 且 Dialog 保持打开；`删除` 打开确认视图，确认后仅删除一次、关闭 Dialog 并刷新列表；取消返回详情且不发任何 API。
  - 操作进行中其余生命周期按钮全部禁用；`Esc` 在忙碌时被忽略（若宿主优先级更高直接关闭 Dialog，清理路径同样安全，成功后仍会刷新列表）。
- **创建 / 编辑表单**：
  - 字段：名称 → 触发器类型（chips：`at` / `every` / `cron`，无 `event`，下方常驻 HTTP 限制说明）→ 当前触发器值 → 时区（可选）→ 动作类型（chips：`prompt` / `shell`）→ 提示词（多行）或命令 → 到期时间（编辑且已有 expires 时多一个 `[ ] 清除到期` 开关）→ 超时 → `取消 / 保存`。
  - 校验：名称非空；`at` 非空且可被 `Date.parse` 解析；`every` 非空且 ≤64 字符；`cron` 恰 5 段且范围合法（分 0-59、时 0-23、日 1-31、月 1-12、周 0-7）；`prompt`/`shell` 内容非空；时区为空或能被 `Intl.DateTimeFormat` 接受；`expires` 非空时必须可解析（勾选“清除到期”时跳过）；校验失败不发 API、不关闭 Dialog、字段下方显示错误并聚焦首个出错字段。
  - 服务端错误：仅显示脱敏后的服务端 `message`（截断 300 字符），error toast，Dialog 保持打开、输入不丢失。
  - 编辑脏字段：仅发送改动字段；未改触发器/到期不会误触发 `done` 任务重激活（OpenCode 原生语义：修改 `done` 任务的 trigger 或 expires 会重新激活它）。`prompt` 动作修改文本时保留原有 `to` 目标；切换为 `shell` 不带 `to`。`expires` 清除显式发送 `expires: false`（仅删空文本视为未改）；`timeout` 清空非空旧值发送 `timeout: false`。无任何改动的保存（no-op）直接关闭 Dialog，不发 `update`、不刷新列表。
  - 取消语义：编辑表单点 `取消` 回到详情视图；创建表单点 `取消` 关闭 Dialog；删除确认点 `取消` 回到详情视图。
- **键盘**：Dialog/表单/Settings 视图存活期间注册 modal keymap layer（仅作用于当前 Dialog 与当前表单实例，不是全局命令/快捷键；取消编辑或关闭 Dialog 后该层立即禁用并释放，旧层不会在新表单/新 Dialog 中生效）。全局仅注册一个设置命令层（`/automation-sidebar`，无快捷键）：
  - `Tab` / `Shift+Tab` 在 `名称 → 触发器值 → 时区 → 动作内容 → 到期时间 → 超时 → 取消 → 保存` 之间移动焦点（勾选“清除到期”时跳过 `expires`）；trigger/action chips 仅鼠标点击。
  - `Enter`：在单行输入框中提交；当焦点位于 `保存` / `取消` 按钮（文本前显示 `▶`）时激活对应按钮；多行文本框内 `Enter` 换行。
  - `Ctrl+Enter` 在表单内提交；`Esc` 关闭 Dialog（任何 mutation 进行中时忽略）。
  - 若宿主 `keymap.layer` 不可用或注册报错，自动退化为纯鼠标聚焦 + 输入框 `Enter` 提交 + 显式按钮，并由宿主默认 `Esc`/背景点击通过 `onClose` 安全清理（见“已知限制”）。
- **event / code 限制**：`event` 触发与 `code` 动作不能通过 HTTP/TUI 新建或修改（OpenCode 限制：event watch 仅能由会话内 `automation_create`/`automation_update` 工具授权）。列表中这类条目照常显示，详情可查看摘要，`编辑` 置灰并显示原因说明，`暂停/恢复/立即运行/删除` 按状态规则可用。

## 持久化与状态

- 仅使用 `context.storage.store`，且只使用两个固定 key：
  - `local.sidebar.automation.ui.v1`：固定形状 `{ collapsed: boolean }`（初始 `{ collapsed: false }`）；读取经 `sanitizeUiState` 清洗（只保留 boolean `collapsed`，剥离任意多余键）；写入只写 `{ collapsed }`（并清除 draft 上的旧键）。Reset 设置不触碰此 key。
  - `local.sidebar.automation.settings.v1`：仅运行时 overrides 白名单 `autoHide?`、`collapsible?`、`showDone?`、`locale?`（`'zh'|'en'`）、`maxVisibleRows?`（整数 1–50），初始 `{}`；读取经 `sanitizeSettingsOverrides` 逐字段清洗；每次写入都是全新白名单对象（清除历史未知键，不原样展开旧存储对象）。
- **绝不**向 storage 写入名称、prompt、command、state、lastOutput、`confirmDelete`、路径或 token 等任何内容，也不写 console 日志；不写 `cli.json` 或任何文件。
- 刷新控制器纯内存状态：`{ status, items, errorKind?, errorMessage? }`；`disabled` 错误（`Automation.DisabledError` / 消息含 `automations disabled` / 403）进入 `disabled` 状态并显示包含字面量 `automations: true` 的提示，不自动重试；修复配置后可点击 `↻` 或标题手动恢复。其他错误进入 `error` 状态并保留旧列表，可点击重试提示手动重试。

## 安全说明

- **SEC-001**：所有 automation 提供的字符串（name、prompt、command、output）仅作为纯文本渲染，不解释标记、不 eval、不传给 shell；插件自身不执行任何命令。
- **SEC-002**：不直接读写 `opencode.db`/SQLite，不发裸 `fetch`，不使用 `child_process`/`Bun.spawn`/`Bun.$`，无拆包/外连；唯一数据出口是 `src/api.ts` 对 `context.client.experimental.automation` 的包装。
- **SEC-003**：删除必须经过确认视图，且确认文本包含完整未截断的任务名称；无批量删除；`confirmDelete` 选项不豁免。
- **SEC-004**：UI/toast 只显示服务端 `message` 字符串（清洗控制字符、折叠空白、截断 300 字符），不拼接错误 JSON、响应头或 token。

## 卸载与回滚

1. 从 `~/.config/opencode/cli.json` 的 `plugins` 中删除 `{ "package": "/Users/crazymaster/dev/opencode-automation-sidebar", ... }` 这一项并重启 OpenCode；或
2. 确认没有其他新改动后恢复备份：`cp -p ~/.config/opencode/cli.json.bak-automation-sidebar-<时间戳> ~/.config/opencode/cli.json`，然后重启 TUI。
3. 撤销注册后可安全删除仓库目录；若不再需要已持久化的折叠状态，可在宿主 storage 中删除 key `local.sidebar.automation.ui.v1`（可选，不影响其他功能）。
4. 本插件不修改任何 OpenCode 内置命令、Agent 工具或 automation 数据本身；卸载不会删除你已有的 automations。

## 已知限制与注意事项

- `event` 触发器与 `code` 动作在 TUI 中不可新建/编辑（仅查看与生命周期操作）；`event`/`code` 条目编辑按钮置灰并附说明。
- `showDone` 既可由 `cli.json` options 设默认，也可在 Settings 运行时开关并持久化覆盖；Reset 后回到 options/默认值。
- 表单 chips（触发器类型/动作类型/清除到期）为鼠标点击切换，不进入 Tab 序列；`清除到期` 是唯一的 expires 清除方式（仅删空文本不清除）。
- 完整输出区域为固定 8 行高度的滚动框；极长 `lastOutput` 不会撑破 Dialog，可用鼠标滚轮滚动（若宿主滚轮事件未生效属宿主交互细节，可切换回预览）。
- 键盘层依赖宿主 `keymap.layer`（`mode: 'modal'`）对 `tab` / `shift+tab` / `return` / `ctrl+return` / `escape` 的绑定解析与优先级。若某宿主版本无法拦截，`Tab` 可能不移动焦点、`Esc` 由宿主默认 `onClose` 关闭（清理与刷新语义仍安全）；此时可鼠标点击任意字段聚焦，输入框 `Enter` 与按钮点击均可用。
- `sidebar.content` 仅在会话视图渲染，且 `session.sidebar: 'auto'` 时在窄终端/子代理视图可能隐藏侧栏；插件在无 `sessionID`、无目录时安全隐藏，不发起 `list`，清理不依赖视图曾渲染成功。
- 手工 `Esc` 由宿主优先关闭 Dialog 时，忙碌中的 mutation 仍会继续并在成功后刷新列表；重新打开列表可见最新状态。
- 无运行时自动化加载器可用于 headless 端到端测试；自动门禁为 `tsc --noEmit` + `bun test`（纯逻辑/适配器/控制器 + `@opentui/core/testing` 轻量组件渲染）+ `bun run build` + 静态 grep。真实 TUI 交互需按人工冒烟清单在隔离 scratch 目录验证（创建测试 automation → 检查列表/详情/生命周期/表单/校验/删除/折叠重载/autoHide 等 → 清理测试数据）。

## 目录结构

```text
tui.tsx                     # 入口：Plugin.define({ id: 'local.sidebar.automation' })，slot append 'sidebar.content'
scripts/build.ts            # Bun.build + @opentui/solid/bun-plugin + packages:'external' → dist/tui.tsx
src/
  types.ts                  # 对齐 @opencode/client@2.6.7 的类型
  options.ts / i18n.ts / errors.ts / format.ts / rows.ts / form.ts
  refresh.ts / actions.ts / storage.ts / api.ts / theme.ts
  settings.ts               # 运行时 overrides 白名单/清洗/合并/clamp（纯 TS）
  settings-controller.ts    # 响应式设置控制器（signal 单一真源 + 白名单持久化）
  settings-command.ts       # 唯一的全局设置命令 /automation-sidebar（含别名）
  components/sidebar.tsx    # 侧栏区块视图
  components/click.ts       # 左键点击 + preventDefault/stopPropagation 辅助
  components/refresh-spinner.tsx  # 刷新图标 spinner（唯一允许的 100ms 动画定时器）
  dialogs/focus.ts          # 焦点序列、取消目标、modal keymap layer 纯构建/注册辅助
  dialogs/settings.tsx      # Settings Dialog 内容与键盘层
  dialogs/automation-dialog.tsx  # 单 Dialog 管理器（token 所有权 + 幂等关闭 + Settings 替换）
  dialogs/detail.tsx / confirm.tsx / form.tsx
test/                       # bun:test 单测 + headless 组件渲染测试
```

## 开发提示

- 纯逻辑模块（`options`、`i18n`、`errors`、`format`、`rows`、`form`、`refresh`、`actions`、`storage`、`dialogs/focus`、`types`）不 import 任何 `@opentui/*` 或 `solid-js` 运行时值（仅 `import type` / `theme.ts` 仅类型导入 `@opencode/theme/tui`），可直接被 Bun 测试。
- 修改后请至少运行：`bun run typecheck && bun test --conditions=browser --preload @opentui/solid/preload && bun run build`，并复查上文静态 grep。
- PyCharm `ide_index_ide_diagnostics` 在未打开本仓库的环境不可用时，以 `bun run typecheck`（`tsc --noEmit`）作为静态类型门禁（规格 §10 允许的备选）。
