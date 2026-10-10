# Present 轮询控制

实现归属：`pollPresent()` 的退避算法

实现文件：`UI ENV/src/Floating/present/polling.ts`

## 简要描述

浏览器建立长期 Present 控制器。`runPresent()` 的生命周期职责只是注册轮询、focus 触发器与卸载清理；随后发生的读取、Human 回答和服务端回写属于 Update 运行期回调，不是 Start 的同步因果链。

## 调度规则

挂载与窗口 focus 立即检查。pending 会话每 800ms 读取；idle、done 和错误按 5s、10s、20s、30s 指数退避并封顶。任意时刻最多一个请求在途，新即时检查会取消旧 timer。

## 生命周期

卸载时设置 cancelled、清理 timer，并忽略随后返回的请求。提交答案期间锁定操作；成功后以 POST 返回的 PresentView 整体替换本地视图，失败保留当前问题并显示错误。

## 算法边界

`nextPresentPollDelay` 只计算下一次检查的延迟，不注册浏览器资源。实际注册、请求和 cleanup 均位于 [问题与结果表面](./question-surface.md) 的 ItemBar 组件；不得把纯延迟算法描述成控制器入口。
