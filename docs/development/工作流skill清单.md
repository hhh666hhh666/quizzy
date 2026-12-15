# 工作流技能清单

[项目技能](../../.agents/skills/)随 Git 检出。同步和升级见[协作手册](../ai-workflow/README.md#技能与本地配置)，设计类见[设计技能清单](../design/设计skill清单.md)。

## 一览

| Skill | 做什么 | 怎么触发 |
|---|---|---|
| [wrap-up](../../.agents/skills/wrap-up/SKILL.md) | 核对范围、验证和交接 | 复杂任务、跨模块、发 PR 前或手动调用 |
| [release](../../.agents/skills/release/SKILL.md) | 发布预检、版本准备、推送和验收 | 查询计划、发版、中断恢复或复验 |
| **grill-with-docs** | 入口：依次调用下面两个，边追问边落术语表与 ADR | 只能手动调用（`disable-model-invocation: true`），AI 不会自己触发 |
| **grilling** | 把方案拆成决策树，按轮追问；每题附推荐答案（答 yes 即采纳）；事实由 AI 自己查，决定留给人 | 说「grill 我」或直接调用 |
| **domain-modeling** | 讨论中挑战术语、补边界场景、随时更新术语表，按需提议 ADR | 改术语表 / 写 ADR 时 |
| **writing-for-agents** | 编写技能、客户端入口和面向 AI 的上下文指引 | 改技能或 `AGENTS.md`、`CLAUDE.md` 等入口时 |

## 来源

`wrap-up` 和 `release` 由项目维护。其余四项来自 [mattpocock/skills](https://github.com/mattpocock/skills)（MIT）。更新 `grill-with-docs` 时同时核对 `grilling` 和 `domain-modeling`。

| Skill | 仓库内目录 |
|---|---|
| grill-with-docs | `skills/engineering/grill-with-docs/` |
| grilling | `skills/productivity/grilling/` |
| domain-modeling | `skills/engineering/domain-modeling/` |
| writing-for-agents | [skills/productivity/writing-for-agents/](https://github.com/mattpocock/skills/tree/6f7f7831a625f040a8e06a0e7954826b87ce775a/skills/productivity/writing-for-agents) |

业务术语和架构决策按[文档维护规则](../../.agents/rules/docs-with-code.md)处理。

## Quizzy 约定

没有 Skill 工具的客户端直接读取组合技能及其两个依赖的 `SKILL.md`。术语沿用根目录 [CONTEXT.md](../../CONTEXT.md) 的表格，避免重复维护术语表。决策按 [ADR 收录标准](../adr/README.md) 判断，保留 Status、Considered Options 和 Consequences。使用 [wrap-up](../../.agents/skills/wrap-up/SKILL.md) 前核对任务类型。题库专属技能见[项目技能清单](../design/设计skill清单.md#其他项目技能)。
