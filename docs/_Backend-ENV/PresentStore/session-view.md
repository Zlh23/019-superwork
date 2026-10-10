# 会话读取投影

实现 Interface：`readPresent()`

实现文件：`Backend ENV/src/PresentStore/presentRoute.ts`

## 简要描述

进程内 PresentSession 被投影成稳定的 PresentView。读取没有副作用，浏览器无需自行推算当前题或完成状态。

## 投影规则

无会话返回空 session/current/progress。pending 会话返回当前索引对应的问题；done 会话不再返回 current，但保留全部回复与可阅读的 resultText。进度上限不得超过问题总数。

## 伪代码

```pseudo
readPresent()
  $ 读取当前 session；无会话时返回空 PresentView : presentRoute.ts
  $ pending 时返回当前题与进度；done 时 current 为空并保留 resultText : presentRoute.ts
  App.out PresentView : presentRoute.ts
```
