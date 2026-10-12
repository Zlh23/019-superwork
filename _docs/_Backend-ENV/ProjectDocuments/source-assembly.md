# 文档源装配

实现 Interface：`readProject() → {{ProjectDocumentModel}}`

实现文件：`Backend ENV/src/ProjectDocuments/readProject.cjs`、`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`、`Backend ENV/src/shared/controlledFlowText.cjs`

`loadProjectSource.cjs` 把分散的 Project、Bridge、Environment 与 Domain 声明装配成唯一编译输入；装配只合并已有事实，不猜测缺失语义。Controlled Flow 围栏和缩进识别由 Backend shared 的纯文本辅助函数提供；ProjectDocuments 和 Compiler 共同消费这个叶子模块，不互相依赖。

## 文件发现

Project 的 `declare environment` 决定 Environment 文档；只读取嵌套的 `_X-ENV/_X-ENV.md`。每个 Environment 目录下的 `Domain/Domain.md` 提供对应公开 Interface 的受控流程体。平铺 Environment 文件不再是输入格式。

## 合并规则

- Project 中的 Environment 声明块只用于定位，最终 source 不重复保留这些壳。
- Environment 的 Domain、Event 和 Interface 声明必须来自受控流程；Domain 目录中的内部设计只为已声明 Interface 提供实现体。
- Domain 文件只能给已声明 Interface 填入 body；不能暗中增加新的公开 Interface。
- Bridge、Environment 和 Project stage 按固定顺序拼接。
- 缺文件或缺 controlled-flow 围栏立即报错，不用空块继续编译。

## 伪代码

```pseudo
readProject() → {{ProjectDocumentModel}}
  $ 读取 __Project.md 中的 Environment 与 Bridge 引用，装配唯一 source : loadProjectSource.cjs
  $ 读取并投影 Project、Environment、Domain、Type、测试与内部设计模型 : readProject.cjs
  $ 将 source 与文档模型组合为 ProjectDocumentModel : readProject.cjs
```

## Pending 过渡设计

Pending 文件不注入其 controlled-flow 或 pseudo。ProjectDocuments 是 Markdown Pending 语法的唯一识别者：`loadProjectSource()` 收集局部 Pending 声明，并将其编码成 `pending-design` 编译标记。Compiler 只解析此标记，不读取 Markdown、不识别 Markdown 围栏，也不依赖 ProjectDocuments。Pending Environment 保留声明壳，Pending Domain 保留名称，未确定执行体不被补造。
