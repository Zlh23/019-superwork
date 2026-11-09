import { assertLocalhostMcpRequest } from "../../../../ProjectData/localhostGuard";
import { readProjectTestRun } from "../../../../ProjectValidation/testRunService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ runId: string }> }): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  const projectKey = new URL(request.url).searchParams.get("projectKey") || "";
  const { runId } = await context.params;
  try { return Response.json(await readProjectTestRun(projectKey, runId)); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 404 }); }
}
