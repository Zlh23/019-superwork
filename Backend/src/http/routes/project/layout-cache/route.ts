import { getFreePortLayoutJobStatus } from "../../../../ProjectData/freePortLayoutService";
import { readFreePortLayout } from "../../../../ProjectData/freePortLayoutStore";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const projectKey = url.searchParams.get("name");
  const scope = url.searchParams.get("scope");
  const cacheKey = url.searchParams.get("cacheKey");
  const snapshotKey = url.searchParams.get("snapshotKey");
  if (!projectKey || !scope || !cacheKey || !snapshotKey) return Response.json({ error: "必须指定项目目录名、图布局 scope、缓存身份与图快照指纹" }, { status: 400 });
  try {
    const stored = await readFreePortLayout(projectKey, scope);
    const matchingSnapshot = stored?.cacheKey === cacheKey && stored.snapshot.key === snapshotKey ? stored.snapshot : null;
    const job = getFreePortLayoutJobStatus(projectKey, scope, cacheKey);
    const hasActiveOrTerminalState = job.status === "queued" || job.status === "running" || job.status === "failed" || job.status === "stopped";
    const status = matchingSnapshot
      ? hasActiveOrTerminalState ? { ...job, snapshotAvailable: true } : { status: "ready" as const, key: cacheKey, snapshotAvailable: true }
      : job;
    return Response.json({ snapshot: matchingSnapshot, status: { ...status, ...(matchingSnapshot ? { updatedAt: new Date().toISOString() } : {}) } }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
