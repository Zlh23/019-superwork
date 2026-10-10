import { NextRequest, NextResponse } from "next/server";
import { project } from "@backend/Compiler/flow/project";
import type { FlowIR, ViewState } from "@backend/Compiler/flow/types";
import { compileProject } from "@backend/Compiler/compileProject";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const result = compileProject(request.nextUrl.searchParams.get("name") || "");
  return NextResponse.json(result.body, { status: result.status });
}

/** Only reading selections cross the boundary. IR and expanded steps stay server-owned. */
export async function POST(request: NextRequest) {
  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: "流程投影请求不是有效 JSON" }, { status: 400 }); }
  if (!input || typeof input !== "object") return NextResponse.json({ error: "缺少流程投影请求" }, { status: 400 });
  const { name, viewState } = input as { name?: unknown; viewState?: unknown };
  if (typeof name !== "string" || !viewState || typeof viewState !== "object") return NextResponse.json({ error: "缺少项目名或阅读选择" }, { status: 400 });
  const view = viewState as Record<string, unknown>;
  const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(x => typeof x === "string");
  if (!strings(view.openStages) || !strings(view.collapsedEnvs) || !(view.activeTabs == null || strings(view.activeTabs))) {
    return NextResponse.json({ error: "Stage / Event / 折叠选择必须为字符串数组" }, { status: 400 });
  }
  let expandedInterface: ViewState["expandedInterface"] = null;
  if (view.expandedInterface != null) {
    const target = view.expandedInterface as Record<string, unknown>;
    if (!target || typeof target !== "object" || ![target.envName, target.domain, target.interface].every(x => typeof x === "string")) return NextResponse.json({ error: "Interface 展开目标无效" }, { status: 400 });
    expandedInterface = { envName: String(target.envName), domain: String(target.domain), interface: String(target.interface), steps: [] };
  }
  const result = compileProject(name);
  if (result.status !== 200 || !result.body.ir) return NextResponse.json(result.body, { status: result.status === 200 ? 422 : result.status });
  if (Array.isArray(result.body.errors) && result.body.errors.length) return NextResponse.json({ error: "项目文档未通过编译检查", errors: result.body.errors }, { status: 422 });
  try {
    const viewModel = project(result.body.ir as FlowIR, { openStages: view.openStages, activeTabs: view.activeTabs as string[] | null, collapsedEnvs: view.collapsedEnvs, expandedInterface });
    return NextResponse.json({ viewModel });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "流程投影失败" }, { status: 422 });
  }
}
