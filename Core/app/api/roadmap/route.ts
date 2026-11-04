import { NextResponse } from "next/server";
import { listEarlierGitHubLaunchVersions, listGitHubLaunchVersions, listPreviousGitHubLaunchVersion, readGitHubLaunchPlan, readProjectRoadmap, RoadmapError } from "@/ProjectData/roadmapService";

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
    let data;
    if (query.has("previous")) data = await listPreviousGitHubLaunchVersion(projectKey, query.get("currentTag") || "");
    else if (query.has("earlier")) data = await listEarlierGitHubLaunchVersions(projectKey, query.get("beforeTag") || "");
    else if (query.has("versions")) data = await listGitHubLaunchVersions(projectKey, query.get("refresh") === "1");
    else if (query.has("tag")) data = await readGitHubLaunchPlan(projectKey, query.get("tag") || "");
    else data = await readProjectRoadmap(projectKey);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "读取 Roadmap 失败" },
      { status: statusFor(error) },
    );
  }
}
