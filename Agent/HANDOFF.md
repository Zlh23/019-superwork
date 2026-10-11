# 010-my-ai-workspace 交接入口

当前项目与流程契约见 [`_docs/__Project.md`](../_docs/__Project.md)，运行边界见
[`_docs/__Architecture.md`](../_docs/__Architecture.md)，文档与源码规则见
[`_docs/_Backend-ENV/FileRules/FileRules.md`](../_docs/_Backend-ENV/FileRules/FileRules.md)。

继续工作前读取 [`_docs/__Progress.md`](../_docs/__Progress.md) 和
[`_docs/__Problem-Audit.md`](../_docs/__Problem-Audit.md)。只以这两处的当前记录为准；
本文件不复制状态、旧架构或旧验证结论。

每个项目自有的正式文档根目录为 `_docs/`。修改先更新所属正式设计，再改实现；验证时运行
分别在 Backend ENV 与 UI ENV 执行 `npm test` 和 `npm run typecheck`；UI 构建在 UI ENV 执行 `npm run build`。涉及页面交互的改动还需真实浏览验证。根目录不使用 npm manifest、锁文件或脚本。
