import { loadProject } from "@backend/Workspace/loadProject";
import { listProjectTags, loadProjectAtTag, loadSourceDiff } from "@backend/Workspace/projectHistory";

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

export { serveProject as GET };
