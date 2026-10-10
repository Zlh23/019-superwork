# Environment 源码布局

项目源码以 Environment 为一级目录组织，不再把 Backend 与 UI 的实现共同放在根 `src/` 中。

```text
Backend ENV/
  src/
    *.ts      Environment 公共入口、公共类型与集合出口
    Catalog/  Catalog Domain 私有实现
    Compiler/ Compiler Domain 私有实现
    PresentStore/ PresentStore Domain 私有实现
    AnnotationStore/ AnnotationStore Domain 私有实现
    McpServer/ McpServer Domain 私有实现
  test/      Backend 自动化测试；目录结构可镜像 src，但测试不进入 src
UI ENV/
  src/
    *.ts      Environment 公共入口、公共类型与集合出口
    app/      Next.js 强制的公共薄入口；不得承载 Domain 业务实现
    Layout/   Layout Domain 私有实现
    Diagram/  Diagram Domain 私有实现
    Floating/ Floating Domain 私有实现
    Annotation/ Annotation Domain 私有实现
  test/      UI 自动化测试；目录结构可镜像 src，但测试不进入 src
Agent ENV/
  文档       Agent 协作定义；当前无运行时代码
```

## 目标边界

- Backend 不引用 UI 组件、浏览器状态或 SVG 实现。
- UI 浏览器组件不引用 Backend 内部实现；UI 的 Next 服务端薄入口只转交 Backend HTTP 处理器。
- Next 页面/API 路由属于 UI ENV 的装配层；具体处理器与业务能力归 Backend ENV。
- 跨 Environment 的数据结构必须在 Bridge 或公开类型中声明。
- 根目录只保留项目配置、依赖配置和启动装配，不得存在根级 `src/`。
- `src/` 只放运行时实现，禁止 `*.test.*`、`*.spec.*`。
- 每个 Environment 的测试统一放在自己的 `test/`；测试可以引用 `src/`，但不参与源码归属认领。
- 每个运行时源码必须且只能由所属 Environment 内的一份 Domain 主文档或内部设计认领；公共装配面依下述例外认领，Domain 内部源码由本 Domain 的设计认领；跨 Environment 认领、重复认领和无归属源码都是硬错误。

## Domain 目录契约

Environment 的 `src/` 中只有两类源码：

1. **公共源码**：直接位于 `<Environment>/src/` 根部，由所属 Domain 主文件认领；只允许公开入口、公共 Type、集合出口与装配，不承载单个内部设计的私有机制。
2. **内部源码**：位于 `<Environment>/src/<Domain>/` 下。Domain 的内部设计只能认领自己同名目录中的源码，不能认领根部公共源码、其他 Domain 或其他 Environment 的源码。

除 UI 的 `src/app/` 框架薄入口外，`src/` 下不得出现 `lib/`、`components/`、`features/`、`server/`、`http/` 等横向技术一级目录。技术分层只能存在于 Domain 目录内部，例如 `src/Compiler/flow/`、`src/Layout/components/`。

检测器必须拒绝：内部设计认领公共根文件、Domain 与源码首级目录不一致、源码首级目录不是已声明 Domain、跨 Environment 认领、重复认领和无归属源码。`UI ENV/src/app/**` 只能由 Layout Domain 主文件认领，并保持薄入口。

## 当前兼容实现差异

当前尚未完全满足上述目标边界：Backend 的 `Compiler/flow/render.ts` 引用 UI Diagram scene 并使用 DOM/SVG；UI Diagram 与部分组件通过 Backend flow 入口引用投影与内部工具。这条兼容链继续保持现有运行行为，本轮不移动或重写；责任归属和后续拆分见 [问题审计 STRUCT-06](./__Problem-Audit.md)。源码认领与代码引用是不同约束，认领唯一并不证明依赖方向已经符合目标。

## 工程检查配置职责

根 `tsconfig.json` 维护共同严格选项与路径别名；根类型检查只纳入实际 `UI ENV/src`、`Backend ENV/src`、`UI ENV/next-env.d.ts` 与 `UI ENV/.next` 的生成类型。旧根 `.next` 产物不再进入检查，避免已废弃根工程生成的路由类型干扰实际 UI 工程。

`UI ENV/tsconfig.json` 继承根配置的共同选项，只使用自己的源码与构建产物。整理后的配置必须同时通过 `npx tsc --noEmit` 与 `npx tsc -p 'UI ENV/tsconfig.json' --noEmit`；配置不承担业务行为变更。

## Git 保存边界

版本库保存源码、正式文档、测试、配置与验证证据；任意工程目录的 `.next/` 构建缓存由根 `.gitignore` 排除。
