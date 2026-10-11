import type { AnnotationTarget } from "./store";

type DocumentView = { id?: string; implementedInterfaces?: string[] };
type InterfaceView = { sig?: string; steps?: Array<{ stepId?: string }> };
type DomainView = { name?: string; interfaces?: InterfaceView[]; documents?: DocumentView[] };
type EnvironmentView = { name?: string; parts?: { domains?: DomainView[] } };
export type AnnotationProjectView = { ir?: { stages?: string[] }; environments?: EnvironmentView[] };

const clean = (value: unknown) => String(value || "").trim();
const envKey = (value: unknown) => clean(value).replace(/\s*ENV\s*$/i, "").replace(/\s+/g, " ").toLowerCase();
const fileKey = (value: unknown) => clean(value).replace(/^__document__:/, "").split(/[\\/]/).pop()?.replace(/\.md$/i, "").toLowerCase() || "";
const interfaceKey = (value: unknown) => clean(value).replace(/^.*\./, "").replace(/\(.*$/, "").toLowerCase();

// elementId 必须由产品代码在这里显式注册；不能让 Agent 猜一个 DOM id。
export const REGISTERED_ANNOTATION_ELEMENT_IDS = new Set<string>();

export function validateAnnotationTarget(target: AnnotationTarget, project: AnnotationProjectView): string | null {
  const stages = project.ir?.stages || [];
  if (target.stage && !stages.includes(clean(target.stage))) return `Stage 不存在: ${target.stage}`;
  if (target.elementId && !REGISTERED_ANNOTATION_ELEMENT_IDS.has(clean(target.elementId))) return `elementId 未注册: ${target.elementId}`;

  if (target.flowElementId && !target.stage) return "flowElementId 必须同时指定 Stage";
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
