import { compileProject } from "@backend/Compiler/compileProject";
import { projectRequest } from "@backend/Projection/projectRequest";

export async function GET(request: Request) {
  const result = compileProject(new URL(request.url).searchParams.get("name") || "");
  return Response.json(result.body, { status: result.status });
}

export async function POST(request: Request) {
  let input: unknown;
  try { input = await request.json(); }
  catch { return Response.json({ error: "流程投影请求不是有效 JSON" }, { status: 400 }); }
  const result = await projectRequest(input);
  return Response.json(result.body, { status: result.status });
}
