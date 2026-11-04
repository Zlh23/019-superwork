import { NextResponse } from "next/server";
import { readPreviousProjectDocumentSnapshot, readProjectDocumentSnapshotAtTag } from "@/ProjectData/projectDocumentComparison";
import { readProjectRoadmap } from "@/ProjectData/roadmapService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const projectKey = new URL(request.url).searchParams.get("projectKey") || "";
  const selectedTag = new URL(request.url).searchParams.get("tag") || "";
  if (!projectKey) return NextResponse.json({ error: "缺少项目标识" }, { status: 400 });
  try {
    const currentTag = selectedTag ? "" : (await readProjectRoadmap(projectKey)).document.launchPlans.current.tag;
    const previous = selectedTag
      ? await readProjectDocumentSnapshotAtTag(projectKey, selectedTag)
      : await readPreviousProjectDocumentSnapshot(projectKey, currentTag);
    return NextResponse.json({ previous }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "读取上一版本文档失败" }, { status: 502 });
  }
}
