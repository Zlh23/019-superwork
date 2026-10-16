# 项目读取

实现 Interface：`listProjects()`、`loadProject()`、`validateProject()`

实现文件：`Backend ENV/src/Workspace/**`

## 读取项目与诊断

读取项目目录、结构文档和源码归属，统一返回 Alpha 1.1 项目快照。文档错误随快照交付，非法项目名和缺失入口使用独立 HTTP 错误状态。

## 项目路径与错误边界

项目名称不允许路径分隔符或上级目录跳转，项目目录符号链接不能越出 projects 根目录。读取失败返回错误，不制造空的图形模型或吞掉文档问题。

## 伪代码

```pseudo
listProjects()
  $ 扫描 projects 下含 _docs/__Project.md 的项目
  $ 按名称排序并返回项目目录

loadProject()
  $ 校验项目名称及文档入口
  $ 读取 Environment、Domain、Aspect、Feature 和接口
  $ 建立源码归属并返回 Alpha 1.1 项目快照及诊断

validateProject()
  $ 读取项目快照
  $ 归一化错误和警告，返回 ok、errors、warnings

```
