import { assertLocalhostMcpRequest } from "../../../ProjectData/localhostGuard";
import { ingestTestRun, listProjectTestRuns } from "../../../ProjectValidation/testRunService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  const url = new URL(request.url);
  const projectKey = url.searchParams.get("projectKey") || "";
  const limit = Number(url.searchParams.get("limit") || 30);
  try { return Response.json({ runs: await listProjectTestRuns(projectKey, limit) }); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 }); }
}

export async function POST(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 5_000_000) return Response.json({ error: "测试运行报告超过 5 MB 限制" }, { status: 413 });
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > 5_000_000) return Response.json({ error: "测试运行报告超过 5 MB 限制" }, { status: 413 });
    const result = await ingestTestRun(JSON.parse(body));
    return Response.json(result, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
