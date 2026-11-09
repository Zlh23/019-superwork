import { listLocalProjects } from "../../../ProjectData/localWorkspaceData";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const projects = await listLocalProjects();
    return Response.json({ projects, root: process.env.SUPERWORK_PROJECTS_ROOT || "/home/zlh/projects" });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
