import { project } from "@backend/Compiler/flow/project";
import type { FlowIR, ViewState } from "@backend/Compiler/flow/types";
import { compileProject } from "@backend/Compiler/compileProject";

function response(body: unknown, options: {status?:number} = {}) { return {body, status: options.status || 200}; }

export async function projectRequest(input: unknown) {
  if (!input || typeof input !== "object") return response({ error: "缺少流程投影请求" }, { status: 400 });
  const { name, viewState } = input as { name?: unknown; viewState?: unknown };
  if ((input as {viewKind?:string}).viewKind === "stageMap") {
    const selection=input as {stages?:unknown;parentStage?:unknown;controlPortOrder?:{stage:string;inputs:string[];outputs:Array<{eventLabel:string;condition:string}>}|null};
    if (typeof name !== "string" || !Array.isArray(selection.stages) || !selection.stages.every(x=>typeof x === "string") || !(selection.parentStage == null || typeof selection.parentStage === "string")) return response({error:"StageMap查看路径无效"},{status:400});
    const result=compileProject(name);
    if (result.status !== 200 || !result.body.ir || (Array.isArray(result.body.errors) && result.body.errors.length)) return response({error:"项目未通过编译检查"},{status:422});
    const ir=result.body.ir as FlowIR;
    const stages=selection.stages as string[];
    const pages=ir.stageMapTopologies || {};
    const topology=pages[JSON.stringify(stages)];
    if (!topology) return response({error:"StageMap页面不属于当前项目"},{status:422});
    try {
      const order=selection.controlPortOrder;
      if (order && (typeof order.stage !== "string" || !Array.isArray(order.inputs) || !order.inputs.every(x=>typeof x === "string") || !Array.isArray(order.outputs) || !order.outputs.every(x=>x && typeof x.eventLabel === "string" && typeof x.condition === "string"))) return response({error:"端口阅读序无效"},{status:400});
      const parent=selection.parentStage as string|null;
      if (parent && stages.some(stage=>ir.stageParents?.[stage] !== parent)) return response({error:"父Stage与查看页面不匹配"},{status:422});
      return response({modelVersion:4, stages, parentStage:parent || null, topology,
        parentTopology: parent ? pages[JSON.stringify([parent])] : null,
        tabGroups:ir.tabGroups || [], controlPortOrder:order || null});
    } catch(error) {return response({error:error instanceof Error ? error.message : "StageMap投影失败"},{status:422});}
  }
  if (typeof name !== "string" || !viewState || typeof viewState !== "object") return response({ error: "缺少项目名或阅读选择" }, { status: 400 });
  const view = viewState as Record<string, unknown>;
  const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(x => typeof x === "string");
  if (!strings(view.openStages) || !strings(view.collapsedEnvs) || !(view.activeTabs == null || strings(view.activeTabs))) {
    return response({ error: "Stage / Event / 折叠选择必须为字符串数组" }, { status: 400 });
  }
  let expandedInterface: ViewState["expandedInterface"] = null;
  if (view.expandedInterface != null) {
    const target = view.expandedInterface as Record<string, unknown>;
    if (!target || typeof target !== "object" || ![target.envName, target.domain, target.interface].every(x => typeof x === "string")) return response({ error: "Interface 展开目标无效" }, { status: 400 });
    expandedInterface = { envName: String(target.envName), domain: String(target.domain), interface: String(target.interface), steps: [] };
  }
  const result = compileProject(name);
  if (result.status !== 200 || !result.body.ir) return response(result.body, { status: result.status === 200 ? 422 : result.status });
  if (Array.isArray(result.body.errors) && result.body.errors.length) return response({ error: "项目文档未通过编译检查", errors: result.body.errors }, { status: 422 });
  if (expandedInterface) {
    const environments = result.body.environments as Array<{name:string; parts:{domains:Array<{name:string; interfaces:Array<{sig:string; steps?: Array<{kind:"pseudo"|"call"|"note"; text:string; stepId?:string; depth?:number}>}>}>}}>;
    const owner = environments.find(env => env.name === expandedInterface!.envName)?.parts.domains.find(domain => domain.name === expandedInterface!.domain);
    const bare = (name:string) => name.replace(/\(.*$/, "").trim();
    const iface = owner?.interfaces.find(iface => bare(iface.sig) === bare(expandedInterface!.interface));
    if (!iface) return response({error:"展开目标不存在于当前项目文档"},{status:422});
    expandedInterface.steps = iface.steps || [];
  }
  try {
    const viewModel = project(result.body.ir as FlowIR, { openStages: view.openStages, activeTabs: view.activeTabs as string[] | null, collapsedEnvs: view.collapsedEnvs, expandedInterface });
    return response({ viewModel: {...viewModel,modelVersion:4} });
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "流程投影失败" }, { status: 422 });
  }
}
