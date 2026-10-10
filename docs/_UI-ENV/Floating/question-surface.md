# 问题与结果表面

实现 Interface：`runPresent()`、`pollPresent()`、`answerPresent()`

实现归属：`runPresent()` 的注册与 cleanup 位于此组件；退避算法由 polling-controller.md 维护。

实现文件：`UI ENV/src/Floating/components/ItemBar.tsx`、`UI ENV/src/Floating/floating.css`

## 简要描述

PresentView 被投影为 Human 可操作的**屏幕正中浮层**。组件只展示当前问题或最终结果，不拥有 session 的业务状态。

## 待答状态

浮层显示标题、进度、题干和选项。自定义答案固定为最后一个选项，打开后显示 textarea；空文本不能提交，Ctrl/Cmd+Enter 可确认。busy 时禁用重复操作。

## 完成状态

done 会话显示按顺序格式化的问答结果，并提供“再问一轮”和“关闭”。用户临时关闭完成结果只影响本地可见性，不把服务端 session 改回 pending。

## 伪代码

```pseudo
runPresent()
  $ 建立 timer、focus 回调与请求提交标记；首次检查作为独立 PresentPollRequested 事件发起 : ItemBar.tsx
  $ 注册卸载 cleanup：停止 timer、移除 focus 回调并撤销迟到结果提交权 : ItemBar.tsx

pollPresent()
  $ timer、focus 或首次挂载触发一次检查；已有请求在途则忽略重复触发 : ItemBar.tsx
  App.out PresentPoll : ItemBar.tsx
  await PresentView : ItemBar.tsx
    $ 未卸载才提交视图；pending 显示问题，done 显示结果，无 session 不显示浮层 : ItemBar.tsx
    $ 依据状态安排下一次独立检查；错误保留可重试上下文并退避 : ItemBar.tsx

answerPresent()
  $ Human 点击预设答案或提交非空自定义文本；busy 防止重复提交 : ItemBar.tsx
  App.out PresentAnswer : ItemBar.tsx
  await PresentView : ItemBar.tsx
    $ 成功替换问答视图；失败保留当前问题并显示错误；卸载后忽略结果 : ItemBar.tsx
```
