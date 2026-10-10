# 等待、替换与清理

## 简要描述

MCP 等同步调用等待整包问答完成；新会话、超时和清理必须可靠结束悬挂等待。

## 生命周期

`askPresent` 规范化问题并自动追加自定义选项。若旧 session 仍 pending，新提问先拒绝旧 waiter 再替换 session。`askAndWaitPresent` 为新 session 注册带超时的 waiter；完成、超时、替换或 clear 都必须移除它。

## 不变量

- waiter 必须绑定明确的 sessionId。
- 一个 session 的完成不能释放另一个 session 的 waiter。
- timer 与 waiter 总是成对清理，不保留悬挂 Promise。
- 进程重启可丢失会话，这是本机单用户实现的明确边界。

## 伪代码

```pseudo
规范化问题并创建新 session
若旧会话 pending 则拒绝其全部 waiter
等待调用注册 sessionId、resolve、reject 与 timeout
完成时解析同 session waiter
替换、清理或超时时拒绝并移除 waiter
```
