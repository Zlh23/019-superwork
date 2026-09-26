# 图契约（冻结）

违反任一条 = bug。改画法先改本文，再改代码与测试。

## 管道

1. **唯一链路**：L2 parse → L3 project → L4（Mermaid 坐标 → FlowScene → SVG）。
2. **折叠只发生在 L3**：数据变简单（stub + hop）；L4 不得靠挤坐标「假装折叠」。
3. **Morph 身份**：结构件用稳定 `data-kind` + id；消息只用 L3 `messageMorphKeys`。禁止按距离 / 长相配对。

## 元素

| 条件 | 必须 |
| --- | --- |
| 可动画单元 | `data-element="1"`、`data-kind`、稳定 `data-morph-base` |
| 属于某 Environment 的内部件 | `data-env`（折叠动画合向该 env 中线） |
| Environment 上下标签 | `env-label-top` / `env-label-bottom`；折叠时**保留**，不压进中线 |
| 折叠后时间线 | 唯一 `env-timeline`（stub） |

## 折叠动画

- 除上下标签外，env 内部件 → **水平压扁进中间 stub 线**（`translate` + `scale(0, 1)`）。
- 上下标签 FLIP 到折叠后位置，文案带 ▸/▾。

## 跨 env 标签

- 单行：`{Port}: {payload}`，例如 `Http: «Snapshot»`。
- Port + 冒号：正体、次要色；载荷：斜体。
- 折叠后**仍显示**载荷（无「折叠藏 payload」开关）。

## Stage / Event

- 同 stage 必须且最多展开一个 event（芯片）。
- Stage 自主 event 不画自环；身份由芯片表达。
- 方法方块只写函数名（无 `()` / 参数 / `→`）。

## 时间轴点亮（停留路径）

- 点亮 = 消息**仍停留在该 Domain** 的竖线段（Domain 实色、与横线同粗），不是半透明激活盒。
- 按 L3 `stage|event` 分因果路径；并行 event 互不串线。
- **树状分叉**：方法体的每一步出边都从方法根点亮（如 onConnect → connect 与 onConnect → send 两边都亮）。
- **断开**：跨 stage；调用方出发↔回程（亮在被调方）；不在 port 上续亮。
- 点亮嵌在生命线组内，与时间轴同一 morph；`data-path-seq` 供悬停光点沿线移动。
- **光点**：悬停 **event 芯片**（如 ClickStart）→ 播本 event，并经 hop Type 串起同 stage 对端路径（如 `Http.In.Connect` / onConnect），按 Y 顺序扫完全程；方法体多出边并行分叉。光点所到之处，对应方法块/消息文字同步发亮。

## 验收锚点（T004）

折叠 Web UI 或 Backend → 主线无内部 Domain 消息；跨 env hop 接到 stub；标签仍含 `«Profile»` / `«Snapshot»` 等。

## 文案、伪代码与结构元数据

- `#` …：给人看的说明（写在 ENV / Domain / 方法上方，可多行；序列图不出）。
- `$` …：**伪代码步骤**（方法体内；序列图不出，接口 Mermaid 要展示）。
- Domain 接口 Mermaid：CF **调用** + `$` **伪代码** + 测试 in/out；跨 Domain 调用展开一层被调方法体。
- Domain 全文写在 CF 内；ENV 的 `docs/` 仅 CF；用例在同名 `docs/test/`。
- **`docs/test/`**：固定结构测试（不出图）——`[ ]`/`[x]` + `输入 → 输出`（全部可自动跑，不分阶段）；前端成功勾选只读。
