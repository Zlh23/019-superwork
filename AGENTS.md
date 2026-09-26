# AGENTS.md · My AI Workspace（010）

你连上的就是 **My AI Workspace** 本体（Next.js，默认 `:9664`）。  
旧的 Python 实现已删除——**本仓库就是唯一实现**。

试验/示例项目在上一级目录，例如 `../T004`（通过本站「选择项目」打开）。

---

## 你先读什么

| 顺序 | 文件 | 做什么用 |
| --- | --- | --- |
| 1 | 本文件 | 总入口 |
| 2 | [`README.md`](./README.md) | 怎么跑、品字布局 |
| 3 | [`需求.md`](./需求.md) | 产品规则（图、面板、测试分层） |
| 4 | [`docs/diagram-contract.md`](./docs/diagram-contract.md) | 序列图契约 |
| 5 | 试验源 **`../T004/instruction/`** | **怎么写** Project / ENV / Bridge / Types / tests |

改「写法规则」→ 改 `T004/instruction/`，必要时同步 `需求.md`。  
改「工作台行为」→ 改本仓库 `src/`。

---

## 怎么跑

```bash
cd /home/zlh/projects/010-my-ai-workspace   # 本仓库
npm install
npm run dev          # http://127.0.0.1:9664
npm test
```

打开：`http://127.0.0.1:9664/?project=T004`

---

## 项目文档长什么样（试验源 T004）

```text
T004/
  docs/
    __Project.md
    _<ENV>.md              ← 只有 controlled-flow
    _<ENV>/types.md
    _<Bridge>.md
    test/                  ← 与 ENV/Project 同名镜像用例
  instruction/             ← 怎么写（给 agent）
  backend/ / web/          ← 可选真实实现
```

要点（细节以 `instruction/` 为准）：

- `#` 说明 · `$` 伪代码（优先赋值）· `$ 若/否则` 分支  
- Domain `# 字段：` + `- name: {{Type}} — 含义`  
- `{{Type}}` 在对应 ENV 的 `types.md` 有定义；前端悬停看表  
- 用例在 `docs/test/`：`[ ] 入 → 出`（测产品，不测文档）

---

## 代码地图

| 区 | 路径 |
| --- | --- |
| 出图 L2–L3 | `src/lib/flow/` |
| 出图 L4 | `src/lib/diagram/` |
| 文档加载/校验 | `src/lib/docs/` |
| 品字 UI | `src/components/` |
| API | `src/app/api/` |

可选对照（尚未复刻）：[`010已有能力与复刻需求.md`](./010已有能力与复刻需求.md)（MCP / GoMe 等）。

---

## 硬规则

1. **不要**再启旧 Python workspace，也不要假设 MCP 已接在本进程。  
2. **不要**把测试写回成「测文档/测图」。  
3. 试验项目放在 `projects/` 同级目录；本仓库名 `010-my-ai-workspace` 不会出现在项目下拉里。  
4. 用户没要求就不要随意 `git push --force`；本仓库已接 GitHub `Zlh23/010-my-ai-workspace`。
