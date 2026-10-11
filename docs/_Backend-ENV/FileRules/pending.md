# Pending 渐进设计

Pending 是设计完成度，不是运行时状态。Environment、Domain、内部设计、Stage、Control Flow 以及任意文档片段都允许 Pending。它表示尚无足够事实，不能补造调用、接口、数据或转移。

整份文件在开头写 `<!-- pending -->`，后面可以只有 Markdown；不用满足正式 controlled-flow 或伪代码结构。完成设计后移除标记，恢复该层完整检查。缺文件、重复身份、循环包含和源码重复认领仍是错误，Pending 不能掩盖已有源码归属。

局部片段使用 pending 围栏，首行指定对象，后续为 Markdown：

````markdown
```pending stage Idle parent Update
Idle 表示没有进行规划或构建。进入、退出和转移契约尚待讨论。
```

```pending control Plan
这里记录尚未确定的调用关系，不生成调用节点。
```

```pending
任意一段尚未确定的设计说明。
```
````

Pending Stage 仅保留名称、包含关系和说明，不要求入口 Interface，不生成输入、输出或转移。Pending Control Flow 以说明替代该流程图。Pending 文件的 controlled-flow / pseudo 不作为已确定执行语义装配；其他正式流程引用其中未确定能力时仍给出可定位错误，不能伪装调用已闭合。

编译产物携带 pendingDesigns（kind、name、parent、markdown、file）；文档面板和图消费同一状态标记。Pending 内容背景统一斜线并显示 Pending，不依靠颜色单独表达。解除 Pending 后按普通正式设计校验，不能只换背景就标为完成。

## 完成度检查



Pending 文件免于完成度检查（标题、章节、伪代码、实现体），但源码唯一归属仍检查。局部 Pending 不豁免同文件其他正式内容。
