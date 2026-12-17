import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));
try {
  if (process.argv.length !== 2) throw new Error("发布使用当前 Plan 的 Tag，无需传入版本参数");
  const port = Number(process.env.BACKEND_PORT || "9666");
  const response = await fetch(`http://127.0.0.1:${port}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
      name: "publish_project_release",
      arguments: { projectKey: path.basename(projectRoot) },
    } }),
  });
  const body = await response.text();
  const message = body.split("\n").find(line => line.startsWith("data: "));
  const rpc = JSON.parse(message ? message.slice(6) : body);
  const result = JSON.parse(rpc.result?.content?.[0]?.text ?? "{}");
  if (!response.ok || rpc.result?.isError || !result.nextTag) {
    throw new Error(result.error || rpc.error?.message || "未收到发布回执");
  }
  console.log(`已发布 ${result.tag}（${result.commit.slice(0, 12)}）。本地候选版本为 ${result.nextTag}，清理 ${result.removedMilestones} 个已归档里程碑及 ${result.removedTasks} 个任务。`);
} catch (error) {
  console.error(`发布命令失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
