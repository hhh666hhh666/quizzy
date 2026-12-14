# 架构决策索引

按编号追溯原始取舍。标题描述决策当时的内容，现行结论需结合修订和[产品范围](../requirements/scope.md)。评审中的方案见 [RFC](../rfc/README.md)，后续工作见[待办](../todo/README.md)。

| 编号 | 原始决策 | 修订与关联 |
|---|---|---|
| [0001](0001-practice-not-exam-semantics.md) | 练习语义优先于考试语义 | — |
| [0002](0002-answer-progress-in-mysql.md) | 逐题即时判分，作答进度直接落 MySQL | — |
| [0003](0003-public-questions-by-empty-owner.md) | 用「归属为空」表示公开题 | — |
| [0004](0004-multi-choice-all-or-nothing.md) | 多选题必须全对才得分 | — |
| [0005](0005-import-skips-bad-rows.md) | 批量导入跳过错误行，其余照常入库 | — |
| [0006](0006-bare-array-import-contract.md) | JSON 导入契约取裸数组 | 元信息改走查询参数，载荷保留裸数组 |
| [0007](0007-dev-prod-compose-with-bind-mount.md) | dev / prod 两套 compose，MySQL 数据绑定挂载到宿主机 | 部署环境变更见 [0016](0016-cloud-deploy-with-release-pipeline.md) |
| [0008](0008-correct-answer-on-question.md) | 正确答案存在题目上，而不是给选项打标记 | — |
| [0009](0009-glibc-build-image-and-dockerignore.md) | 构建镜像必须基于 glibc，且构建上下文必须排除宿主机 node_modules | 构建上下文排除宿主依赖 |
| [0010](0010-china-mirrors-for-build-deps.md) | 构建期依赖走国内镜像源 | 国内源为默认值，可用构建参数覆盖 |
| [0011](0011-env-file-with-local-defaults.md) | 密码与密钥抽到 .env，application.yml 保留本机默认值 | 签名限制见修订 1，部署配置使用环境变量 |
| [0012](0012-healthcheck-probes-api-docs.md) | 后端健康检查探 /v3/api-docs，不引 actuator | Web 等待后端健康 |
| [0013](0013-github-actions-gate-no-auto-deploy.md) | CI 只做门禁，不做部署 | 部署部分由 [0016](0016-cloud-deploy-with-release-pipeline.md) 取代 |
| [0014](0014-ai-discipline-in-repo.md) | 把「AI 协作纪律」写进仓库，并用 CI 兜底 | 规则与体积预算按 [0035](0035-ai-collaboration.md) |
| [0015](0015-version-number-governance.md) | 版本号以 `git tag` 为准，且只经构建参数注入 | 修订 2 纳入移动端，按标签核对后端和两端前端 |
| [0016](0016-cloud-deploy-with-release-pipeline.md) | 部署目标改为阿里云 ECS，CI 从门禁升级为构建与自动部署 | 取代 [0013](0013-github-actions-gate-no-auto-deploy.md) 的部署决定。版本标签触发 ACR 发布，宿主 nginx 接入、证书维护和数据库回环绑定见修订。环境以[部署手册](../operations/deployment.md)为准。另见[镜像分发](../todo/archive/2026-09-20-TODO-镜像分发.md)。生产后端账号隔离见 [0036](0036-application-database-account.md) |
| [0017](0017-public-signup-service.md) | quizzy 从个人工具变成对公网开放的注册制服务 | 注册验证与限流见原文 |
| [0018](0018-session-worklog-as-doc-class.md) | AI 会话的过程记录单独建一类文档 | 由 [0035](0035-ai-collaboration.md) 取代，历史记录保留 |
| [0019](0019-mobile-clients-with-uniapp.md) | 移动端与微信小程序用 uni-app 单工程，PC 端不动 | 建设功能留在 PC，账户自助见补充 |
| [0020](0020-layered-test-system.md) | 测试系统分三层：单元 / 接口与服务集成 / 端到端 | 含排版断言和集成测试命名约定 |
| [0021](0021-test-sync-discipline.md) | 新功能与它的测试同 PR 落地，并用一条机械守卫兜底 | 模块检查已启用，存在测试类不代表断言充分 |
| [0022](0022-answer-is-final.md) | 一题一答：已作答的题只能回看，不能再改 | — |
| [0023](0023-release-cadence-by-risk.md) | 发版频率跟着风险走，不跟着开发速度走 | 按迁移风险划分发版频率 |
| [0024](0024-drop-decisions-doc-class.md) | 取消 docs/decisions 这一文档类别 | 被否方案留在原 ADR，交接方式见 [0035](0035-ai-collaboration.md) |
| [0025](0025-archive-resolved-todos.md) | 已结案的待办移入 `docs/todo/archive/` | 主表只留跟进事项 |
| [0026](0026-question-set-reuses-paper.md) | 「题集」需求复用试卷，不新增题目集合实体 | — |
| [0027](0027-token-version-invalidates-all-devices.md) | 改密码即全场下线：用 token_version 作废所有旧 token | — |
| [0028](0028-avatar-stored-in-database.md) | 头像存进数据库，默认头像由前端生成 | — |
| [0029](0029-account-deletion-hard-delete.md) | 注销账号 = 硬删，且不留悬挂引用 | — |
| [0030](0030-favorites-as-named-folders.md) | 收藏用「多个具名收藏夹」表达，且「收藏」等于「在至少一个夹里」 | 收藏夹简介与可见性见 [0032](0032-glass-overlays-and-folder-intro.md) |
| [0031](0031-pc-frontend-rebuild-shadcn-vue.md) | PC 前端重建：换用 shadcn-vue + Tailwind，并按需引入设计 skill | 浮层材质按 [0032](0032-glass-overlays-and-folder-intro.md) |
| [0032](0032-glass-overlays-and-folder-intro.md) | 浮层材质口径放开（玻璃可选、答题页禁用），收藏夹补齐「简介 / 是否公开」 | 补充 [0030](0030-favorites-as-named-folders.md) 和 [0031](0031-pc-frontend-rebuild-shadcn-vue.md)，作答中禁用玻璃材质 |
| [0033](0033-mobile-visual-unification.md) | 移动端视觉统一到 PC 色板，关键交互件自绘 | 答题页方案见修订 1 |
| [0034](0034-answer-motion.md) | 移动端答题页的答对反馈动效 | 仅刚提交时触发，动效细节见修订 1 |
| [0035](0035-ai-collaboration.md) | 三端共用协作规则，停止新建会话工作台 | 更新 [0014](0014-ai-discipline-in-repo.md)、[0024](0024-drop-decisions-doc-class.md)，取代 [0018](0018-session-worklog-as-doc-class.md) |
| [0036](0036-application-database-account.md) | 生产应用与 Flyway 使用库级专用账号 | 补充 [0016](0016-cloud-deploy-with-release-pipeline.md) 的部署和回退约束 |

## 格式

照 [0006](./0006-bare-array-import-contract.md) 抄，结构固定：

```md
# <一句话标题，中文>

Status: accepted

<两三句：定了什么、为什么需要它>

## Considered Options

- **<被否的方案>**：<为什么否掉>
- **<选定的方案>**（选定）

## Consequences

- <拍定之后的副作用与代价>
```

⚠️ **`Considered Options` 是「被否选项」唯一的存档处**——2026-10-06 起没有第二个地方记它（见 [ADR 0024](./0024-drop-decisions-doc-class.md)）。

## 收录标准

按三条筛，**三条都中才算**（判据回捞自已删除的决策日志 D5）：

| 标准 | 意思 |
|------|------|
| **难反转** | 改回来要动多处、或牵涉数据迁移 |
| **不看上下文会意外** | 只读代码会得出相反结论（如「`application.yml` 里的本机默认值**别删**」） |
| **有真实取舍** | 存在被否掉的、说得通的替代方案 |

**理由**：ADR 的价值密度在于「少而重」。把「换个 UI 组件库」这类改几个 import 就完事的事写成 ADR，只会稀释真正重要那几条。

## 编号与修改

- 编号**递增**，文件名 `NNNN-<kebab-case 标题>.md`。
- **只追加不改。** 要推翻一条决策 → **新增一条**，并在新卡里标注取代了谁（先例：[ADR 0016](./0016-cloud-deploy-with-release-pipeline.md) 取代 [ADR 0013](./0013-github-actions-gate-no-auto-deploy.md)）。
- 需要补充或更正原卡时**追加一节**，或加一条 `> ⚠️ **后续（YYYY-MM-DD）**：…`，**不动原文**。
- **本文刻意不写条数**：每加一条 ADR 就要回头改的数字是派生事实（[ADR 0006](./0006-bare-array-import-contract.md)）。
