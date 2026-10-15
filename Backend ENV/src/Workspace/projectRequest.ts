import { project } from "@backend/Compiler/flow/project";
import type { FlowIR, ViewState } from "@backend/Compiler/flow/types";
import { loadProject } from "@backend/Workspace/compileProject";

function response(body: unknown, options: {status?:number} = {}) { return {body, status: options.status || 200}; }

function hasOnlyKeys(value: Record<string, unknown>, allowed: string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function blockingProjectErrors(body: Record<string, unknown>) {
  const pending = new Set(Array.isArray(body.pendingSourceErrors) ? body.pendingSourceErrors : []);
  return Array.isArray(body.errors) ? body.errors.filter(error => !pending.has(error)) : [];
}

export async function projectRequest(input: unknown) {
  if (!input || typeof input !== "object") return response({ error: "缺少流程投影请求" }, { status: 400 });
  const { name, viewState } = input as { name?: unknown; viewState?: unknown };
  if ((input as {viewKind?:string}).viewKind === "stageMap") {
    const selection=input as {stages?:unknown;parentStage?:unknown;controlPortOrder?:{stage:string;inputs:string[];outputs:Array<{eventLabel:string;condition:string}>}|null;controlPortOrderByIdentity?:{stage:string;inputs:Array<{domain:string;interface:string}>;outputs:Array<{domain:string;interface:string;condition:string}>}|null};
    if (!hasOnlyKeys(input as Record<string, unknown>, ["name", "viewKind", "stages", "parentStage", "controlPortOrder", "controlPortOrderByIdentity"]) || typeof name !== "string" || name.length === 0 || !Array.isArray(selection.stages) || !selection.stages.every(x=>typeof x === "string") || !(selection.parentStage == null || typeof selection.parentStage === "string")) return response({error:"StageMap查看路径无效"},{status:400});
    if (selection.controlPortOrder != null && selection.controlPortOrderByIdentity != null) return response({error:"controlPortOrder 和 controlPortOrderByIdentity 不能同时非空"},{status:400});
    if (selection.controlPortOrder !== undefined && selection.controlPortOrder !== null && (typeof selection.controlPortOrder !== "object" || !hasOnlyKeys(selection.controlPortOrder, ["stage", "inputs", "outputs"]) || typeof selection.controlPortOrder.stage !== "string" || !Array.isArray(selection.controlPortOrder.inputs) || !selection.controlPortOrder.inputs.every(x=>typeof x === "string") || !Array.isArray(selection.controlPortOrder.outputs) || !selection.controlPortOrder.outputs.every(x=>x && hasOnlyKeys(x as Record<string, unknown>, ["eventLabel", "condition"]) && typeof x.eventLabel === "string" && typeof x.condition === "string"))) return response({error:"legacy controlPortOrder 无效"},{status:400});
    const validIdentityInput=(x:unknown):boolean=>typeof x==="object"&&!!x&&hasOnlyKeys(x as Record<string,unknown>,["domain","interface"])&&typeof(x as {domain?:unknown}).domain==="string"&&typeof(x as {interface?:unknown}).interface==="string";
    const validIdentityOutput=(x:unknown):boolean=>typeof x==="object"&&!!x&&hasOnlyKeys(x as Record<string,unknown>,["domain","interface","condition"])&&typeof(x as {domain?:unknown}).domain==="string"&&typeof(x as {interface?:unknown}).interface==="string"&&typeof(x as {condition?:unknown}).condition==="string";
    if (selection.controlPortOrderByIdentity !== undefined && selection.controlPortOrderByIdentity !== null && (typeof selection.controlPortOrderByIdentity !== "object" || !hasOnlyKeys(selection.controlPortOrderByIdentity, ["stage", "inputs", "outputs"]) || typeof selection.controlPortOrderByIdentity.stage !== "string" || !Array.isArray(selection.controlPortOrderByIdentity.inputs) || !selection.controlPortOrderByIdentity.inputs.every(validIdentityInput) || !Array.isArray(selection.controlPortOrderByIdentity.outputs) || !selection.controlPortOrderByIdentity.outputs.every(validIdentityOutput))) return response({error:"controlPortOrderByIdentity 无效"},{status:400});
    const result=loadProject(name);
    if (result.status !== 200 || !result.body.ir || blockingProjectErrors(result.body).length) return response({error:"项目未通过编译检查"},{status:422});
    const ir=result.body.ir as FlowIR;
    const stages=selection.stages as string[];
    const pages=ir.stageMapTopologies || {};
    const topology=pages[JSON.stringify(stages)];
    if (!topology) return response({error:"StageMap页面不属于当前项目"},{status:422});
    try {
      const parent=selection.parentStage as string|null;
      if (parent && stages.some(stage=>ir.stageParents?.[stage] !== parent)) return response({error:"父Stage与查看页面不匹配"},{status:422});
      return response({modelVersion:4, stages, parentStage:parent || null, topology,
        parentTopology: parent ? pages[JSON.stringify([parent])] : null,
        tabGroups:ir.tabGroups || [], controlPortOrder:selection.controlPortOrder || null,
        controlPortOrderByIdentity:selection.controlPortOrderByIdentity || null});
    } catch(error) {return response({error:error instanceof Error ? error.message : "StageMap投影失败"},{status:422});}
  }
  if ((input as {viewKind?:unknown}).viewKind !== undefined || !hasOnlyKeys(input as Record<string, unknown>, ["name", "viewState"]) || typeof name !== "string" || name.length === 0 || !viewState || typeof viewState !== "object" || Array.isArray(viewState)) return response({ error: "缺少项目名或阅读选择" }, { status: 400 });
  const view = viewState as Record<string, unknown>;
  const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(x => typeof x === "string");
  if (!hasOnlyKeys(view, ["openStages", "activeTabs", "collapsedEnvs", "expandedInterface"]) || !strings(view.openStages) || !strings(view.collapsedEnvs) || !(view.activeTabs == null || strings(view.activeTabs))) {
    return response({ error: "Stage / Event / 折叠选择必须为字符串数组" }, { status: 400 });
  }
  let expandedInterface: ViewState["expandedInterface"] = null;
  if (view.expandedInterface != null) {
    const target = view.expandedInterface as Record<string, unknown>;
    if (!target || typeof target !== "object" || Array.isArray(target) || !hasOnlyKeys(target, ["envName", "domain", "interface"]) || ![target.envName, target.domain, target.interface].every(x => typeof x === "string")) return response({ error: "Interface 展开目标无效" }, { status: 400 });
    expandedInterface = { envName: String(target.envName), domain: String(target.domain), interface: String(target.interface), steps: [] };
  }
  const result = loadProject(name);
  if (result.status !== 200 || !result.body.ir) return response(result.body, { status: result.status === 200 ? 422 : result.status });
  const blockingErrors = blockingProjectErrors(result.body);
  if (blockingErrors.length) return response({ error: "项目文档未通过编译检查", errors: blockingErrors }, { status: 422 });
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
