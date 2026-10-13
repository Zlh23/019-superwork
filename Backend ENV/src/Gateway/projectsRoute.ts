import { PROJECTS_ROOT, listProjects } from "@backend/Workspace/projects";

export async function GET() {
  try {
    return Response.json({ projects: listProjects(), root: PROJECTS_ROOT });
  } catch (error) {
    return Response.json(
      { error: String((error as Error).message || error), projects: [] },
      { status: 500 },
    );
  }
}
