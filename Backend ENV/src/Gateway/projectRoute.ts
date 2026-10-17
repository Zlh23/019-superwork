import { loadProject } from "@backend/Workspace/loadProject";
import { listProjectTags, loadProjectAtTag } from "@backend/Workspace/projectHistory";

export async function serveProject(request: Request) {
  const result = loadProject(new URL(request.url).searchParams.get("name") || "");
  return Response.json(result.body, { status: result.status });
}

export async function serveProjectTags(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const result = listProjectTags(name);
  return Response.json(result.body, { status: result.status });
}

export async function serveProjectCompare(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  if (!tag) {
    return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  }
  const result = loadProjectAtTag(name, tag);
  return Response.json(result.body, { status: result.status });
}

export { serveProject as GET };
