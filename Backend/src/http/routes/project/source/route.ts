import { readProjectSource } from "../../../../ProjectData/localWorkspaceData";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") || "";
  const name = url.searchParams.get("name");
  if (!name) return Response.json({ error: "必须指定项目目录名" }, { status: 400 });
  try {
    const content = await readProjectSource({ projectName: name, path });
    return Response.json({ path, content });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: message.includes("越界") || message.includes("拒绝") ? 403 : 404 });
  }
}
