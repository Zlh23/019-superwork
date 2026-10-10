import { NextResponse } from "next/server";
import { clearAnnotationSet, getAnnotationSet, selectAnnotationSolution } from "./store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const project = new URL(req.url).searchParams.get("project") || "";
  return NextResponse.json({ set: project ? getAnnotationSet(project) : null });
}

export async function DELETE(req: Request) {
  const project = new URL(req.url).searchParams.get("project") || "";
  clearAnnotationSet(project);
  return NextResponse.json({ ok: true, set: null });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    return NextResponse.json({ set: selectAnnotationSolution(body) });
  } catch (error) {
    return NextResponse.json({ error: String((error as Error).message || error) }, { status: 400 });
  }
}
