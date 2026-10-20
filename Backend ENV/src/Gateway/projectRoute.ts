import { loadProject } from "@backend/Workspace/loadProject";
import { listProjectTags, loadCurrentSource, loadProjectAtTag, loadSourceDiff } from "@backend/Workspace/projectHistory";
import { compareDemoVersion, listDemoTags } from "@backend/Workspace/demoHistory";

type Result<T> = { status: number; body: T };

function json(result: Result<unknown>) {
  return Response.json(result.body, { status: result.status });
}

export async function serveProject(request: Request) {
  const result = loadProject(new URL(request.url).searchParams.get("name") || "");
  return json(result);
}

export async function serveProjectTags(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const result = listProjectTags(name);
  return json(result);
}

export async function serveProjectCompare(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  if (!tag) {
    return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  }
  const result = loadProjectAtTag(name, tag);
  return json(result);
}

export async function serveProjectSourceDiff(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  const aspect = params.get("aspect") || "";
  if (!tag) return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  if (!aspect) return Response.json({ error: "缺少 aspect 参数" }, { status: 400 });
  const result = loadSourceDiff(name, tag, aspect);
  return json(result);
}

export async function serveProjectSource(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const aspect = params.get("aspect") || "";
  const sourcePath = params.get("path") || "";
  const testName = params.get("testName");
  const testLineValue = params.get("testLine");
  const targetValue = params.get("target") || "main";
  if (!aspect) return Response.json({ error: "缺少 aspect 参数" }, { status: 400 });
  if (!sourcePath) return Response.json({ error: "缺少 path 参数" }, { status: 400 });
  if (targetValue !== "main" && targetValue !== "demo") return Response.json({ error: "target 必须是 main 或 demo" }, { status: 400 });
  const testLine = testLineValue === null ? undefined : Number(testLineValue);
  if (testLineValue !== null && (!Number.isSafeInteger(testLine) || Number(testLine) < 1)) return Response.json({ error: "testLine 必须是正整数" }, { status: 400 });
  const result = loadCurrentSource(name, aspect, sourcePath, { testName: testName ?? undefined, testLine, target: targetValue });
  return json(result);
}

export async function serveDemoTags(request: Request) {
  const name = new URL(request.url).searchParams.get("name") || "";
  const result = listDemoTags(name);
  return json(result);
}

export async function serveDemoCompare(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  if (!tag) return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  return json(compareDemoVersion(name, tag));
}

export { serveProject as GET };
