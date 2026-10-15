import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { safeProjectDir } from "./projectPath";
import { normalizeValidationOutcome } from "./diagnosticOutcome";

const require = createRequire(import.meta.url);
const { readProject } = require("@backend/ProjectDocuments/readProject.cjs");
const { validateWorkspaceDocs } = require("@backend/Workspace/validateWorkspaceDocs.cjs");
const { prepareWorkspaceModel } = require("./prepareWorkspaceModel.cjs");
const { compileFlow } = require("@backend/Compiler/compileFlow.cjs");
const { project, projectSourceAnnotations } = require("@backend/Compiler/flow/index.ts");
const { validateSourceAnnotations, validateAnnotationSelection } = require("@backend/DesignReview/sourceRules.ts");
const { prepareAnnotationSelectionWrite, commitSourceUpdate } = require("@backend/ProjectDocuments/readProject.cjs");

export type CompiledProject = {
  status: number;
  body: Record<string, unknown>;
};

export type ValidationOutcome = { ok: boolean; errors: string[]; warnings: string[] };

export type WorkspaceFailureKind = "invalid-request" | "invalid-project" | "project-not-found" | "source-error" | "invalid-annotations" | "conflict" | "validation-error" | "write-error";

export type WorkspaceOutcome<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      kind: "invalid-request" | "invalid-project" | "project-not-found" | "source-error" | "invalid-annotations" | "conflict" | "validation-error" | "write-error";
      diagnostics: string[];
      sourceRevision?: string;
    };

export type SourceAnnotation = {
  annotationKey: string;
  sourceFile: string;
  sourceMarker: { sourceFile: string; annotationKey: string; markerRange: { startByte: number; endByte: number }; anchorRange: { startByte: number; endByte: number } };
  anchorText: string;
  title: string;
  message: string;
  kind: string;
  severity: string;
  placement: string;
  solutions: Array<{ id: string; title: string; description?: string }>;
  selectedSolutionId: string | null;
  viewTargets: Array<{ kind: "document" | "flow"; elementRef: string }>;
};

export type AnnotationView = {
  sourceRevision: string;
  annotations: SourceAnnotation[];
};

export type AnnotationChoiceRequest = {
  project: string;
  sourceRevision: string;
  annotationKey: string;
  solutionId: string | null;
};

const { withCompilationFiles } = require("../shared/compilationFiles.cjs");

export function loadProject(name: string): CompiledProject {
  return withCompilationFiles(() => compileProjectFromFiles(name));
}

export function validateProject(name: string): ValidationOutcome {
  const loaded = loadProject(name);
  const errors = Array.isArray(loaded.body.errors)
    ? loaded.body.errors as string[]
    : [String(loaded.body.error || "项目无法读取")];
  const warnings = Array.isArray(loaded.body.warnings) ? loaded.body.warnings as string[] : [];
  return normalizeValidationOutcome(loaded.status, errors, warnings);
}

export function readAnnotationView(name: string): WorkspaceOutcome<AnnotationView> {
  return withCompilationFiles(() => readAnnotationViewFromProject(name));
}

export function selectAnnotationSolution(request: unknown): WorkspaceOutcome<AnnotationView> {
  return withCompilationFiles(() => selectAnnotationSolutionFromProject(request));
}

function failure<T>(kind: WorkspaceFailureKind, diagnostics: string[], sourceRevision?: string): WorkspaceOutcome<T> {
  return { ok: false, kind, diagnostics, ...(sourceRevision ? { sourceRevision } : {}) };
}

function validSourceAnnotations(model: any): string[] {
  if (!Array.isArray(model?.sourceAnnotationDiagnostics)) return ["ProjectDocumentModel 缺少 sourceAnnotationDiagnostics"];
  if (model.sourceAnnotationDiagnostics.length) return model.sourceAnnotationDiagnostics.map(String);
  if (!Array.isArray(model.sourceAnnotations)) return ["ProjectDocumentModel 缺少 sourceAnnotations"];
  return validateSourceAnnotations(model.sourceAnnotations).diagnostics;
}

function annotationView(model: any, compiledFlow: any): AnnotationView {
  let flowTargets: Array<{ annotationKey: string; elementRef: string }> = [];
  if (!compiledFlow.errors?.length && compiledFlow.ir?.hasFlow) {
    const viewModel = project(compiledFlow.ir, { openStages: null, activeTabs: null, collapsedEnvs: [] });
    flowTargets = projectSourceAnnotations(viewModel.sequenceModel, model.sourceMap, model.sourceAnnotations);
  }

  const flowTargetMap = new Map(flowTargets.map((target: { annotationKey: string; elementRef: string }) => [target.annotationKey, target.elementRef]));
  const annotations: SourceAnnotation[] = model.sourceAnnotations.map((record: any) => {
    const viewTargets: SourceAnnotation["viewTargets"] = [
      { kind: "document", elementRef: record.sourceFile },
    ];
    const flowElement = flowTargetMap.get(record.key);
    if (flowElement) viewTargets.push({ kind: "flow", elementRef: flowElement });
    return {
      annotationKey: record.key,
      sourceFile: record.sourceFile,
      sourceMarker: {
        sourceFile: record.sourceFile,
        annotationKey: record.key,
        markerRange: record.markerRange,
        anchorRange: record.anchorRange,
      },
      anchorText: record.anchorText,
      title: record.record.title || "",
      message: record.record.message,
      kind: record.record.kind,
      severity: record.record.severity,
      placement: record.record.placement,
      solutions: record.record.solutions,
      selectedSolutionId: record.record.selectedSolutionId,
      viewTargets,
    };
  });
  return { sourceRevision: model.sourceRevision, annotations };
}

function readAnnotationViewFromProject(name: string): WorkspaceOutcome<AnnotationView> {
  if (typeof name !== "string" || !name.trim()) return failure("invalid-project", ["项目名必须是非空字符串"]);
  const dir = safeProjectDir(name);
  if (!dir) return failure("invalid-project", ["非法项目名"]);

  const docsDir = path.join(dir, "_docs");
  const projectPath = path.join(docsDir, "__Project.md");
  if (!fs.existsSync(projectPath)) {
    return failure("project-not-found", ["没有 _docs/__Project.md"]);
  }

  let model;
  try {
    model = readProject(docsDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failure("source-error", [message]);
  }

  const diagnostics = validSourceAnnotations(model);
  if (diagnostics.length) return failure("invalid-annotations", diagnostics);
  if (typeof model.sourceRevision !== "string" || !model.sourceRevision) return failure("source-error", ["ProjectDocumentModel 缺少 sourceRevision"]);

  try {
    // A broken Flow compile still leaves source document targets readable. C-04 adds Flow
    // targets only when a valid current logical projection is available.
    const compiled = compileFlow(model.source);
    return { ok: true, value: annotationView(model, compiled) };
  } catch (error) {
    return failure("source-error", [error instanceof Error ? error.message : String(error)]);
  }
}

function selectAnnotationSolutionFromProject(request: unknown): WorkspaceOutcome<AnnotationView> {
  if (!request || typeof request !== "object" || Array.isArray(request)) return failure("invalid-request", ["请求必须是对象"]);
  const choice = request as Partial<AnnotationChoiceRequest>;
  if (typeof choice.project !== "string" || !choice.project.trim() || typeof choice.sourceRevision !== "string" || !choice.sourceRevision || typeof choice.annotationKey !== "string" || !choice.annotationKey || !(choice.solutionId === null || typeof choice.solutionId === "string")) {
    return failure("invalid-request", ["project、sourceRevision、annotationKey 与 solutionId 格式无效"]);
  }
  const dir = safeProjectDir(choice.project);
  if (!dir) return failure("invalid-project", ["非法项目名"]);

  const docsDir = path.join(dir, "_docs");
  const projectPath = path.join(docsDir, "__Project.md");
  if (!fs.existsSync(projectPath)) {
    return failure("project-not-found", ["没有 _docs/__Project.md"]);
  }

  // Read current project state
  let model;
  try {
    model = readProject(docsDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failure("source-error", [message]);
  }

  // Check revision freshness before writing
  if (model.sourceRevision !== choice.sourceRevision) {
    return failure("conflict", ["源码已变化，请刷新后重试"], model.sourceRevision);
  }

  const annotationDiagnostics = validSourceAnnotations(model);
  if (annotationDiagnostics.length) return failure("invalid-annotations", annotationDiagnostics, model.sourceRevision);
  const selection = validateAnnotationSelection(model.sourceAnnotations, choice.annotationKey, choice.solutionId!);
  if (!selection.ok) return failure("invalid-annotations", selection.diagnostics, model.sourceRevision);

  // Prepare candidate document with updated selection
  let candidate;
  try {
    candidate = prepareAnnotationSelectionWrite(model, choice.annotationKey, choice.solutionId!);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failure("invalid-annotations", [message], model.sourceRevision);
  }

  let compiledCandidate;
  let candidateWorkspace;
  let validation;
  try {
    compiledCandidate = compileFlow(candidate.source);
    if (compiledCandidate.errors?.length) return failure("validation-error", compiledCandidate.errors, model.sourceRevision);

    const candidateAnnotationDiagnostics = validSourceAnnotations({
      ...model,
      sourceAnnotations: candidate.sourceAnnotations,
      sourceAnnotationDiagnostics: [],
    });
    if (candidateAnnotationDiagnostics.length) return failure("validation-error", candidateAnnotationDiagnostics, model.sourceRevision);

    candidateWorkspace = structuredClone(model);
    candidateWorkspace.source = candidate.source;
    candidateWorkspace.sourceMap = candidate.sourceMap;
    candidateWorkspace.sourceAnnotations = candidate.sourceAnnotations;
    candidateWorkspace.sourceAnnotationDiagnostics = [];
    const ownership = prepareWorkspaceModel(docsDir, candidateWorkspace, compiledCandidate.ir);
    validation = validateWorkspaceDocs(docsDir, {
      source: candidate.source,
      ir: compiledCandidate.ir,
      workspace: candidateWorkspace,
      ownership,
      compiledFlow: compiledCandidate,
    });
    if (!validation.ok) return failure("validation-error", validation.errors, model.sourceRevision);
  } catch (error) {
    return failure("validation-error", [error instanceof Error ? error.message : String(error)], model.sourceRevision);
  }

  const candidateModel = {
    ...candidateWorkspace,
    sourceRevision: candidate.nextSourceRevision,
    source: candidate.source,
    sourceMap: candidate.sourceMap,
    sourceAnnotations: candidate.sourceAnnotations,
    sourceAnnotationDiagnostics: [],
  };
  let updatedView: AnnotationView;
  try {
    updatedView = annotationView(candidateModel, compiledCandidate);
  } catch (error) {
    return failure("validation-error", [error instanceof Error ? error.message : String(error)], model.sourceRevision);
  }

  // ProjectDocuments performs the final full-file-set sourceRevision compare and atomic replace.
  const commit = commitSourceUpdate(docsDir, candidate);
  if (!commit.ok) {
    if (commit.kind === "conflict") {
      return failure("conflict", ["提交时源码已变化"], commit.sourceRevision);
    }
    return failure(commit.kind === "write-error" ? "write-error" : "validation-error", commit.diagnostics || [commit.kind]);
  }
  return { ok: true, value: { ...updatedView, sourceRevision: commit.sourceRevision } };
}

function compileProjectFromFiles(name: string): CompiledProject {
  const dir = safeProjectDir(name);
  if (!dir) return { status: 400, body: { error: "非法项目名" } };

  const docsDir = path.join(dir, "_docs");
  const projectPath = path.join(docsDir, "__Project.md");
  if (!fs.existsSync(projectPath)) {
    return {
      status: 404,
      body: { error: "没有 _docs/__Project.md", name, hasFlow: false, errors: [], warnings: [], source: "", ir: null, projectDoc: null, environments: [] },
    };
  }

  let source: string;
  let workspace;

  try {
    const { source: projectSource, ...documents } = readProject(docsDir);
    source = projectSource;
    workspace = documents;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      status: 400,
      body: { error: message, name, hasFlow: false, errors: [message], warnings: [], source: "", ir: null, projectDoc: null, environments: [] },
    };
  }

  const compiledFlow = compileFlow(source);
  const { ir } = compiledFlow;
  const ownership = prepareWorkspaceModel(docsDir, workspace, ir);
  const docCheck = validateWorkspaceDocs(docsDir, { source, ir, workspace, ownership, compiledFlow });
  const errors = [
    ...(docCheck.errors || []).map((text: string) => `docs: ${text}`),
  ];
  const warnings = [
    ...(compiledFlow.warnings || []),
    ...(docCheck.warnings || []).map((text: string) => `docs: ${text}`),
  ];

  // Only known missing planned claims are readable planning gaps; every other error remains blocking.
  const allowedPending = new Set<string>();
  for (const environment of workspace.environments || []) {
    for (const domain of environment.parts?.domains || []) {
      for (const document of domain.documents || []) {
        for (const claim of document.sourceClaims || []) {
          if (claim.status !== "pending") continue;
          allowedPending.add(`docs: ${environment.name}/${domain.name}/${document.id}: 实现文件不存在：${claim.path}`);
          if (environment.name === "UI ENV" && /\.tsx$/.test(claim.path)) allowedPending.add(`docs: UI 组件实现文件不存在：${claim.path}`);
        }
      }
    }
  }
  const pendingSourceErrors = errors.filter(message => allowedPending.has(message));

  return {
    status: 200,
    body: {
      name,
      path: projectPath,
      source,
      hasFlow: ir.hasFlow,
      errors,
      pendingSourceErrors,
      warnings,
      ir,
      testTree: workspace.testTree,
      projectDoc: workspace.projectDoc,
      environments: workspace.environments,
    },
  };
}
