import { listProjects } from "@backend/Workspace/projects";

export async function serveProjects() {
  try {
    return Response.json(listProjects());
  } catch (error) {
    return Response.json(
      { error: String((error as Error).message || error), projects: [] },
      { status: 500 },
    );
  }
}

export {serveProjects as GET};
