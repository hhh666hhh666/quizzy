---
type: guide
status: active
updated: 2026-12-15
---

# 发布命令与中断恢复

推送 `v*` 标签会触发[生产部署](../../../.github/workflows/release.yml)，删除标签无法撤销部署。使用受审主线脚本、独立任务工作树和本项目的 GitHub 账号。按[服务器访问规则](../../../.agents/rules/server-ssh.md)核实环境。合并、查询和验证均不授予发布权限。

## 查看发布计划

在[本地验证环境](local-pr.md)基础上准备已登录的 GitHub CLI、curl 和可用的 SSH 别名 `aliyun`。宿主需要 Python 3。首次升级先核对[生产数据库账号切换](../../operations/deployment.md#生产数据库账号切换)。命令不会初始化账号或修改授权。

```bash
git fetch origin master --tags
node scripts/ai/release.mjs --plan
```

[预检](../../../scripts/ai/release-preflight.mjs)按数字比较远端版本，核对主线、未发布内容、迁移、三端与 Android 壳的变更、并发发布、宿主和公网资源。可传 `--version 1.9.1` 检查候选版本。先处理 `issues` 和探测错误。核对实际变更、版本选择、迁移兼容性、旧镜像和恢复条件，保留上次版本与镜像标识。版本建议无法判断迁移的数据风险。

## 发版

以下版本仅为示例。只有取得本次发版授权才可执行写入命令。

```bash
node scripts/ai/release.mjs --version 1.9.1 --apply
```

1. [准备版本](../../../scripts/ai/prepare-release.mjs)同步后端、PC、移动端及两份锁文件，把 `[Unreleased]` 固化为北京时间日期的版本段。npm 在临时目录离线派生锁文件，拒绝其他依赖变化。执行版本门禁及三端完整本地检查。若要分步核对，先用 `node scripts/ai/prepare-release.mjs --version 1.9.1 --apply` 仅准备并暂存，再按下节恢复。
2. [发布入口](../../../scripts/ai/release.mjs)只提交上述六个文件，按完整提交号推送主线。等待主线 CI，只有 PR 专属漏洞增量任务允许按配置跳过。再次核对生产镜像、主线与标签后推送附注标签。
3. [监控](../../../scripts/ai/watch-release.mjs)绑定提交号、事件和分支或标签，检查版本、迁移、ACR 镜像和部署步骤。只重试只读查询。默认每段等待 4800 秒，`--timeout` 可指定秒数，超时不会取消远端任务。

## 断点恢复

```bash
node scripts/ai/release.mjs --resume v1.9.1
node scripts/ai/release.mjs --resume v1.9.1 --apply
```

先运行第一条。无远端标签时，按文件、暂存区、提交和远端主线判断进度。原授权仍有效、版本与差异核对无误时才用第二条继续。远端标签已存在时两条命令都只监控和验收。写入结果不明时先查远端，禁止强推、重打标签、自动重跑部署或自动回滚。回退应用无法恢复数据库，按[部署手册](../../operations/deployment.md#回滚)另行处理。

## 监控和复验

```bash
node scripts/ai/watch-release.mjs --tag v1.9.1 --head <完整提交号>
node scripts/ai/release.mjs --verify v1.9.1
```

[验收](../../../scripts/ai/verify-release.mjs)核对本次部署日志中的专用账号、整套上线和唯一备份记录，按文件名和字节数匹配宿主备份。[只读探测](../../../scripts/ai/release-probe.py)检查专用账号、容器健康、在用镜像、后端接口、备份权限及导出首尾标记，并对比 PC 与 H5 的公网 HTML 和入口脚本摘要。旧流水线缺少证据、备份已经轮换或线上版本变化时需单独核实。

`restoreTested: false` 表示生产备份未实际恢复。[恢复演练与异地备份](../../todo/2026-09-20-TODO-数据库备份.md)单独跟进。保留版本、提交、运行链接、可回退版本和未验证项，按[部署手册](../../operations/deployment.md)补做业务验收。禁止导出生产配置或粘贴原始部署日志。
