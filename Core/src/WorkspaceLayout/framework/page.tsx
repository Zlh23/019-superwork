import { DocumentWorkbench } from "@/WorkspaceLayout/components/DocumentWorkbench";
import { listLocalProjects } from "@/ProjectData/localWorkspaceData";
import type { LocalProjectOption } from "@/ProjectData/localWorkspaceContract";

export default async function Home() {
  let projects: LocalProjectOption[] = [];
  let listError = "";
  try {
    projects = await listLocalProjects();
  } catch (error) {
    listError = error instanceof Error ? error.message : String(error);
  }
  return <DocumentWorkbench initialProjects={projects} initialListError={listError} />;
}
