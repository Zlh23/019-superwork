# Alpha Workspace access rule

Never open, read, parse, or edit `.Alpha_Workspace/project.json` directly. First use the `alpha-workspace-context` Skill, then use the registered Alpha Workspace MCP tools to search, read, or update project documents and ownership records. If the MCP is unavailable, stop project-document operations and report the blocker; do not fall back to the backing JSON. JSON has no comment syntax, so this automatically loaded instruction file is the valid place for this rule.

# Source ownership warning rule

源码或测试认领警告是需要复核并同步认领的提示，不代表操作失败，也不是停止修改的理由。收到用户的代码修改请求后，继续完成获准的修改；随后通过 Alpha Workspace MCP 重新读取受影响文件的认领，复核并更新行段与哈希，直到相关认领警告消除。只有实际的权限、数据安全或工具故障才构成阻塞。
