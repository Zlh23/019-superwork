import { getAnnotationSet, selectAnnotationSolution } from "./store";

export async function GET(req: Request) {
  const project = new URL(req.url).searchParams.get("project") || "";
  return Response.json({ set: project ? getAnnotationSet(project) : null });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const allowed = ["project", "setId", "annotationId", "solutionId"];
    if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).some((key) => !allowed.includes(key))
      || !allowed.every((key) => typeof body[key] === "string" && body[key].length > 0)) {
      return Response.json({ error: "批注方案选择请求无效" }, { status: 400 });
    }
    return Response.json({ set: selectAnnotationSolution(body) });
  } catch (error) {
    return Response.json({ error: String((error as Error).message || error) }, { status: 400 });
  }
}
