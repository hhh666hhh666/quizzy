# Quizzy 文档地图

按任务选择入口。查具体路径用 `git ls-files`，查变更过程用 Git 和对应 PR。

| 任务 | 入口 | 核对依据 |
|---|---|---|
| 启动项目 | [项目首页](../README.md)、[配置](operations/configuration.md) | [开发编排](../docker-compose.dev.yml)、[示例变量](../.env.example) |
| 判断需求是否在范围内 | [产品定位](../PRODUCT.md)、[需求范围](requirements/scope.md)、[领域术语](../CONTEXT.md) | [功能展望](requirements/功能展望.md)只提供方向，现行范围以需求文档为准 |
| 开发与审阅 | [贡献指南](development/contributing.md)、[协作入口](../AGENTS.md)、[三端手册](ai-workflow/README.md) | [常驻规则](../.agents/rules/)、[工作流技能](development/工作流skill清单.md)、[收尾清单](../.agents/skills/wrap-up/SKILL.md) |
| 评审方案与追踪实施 | [RFC 索引](rfc/README.md)、[设计评审手册](ai-workflow/handbook/design-review.md) | 对应方案、评审评论和实施 PR |
| 追溯决策与进度 | [架构决策](adr/README.md)、[待办和归档](todo/README.md)、[版本变化](../CHANGELOG.md) | 决策补记、验收证据、Git 标签 |
| 核对题目与作答 | [判分与业务规则](design/判分与业务规则.md)、[数据模型](design/数据模型.md)、[接口](design/API.md) | [后端](../quizzy-server/src/main/)、Flyway 迁移和 springdoc |
| 维护题库 | [导入导出](design/导入导出.md)、[题库技能](../.agents/skills/md-to-question-bank/SKILL.md) | [题库](../question-bank/)及后端导入实现 |
| 修改界面 | [PC 前端](design/前端.md)、[移动端](design/移动端.md)、[设计快照](../DESIGN.md)、[设计工具](design/设计skill清单.md) | [PC 样式变量](../quizzy-web/src/styles/tokens.css)、[移动端实现](../quizzy-mobile/src/) |
| 构建 Android 客户端 | [Android 壳](../android-shell/README.md) | 壳工程及移动端 H5 产物 |
| 验证改动 | [测试命令和盲区](testing/README.md)、[测试分层](testing/系统说明.md)、[端到端测试](../e2e/README.md)、[手动触发探索测试](testing/agent-exploration.md) | [CI](../.github/workflows/ci.yml)、[审阅检查表](ai-workflow/templates/review.md) |
| 发布、排障和恢复 | [部署](operations/deployment.md)、[排障](operations/runbook.md)、[备份](operations/backup.md)、[内存策略](operations/内存策略.md) | [发布流水线](../.github/workflows/release.yml)、[生产编排](../docker-compose.prod.yml)、[部署配置](../deploy/)、[服务器规则](../.agents/rules/server-ssh.md) |

## 维护与检查

按[文档维护规则](../.agents/rules/docs-with-code.md)同步改动。[协作检查器](../scripts/ai/check-docs.mjs)检查入口、协作文档、规则体积和新增密钥。[链接检查](../scripts/check-doc-links.sh)核对相对链接和脚本路径，[待办检查](../scripts/check-todo-archive.sh)核对登记与归档。[模块检查](../scripts/check-module-tests.sh)只验证测试类是否存在。发布时核对[版本与标签](../scripts/check-version.sh)。

[历史工作台](worklog/README.md)仅供追溯。
