# 把「AI 协作纪律」写进仓库，并用 CI 兜底

Status: accepted

对话会关、上下文会被压缩，但仓库不会。之前踩过两次：一是「未决事项」散落在会话里，要靠回看决策日志才知道「当初到底定了没」；二是移动或删除文件后，注释和脚本里的路径静默失效（`DESIGN.md` 拆分那次就是逐个 grep 才补齐的）。

所以把两条纪律固化进仓库：**未决事项必须落盘 `docs/todo/`**，**改代码必须同步改文档**。形态是三件套——`.codebuddy/rules/` 下两条总是加载的规则（软约束，让 AI 知道）、`.codebuddy/commands/wrap-up.md` 收尾命令（流程，让 AI 记得做）、`scripts/check-doc-links.sh` + CI job（硬约束，不做就过不去）。根目录 `AGENTS.md` 是给其他 AI 工具的精简摘要。

## Considered Options

- **只写在 `CONTRIBUTING.md` 里**：已经有一节「文档纪律」了，零新增文件。但 AI 不会主动去读它，等于写给未来的自己看，对 AI 无效。
- **只用 `.codebuddy/rules/` 规则**（不建脚本、不加 CI）：改动最小。但规则是提示词，是软约束——注意力衰减、上下文压缩之后它就会漂，而且**漂了没有任何信号**。
- **配 PostToolUse hook，每次写文件都自动检查**：最及时。但在 Windows 的 Git Bash 上全仓 grep 一次要几秒，频繁写文件的任务里会被拖垮；人的反应必然是禁用它，那就彻底失效。
- **三件套 + CI（选定）**：规则负责「知道」，命令负责「记得做」，CI 负责「不做过不去」。代价是多一个 job（只跑几秒，不需要任何 toolchain）和一个约 150 行的脚本。

## Consequences

- **规则的体积是硬约束**：`.codebuddy/rules/` 下的文件超限会**被整份丢弃**（只在日志里 warn，不报错），表现为「规则仿佛没生效」。所以两条规则各控制在 50 行内；新的规矩宁可新开一个带 `paths` 的条件规则，也不要往这两条里加字。
- **`AGENTS.md` 与两条规则存在内容重复**，是刻意的取舍：它是给不读 `.codebuddy/` 的工具用的。为控制漂移，`AGENTS.md` 明确写了「权威版本在 `.codebuddy/rules/`，冲突以那边为准」，且只放结论、不放解释。
- **检查脚本的误报比漏报更贵**。一旦 CI 开始报假错，人就会养成「红着也照合」的习惯，那比不检查更糟。所以第二阶段（脚本/注释里的路径引用）收紧在「顶层目录白名单 `docs/ scripts/ .github/` × 扩展名白名单」里，并留了 `--no-scan-refs` 兜底。
- **脚本的第二阶段是中文补出来的**：初版 token 只认 ASCII，会把 `docs/todo/2026-09-20-TODO-数据库备份.md` 这类路径全漏掉——而中文文件名恰恰是本仓库最容易失效的一类引用。
- **Windows 上跑这个脚本天然很慢**（Git Bash 每起一个进程要几百毫秒）。实现上要避免逐文件起进程：`$(dirname)`、函数 + `$()` 都会 fork，两百多处引用就能到一分钟；改用 `xargs` 批量 grep + bash 内置展开后降到 6 秒。
- 谁都可以绕过：CI 只在 PR 上跑，直接 push master、或用 `--no-verify` 都能跳过。**它挡的是疏忽，不是故意**。
- 以后 WorkBuddy 若往 `.codebuddy/` 里写本地缓存或会话数据，要按**具体文件名**加 gitignore 例外，**不要整体忽略 `.codebuddy/`**——那会把规则本身一起忽略掉，且失效时没有任何提示。

## Amendment 1（2026-10-06）：预算 50 → 100 行；`AGENTS.md` 改为「路由 + 收尾清单」，不再复述规则

正文 Consequences 有三处要更新。按「只追加不改」，正文原文全部保留，差异以本 Amendment 为准。

**一、体积预算 50 → 100 行。** 正文写「超限会被整份丢弃」，但**没记下那个阈值到底是多少**；50 行是当初留安全余量自设的。查官方文档（CodeBuddy「规则」页）后确认：官方最佳实践是「**单条规则不超过 500 行**」，并建议把 `alwaysApply: true` 的常驻规则控制在 **3～5 条**。所以 100 行离真正的风险区很远。放宽的直接触发是：三条规则里 `todo-discipline.md` 只剩 1 行余量（49/50），继续卡 50 会逼着往「压缩表达」而不是「写清楚」走。

**二、规则条数 2 → 3。** 正文与 Consequences 都写「两条规则」。第三条 `session-worklog.md` 是 [ADR 0018](0018-session-worklog-as-doc-class.md) 加进来的。**正文那两处「两条」保留不改**，以本 Amendment 为准。

**三、`AGENTS.md` 不再复述规则内容。** Consequences 第 2 条说「`AGENTS.md` 与两条规则存在内容重复，是**刻意的取舍**：它是给不读 `.codebuddy/` 的工具用的」——这条取舍**在 WorkBuddy 上不成立**：官方文档写明「根目录存在 `AGENTS.md` 且不存在 `CODEBUDDY.md` 时，**自动加载 `AGENTS.md` 的完整内容**」。它不省上下文，它和规则一样是**每次会话都要付的税**（当时合计 171 行 = 三条规则 48 / 30 / 49 + `AGENTS.md` 44）。

改成**路由**：每条纪律只留一句话结论 + 指向规则全文的路径，细节（文件命名格式、索引表、归档三步、`git grep` 全仓搜）一律不抄。对不读 `.codebuddy/` 的工具依然可用——它会按路径去读原文，与 `docs/testing/agent-exploration.md` 开篇「不要假设能自动读到规则文件，把该读的显式列出来」是同一套做法。`AGENTS.md` 因此从 44 行压到约 24 行。

**另记一条调试提示**：官方文档写「规则只在会话开头注入一次」——**改完规则要新开对话才生效**，别误判成规则写错了。

## Amendment 2（2026-10-09）：规则条数 3 → 4；`docs/design/前端.md` 让出 skill 调度权

**一、规则条数 3 → 4。** 新增 `.codebuddy/rules/design-skills.md`。它是**工作方式类**规则（不是纪律三件套那类），管外部设计 skill 的**用途、禁区与安装口径**——核心是一条硬约束：`ui-ux-pro-max` 的 `--persist` 会往仓库根写 `design-system/<slug>/MASTER.md` 并自称 "Global Source of Truth"，与本仓「设计真相源 = `quizzy-web/src/styles/tokens.css`」冲突，**禁用 `--persist` / `--force`**；`.gitignore` 加 `design-system/` 兜底。常驻规则现为 4 条，仍在官方建议的 3～5 条之内。

**二、调度权的归属变了。** 原先把「改 UI 时用哪些 skill」的表放在 `docs/design/前端.md`，但**规则只在会话开头注入一次、每次会话都付税，文档则要主动去读**——「开工前就该知道」的内容放规则更对位。于是 `前端.md` 只留**文档域的事实**（skill 装在用户级、屏幕工具属一次性参照），**表与禁区不再复述**，避免两处真相。`AGENTS.md` 的路由与 `docs/development/contributing.md` 的规则条数同步改。

依 Amendment 1 的「只追加不改」，正文与 Amendment 1 原文保留；`contributing.md` 与 `AGENTS.md` 里「三条规则」的表述按本 Amendment 更新。

## Amendment 3（2026-11-25）：规则与收尾命令合并迁入 `.agents/`

工作主力切换至 Antigravity 后，将原 `.codebuddy/` 目录整体合并进项目级 `.agents/`（Antigravity 自动发现目录）：

- **五条常驻规则**（`todo-discipline` / `docs-sync` / `session-worklog` / `design-skills` / `server-ssh`）由 `.codebuddy/rules/` 迁入 `.agents/rules/`，frontmatter 触发器由 `alwaysApply: true` 改为 `trigger: always_on`。
- **收尾命令 `/wrap-up`** 由 `.codebuddy/commands/wrap-up.md` 迁为项目级 skill `.agents/skills/wrap-up/SKILL.md`（兼顾斜杠命令调用与按需语义发现）。
- 原 `.codebuddy/` 目录随迁移移除；根目录 `AGENTS.md` 路由、文档索引与脚本提示已同步指向 `.agents/`。正文与前两条 Amendment 原文保留。

> 后续（2026-12-14）　入口、规则清单和体积预算见 ADR [0035](0035-ai-collaboration.md)。
