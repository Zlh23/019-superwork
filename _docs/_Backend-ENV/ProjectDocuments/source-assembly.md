# 文档源装配

实现文件：`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`

`loadProjectSource.cjs` 把分散的 Project、Bridge、Environment 与 Domain 声明装配成唯一编译输入；装配只合并已有事实，不猜测缺失语义。

## 文件发现

Project 的 `declare environment` 决定 Environment 文档；优先读取嵌套的 `_X-ENV/_X-ENV.md`，并兼容旧平铺文件。每个 Environment 目录下的 `Domain/Domain.md` 提供对应公开 Interface 的受控流程体。

## 合并规则

- Project 中的 Environment 声明块只用于定位，最终 source 不重复保留这些壳。
- Domain 文件只能给已声明 Interface 填入 body；不能暗中增加新的公开 Interface。
- Bridge、Environment 和 Project stage 按固定顺序拼接。
- 缺文件或缺 controlled-flow 围栏立即报错，不用空块继续编译。

## 伪代码

```pseudo
读取 __Project.md 中的 Environment 与 Bridge 引用
对每个 Environment 读取声明面
读取其 Domain/Domain.md 中的 Interface body
把 body 注入同名 Domain.Interface
按 Bridge → Environment → Project stage 生成唯一 source
```

## Pending 过渡设计

Pending 文件不注入其 controlled-flow 或 pseudo；loadProjectSource 收集局部 Pending 声明并向编译器传递元数据。Pending Environment 保留声明壳，Pending Domain 保留名称，未确定执行体不被补造。
