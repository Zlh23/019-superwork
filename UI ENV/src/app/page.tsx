import { FlowWorkbench } from "@/Layout/components/FlowWorkbench";
import { listProjects } from "@backend/projects";

export const dynamic = "force-dynamic";

export default function Home() {
  let projects: string[] = [];
  let listError = "";
  try {
    projects = listProjects();
  } catch (error) {
    listError = String((error as Error).message || error);
  }
  return <FlowWorkbench initialProjects={projects} initialListError={listError} />;
}
