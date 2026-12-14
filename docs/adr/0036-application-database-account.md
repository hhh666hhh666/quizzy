# 生产后端与共享 MySQL 管理员分离

Status: accepted · 2026-12-14

补充 [ADR 0016](./0016-cloud-deploy-with-release-pipeline.md) 的生产部署约束。生产后端曾直接使用实例管理员凭据，业务进程因此能够访问其他库和恢复日志。后端和 Flyway 只需访问 Quizzy 库。

## Considered Options

- 继续使用共享管理员账号会扩大误操作和凭据泄露的影响。
- 为迁移单独创建账号可进一步收窄运行权限，但还需隔离启动时的迁移进程及凭据。
- 后端和 Flyway 共用本站库级账号，维持现有启动方式。备份由宿主独立执行。

## Consequences

- 账号在 `quizzy` 库有 SELECT、INSERT、UPDATE、DELETE、CREATE、INDEX、ALTER 权限。不能删表、管理账号、读取恢复日志或访问其他业务库。仍能修改本站表和数据，需保护并独立轮换凭据。
- 容器地址会变化，账号使用 `%` 来源。MySQL 保持内部网络和宿主回环限制。部署与回退检查同名账号、授权及运行配置，异常时停止。新迁移若需要其他权限，须先审阅并同步调整测试和部署条件。
- 旧镜像沿用受限编排。[切换步骤](../operations/deployment.md#生产数据库账号切换)不改变共享实例管理员密码。
