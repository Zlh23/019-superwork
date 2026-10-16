import { loadProject } from "@backend/Workspace/loadProject";
export async function serveProject(request:Request) {
  const result=loadProject(new URL(request.url).searchParams.get("name") || "");
  return Response.json(result.body,{status:result.status});
}

export {serveProject as GET};
