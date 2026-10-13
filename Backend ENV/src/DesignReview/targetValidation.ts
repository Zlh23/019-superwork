import type { AnnotationTarget } from "./store";
import { project } from "@backend/Compiler/flow/project";
import type { FlowIR, FlowViewModel } from "@backend/Compiler/flow/types";

type DocumentView = { id?: string; implementedInterfaces?: string[] };
type InterfaceView = { sig?: string; steps?: Array<{ stepId?: string }> };
type DomainView = { name?: string; interfaces?: InterfaceView[]; documents?: DocumentView[] };
type EnvironmentView = { name?: string; parts?: { domains?: DomainView[] } };
export type AnnotationProjectView = { ir?: FlowIR; environments?: EnvironmentView[] };

const clean = (value: unknown) => String(value || "").trim();
const envKey = (value: unknown) => clean(value).replace(/\s*ENV\s*$/i, "").replace(/\s+/g, " ").toLowerCase();
const fileKey = (value: unknown) => clean(value).replace(/^__document__:/, "").split(/[\\/]/).pop()?.replace(/\.md$/i, "").toLowerCase() || "";
const interfaceKey = (value: unknown) => clean(value).replace(/^.*\./, "").replace(/\(.*$/, "").toLowerCase();

export function validateAnnotationTarget(target: AnnotationTarget, project: AnnotationProjectView): string | null {
  const stages = project.ir?.stages || [];
  if (target.stage && !stages.includes(clean(target.stage))) return `Stage 不存在: ${target.stage}`;

  if (target.flowElementId && !target.stage) return "flowElementId 必须同时指定 Stage";
  if (target.flowElementId) {
    try {
      const view = project.ir ? projectFlow(project.ir, target.stage!) : null;
      const rows = view?.sequenceModel?.rows || [];
      const found = rows.some((row) => {
        if (clean(row.executionScope?.stage) !== clean(target.stage)) return false;
        if (row.kind === "message") return clean(row.message.annotationId) === clean(target.flowElementId);
        if (row.kind === "note") return clean(row.note.annotationId) === clean(target.flowElementId);
        if (row.kind === "switch") return clean(row.decision.annotationId) === clean(target.flowElementId);
        return false;
      });
      if (!found) return `flowElementId 不存在于目标 Stage: ${target.flowElementId}`;
    } catch {
      return `无法解析目标 Stage 的 Control Flow: ${target.stage}`;
    }
  }
  if (target.stepId && (!target.environment || !target.domain || !target.interface)) {
    return "stepId 必须同时指定 Environment、Domain 与 Interface";
  }

  const environments = project.environments || [];
  const env = target.environment
    ? environments.find((item) => envKey(item.name) === envKey(target.environment))
    : null;
  if (target.environment && !env) return `Environment 不存在: ${target.environment}`;

  const domains = (env ? [env] : environments).flatMap((item) => item.parts?.domains || []);
  const domain = target.domain ? domains.find((item) => clean(item.name).toLowerCase() === clean(target.domain).toLowerCase()) : null;
  if (target.domain && !domain) return `Domain 不存在于目标 Environment: ${target.domain}`;

  const candidateDomains = domain ? [domain] : domains;
  if (target.internalFile) {
    const wanted = fileKey(target.internalFile);
    const ownsFile = candidateDomains.some((item) => (item.documents || []).some((doc) => fileKey(doc.id) === wanted));
    if (!ownsFile) return `内部文档不存在于目标 Domain: ${target.internalFile}`;
  }

  if (target.interface) {
    const wanted = interfaceKey(target.interface);
    const ownsInterface = candidateDomains.some((item) => (item.interfaces || []).some((entry) => interfaceKey(entry.sig) === wanted));
    if (!ownsInterface) return `Interface 不存在于目标 Domain: ${target.interface}`;
    if (target.stepId) {
      const owner = candidateDomains.flatMap((item) => item.interfaces || [])
        .find((entry) => interfaceKey(entry.sig) === wanted);
      if (!(owner?.steps || []).some((step) => clean(step.stepId) === clean(target.stepId))) {
        return `stepId 不属于目标 Interface: ${target.stepId}`;
      }
    }
    if (target.internalFile) {
      const wantedFile = fileKey(target.internalFile);
      const fileOwnsInterface = candidateDomains.some((item) => (item.documents || []).some((doc) =>
        fileKey(doc.id) === wantedFile && (doc.implementedInterfaces || []).some((name) => interfaceKey(name) === wanted)));
      if (!fileOwnsInterface) return `内部文档未实现目标 Interface: ${target.internalFile} → ${target.interface}`;
    }
  }
  return null;
}

function projectFlow(ir: FlowIR, stage: string): FlowViewModel {
  return project(ir, { openStages: [stage], activeTabs: null, collapsedEnvs: [] });
}
