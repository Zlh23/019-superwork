import { clearAnnotationSet, getAnnotationSet, selectAnnotationSolution } from "./store";

export async function GET(req: Request) {
  const project = new URL(req.url).searchParams.get("project") || "";
  return Response.json({ set: project ? getAnnotationSet(project) : null });
}

export async function DELETE(req: Request) {
  const project = new URL(req.url).searchParams.get("project") || "";
  clearAnnotationSet(project);
  return Response.json({ ok: true, set: null });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    return Response.json({ set: selectAnnotationSolution(body) });
  } catch (error) {
    return Response.json({ error: String((error as Error).message || error) }, { status: 400 });
  }
}
