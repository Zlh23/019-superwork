import type { FlowIR } from "../shared/bridge/Compiler/flow";
import type { ProjectDocView, TestDirectory, EnvironmentDoc } from "../shared/bridge/appBridge";

export { TestDirectory, ProjectDocView, EnvironmentDoc };

export type WorkspaceProject = {
  testTree?: TestDirectory;
  name: string;
  path?: string;
  source: string;
  hasFlow: boolean;
  errors: string[];
  warnings: string[];
  ir: FlowIR | null;
  error?: string;
  projectDoc: ProjectDocView | null;
  environments: EnvironmentDoc[];
};

export type InterfaceSelection = {
  envName: string;
  domain: string;
  interface: string;
};

/** 工作台唯一的导航身份；越靠后的字段存在时，前面的父级必须同时存在。 */
export type WorkspaceFocus = {
  testId?: string;
  envName: string;
  /** 空或省略 = Environment 概览 */
  domain?: string;
  /** 内部设计页签 id（含 __document__: 前缀） */
  internalFile?: string;
  /** 对外 Interface 签名；存在时由当前内部文件实现 */
  interface?: string;
  rev: number;
};

export type FocusInput = {
  testId?: string;
  envName: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
};

/** Source-identity annotation navigation target; no compilation/display IDs. */
export type SourceAnnotationNavigationTarget = {
  project: string;
  sourceRevision: string;
  sourceFile: string;
  annotationKey: string;
};

/** Legacy annotation target shape; retained only for typecheck compatibility with un-migrated consumers. */
export type LegacyAnnotationNavigationTarget = {
  envName?: string;
  environment?: string;
  domain?: string;
  interface?: string;
  internalFile?: string;
  stage?: string;
  flowElementId?: string;
  stepId?: string;
};

/** Compatibility union: new source-identity target OR legacy shape (legacy ignored at runtime). */
export type AnnotationNavigationTarget = SourceAnnotationNavigationTarget | LegacyAnnotationNavigationTarget;
export type AnyAnnotationNavigationTarget = AnnotationNavigationTarget;

export type AnnotationNavigation = {
  stage?: string;
  stageTabId?: string;
  focus: FocusInput | null;
};

const bareInterface = (value: string) => String(value || "")
  .replace(/^(?:interface|method)\s+/i, "")
  .replace(/\s*·\s*.*$/, "")
  .split("(")[0]
  .trim();

const environmentIdentity = (value: string) => String(value || "")
  .trim()
  .replace(/\s*ENV$/i, "")
  .trim()
  .toLowerCase();

import type { DomainDocumentFile } from "../shared/bridge/appBridge";

interface FileOwnerEntry {
  envName: string;
  domainName: string;
  interfaceSig: string;
  documentId: string;
}

/**
 * Resolve a source-identity annotation target to stage/document location.
 * No unique match → empty navigation (caller must not fabricate Focus).
 * sourceFile + annotationKey are exact matches; no fuzzy or ordered fallback.
 */
export function resolveAnnotationNavigation(
  project: WorkspaceProject | null,
  target: SourceAnnotationNavigationTarget,
): AnnotationNavigation {
  if (!project) {
    return { focus: null };
  }

  // Build sourceFile → {envName, domainName, interfaceSig, documentId} mapping
  // from source claims and documents. Multiple claims for same file → ambiguous.
  const fileMap = new Map<string, FileOwnerEntry>();
  const fileCount = new Map<string, number>();

  const findOwner = (env: EnvironmentDoc, domain: typeof env.parts.domains[0], docId: string) => {
    return { envName: env.name, domainName: domain.name, documentId: docId };
  };

  for (const env of project.environments) {
    for (const domain of env.parts.domains) {
      for (const doc of domain.documents || []) {
        const files = [...new Set([
          ...(doc.implementationFiles || []),
          ...(doc.resolvedImplementationFiles || []),
        ])];
        for (const file of files) {
          const count = fileCount.get(file) || 0;
          fileCount.set(file, count + 1);
          if (count === 0) {
            fileMap.set(file, { ...findOwner(env, domain, doc.id), interfaceSig: "" });
          }
        }
      }
      // Also check interface steps for sourceFile annotations
      for (const iface of domain.interfaces) {
        for (const step of iface.steps || []) {
          if (step.sourceFile) {
            const count = fileCount.get(step.sourceFile) || 0;
            fileCount.set(step.sourceFile, count + 1);
            if (count === 0) {
              const owningDoc = domain.documents?.find((d) =>
                (d.implementedInterfaces || []).some((sig) => bareInterface(sig) === bareInterface(iface.sig)));
              fileMap.set(step.sourceFile, {
                ...findOwner(env, domain, owningDoc?.id || ""),
                interfaceSig: iface.sig,
              });
            }
          }
        }
      }
    }
  }

  // Exact match on sourceFile
  const entry = fileMap.get(target.sourceFile);
  if (!entry) {
    return { focus: null };
  }

  // Ambiguity check: multiple owners for this file
  if ((fileCount.get(target.sourceFile) || 0) > 1) {
    return { focus: null };
  }

  const domain = project.environments
    .find((env) => env.name === entry.envName)
    ?.parts.domains.find((d) => d.name === entry.domainName);
  if (!domain) {
    return { focus: null };
  }

  const interfaceSig = entry.interfaceSig
    ? domain.interfaces.find((i) => bareInterface(i.sig) === bareInterface(entry.interfaceSig))?.sig || entry.interfaceSig
    : "";

  const owningDoc = domain.documents?.find((d) => d.id === entry.documentId) || null;

  // Resolve stage via tab groups
  let stage = "";
  let stageTabId = "";
  const ir = project.ir;
  if (interfaceSig) {
    const wantedInterface = bareInterface(interfaceSig);
    const groups = ir?.tabGroups || [];
    const exact = groups.find((group) => group.tabs.some((tab) =>
      tab.anchorDomain === domain.name && wantedInterface && bareInterface(tab.label) === wantedInterface));
    const containing = exact || groups.find((group) =>
      group.tabs.some((tab) => tab.anchorDomain === domain.name || tab.domains?.includes(domain.name)) ||
      group.domains?.includes(domain.name));
    stage = containing?.stage || "";
    const tab = containing?.tabs.find((item) =>
      item.anchorDomain === domain.name && wantedInterface && bareInterface(item.label) === wantedInterface)
      || containing?.tabs.find((item) => item.anchorDomain === domain.name)
      || containing?.tabs[0];
    stageTabId = tab?.id || "";
  }

  return {
    stage: stage || undefined,
    stageTabId: stageTabId || undefined,
    focus: {
      envName: entry.envName,
      domain: domain.name,
      internalFile: owningDoc ? `__document__:${owningDoc.id}` : "",
      interface: interfaceSig,
    },
  };
}

/** Match annotation by source file and key; must be exactly one. */
export function matchAnnotation(
  annotations: Array<{ annotationKey: string; documentTarget: { sourceFile: string } }>,
  sourceFile: string,
  annotationKey: string,
) {
  const matches = annotations.filter(a => a.documentTarget.sourceFile === sourceFile && a.annotationKey === annotationKey);
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Reveal an annotation target, handling stale revision refresh.
 * Uses dependency injection for testability.
 *
 * @returns null if navigation failed (stale, not found, ambiguous, project changed, etc.)
 */
export async function revealAnnotation(
  target: SourceAnnotationNavigationTarget,
  deps: {
    readAnnotationView: (project: string) => Promise<{ sourceRevision: string; annotations: Array<{ annotationKey: string; documentTarget: { sourceFile: string } }> }>;
    refreshProjectSnapshot: (project: string) => Promise<WorkspaceProject | null>;
    getGeneration: () => number;
    isSelectedProject: (project: string) => boolean;
    currentProject: WorkspaceProject | null;
  }
): Promise<AnnotationNavigation | null> {
  if (!deps.currentProject) return null;

  // Verify project name matches
  if (deps.currentProject.name !== target.project) return null;

  // Capture generation at request start
  const generationAtStart = deps.getGeneration();

  // Get current annotation view to verify revision
  const annotationView = await deps.readAnnotationView(target.project);

  // Verify still same project and generation after initial fetch
  if (!deps.isSelectedProject(target.project) || deps.getGeneration() !== generationAtStart) {
    return null;
  }

  if (!annotationView.annotations) return null;

  // Check sourceRevision; if stale, refresh project snapshot first
  if (annotationView.sourceRevision !== target.sourceRevision) {
    // Record expected generation after refresh (refresh increments it)
    const expectedGeneration = deps.getGeneration() + 1;
    const refreshedProject = await deps.refreshProjectSnapshot(target.project);
    if (!refreshedProject) return null;

    // Confirm still same project and expected generation
    if (!deps.isSelectedProject(target.project) || deps.getGeneration() !== expectedGeneration) {
      return null;
    }
    if (refreshedProject.name !== target.project) return null;

    // After refresh, re-fetch annotation view
    const freshView = await deps.readAnnotationView(target.project);
    if (!deps.isSelectedProject(target.project) || deps.getGeneration() !== expectedGeneration) {
      return null;
    }

    // Find exact match by sourceFile + annotationKey
    const matching = matchAnnotation(freshView.annotations, target.sourceFile, target.annotationKey);
    if (!matching) return null;

    // Resolve to document location from refreshed project
    return resolveAnnotationNavigation(refreshedProject, target);
  }

  // Revision matches, find exact match directly
  const matching = matchAnnotation(annotationView.annotations, target.sourceFile, target.annotationKey);
  if (!matching) return null;

  // Resolve to document location from current project
  return resolveAnnotationNavigation(deps.currentProject, target);
}

export type WorkspaceViewState = {
  openStages: string[];
  activeTabs: string[];
  collapsedEnvs: string[];
  focus: WorkspaceFocus | null;
};

export function sameInterface(
  current: InterfaceSelection | null,
  target: InterfaceSelection,
): boolean {
  if (!current || current.envName !== target.envName || current.domain !== target.domain) {
    return false;
  }
  const wanted = target.interface.replace(/\(\)\s*$/, "").trim();
  const currentName = current.interface.replace(/\(.*$/, "").trim();
  return current.interface === target.interface || currentName === wanted;
}

/** 只有最细粒度确实到达 Interface 时，Focus 才能投影为图上的展开身份。 */
export function interfaceSelectionFromFocus(
  focus: WorkspaceFocus | null,
): InterfaceSelection | null {
  if (!focus?.domain || !focus.interface) return null;
  return {
    envName: focus.envName,
    domain: focus.domain,
    interface: focus.interface,
  };
}
