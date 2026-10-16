import { listProjects } from "@backend/Workspace/projects";

export async function serveProjects() {
  return Response.json(listProjects());
}

export {serveProjects as GET};
