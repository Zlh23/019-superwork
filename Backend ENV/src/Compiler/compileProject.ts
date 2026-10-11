import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { parse } from "@backend/Compiler/flow/parse";
import { safeProjectDir } from "@backend/Catalog/projects";

const require = createRequire(import.meta.url);
const { loadProjectSource } = require("@backend/ProjectDocuments/loadProjectSource.cjs");
const { loadWorkspaceDocs } = require("@backend/ProjectDocuments/loadWorkspaceDocs.cjs");
const { validateWorkspaceDocs } = require("@backend/Compiler/validateWorkspaceDocs.cjs");
const { expandDeclaredEventBodies, cloneBlocks } = require("@backend/Compiler/flow/internal/shared.cjs");
const { judgeExternals, judgeSelfCalls, judgeAwaitVariableClash } = require("@backend/Compiler/flow/internal/judge.cjs");

export type CompiledProject = {
  status: number;
  body: Record<string, unknown>;
};

const { withCompilationFiles } = require("../shared/compilationFiles.cjs");

export function compileProject(name: string): CompiledProject {
  return withCompilationFiles(() => compileProjectFromFiles(name));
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

  try {
    source = loadProjectSource(docsDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      status: 400,
      body: { error: message, name, hasFlow: false, errors: [message], warnings: [], source: "", ir: null, projectDoc: null, environments: [] },
    };
  }

  const ir = parse(source);
  const workspace = loadWorkspaceDocs(docsDir, { ir });
  const docCheck = validateWorkspaceDocs(docsDir, { source, ir, workspace });
  const blocks = cloneBlocks(ir.blocks || []) as Array<{ children?: unknown[] }>;
  for (const block of blocks) {
    expandDeclaredEventBodies(
      block.children || [],
      ir.declaredEventBodies,
      ir.declaredEventBind,
      ir.declaredInterfaceBodies,
    );
  }
  const errors = [
    ...(docCheck.errors || []).map((text: string) => `docs: ${text}`),
    ...judgeExternals(blocks),
    ...judgeSelfCalls(blocks),
    ...judgeAwaitVariableClash(blocks, ir.declaredInterfaceBodies),
  ];
  const warnings = [
    ...(ir.warnings || []),
    ...(docCheck.warnings || []).map((text: string) => `docs: ${text}`),
  ];

  return {
    status: 200,
    body: {
      name,
      path: projectPath,
      source,
      hasFlow: ir.hasFlow,
      errors,
      warnings,
      ir,
      testTree: workspace.testTree,
      projectDoc: workspace.projectDoc,
      environments: workspace.environments,
    },
  };
}
