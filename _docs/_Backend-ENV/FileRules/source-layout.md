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
- 项目自有源码树（根 `src/` 与各 Environment `src/`）禁止符号链接：枚举中遇到的任何 symlink（文件、目录、断链）都是硬布局诊断，不遍历、不计数其目标；对 symlink 的精确认领 fail-closed，不跟随目标解析。`node_modules/.bin` 下由安装生成的依赖命令 shim 不属于项目自有链接，不在本规则范围内。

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

`enforceDomainLayout` 是索引的布局检查开关：为真时校验 `src` 一级目录必须是已声明 Domain 或 `shared`。生产调用方（Workspace 准备与文档校验）恒为 `true`；测试可按场景显式传入。symlink 诊断不受该开关影响，始终生效。

## 重构目标与实现迁移

该设计承担：定义并机械落实 Environment/Domain 目录、运行时/测试隔离、符号链接与唯一认领的合法布局。

### 目标契约

依据 主 Agent 的 Domain 设计 确认的 Review/Annotations/ProjectInspector/Layout 既有认领目录，重画合法源码树及跨 Domain 唯一认领。明确 symlink 文件/目录参与枚举与 canonical path 的规则、生产开关；为 glob-glob、无 owner 直接负例补测试。裸 `docs` 规则是否作为机械规则执行，按既定 FileRules 政策落文，不扩展本卡之外的规则系统。

用户已决定不再需要项目自有 symlink 镜像：`Backend ENV/_docs`、`UI ENV/_docs` 与 `Backend ENV/T004` 三个 Git 跟踪链接已删除（`T004` 原为断链，仅移除链接本身）；依赖安装生成的 `node_modules/.bin` 链接保留。原依赖 `UI ENV/_docs` 别名的 UI 测试改为使用规范根 `_docs` 路径。

### 审查基线与实现差距

FileRules 展开精确/glob owner 后 canonicalize 判重；已有直接覆盖精确与 glob 重叠，但未见 glob-glob 和无 owner 负例。源码枚举跳过 symlink、路径校验使用 realpath，设计没有声明该契约；Domain layout 规则由 `enforceDomainLayout` 控制而生产调用为 true。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

基线中“设计没有声明 symlink 契约”已由本节解决：枚举对 symlink 产出硬诊断且不遍历，精确认领 fail-closed；三个项目自有 symlink 已按用户决策删除，不再作为仓库现状。

### 依赖与责任

[source-ownership](source-ownership.md) 与结构 主 Agent 的 Domain 设计 先完成；不删除任何被迁移模块，不单独决定 Domain 名称。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

源码树图、production option 与实际路径行为一致；新旧目录均有明确迁移/移除条件；新增负例准确失败。运行 FileRules 相关测试和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### 交付记录（2026-10-14，F-03）

实际范围：本设计文档补入 symlink 禁止契约、`enforceDomainLayout` 生产开关说明与 symlink 处理规则；`sourceOwnership.cjs` 将根 `src` 与 Environment `src` 下的 symlink（文件/目录/断链）改为硬诊断且不遍历，精确认领对 symlink fail-closed；`validateWorkspaceDocs.test.mjs` 追加 F-03 直接负例（文件 symlink、目录 symlink 不遍历、断链、glob-glob 重叠、已声明 Environment/Domain 内无 owner 运行时文件），保留既有正负覆盖；删除三个 Git 跟踪 symlink（`Backend ENV/_docs`、`UI ENV/_docs`、`Backend ENV/T004`）。删除后须把经这些链接解析文档根的用例改指规范根 `_docs`：实测涉及 13 个测试文件（Backend 10、UI 3），其中含 UI pipeline 测试的 `UI ENV/_docs` 别名条目；这些是删除 symlink 的直接连带改动，未改动其他内部设计语义、公开接口或 wire 行为。

验证：聚焦 FileRules 测试、Backend typecheck、调整后的 UI pipeline 测试、`git diff --check`、git index 零 mode-120000 项目路径、src 树无链接；命令与结果见交付汇报。主 Agent独立复核后才认定完成。

## 计划源码认领与 pending

内部设计允许通过“实现文件”提前认领尚未创建的目标文件；源码认领既表达实际归属，也表达下一步实施边界。未存在文件属于 pending，不代表无 owner、不代表非法设计，也不代表代码已实现或 Agent 正在运行。

计划路径仍须满足所属 Environment/Domain 目录规则，且不能跨域、逃出工程、由 Domain 主文件认领或与其他设计重复认领。路径合法性与文件存在性分开判断；未来实现时必须核对计划路径冲突，不能因为目前无法 realpath 就漏掉重复认领。

现有校验器对尚未创建的认领继续报“实现文件不存在”；当前不修改其 errors/ok 行为。这类诊断是允许保留的实施缺口，不能用空文件、撤销认领或无关 owner 规避。暂时接受的范围仅为明确登记的合法 pending 文件，不包括路径违规、重复/跨域认领、模型不变量或语义错误。

## 待弃用、待删除与待移动

现有文件可以标记“不再想采用/拟弃用”、待删除或待移动；标记表示计划，不执行文件系统操作。文件实际存在时保留原 owner、路径和引用信息；只有变更执行后才同步实际归属。

移动跨 Domain 时，来源设计记录源→目标动作，目标设计可以提前认领尚不存在的新路径。新旧路径各自具有唯一 owner；迁移完成后更新调用/类型/测试、移除旧路径，并在来源记录实际结果。已有目标文件不能被计划标记静默覆盖；有冲突须显式记录 blocked。

待删除与 deprecate 不使仍在用的文件成为无主源码，也不授权删除其消费者或改变公开行为。明确替代、调用者与兼容证据后才能执行；错误或疑点不通过计划状态掩盖。
