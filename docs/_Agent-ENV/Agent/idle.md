<!-- pending -->
# 空闲子状态

Idle 表示 Update 内没有进行规划或构建，Update 的工作台运行期行为仍然存在。

状态不是等待接口；本轮撤回之前补造的 waitForPlan() 和 PlanningRequested 事件。具体进入、退出和转移契约尚待讨论，不写虚构伪代码。
