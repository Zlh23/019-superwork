import { NextResponse } from "next/server";
import { PROJECTS_ROOT, listProjects } from "@backend/projects";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json({ projects: listProjects(), root: PROJECTS_ROOT });
  } catch (error) {
    return NextResponse.json(
      { error: String((error as Error).message || error), projects: [] },
      { status: 500 },
    );
  }
}
