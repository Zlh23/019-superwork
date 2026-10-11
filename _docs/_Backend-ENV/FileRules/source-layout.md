# 源码布局与唯一认领

每个运行时源码具有唯一 Environment 和 Domain 归属，测试与生成产物分别保存。

项目正式文档根目录统一命名为 `_docs/`。项目内所有自有目录名不得为裸 `docs`；需要按功能分组的文档测试目录也使用 `_docs/`。外部项目的目录名由其自身声明与迁移契约决定，不改写外部项目数据。

## 目标边界

- Backend 不引用 UI 组件、浏览器状态或 SVG 实现。
- UI 不导入 Backend 源码；Next API 路由只能通过 HTTP/JSON 代理到独立 Backend 服务。
- Next 页面/API 路由属于 UI ENV 的装配层；Backend 处理器不依赖 Next.js、React 或 UI 工程。
- 跨 Environment 的数据结构由 Bridge 的 HTTP/JSON 契约声明；UI 保留自己的 wire DTO 类型，不导入 Backend 类型模块。
- 每个可运行 Environment 独立维护 `package.json`、lockfile 和 `node_modules`；禁止根依赖、npm workspaces、依赖提升或跨 Environment 共享安装目录。仓库根目录不维护 `package.json`、lockfile、`scripts/` 或根级 `src/`，分别在对应 Environment 执行其命令。
- `src/` 只放运行时实现，禁止 `*.test.*`、`*.spec.*`。
- 每个 Environment 的测试统一放在自己的 `test/`；测试可以引用 `src/`，但不参与源码归属认领。
- 每个运行时源码必须且只能由所属 Environment 内的一份内部设计认领；Domain 主文件永远不得认领源码，公共装配面也不例外，Domain 内部源码由本 Domain 的设计认领；跨 Environment 认领、重复认领和无归属源码都是硬错误。

## Domain 目录契约

Environment 的 `src/` 下只能存在已声明 Domain 的同名目录与 `shared/`，不能有根部源码或其他一级目录。

- 每个有运行时实现的 Domain 必须有自己的 `src/<Domain>/`；内部设计只可认领该目录或本 Environment 的 `src/shared/`。
- shared 仅存放真实跨 Domain 复用的实现，不是杂物目录；每个共享文件仍必须由一份明确内部设计唯一认领，不得重复认领。
- 跨 Domain 引用公开能力是合法依赖；源码认领不同于 import。不得把依赖方的源码认领到自己的设计。
- 纯规则或 Agent Skill Domain 不为凑目录制造运行时代码。
- Next 使用工程根 `UI ENV/app/` 作为框架路由清单，只允许 import 和直接 re-export、静态路由配置及框架资源。页面实现与全局样式位于 `src/Layout/framework/`，API 处理器位于 Backend 所属 Domain。框架清单不参与 Domain 源码认领，检查器独立拒绝其中的函数、类与业务逻辑；src/app 不再有例外。
- 检测器拒绝根部源码、未知一级目录、跨 Domain/Environment 认领、主文件认领、重复认领及未认领源码，shared 不豁免唯一归属。

## Git 保存边界



版本库保存源码、正式文档、测试、配置与验证证据；任意工程目录的 `.next/` 构建缓存由根 `.gitignore` 排除。

## 唯一索引

认领路径与 glob 展开为真实源码路径后判重；精确路径重叠、glob 与精确路径重叠、两个 glob 重叠均拒绝。检测器同时拒绝没有 owner 的运行时源码。一个 owner 可以认领多个文件，源码只能有一个 owner。
