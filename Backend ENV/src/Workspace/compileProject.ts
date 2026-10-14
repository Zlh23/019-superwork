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

export type CompiledProject = {
  status: number;
  body: Record<string, unknown>;
};

export type ValidationOutcome = { ok: boolean; errors: string[]; warnings: string[] };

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
