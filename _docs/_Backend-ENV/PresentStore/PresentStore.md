# Domain PresentStore

## 简介

PresentStore 是旧单用户问答协议的兼容服务。独立 Present UI 已弃用，当前工作台不轮询或提交答案；现行沟通归 Review。API 暂留给旧调用方，完整去除仍 OPEN。

## 维护状态

1. 当前进程内的问答 session 与回答进度。

2. 等待者列表；新问题替换未完成会话，进程重启后丢失。此能力为旧协议兼容。

## to do

进程内单例 `session` 与 waiter 列表。新问题替换未完成会话并拒绝旧 waiter；进程重启即丢失。

## 历史

（暂无）

## 边界

负责问答校验、进度、等待、超时和清理；不负责画按钮或决定轮询频率。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

### 目标与不变量

- 同一时刻只有一个当前 session；题目只按既定顺序推进一次。
- 回答必须绑定当前 `sessionId + questionId`，过期回答不能修改状态。
- Store 拥有会话真相；浏览器经 App Bridge 的 `/api/present` 读写，Agent 经 Gateway 的 `present` 工具阻塞等待。

### 内部模型

session 包含状态、问题列表、当前索引、已记录回答、结果文本和 waiter 集合。waiter 只属于创建它的 session，并在完成、替换或超时时释放。

### 执行管线

创建会话时替换旧会话并结束旧 waiter；读取时投影当前状态；回答时先校验身份和选项，再记录、推进并在末题完成时统一释放等待者。

### 策略与约束

预设答案按 choiceId 校验，自定义答案必须非空。进程重启后允许状态丢失，但不能留下悬挂 Promise；所有失败返回结构化错误。

### Interface 落地

`readPresent()` 是无副作用快照读取；`answerPresent()` 是唯一推进入口。两者返回同一种 PresentView，避免 UI 自己推算服务端状态。
