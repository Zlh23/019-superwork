# Domain Floating

## 简介

Floating（浮层）是工作台的本机问答 UI：**屏幕正中浮动层**（实现组件 `ItemBar`），不是顶栏、不是 Layout 分栏的一部分。
它轮询 PresentStore，显示当前问题，并提交预设或自定义答案。原名 PresentBar，已按产品语义更名。

## to do

组件持有 PresentView、loading、error、customText 与轮询失败次数。卸载后必须停止调度。

## 历史

（暂无）

## 边界

负责轮询节奏和人机浮层表面；不拥有会话真相，不持久化回答，不改 Layout 的 ViewState，不参与流程图绘制。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

### 目标与不变量

- 任意时刻最多一个轮询请求在途，组件卸载后没有定时器或状态写入。
- PresentView 是服务端事实；PresentQuestion 只是面向 Human 的显示投影。
- 预设答案与自定义答案最终都形成同一种 PresentAnswer。
- 无 session 时不挂载浮层。

### 内部模型

本地状态包含最近 PresentView、请求状态、错误、自定义文本、失败次数和下一次 timer。

### 执行管线

挂载或 focus 时立即读取；根据状态计算下一次延迟；pending 时投影当前问题到正中浮层；Human 回答后提交并以返回的 PresentView 替换本地状态，再继续调度。

### 策略与约束

pending 固定 800ms；idle/done/error 按 5、10、20、30 秒退避并封顶。自定义答案始终位于预设选项之后。

### Interface 落地

`runPresent()` 注册与释放持续控制器；`pollPresent()` 和 `answerPresent()` 分别由检查事件和 Human 提交事件独立触发，运行期属于 Update。显示与退避步骤在各自体内表达，不另立自 Call。
