# 测试

本目录分三份文件，**别混着写**：

| 想看什么 | 去哪 |
|----------|------|
| 现在有哪些测试、怎么跑、盲区在哪、新测试放哪 | **本文件** —— 现状与索引 |
| 为什么这么分层、每层保证什么、加功能时怎么同步 | [系统说明](./系统说明.md) —— 设计意图 |
| 让 AI 当真实用户做探索测试的任务书 | [agent-exploration.md](./agent-exploration.md) |

**为什么分两份**：能从代码与 CI 查到的事实**只写一次**（本文件），理由**只写一次**（系统说明）。同一件事写两遍必然漂——那是 [ADR 0006](../adr/0006-bare-array-import-contract.md) 的教训；测试系统本身的取舍见 [ADR 0020](../adr/0020-layered-test-system.md)。

## 一句话现状

**三层都在了：单元、接口与服务集成、端到端。**

三层之外，CI 上还有一条**依赖安全扫描**（只卡 PR 新引入的 high 及以上）。它**不是第四层**——
三层验的是自有逻辑，它验的是「引入的第三方包有没有已知漏洞」；两者互补、不重叠。
设计与边界见 [系统说明](./系统说明.md) 里「三层之外还有一条门禁」那一节。

端到端跑在 **CI 的一次性环境**里（MySQL + 后端进程 + 前端 preview，跑完随 runner 销毁），工程在 [e2e/](../../e2e/README.md)。

接口与服务集成层用**真 Spring 上下文 + 真 MySQL**（Testcontainers），基类在 `quizzy-server/src/test/java/com/quizzy/support/ApiTestBase.java`。**每个带 Controller 的模块都配了测试**——这条有机械守卫盯着（[../scripts/check-module-tests.sh](../../scripts/check-module-tests.sh)，CI 上跑）。设计见 [系统说明](./系统说明.md) 与 [ADR 0020](../adr/0020-layered-test-system.md)。

两个前端工程（PC 与移动端）仍然**没有单测、没有 lint**——端到端的依赖被隔离在独立工程里，前端工程的依赖树一个字都没动。

具体有哪些测试类，看目录本身（数量会变，文档不写数字）。

- [../../quizzy-server/src/test/java/com/quizzy/module/quiz/service/ScoreStrategyTest.java](../../quizzy-server/src/test/java/com/quizzy/module/quiz/service/ScoreStrategyTest.java) — 判分策略
- [../../quizzy-server/src/test/java/com/quizzy/module/question/service/QuestionImportServiceTest.java](../../quizzy-server/src/test/java/com/quizzy/module/question/service/QuestionImportServiceTest.java) — 导入校验

## 单元层的边界（刻意的选择）

⚠️ 下面两条说的是**单元层**（`*Test`），不是整个测试系统——三层各有各的边界。

- **只测判分与导入校验**：这两处的错误是静默的——多选题答案集合、判断题对错写错了不会报错，只会一直错下去。
- **全部是纯 JUnit 5**，不拉 Spring 上下文、不触发 Flyway、**不需要数据库**。
  这条约束是有意为之：它让 CI 上跑 `mvn test` 不需要起任何服务（见 [.github/workflows/ci.yml](../../.github/workflows/ci.yml) 的注释）。
  ⚠️ 加测试时**不要破坏这条约束**，否则 CI 会开始需要一个数据库。

## 本地怎么跑

后端分两档命令，**这一条是要守住的约束**：

- `mvn -B -ntp test` —— 与 CI 同一条命令，只跑纯单元测试，**不需要 Docker**；
- `mvn -B -ntp verify` —— 多跑接口与集成层，**需要 Docker**（Testcontainers 自己起 MySQL）。

两者的分界靠**文件名**（`*Test` 归 surefire、`*IT` 归 failsafe），具体配置以 `quizzy-server/pom.xml` 为准——本文件不复制。

前端：`quizzy-web` 与 `quizzy-mobile` 各自可用 `npm run typecheck` 与构建脚本（移动端是 `build:h5`）——**以各自 `package.json` 的 `scripts` 为准**，本文件不复制。

端到端：见 [e2e/README.md](../../e2e/README.md)——它需要先起全栈（MySQL → 后端 → 前端），怎么起看 [根 README](../../README.md) 与 `pom.xml`。

### 生产数据库账号回归

在仓库根目录执行 `bash scripts/test-app-db.sh`。需要 Docker Compose、Python 3 和可用的 MySQL 8、Python 3.12 镜像。脚本渲染示例配置，在无外网临时容器内验证首次授权、错密、重复创建、同名来源、额外角色、复制权限、跨库隔离、管理员备份与部署回退。部署使用模拟 Docker 命令，不切换真实服务。

`mvn verify` 使用[测试授权清单](../../quizzy-server/src/test/resources/quizzy-service.sql)运行 Flyway 和接口测试。变更授权时同步核对[账号脚本](../../scripts/server-app-db.sh)与测试清单。

备份回归在宽松权限掩码下检查临时和最终文件模式，模拟导出为空、截断、失败，并在断网 MySQL 中恢复测试行。仅使用测试数据。

## 协作工具验证

日常入口见[本地验证与普通 PR](../ai-workflow/handbook/local-pr.md)。[发布测试](../../scripts/ai/release.test.mjs)用本地裸仓库和模拟响应验证中断恢复、标签、工作流及上线证据，不连接生产。

在仓库根目录使用 Node.js 22 和 Bash。新文件先纳入 Git。以下示例以更新后的 `origin/master` 为目标，其他基线按实际 PR 替换。

```bash
node --test scripts/ai/check-docs.test.mjs scripts/ai/workflow.test.mjs scripts/ai/release.test.mjs
node scripts/ai/check-docs.mjs --diff-base "$(git rev-parse origin/master)"
bash scripts/check-doc-links.sh
bash scripts/check-todo-archive.sh
bash scripts/check-module-tests.sh
```

增量检查不涵盖未变更的历史内容。检查范围和暂存区用法见[协作手册](../ai-workflow/README.md#入口与规则的检查范围)。

## CI 怎么跑

各 job 的定义就是清单，看 [.github/workflows/ci.yml](../../.github/workflows/ci.yml) 本身，**本文件不复述**（改了会立刻过期）。

只有一条要单独强调：**`vite build`（以及移动端的 `uni build`）走 esbuild 只剥离类型、不做检查，所以类型错误只会被 `typecheck` 这一步挡住。** 别以为「构建过了就是好的」。

移动端那条还多一步 `diff` 守卫：`quizzy-mobile/src/types/index.ts` 必须与 `quizzy-web/src/types/index.ts` **逐字一致**——移动端不引共享包（[ADR 0019](../adr/0019-mobile-clients-with-uniapp.md)），类型是逐份复制的镜像，这条断言把「两份必须一致」从约定变成可验证事实。

另外两个镜像 job 是**冒烟**：只在干净 Linux 上验证镜像能从零构建出来，不推任何 registry。它的价值在于 ADR 0009 / 0010 记的那类坑（构建镜像平台、宿主机 `node_modules` 污染容器）**只有在这种环境才会暴露**，本机因缓存命中永远发现不了。

## 已知盲区

只描述，不成清单——要转化为行动去 [todo/](../todo/)。

- 接口层覆盖的是**契约与数据边界**，不是全部业务分支——穷尽分支仍是单元层的活；
- 前端无单测、无 lint（暂缓，理由见 [系统说明](./系统说明.md)）；
- **排版的审美与层级零自动化**——不做视觉回归，也只有人眼能判断「协调 / 主次」；
  ✅ **几何事实**（溢出、越界、裁切）**已由端到端的断言覆盖**，但只覆盖断言到的页面与视口（1280 / 768）；
- 历史作答不做题目快照（题目被改后，历史记录里显示的解析会跟着变）；
- 现有单元测试不覆盖 Web 层与数据库交互；
- **三层都不验「第三方依赖有没有已知漏洞」**——那是依赖扫描那条门禁的活，
  且它**只卡 PR 增量**：⚠️ **存量漏洞不挡 CI**（base 与 head 一样，进不了 diff）。
  所以「CI 绿」**不等于**「依赖是干净的」，存量见
  [todo](../todo/2026-10-04-TODO-依赖存量漏洞清理.md)；
- 依赖扫描**不区分运行时与构建期依赖**——`vite` / `postcss` 这类构建期包的告警
  与 `jjwt` 那类运行时包的告警在它眼里是同一档，暴露面要自己判断。

## 加新测试放哪

三层各有落点，**别混放**：

- **单元测试**：`quizzy-server/src/test/java/com/quizzy/module/<模块>/service/`，类名以 `Test` 结尾
- **接口与服务集成测试**：同一棵 `src/test` 树，**类名以 `IT` 结尾**——靠这个名字与单元测试分开，`mvn test` 因此仍只跑单元
- **端到端测试**：独立工程 [e2e/](../../e2e/README.md) 的 `specs/`

路径与命名的**权威定义在 `pom.xml` 与 `e2e/` 自身**，本文件只给形状。

⚠️ 保持「纯 JUnit 测试不引 Spring 上下文」这条约束。某个逻辑确实需要数据库才能测时，**按「改动 → 补哪层」的表**（在 [系统说明](./系统说明.md)）决定进哪一层，别顺手让 `mvn test` 背上起服务的成本——那是一次真正的取舍。
