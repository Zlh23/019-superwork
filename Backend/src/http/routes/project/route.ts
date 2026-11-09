import { loadQueuedSuperworkProject } from "../../../ProjectData/documentWriteService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const name = url.searchParams.get("name");
  if (!name) return Response.json({ error: "必须指定项目目录名" }, { status: 400 });

  try {
    return Response.json(await loadQueuedSuperworkProject(name));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
