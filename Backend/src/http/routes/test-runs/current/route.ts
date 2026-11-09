import { assertLocalhostMcpRequest } from "../../../../ProjectData/localhostGuard";
import { readCurrentProjectTestStatus } from "../../../../ProjectValidation/testRunService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  const projectKey = new URL(request.url).searchParams.get("projectKey") || "";
  try { return Response.json(await readCurrentProjectTestStatus(projectKey)); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 }); }
}
