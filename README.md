# My AI Workspace（010）

**唯一实现**：Next.js 工作台，默认 <http://127.0.0.1:9664>。  
旧 Python 站（`:9663`）已废弃。

新 agent 请先读 [`AGENTS.md`](./AGENTS.md)。

试验源项目：**T004**（上一级目录）。规则：[`需求.md`](./需求.md)；图契约：[`docs/diagram-contract.md`](./docs/diagram-contract.md)。写法：`../T004/instruction/`。

---

## 怎么跑

```bash
cd /home/zlh/projects/010-my-ai-workspace
npm install
npm run dev
```

打开 <http://127.0.0.1:9664/?project=T004>。

```bash
npm test
```

---

## 品字布局

| 区 | 内容 |
| --- | --- |
| 左上 | 项目详情（`__Project.md` 围栏外；测试一张表） |
| 左下 | Project Flow 序列图 |
| 右侧 | Environment：概览 + 内嵌 Domain |

描述在 **controlled-flow**（`#` / `$` / 字段）；用例在 **`docs/test/`**（`[x]`/`[ ]`，前端只读）。

---

## 出图管道

```
L1  docs → L2 parse → L3 project(viewState) → L4 Mermaid坐标 → SVG
```

| 层 | 入口 |
| --- | --- |
| L2–L3 | `src/lib/flow/` |
| L4 | `src/lib/diagram/scene/` + `morphSvg.ts` |
| 文档面板 | `src/lib/docs/` + `EnvironmentPanel` / `ProjectOverviewCard` |

---

## 验收

1. T004 品字三栏可见；右栏可切换 Web UI / Game Backend。  
2. View.frame 接口图有菱形分支；Type 可悬停并显示 ENV 名。  
3. `docs/test` 用例出现在测试表。  
4. `npm test` 通过。

## 尚未做

自动全量 test runner、勾选写回、MCP / GoMe、热更新、Module 面板——见 [`010已有能力与复刻需求.md`](./010已有能力与复刻需求.md)。
