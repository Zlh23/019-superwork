import { freePortLayoutStatus } from "../../../../ProjectData/freePortLayoutPrecompute";
import { readFreePortLayout } from "../../../../ProjectData/freePortLayoutStore";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const projectKey = url.searchParams.get("name");
  const scope = url.searchParams.get("scope");
  const key = url.searchParams.get("key");
  if (!projectKey || !scope || !key) return Response.json({ error: "必须指定项目目录名、图布局 scope 与输入指纹" }, { status: 400 });
  try {
    const snapshot = await readFreePortLayout(projectKey, scope);
    const matchingSnapshot = snapshot?.key === key ? snapshot : null;
    const status = matchingSnapshot ? { status: "ready", key, updatedAt: new Date().toISOString() } : freePortLayoutStatus(projectKey, scope, key);
    return Response.json({ snapshot: matchingSnapshot, status }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
