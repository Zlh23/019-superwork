# 文档检查执行

实现 Interface：`validateDocumentRules() → {{FileRuleReport}}`、`validateStageInterfaceCoverage() → {{FileRuleWarnings}}`

实现文件：`Backend ENV/src/FileRules/validateDocumentRules.cjs`

FileRules 执行文件规范的机械检查；Workspace 提供完整文档模型并委托 Compiler 执行流程语义检查，最后组合可定位的 error 与 warning；Agent 的设计判断不由检查器代替。Workspace 只从本 Domain `public.cjs` facade 调用明确列出的 FileRules Interface，不导入 `sourceOwnership.cjs` 或规则实现文件。

## 检查输入与归属

[FileRules](../FileRules/FileRules.md)是文件规则唯一来源。[文档格式](../FileRules/document-format.md)定义章节与实现映射，[源码规则](../FileRules/source-layout.md)定义路径与唯一 owner，[语言规则](../FileRules/controlled-flow.md)定义解析语义。

validateDocumentRules 可消费同次编译提供的 workspace/source/ir；独立调用时建立一次源装配和解析，再生成文档模型。各检查共享请求内文件内容，组合语义诊断，不重复构建 CallStructure。sourceOwnership 展开源码认领路径与 glob，按真实路径构建 owner 索引，检测重复、未认领和跨归属路径。

Stage Interface 覆盖是 FileRules 规则，消费 Workspace 已有文档模型与 Compiler 生成的 plain `blocks` 数据，调用输入按 `StageInterfaceCoverageInput` 组装；该接口不触发编译、不依赖 Compiler 模块。

## 覆盖提示与回归

Stage 覆盖扫描当前以 Call 可达性为依据，不把 mount/unmount 自动计入。生命周期语义回归使用 `Backend ENV/test/lib/flow/workspaceLifecycle.test.mjs`，检查编译产物，不以关键词匹配代替语义验证。规则存在与检查覆盖是两个事实。

## UI 可达性

组件认领检查按已声明 Domain 的路径读取，不把 Floating 等历史名称当成允许列表。

## 源码 owner 门禁

Domain 主文件的实现文件声明无条件报错。拒绝的主文件不计入覆盖和分布；公共出口移入所属 Domain；Next 工程根 app 清单独立检查，页面实现由 Layout 内部设计认领。全部运行时源码仍要求唯一 owner。

## Domain 目录约束

src 一级只允许声明的 Domain 或 shared；根部源码拒绝。内部设计只能认领自身目录或本 Environment/shared。UI ENV/app 单独检查：仅允许 import、直接 export 与静态 dynamic/runtime 配置，禁止函数体；可达检查从工程根 app 开始。

规范检查只接收已装载 workspace，缺失输入拒绝，不自行调用 Compiler 或解析流程。完整校验入口归 Workspace。

## 伪代码

```pseudo
validateDocumentRules() → {{FileRuleReport}}
  $ 校验 Domain 名称与文档格式 : validateDocumentRules.cjs
  $ 检查源码归属、目录边界与文档规则 : validateDocumentRules.cjs
  $ 返回 ok、errors 与 warnings : validateDocumentRules.cjs

validateStageInterfaceCoverage() → {{FileRuleWarnings}}
  $ 汇总各 Stage 的已覆盖 Interface : validateDocumentRules.cjs
  $ 返回缺少覆盖的 warning : validateDocumentRules.cjs
```
