# 项目路径边界

实现 Interface：`resolveProject() → {{ProjectPath}}`

实现文件：`Backend ENV/src/Catalog/projectPath.ts`

## 简要描述

项目名称必须先经过安全边界才能转换成本地目录；调用者不能直接拼接文件路径。路径边界读取 Domain 统一提供的 projects 根目录，不自行定义第二份 root。HTTP 与 MCP 入口只是调用者，不属于本设计的实现文件。

## 约束

- 名称先去除首尾空白。
- 空名称、`/`、反斜杠和 `..` 一律拒绝。
- 解析后的绝对路径必须仍是 projects 根目录的直接子项。
- 路径解析只证明目录边界；目标是否含 Project 文档由 Compiler 检查。

## 伪代码

```pseudo
resolveProject() → {{ProjectPath}}
  $ 去除项目名首尾空白 : projectPath.ts
  $ 拒绝空值、路径分隔符与 .. : projectPath.ts
  $ 解析绝对路径并确认仍是 projects 根目录的直接子项 : projectPath.ts
  $ 非法时返回空；合法时返回 ProjectPath : projectPath.ts
```
