import { DocumentWorkbench } from "@/Layout/components/DocumentWorkbench";
import { ForceRefreshShortcut } from "@/Layout/components/ForceRefreshShortcut";

export default async function Home() {
  let projects: string[] = [];
  let listError = "";
  try {
    const origin = (process.env.BACKEND_ORIGIN || "http://127.0.0.1:9765").replace(/\/$/, "");
    const response = await fetch(`${origin}/api/projects`, { cache: "no-store" });
    const result = await response.json() as { projects?: string[]; error?: string };
    projects = result.projects || [];
    if (!response.ok) listError = result.error || "项目列表读取失败";
  } catch (error) {
    listError = String((error as Error).message || error);
  }
  return <><ForceRefreshShortcut /><DocumentWorkbench initialProjects={projects} initialListError={listError} /></>;
}
