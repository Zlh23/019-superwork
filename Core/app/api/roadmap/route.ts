import { NextResponse } from "next/server";
import { listGitHubLaunchVersions, readGitHubLaunchPlan, readProjectRoadmap, RoadmapError } from "@/ProjectPlanning/planService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function statusFor(error: unknown): number {
  if (!(error instanceof RoadmapError)) return 500;
  switch (error.code) {
    case "VALIDATION_ERROR": return 400;
    case "NOT_FOUND": return 404;
    case "GITHUB_ERROR": return 502;
    case "PATH_ERROR": return 500;
  }
}

export async function GET(request: Request) {
  const projectKey = new URL(request.url).searchParams.get("projectKey") || "";
  const query = new URL(request.url).searchParams;
  if (!projectKey) return NextResponse.json({ error: "缺少项目标识" }, { status: 400 });
  try {
    const data = query.has("versions")
      ? await listGitHubLaunchVersions(projectKey, query.get("refresh") === "1")
      : query.has("tag")
        ? await readGitHubLaunchPlan(projectKey, query.get("tag") || "")
        : await readProjectRoadmap(projectKey);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "读取 Roadmap 失败" },
      { status: statusFor(error) },
    );
  }
}
